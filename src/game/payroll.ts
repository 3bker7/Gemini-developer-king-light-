import {
  GENESIS_MINIMUM_WAGE_GOLD,
  MINIMUM_WAGE_DECREE_MAX,
  SALARY_SWITCH_LOCK_MONTHS,
  THEMES,
  WAGE_BY_THEME,
} from './constants';
import { computeStaffing, makeSlotKey } from './production';
import { monthlyAdvanceSilver } from './silver';
import { wageFactorFor } from './wagePressure';
import type {
  Citizen,
  Cube,
  SalarySystemMode,
  SalarySystemState,
  SlotIndex,
  ThemeId,
} from './types';

/**
 * Mizan م4 (sandbox/m4-wage-pressure, board pre-review APPROVED
 * WITH CONDITIONS): the Tier-4 instantaneous wage-pressure
 * foundation that used to live here is SUPERSEDED (decision D6) by
 * the stateful market loop in wagePressure.ts — a per-theme factor
 * derived from the labour office's real queue (vacant seats vs
 * qualified waiters), averaged over 3 months, stepping at most
 * ±0.10 a month inside [0.65, 1.35]. Two divergent pressure
 * formulas would be two truths; the plan's ratified design is the
 * one that survives, and it IS now multiplied into dues through
 * flooredWage's optional factor below (closing P-08's dues-linking
 * remainder). The foundation's difficulty-suite assertions were
 * migrated to the new API with equivalent intent.
 */

export interface MonthlyPayrollBreakdown {
  workers: number;
  /** Gold-rounded projection of the month's dues (settlement itself
   * is silver-exact in wageSettlement.ts; the two agree to <1 gold
   * per slot, and exactly wherever the silver total is whole gold). */
  due: number;
  perTheme: Partial<Record<ThemeId, number>>;
}

/**
 * A worker's wage after the royal floor (before any premium).
 * Mizan م4: the optional market `factor` (wagePressure.ts) prices
 * the post BEFORE the floor — `max(floor, round(base × factor))`,
 * the plan's formula verbatim: the decree is the outer max, so no
 * market pressure can ever push a wage below the king's floor, and
 * a rising market may lift a low-table post above it. Factor 1 (or
 * absent) reproduces the pre-م4 expression exactly.
 */
export function flooredWage(
  baseWage: number,
  minimumWageGold: number,
  factor = 1
): number {
  const floor = Math.max(0, Math.floor(minimumWageGold));
  if (factor === 1) {
    return Math.max(Math.floor(baseWage), floor);
  }
  return Math.max(Math.round(baseWage * factor), floor);
}

/**
 * Board repair V1 — the monthly premium is computed on the CREW
 * TOTAL, in silver, and rounded ONCE per slot (half-up) when a gold
 * projection is needed. Wage 10, crew 2: the crew's advance is
 * 2 x 1,250 silver = 2,500 = exactly 25 gold — never the retired
 * per-worker gold rounding (wageForMode: 10 -> 13 each = 26, a
 * silent 25-30% premium the salary panel caught).
 */
export function crewAdvanceGold(perWorkerWage: number, crewSize: number): number {
  const silverTotal = monthlyAdvanceSilver(perWorkerWage) * Math.max(0, Math.floor(crewSize));
  return Math.floor((silverTotal + 50) / 100);
}

// Reuses computeStaffing so ONLY staffed CROWN slots are paid by the treasury.
// Private buildings are paid by their owners (Element 4.5); themes with workers === 0 pay nothing.
// `mode` is the king's wage system — 'monthly' dues carry the 25%
// monthly-system premium (علاوة النظام الشهري) on the crew total;
// 'daily' dues are the plain 100% wage (paid day by day in silver by
// the settlement engine). Default 'daily' keeps legacy callers on
// the plain amounts.
// `minimumWageGold` is the royal wage floor (live from genesis at
// GENESIS_MINIMUM_WAGE_GOLD): every worker's base wage is raised to
// at least the floor BEFORE the cadence premium applies.
export function computeMonthlyPayroll(
  cubes: Cube[],
  population: number,
  mode: SalarySystemMode = 'daily',
  minimumWageGold = 0,
  // Mizan م4: the market factor map (wagePressure.ts). Absent ⇒
  // every factor 1 ⇒ the projection equals the pre-م4 table dues,
  // exactly. Present ⇒ the projection quotes the wage the
  // settlement will actually pay — no UI number without the
  // mechanism behind it.
  wagePressure?: Partial<Record<ThemeId, number>>
): MonthlyPayrollBreakdown {
  const staffing = computeStaffing(cubes, population);
  let workers = 0;
  let due = 0;
  const perTheme: Partial<Record<ThemeId, number>> = {};

  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    if (typeof cube.privateOwnerId === 'number') continue;

    const slots: Array<{ slot: SlotIndex; themeId: ThemeId | null }> = [
      { slot: 0, themeId: cube.themeId },
      { slot: 1, themeId: cube.secondThemeId },
    ];

    for (const entry of slots) {
      if (!entry.themeId) continue;
      const def = THEMES[entry.themeId];
      if (def.workers <= 0) continue;
      if (!staffing.staffedSlots.has(makeSlotKey(cube.id, entry.slot))) continue;

      const wage = flooredWage(
        WAGE_BY_THEME[entry.themeId] ?? 0,
        minimumWageGold,
        wageFactorFor(wagePressure, entry.themeId)
      );
      const slotDue =
        mode === 'monthly'
          ? crewAdvanceGold(wage, def.workers)
          : wage * def.workers;
      workers += def.workers;
      due += slotDue;
      perTheme[entry.themeId] = (perTheme[entry.themeId] ?? 0) + slotDue;
    }
  }

  return { workers, due, perTheme };
}

