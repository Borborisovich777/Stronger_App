import {
  historyBeforeWorkout,
  isCompletedTrackedSet,
  resolveExerciseTracking,
  resolveExerciseWeightMode,
  type ExerciseTracking,
  type ExerciseWeightMode,
} from "./exercise-tracking";
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from "./storage";

/** Mirrors the Progress trend for each measurement: heaviest load, lowest assistance, most reps, longest set, longest distance. */
export type SessionRecordKind = "weight" | "assistance" | "reps" | "duration" | "distance";

export type SessionRecord = {
  exerciseKey: string;
  name: string;
  kind: SessionRecordKind;
  weightMode: ExerciseWeightMode;
  /** Kilograms for weight and assistance, otherwise reps, seconds, or metres. */
  value: number;
  previous: number;
};

function recordKind(tracking: ExerciseTracking, weightMode: ExerciseWeightMode): SessionRecordKind {
  if (tracking === "weight-reps") return weightMode === "assistance" ? "assistance" : "weight";
  if (tracking === "reps") return "reps";
  return tracking === "duration" ? "duration" : "distance";
}

function setValue(set: WorkoutSet, kind: SessionRecordKind): number {
  if (kind === "weight" || kind === "assistance") return set.weightKg;
  if (kind === "reps") return set.reps;
  if (kind === "duration") return set.durationSeconds ?? 0;
  return set.distanceMeters ?? 0;
}

/** Lower assistance is better; every other record grows. */
function isBetter(kind: SessionRecordKind, candidate: number, current: number): boolean {
  return kind === "assistance" ? candidate < current : candidate > current;
}

type Measured = { key: string; kind: SessionRecordKind; weightMode: ExerciseWeightMode; exercise: WorkoutExercise };

function measure(exercise: WorkoutExercise): Measured {
  const tracking = resolveExerciseTracking(exercise);
  const weightMode = resolveExerciseWeightMode(exercise);
  const kind = recordKind(tracking, weightMode);
  return { key: `${exercise.exerciseKey}:${tracking}:${weightMode}`, kind, weightMode, exercise };
}

function bestWorkingValue(exercise: WorkoutExercise, kind: SessionRecordKind): number | null {
  let best: number | null = null;
  for (const set of exercise.sets) {
    if (set.dropSetOf || !isCompletedTrackedSet(set, exercise)) continue;
    const value = setValue(set, kind);
    if (!Number.isFinite(value)) continue;
    if (best === null || isBetter(kind, value, best)) best = value;
  }
  return best;
}

/**
 * Exercises in a finished workout that beat every earlier comparable result.
 * Only completed working sets count (drops never do), only history that existed
 * before the workout started is compared, and a first attempt is not a record.
 */
export function findSessionRecords(session: WorkoutSession, history: readonly WorkoutSession[]): SessionRecord[] {
  const earlier = historyBeforeWorkout(history, session);
  const previousBest = new Map<string, number>();
  for (const past of earlier) {
    for (const exercise of past.exercises) {
      const { key, kind } = measure(exercise);
      const best = bestWorkingValue(exercise, kind);
      if (best === null) continue;
      const known = previousBest.get(key);
      if (known === undefined || isBetter(kind, best, known)) previousBest.set(key, best);
    }
  }

  const sessionBest = new Map<string, { measured: Measured; value: number }>();
  for (const exercise of session.exercises) {
    const measured = measure(exercise);
    const best = bestWorkingValue(exercise, measured.kind);
    if (best === null) continue;
    const known = sessionBest.get(measured.key);
    if (!known || isBetter(measured.kind, best, known.value)) sessionBest.set(measured.key, { measured: known?.measured ?? measured, value: best });
  }

  const records: SessionRecord[] = [];
  for (const [key, { measured, value }] of sessionBest) {
    const previous = previousBest.get(key);
    if (previous === undefined || !isBetter(measured.kind, value, previous)) continue;
    records.push({
      exerciseKey: measured.exercise.exerciseKey,
      name: measured.exercise.name,
      kind: measured.kind,
      weightMode: measured.weightMode,
      value,
      previous,
    });
  }
  return records;
}
