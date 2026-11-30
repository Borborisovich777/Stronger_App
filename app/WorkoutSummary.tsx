import { CSSProperties, ReactNode, useEffect, useState } from "react";
import { Trophy } from "@phosphor-icons/react";
import { formatDistanceKm, formatSetDuration } from "./exercise-tracking";
import type { SessionRecord } from "./sessionRecords";
import { formatWeight, type WeightUnit } from "./storage";

export type SummaryStat = {
  label: string;
  value: number;
  format: (value: number) => string;
  detail?: string;
};

const COUNT_UP_MS = 900;
const STAT_DELAY_MS = 380;
const STAT_STAGGER_MS = 90;
const CONFETTI_COUNT = 30;
const CONFETTI_COLORS = [
  "var(--accent)",
  "var(--accent-strong)",
  "var(--celebrate-coral)",
  "var(--celebrate-gold)",
  "var(--celebrate-sky)",
  "var(--ink)",
];

/** Deterministic noise in [0, 1) so the burst looks random but renders identically every time. */
function noise(index: number, salt: number): number {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

const CONFETTI_STYLES: CSSProperties[] = Array.from({ length: CONFETTI_COUNT }, (_, index) => {
  const angle = (index / CONFETTI_COUNT) * Math.PI * 2 + noise(index, 1) * 0.6;
  const distance = 64 + noise(index, 2) * 86;
  return {
    "--dx": `${Math.round(Math.cos(angle) * distance)}px`,
    "--dy": `${Math.round(Math.sin(angle) * distance * 0.62 - 26)}px`,
    "--fall": `${Math.round(46 + noise(index, 3) * 74)}px`,
    "--spin": `${Math.round((noise(index, 4) - 0.5) * 900)}deg`,
    "--delay": `${Math.round(noise(index, 5) * 140)}ms`,
    "--duration": `${Math.round(1050 + noise(index, 6) * 650)}ms`,
    "--color": CONFETTI_COLORS[index % CONFETTI_COLORS.length],
  } as CSSProperties;
});

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== "undefined" && window.matchMedia?.(REDUCED_MOTION_QUERY).matches === true);
  useEffect(() => {
    const query = window.matchMedia?.(REDUCED_MOTION_QUERY);
    if (!query) return;
    const update = () => setReduced(query.matches);
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);
  return reduced;
}

/** Eases a number from zero to its target once, after the card has risen into place. */
function useCountUp(target: number, delayMs: number, animate: boolean): number {
  const [progress, setProgress] = useState(animate ? 0 : 1);
  useEffect(() => {
    if (!animate) return;
    let frame = 0;
    const startAt = performance.now() + delayMs;
    const tick = (time: number) => {
      const linear = Math.min(1, Math.max(0, (time - startAt) / COUNT_UP_MS));
      setProgress(1 - (1 - linear) ** 3);
      if (linear < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [animate, delayMs]);
  return animate ? target * progress : target;
}

function StatCard({ stat, index, animate }: { stat: SummaryStat; index: number; animate: boolean }) {
  const shown = useCountUp(stat.value, STAT_DELAY_MS + index * STAT_STAGGER_MS, animate);
  return (
    <div style={{ "--index": index } as CSSProperties}>
      <small>{stat.label}</small>
      <strong>
        <span aria-hidden="true">{stat.format(shown)}</span>
        <span className="visually-hidden">{stat.format(stat.value)}</span>
      </strong>
      {stat.detail ? <span className="celebration-stat-detail">{stat.detail}</span> : null}
    </div>
  );
}

const RECORD_LABELS: Record<SessionRecord["kind"], string> = {
  weight: "Heaviest set",
  assistance: "Lowest assistance",
  reps: "Best reps",
  duration: "Longest set",
  distance: "Longest distance",
};

function formatRecordValue(record: SessionRecord, value: number, unit: WeightUnit): string {
  if (record.kind === "weight" || record.kind === "assistance") {
    const prefix = record.weightMode === "assistance" ? "Assistance " : record.weightMode === "added" ? "Added " : "";
    return `${prefix}${formatWeight(value, unit)} ${unit}`;
  }
  if (record.kind === "reps") return `${value} ${value === 1 ? "rep" : "reps"}`;
  if (record.kind === "duration") return formatSetDuration(value);
  return `${formatDistanceKm(value)} km`;
}

function recordLabel(record: SessionRecord): string {
  return record.kind === "weight" && record.weightMode === "added" ? "Best added weight" : RECORD_LABELS[record.kind];
}

export function WorkoutSummary({ workoutName, stats, records, unit, onViewHistory, children }: {
  workoutName: string;
  stats: SummaryStat[];
  records: SessionRecord[];
  unit: WeightUnit;
  onViewHistory: () => void;
  children?: ReactNode;
}) {
  const reducedMotion = usePrefersReducedMotion();

  return (
    <div className={`workout-celebration${reducedMotion ? " is-static" : ""}`}>
      <div className="celebration-mark" aria-hidden="true">
        <span className="celebration-ring" />
        <span className="celebration-disc" />
        <svg className="celebration-check" viewBox="0 0 64 64" focusable="false">
          <path d="M19 33 L28 42 L46 23" />
        </svg>
        {reducedMotion ? null : (
          <span className="celebration-confetti">
            {CONFETTI_STYLES.map((style, index) => <i key={index} className={index % 3 === 0 ? "is-round" : undefined} style={style} />)}
          </span>
        )}
      </div>
      <p className="summary-copy">{workoutName} is now in your history and progress.</p>
      <div className="detail-summary celebration-stats">
        {stats.map((stat, index) => <StatCard key={stat.label} stat={stat} index={index} animate={!reducedMotion} />)}
      </div>
      {records.length ? (
        <section className="celebration-records" aria-labelledby="celebration-records-title">
          <p className="section-kicker" id="celebration-records-title">
            {records.length === 1 ? "New personal best" : `${records.length} new personal bests`}
          </p>
          <ul>
            {records.map((record, index) => (
              <li key={`${record.exerciseKey}-${record.kind}-${record.weightMode}`} style={{ "--index": index } as CSSProperties}>
                <span className="celebration-record-icon" aria-hidden="true"><Trophy size={17} weight="fill" /></span>
                <span className="celebration-record-copy">
                  <strong>{record.name}</strong>
                  <small>{recordLabel(record)} · was {formatRecordValue(record, record.previous, unit)}</small>
                </span>
                <strong className="celebration-record-value">{formatRecordValue(record, record.value, unit)}</strong>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {children}
      <button className="primary-button full-width celebration-cta" type="button" onClick={onViewHistory}>View in history</button>
    </div>
  );
}