export interface SalaryChoiceFigures {
  workers: number;
  /** What the crew costs over a month on the daily system (100%). */
  dailyMonthTotal: number;
  /** What the same crew's advance costs on the monthly system (125%). */
  monthlyAdvanceTotal: number;
}

/**
 * Board repair V1 — the numbers on the advisor's choice card: the
 * player's OWN crew, priced under both systems from real state.
 */
export function computeSalaryChoiceFigures(
  cubes: Cube[],
  population: number,
  minimumWageGold: number
): SalaryChoiceFigures {
  const daily = computeMonthlyPayroll(cubes, population, 'daily', minimumWageGold);
  const monthly = computeMonthlyPayroll(cubes, population, 'monthly', minimumWageGold);
  return {
    workers: daily.workers,
    dailyMonthTotal: daily.due,
    monthlyAdvanceTotal: monthly.due,
  };
}

/**
 * Board repair V1 — the live floor from any stored value. The floor
 * is LIVE at the genesis default (12) at the current scale: a stored
 * 0/absent/non-numeric value on a legacy save MIGRATES to 12 (the
 * panel proved activation safe: the founding crew's advance moves
 * ~56 -> ~60 against a 1,500 treasury), a stored value inside
 * [12, MAX] is a real decree and is kept, and a forged value above
 * the cap collapses to the genesis default rather than saddling the
 * kingdom with an invented wage bill.
 */
export function migrateMinimumWageGold(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return GENESIS_MINIMUM_WAGE_GOLD;
  }
  const v = Math.floor(raw);
  if (v < GENESIS_MINIMUM_WAGE_GOLD) return GENESIS_MINIMUM_WAGE_GOLD;
  if (v > MINIMUM_WAGE_DECREE_MAX) return GENESIS_MINIMUM_WAGE_GOLD;
  return v;
}

/**
 * Board repair V1 — one sanitizer for the wage-system state, shared
 * by hydrate and the offline restore: unknown modes fall back to
 * the pre-choice default 'daily'; a forged far-future lock is
 * clamped to at most one lock period from now; a pending switch
 * survives only as a valid mode with a bounded effective month;
 * every sub-field is rebuilt, nothing is trusted.
 */
export function sanitizeSalarySystemOnHydrate(
  raw: SalarySystemState | undefined | null,
  totalMonths: number
): SalarySystemState {
  const safeMonths = Math.max(0, Math.floor(totalMonths) || 0);
  const clean = (n: unknown, cap: number): number =>
    typeof n === 'number' && Number.isFinite(n)
      ? Math.min(cap, Math.max(0, Math.floor(n)))
      : 0;
  const mode: SalarySystemMode = raw && raw.mode === 'monthly' ? 'monthly' : 'daily';
  const pendingMode: SalarySystemMode | null =
    raw && (raw.pendingMode === 'daily' || raw.pendingMode === 'monthly')
      ? raw.pendingMode
      : null;
  return {
    mode,
    lockedUntilMonth: clean(raw?.lockedUntilMonth, safeMonths + SALARY_SWITCH_LOCK_MONTHS),
    pendingMode,
    pendingEffectiveMonth:
      pendingMode !== null
        ? clean(raw?.pendingEffectiveMonth, safeMonths + 1)
        : 0,
    choiceMade: Boolean(raw?.choiceMade),
    choicePending: Boolean(raw?.choicePending),
    unpaidSilver: clean(raw?.unpaidSilver, 99),
    monthDueSilver: clean(raw?.monthDueSilver, Number.MAX_SAFE_INTEGER),
    monthPaidSilver: clean(raw?.monthPaidSilver, Number.MAX_SAFE_INTEGER),
  };
}
