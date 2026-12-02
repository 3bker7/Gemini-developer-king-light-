import { THEMES, WAGE_BY_THEME } from './constants';
import { computeWaitingByTheme } from './laborOffice';
import type { Citizen, Cube, ThemeId, WagePressureState } from './types';

/**
 * Mizan م4 — wage pressure: the labour market's price signal, built
 * in sandbox/m4-wage-pressure under the full board's pre-review
 * (BOARD-REVIEW.md: APPROVED WITH CONDITIONS C1–C8).
 *
 * The mechanism (Mizan plan element م4, as ratified): at each month
 * boundary, every profession's market is measured from REAL counts —
 * seats standing in real buildings, citizens really seated in them,
 * and qualified waiters in the labour office's one queue definition
 * (computeWaitingByTheme, the same computation the م7 snapshot
 * publishes). The month's vacancy ratio joins a bounded 3-month
 * ring; the factor targets `1 + clamp((avgRatio − 0.5) × K, −P, +P)`
 * and steps toward it by at most ±0.10 — wages seep, they never
 * jump. The factor prices the POST, never the person: it enters the
 * wage only through payroll.ts's flooredWage (× factor, royal floor
 * outermost), the private ad wage (× factor × 1.15), the payroll
 * projection and the living allowance's income measurement. It is
 * PROSPECTIVE only (board condition C1): arrears already accrued are
 * a fixed debt and are never re-priced by it, and unheld posts
 * settle at the plain floored table wage (C2 — a market wage with
 * no worker would be a number without a cause).
 *
 * No RNG, no wall clock: the evolution is a pure function of state,
 * so live play, the offline path and the battery inherit the
 * identical loop and replay bit-for-bit.
 */

/**
 * Response coefficient K — CANDIDATE from the Mizan plan (م4),
 * adopted provisionally for this sandbox from its calibration grid
 * (SANDBOX-REPORT.md, Phase 2). Per board condition C3 the final
 * freeze happens at the م8 gate after Chain Step 5 (owner ruling
 * B54), with the real citizen model driving the personas.
 */
export const WAGE_PRESSURE_K = 0.6;
/** Band half-width P — same provenance as K: the market wage lives
 * within [1 − P, 1 + P] of the table anchor, before the royal floor. */
export const WAGE_PRESSURE_P = 0.35;
/** Gradualism cap: a factor moves at most this much per month,
 * whatever the ratio says (the plan's adjudicated anti-spike rule). */
export const WAGE_PRESSURE_MAX_MONTHLY_STEP = 0.1;
/** Months of ratios averaged into the signal (the plan's rule: no
 * single building decision may jump a wage). */
export const WAGE_PRESSURE_RING_MONTHS = 3;

// Calibration hooks (the م8 battery's own precedent): the sandbox
// battery sets these globals BEFORE importing the game modules to
// grid the candidates; absent, the frozen constants above rule.
function hookNumber(name: string, fallback: number): number {
  const v = (globalThis as Record<string, unknown>)[name];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}
export function wagePressureK(): number {
  return hookNumber('__WAGE_PRESSURE_K__', WAGE_PRESSURE_K);
}
export function wagePressureP(): number {
  return hookNumber('__WAGE_PRESSURE_P__', WAGE_PRESSURE_P);
}

export function genesisWagePressure(): WagePressureState {
  return { factors: {}, ratioRing: {} };
}

function clampFactor(v: number): number {
  const p = wagePressureP();
  return Math.min(1 + p, Math.max(1 - p, v));
}

/** The live factor for a theme: 1 when the market has never spoken. */
export function wageFactorFor(
  factors: Partial<Record<ThemeId, number>> | undefined,
  theme: ThemeId
): number {
  const f = factors?.[theme];
  if (typeof f !== 'number' || !Number.isFinite(f)) return 1;
  return clampFactor(f);
}

/**
 * Hydrate sanitizer, in the م7 pattern: nothing stored is trusted.
 * Factors are clamped into the legal band, ratios into [0, 1], rings
 * cut to the last 3, unknown theme keys dropped. A forged save can
 * at most mimic one month of an extreme real market — the dynamics
 * re-derive every factor from real counts at the next boundary.
 */
export function sanitizeWagePressureOnHydrate(
  raw: WagePressureState | undefined | null
): WagePressureState {
  const factors: Partial<Record<ThemeId, number>> = {};
  const ratioRing: Partial<Record<ThemeId, number[]>> = {};
  if (raw && typeof raw === 'object') {
    if (raw.factors && typeof raw.factors === 'object') {
      for (const [k, v] of Object.entries(raw.factors)) {
        if (!(k in THEMES)) continue;
        if (typeof v === 'number' && Number.isFinite(v)) {
          factors[k as ThemeId] = clampFactor(v);
        }
      }
    }
    if (raw.ratioRing && typeof raw.ratioRing === 'object') {
      for (const [k, v] of Object.entries(raw.ratioRing)) {
        if (!(k in THEMES) || !Array.isArray(v)) continue;
        const clean = v
          .filter((x): x is number => typeof x === 'number' && Number.isFinite(x))
          .map((x) => Math.min(1, Math.max(0, x)))
          .slice(-WAGE_PRESSURE_RING_MONTHS);
        if (clean.length > 0) ratioRing[k as ThemeId] = clean;
      }
    }
  }
  return { factors, ratioRing };
}

export interface WageMarketCount {
  seats: number;
  seated: number;
  vacant: number;
  waiters: number;
}

