import assert from "node:assert/strict";
import test from "node:test";
import { importTypeScriptModule } from "./helpers/import-typescript.mjs";

const { findSessionRecords } = await importTypeScriptModule(new URL("../app/sessionRecords.ts", import.meta.url));

function set(id, weightKg, reps, extra = {}) {
  return { id, weightKg, reps, completed: true, ...extra };
}

function exercise(id, sets, overrides = {}) {
  return { id, exerciseKey: "bench-press", name: "Bench press", tracking: "weight-reps", weightMode: "external", restSeconds: 90, sets, ...overrides };
}

function session(id, day, exercises) {
  const startedAt = Date.UTC(2026, 10, day, 9);
  return { id, name: `Workout ${id}`, workoutDate: `2026-11-${String(day).padStart(2, "0")}`, startedAt, finishedAt: startedAt + 3_600_000, exercises };
}

test("a heavier completed working set beats the best earlier result", () => {
  const history = [
    session("a", 10, [exercise("a1", [set("a1-1", 80, 5), set("a1-2", 85, 3)])]),
    session("b", 12, [exercise("b1", [set("b1-1", 82.5, 5)])]),
  ];
  const finished = session("c", 14, [exercise("c1", [set("c1-1", 80, 5), set("c1-2", 87.5, 2)])]);
  assert.deepEqual(findSessionRecords(finished, [finished, ...history]), [{
    exerciseKey: "bench-press", name: "Bench press", kind: "weight", weightMode: "external", value: 87.5, previous: 85,
  }]);
});

test("first attempts, ties, and regressions are not records", () => {
  const history = [session("a", 10, [exercise("a1", [set("a1-1", 100, 5)])])];
  const tie = session("b", 12, [exercise("b1", [set("b1-1", 100, 8)])]);
  const lighter = session("c", 12, [exercise("c1", [set("c1-1", 90, 12)])]);
  const firstSquat = session("d", 12, [exercise("d1", [set("d1-1", 140, 5)], { exerciseKey: "squat", name: "Squat" })]);
  assert.deepEqual(findSessionRecords(tie, history), []);
  assert.deepEqual(findSessionRecords(lighter, history), []);
  assert.deepEqual(findSessionRecords(firstSquat, history), []);
});

test("drops, incomplete sets, and sets without reps never create records", () => {
  const history = [session("a", 10, [exercise("a1", [set("a1-1", 100, 5)])])];
  const finished = session("b", 12, [exercise("b1", [
    set("b1-1", 95, 5),
    set("b1-drop", 120, 4, { dropSetOf: "b1-1" }),
    set("b1-2", 130, 3, { completed: false }),
    set("b1-3", 140, 0),
  ])]);
  assert.deepEqual(findSessionRecords(finished, history), []);
});

test("only history that existed before the workout started is compared", () => {
  const finished = session("b", 12, [exercise("b1", [set("b1-1", 110, 5)])]);
  const earlier = session("a", 10, [exercise("a1", [set("a1-1", 100, 5)])]);
  const later = session("c", 14, [exercise("c1", [set("c1-1", 120, 5)])]);
  assert.equal(findSessionRecords(finished, [later, finished, earlier])[0]?.previous, 100);
});

test("assistance improves downward and measurements are compared only with the same kind", () => {
  const assisted = (id, weightKg) => exercise(id, [set(`${id}-1`, weightKg, 8)], { exerciseKey: "pull-up", name: "Pull up", weightMode: "assistance" });
  const added = (id, weightKg) => exercise(id, [set(`${id}-1`, weightKg, 5)], { exerciseKey: "pull-up", name: "Pull up", weightMode: "added" });
  const history = [session("a", 10, [assisted("a1", 30), added("a2", 5)])];
  const finished = session("b", 12, [assisted("b1", 20), added("b2", 2.5)]);
  assert.deepEqual(findSessionRecords(finished, history).map(({ kind, value, previous }) => ({ kind, value, previous })), [
    { kind: "assistance", value: 20, previous: 30 },
  ]);
});

test("rep, duration, and distance exercises use their own best measurement", () => {
  const reps = (id, count) => exercise(id, [set(`${id}-1`, 0, count)], { exerciseKey: "push-up", name: "Push up", tracking: "reps" });
  const plank = (id, seconds) => exercise(id, [set(`${id}-1`, 0, 0, { durationSeconds: seconds })], { exerciseKey: "plank", name: "Plank", tracking: "duration" });
  const run = (id, meters) => exercise(id, [set(`${id}-1`, 0, 0, { durationSeconds: 1500, distanceMeters: meters })], { exerciseKey: "running", name: "Running", tracking: "distance-duration" });
  const history = [session("a", 10, [reps("a1", 20), plank("a2", 60), run("a3", 5000)])];
  const finished = session("b", 12, [reps("b1", 25), plank("b2", 45), run("b3", 5200)]);
  assert.deepEqual(findSessionRecords(finished, history).map(({ name, kind, value }) => ({ name, kind, value })), [
    { name: "Push up", kind: "reps", value: 25 },
    { name: "Running", kind: "distance", value: 5200 },
  ]);
});
