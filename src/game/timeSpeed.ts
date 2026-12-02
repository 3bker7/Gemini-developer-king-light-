// B13 — player-facing time speed (owner-approved 2026-11-29).
//
// The king may pause the world or let it flow at 1x / 2x / 4x WHILE HE
// IS PRESENT in the session. The setting is session state only — it
// lives in the App component, never in GameState, and is never
// serialized — so by construction:
//   - a reload always restarts at 1x (no saved world change);
//   - offline progress, computed in save.ts from REAL save-timestamp
//     deltas under the 90-day cap, can never be accelerated by it;
//   - presence milestones and King's-Currency / Diamond time gates
//     stay anchored to the real-world clock: nothing in the tick path
//     reads the speed, and the speed reads nothing but itself.
// Speeding up dispatches MORE ordinary TICKs per real second — the
// simulation itself runs faster; no displayed number is ever scaled,
// faked, or back-filled. N real seconds at speed S are exactly the
// same TICK sequence as N*S real seconds at 1x.
//
// Pure module: no Date.now, no Math.random, no storage — the same
// discipline as clock.ts, so harnesses can pin every rule here.

import { CLOCK_CONSTANTS } from './clock';

export type TimeSpeed = 0 | 1 | 2 | 4;

/** The only speeds the control may ever offer: pause, 1x, 2x, 4x. */
export const TIME_SPEED_OPTIONS: readonly TimeSpeed[] = [0, 1, 2, 4];

export const DEFAULT_TIME_SPEED: TimeSpeed = 1;

/**
 * Defensive clamp for any value arriving at the speed boundary (a
 * stale closure, a tampered in-memory value, a future caller): only
 * the four declared speeds pass; EVERYTHING else falls back to 1x.
 * There is no input that yields a 3x, 8x, or 100x world.
 */
export function sanitizeTimeSpeed(raw: unknown): TimeSpeed {
  return raw === 0 || raw === 1 || raw === 2 || raw === 4
    ? raw
    : DEFAULT_TIME_SPEED;
}

/**
 * The tick driver's whole decision: how many ordinary simulation
 * TICKs to dispatch for one real second at the given speed.
 * Pause (0) dispatches none — the world waits, honestly frozen.
 */
export function planIntervalTicks(rawSpeed: unknown): number {
  return sanitizeTimeSpeed(rawSpeed);
}

/** Game-seconds that flow per real second at this speed (UI truth). */
export function gameSecondsPerRealSecond(speed: TimeSpeed): number {
  return speed * CLOCK_CONSTANTS.GAME_SECONDS_PER_TICK;
}

/** Full Arabic name of each speed, for labels and announcements. */
export const TIME_SPEED_NAME_AR: Record<TimeSpeed, string> = {
  0: 'إيقاف مؤقت',
  1: 'سرعة عادية',
  2: 'سرعة مضاعفة',
  4: 'سرعة أربعة أضعاف',
};

/** One honest sentence the control shows about itself (B13 guardrails). */
export const TIME_SPEED_TRUTH_AR =
  'سرعة الزمن تسري على جلستك الحاضرة فقط — غيابك يُحسب بالزمن الحقيقي دائمًا، وبوابات الحضور والعملة بالساعة الحقيقية لا تتسارع أبدًا.';