/**
 * The month's labour-market counts per theme (board decision D1):
 * seats = every crew post in standing player buildings (crown AND
 * private — one kingdom, one labour market; the abstract staffing
 * model's priority ration is a production abstraction, not the
 * market), seated = citizens really holding a post of the theme,
 * waiters = the queue's best-fit count (computeWaitingByTheme).
 */
export function computeWageMarket(
  citizens: Citizen[],
  cubes: Cube[],
  totalMonths: number
): Partial<Record<ThemeId, WageMarketCount>> {
  const out: Partial<Record<ThemeId, WageMarketCount>> = {};
  const ensure = (t: ThemeId): WageMarketCount => {
    const row = out[t] ?? { seats: 0, seated: 0, vacant: 0, waiters: 0 };
    out[t] = row;
    return row;
  };
  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    const slotThemes: Array<ThemeId | null> = [cube.themeId, cube.secondThemeId];
    for (const themeId of slotThemes) {
      if (!themeId) continue;
      const workers = THEMES[themeId]?.workers ?? 0;
      if (workers <= 0) continue;
      ensure(themeId).seats += workers;
    }
  }
  for (const c of citizens) {
    if (c.jobThemeId) ensure(c.jobThemeId as ThemeId).seated += 1;
  }
  const waiting = computeWaitingByTheme(citizens, totalMonths);
  for (const [theme, n] of Object.entries(waiting)) {
    if (n > 0) ensure(theme as ThemeId).waiters += n;
  }
  for (const row of Object.values(out)) {
    row.vacant = Math.max(0, row.seats - row.seated);
  }
  return out;
}

/**
 * One month-boundary evolution of the market state. Decisions D3–D4
 * + condition C5, as ratified by the board:
 *  - a theme with NO seats records no observation and its factor
 *    stays frozen (it prices nothing); its ring is CLEARED, so the
 *    first observation after the gap starts a fresh ring (C5);
 *  - a theme with seats but neither vacancy nor waiters observes
 *    0.5 — a balanced market (D4) — so a quiet profession eases back
 *    toward the table wage instead of freezing at a stale rate;
 *  - otherwise ratio = vacant / (vacant + waiters).
 * The factor then steps toward `1 + clamp((avg − 0.5) × K, −P, +P)`
 * by at most ±MAX_MONTHLY_STEP and is clamped to the band.
 */
export function evolveWagePressure(
  prev: WagePressureState,
  citizens: Citizen[],
  cubes: Cube[],
  totalMonths: number
): WagePressureState {
  const market = computeWageMarket(citizens, cubes, totalMonths);
  const k = wagePressureK();
  const p = wagePressureP();
  const factors: Partial<Record<ThemeId, number>> = { ...prev.factors };
  const ratioRing: Partial<Record<ThemeId, number[]>> = {};

  const themes = new Set<ThemeId>([
    ...(Object.keys(prev.factors) as ThemeId[]),
    ...(Object.keys(prev.ratioRing) as ThemeId[]),
    ...(Object.keys(market) as ThemeId[]),
  ]);

  for (const theme of themes) {
    const count = market[theme];
    const prevRing = prev.ratioRing[theme] ?? [];
    if (!count || count.seats <= 0) {
      // No market this month: factor frozen (D3); ring cleared so a
      // returning theme restarts fresh (C5). An empty ring is simply
      // absent from the map.
      continue;
    }
    const ratio =
      count.vacant + count.waiters === 0
        ? 0.5
        : count.vacant / (count.vacant + count.waiters);
    const ring = [...prevRing, ratio].slice(-WAGE_PRESSURE_RING_MONTHS);
    ratioRing[theme] = ring;
    const avg = ring.reduce((a, b) => a + b, 0) / ring.length;
    const target = 1 + Math.min(p, Math.max(-p, (avg - 0.5) * k));
    const prevFactor = wageFactorFor(prev.factors, theme);
    const step = Math.min(
      WAGE_PRESSURE_MAX_MONTHLY_STEP,
      Math.max(-WAGE_PRESSURE_MAX_MONTHLY_STEP, target - prevFactor)
    );
    factors[theme] = Math.round(clampFactor(prevFactor + step) * 10000) / 10000;
  }
  return { factors, ratioRing };
}

export interface WageMarketLine {
  themeId: ThemeId;
  tableWage: number;
  factor: number;
  seats: number;
  vacant: number;
  waiters: number;
}

/**
 * The labour-office inspector's data (plan م4-4): one line per
 * profession that has a standing building — today's counts and the
 * factor they produced. Pure: the UI prices the wage through
 * payroll's flooredWage and stays silent where there is no market.
 */
export function wageMarketLines(
  citizens: Citizen[],
  cubes: Cube[],
  totalMonths: number,
  factors: Partial<Record<ThemeId, number>> | undefined
): WageMarketLine[] {
  const market = computeWageMarket(citizens, cubes, totalMonths);
  const lines: WageMarketLine[] = [];
  for (const [theme, count] of Object.entries(market)) {
    if (!count || count.seats <= 0) continue;
    const themeId = theme as ThemeId;
    lines.push({
      themeId,
      tableWage: WAGE_BY_THEME[themeId] ?? 0,
      factor: wageFactorFor(factors, themeId),
      seats: count.seats,
      vacant: count.vacant,
      waiters: count.waiters,
    });
  }
  lines.sort((a, b) => (a.themeId < b.themeId ? -1 : 1));
  return lines;
}
