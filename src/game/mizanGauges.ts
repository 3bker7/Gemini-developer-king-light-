/**
 * Mizan م5+م6 — the «ميزان المملكة» gauges (Chain Step 3, element 8;
 * Mizan plan §4-2 + §2-5/2-6). Every number the panel shows has a
 * named derivation here — no displayed number without a function.
 *
 * READ-ONLY BY CONSTRUCTION: this module imports no transfer, no
 * reducer, no settlement — it cannot move a coin or change a price,
 * and the fs-scan fence in the suites pins that. The two descriptive
 * lines (silver circulation ratio, value dwell) carry NO verdict
 * colour and NO target: the ratio is a measured market outcome
 * (the owner's correction, 2026-11-30 14:12 — never a set law), and
 * م5 forbids any decision system from reading them; they are
 * computed in the monthly snapshot (mizanDetectors' input) from the
 * month's audited settlements, and only DISPLAY reads them.
 */
import { WAGE_BY_THEME } from './constants';
import { computeInflationIndex } from './economy';
import { flooredWage } from './payroll';
import { getTotalFood } from './people';
import { totalShelfStock, listFoodPointsOfSale } from './foodChannel';
import { makeSlotKey } from './production';
import type {
  GameState,
  MizanEntitySnapshot,
} from './types';

export interface MizanGauges {
  /** Gauge 1: the living basket index (100 = genesis anchors). */
  basketIndex: number;
  /** Gauge 1 trend: index points vs the oldest recorded history. */
  basketTrendPoints: number | null;
  /** Gauge 2: the median employed wage in real (index-adjusted) gold. */
  realWageGold: number | null;
  /** Gauge 2 companion: the nominal median wage it was derived from. */
  nominalMedianWage: number | null;
  /** Gauge 3: treasury cover in months of measured outflow. */
  treasuryCoverMonths: number | null;
  /** Gauge 4: days the kingdom's food (shelves + warehouse) covers
   * at last month's measured consumption rate. */
  basicsCoverageDays: number | null;
  /** Gauge 5: recorded vs available per seat (latest snapshot). */
  entities: MizanEntitySnapshot[];
  /** Descriptive (no verdict): silver's share of daily transaction
   * value, % — latest snapshot + its direction vs the previous one. */
  silverRatioPct: number | null;
  silverRatioTrend: 'up' | 'down' | 'flat' | null;
  /** Descriptive: average months a unit of value dwells with a
   * citizen before being spent (stock ÷ flow derivation). */
  valueDwellMonths: number | null;
  /** م3's line: last month's living-allowance share of the revenue
   * it was capped by, % (display; the cap itself lives in م3). */
  livingAllowanceSharePct: number | null;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The palace's reachable gold under its own valve rules (reserve
 * 500, monthly release cap 600) — the same rule the snapshot uses. */
export function palaceAvailableGold(palaceGold: number): number {
  return Math.min(Math.max(0, Math.floor(palaceGold) - 500), 600);
}

export function computeMizanGauges(state: GameState): MizanGauges {
  const basketIndex = Math.round(computeInflationIndex(state.prices));

  // Trend: rebuild the index from the OLDEST recorded price of each
  // resource in the bourse's 7-day memory; a resource without history
  // reads at its current price (it contributes no movement).
  let basketTrendPoints: number | null = null;
  const history = state.priceHistory ?? {};
  const hasHistory = Object.values(history).some((arr) => (arr?.length ?? 0) > 1);
  if (hasHistory) {
    const oldPrices = { ...state.prices };
    for (const [key, arr] of Object.entries(history)) {
      if (arr && arr.length > 1) {
        (oldPrices as Record<string, number>)[key] = arr[0];
      }
    }
    basketTrendPoints = basketIndex - Math.round(computeInflationIndex(oldPrices));
  }

  // Real wage: the median floored table wage of employed citizens.
  const cubeById = new Map(state.cubes.map((c) => [c.id, c]));
  const wages: number[] = [];
  for (const citizen of state.citizens) {
    if (typeof citizen.jobCubeId !== 'number') continue;
    const cube = cubeById.get(citizen.jobCubeId);
    if (!cube) continue;
    const theme = citizen.jobSlot === 1 ? cube.secondThemeId : cube.themeId;
    if (!theme) continue;
    const base = (WAGE_BY_THEME as Record<string, number>)[theme] ?? 0;
    if (base > 0) wages.push(flooredWage(base, state.minimumWageGold));
  }
  const nominalMedianWage = median(wages);
  const realWageGold =
    nominalMedianWage !== null && basketIndex > 0
      ? Math.round((nominalMedianWage / (basketIndex / 100)) * 10) / 10
      : null;

  // Treasury cover (§3-2): (treasury + palace-reachable) ÷ measured
  // monthly outflow (last payroll paid + last month's upkeep paid +
  // last month's allowance paid — the recorded outflows that exist).
  const outflow =
    Math.max(0, state.lastPayroll?.paid ?? 0) +
    Math.max(0, state.lastMonthStats?.upkeepPaid ?? 0) +
    Math.max(0, state.lastMonthStats?.livingAllowancePaid ?? 0);
  const treasuryCoverMonths =
    outflow > 0
      ? Math.round(((state.gold + palaceAvailableGold(state.palaceOfPeople.gold)) / outflow) * 10) / 10
      : null;

  // Basics coverage: (shelf food + warehouse food) ÷ daily measured
  // consumption (last month's shelf units sold ÷ 30). Shelf stock is
  // physical — it counts whether or not a seller is seated this
  // instant, so every standing point of sale is listed.
  const citizenIds = new Set(state.citizens.map((c) => c.id));
  const allSlots = new Set<string>();
  for (const cube of state.cubes) {
    if (cube.owner !== 'player') continue;
    allSlots.add(makeSlotKey(cube.id, 0));
    allSlots.add(makeSlotKey(cube.id, 1));
  }
  const posList = listFoodPointsOfSale(state.cubes, allSlots, citizenIds);
  let shelfFood = 0;
  for (const good of ['fish', 'crops', 'fruit', 'lamb', 'beef', 'bread'] as const) {
    shelfFood += totalShelfStock(state.chains, posList, good);
  }
  const monthlyFoodMoved = state.lastMonthStats?.shelfFoodUnitsSold ?? 0;
  const basicsCoverageDays =
    monthlyFoodMoved > 0
      ? Math.floor((shelfFood + getTotalFood(state.warehouse)) / (monthlyFoodMoved / 30))
      : null;

  // Entities + descriptive lines ride the measured snapshots.
  const snapshots = state.mizanSnapshots ?? [];
  const last = snapshots[snapshots.length - 1];
  const prev = snapshots[snapshots.length - 2];
  const silverRatioPct = last?.silverRatioPct ?? null;
  let silverRatioTrend: MizanGauges['silverRatioTrend'] = null;
  if (last?.silverRatioPct != null && prev?.silverRatioPct != null) {
    const diff = last.silverRatioPct - prev.silverRatioPct;
    silverRatioTrend = diff >= 1 ? 'up' : diff <= -1 ? 'down' : 'flat';
  }
  const revenue =
    (state.lastMonthStats?.foodRevenue ?? 0) +
    (state.lastMonthStats?.leisureRevenue ?? 0) +
    (state.lastMonthStats?.businessTax ?? 0);
  const livingAllowanceSharePct =
    revenue > 0
      ? Math.round(((state.lastMonthStats?.livingAllowancePaid ?? 0) / revenue) * 1000) / 10
      : null;

  return {
    basketIndex,
    basketTrendPoints,
    realWageGold,
    nominalMedianWage,
    treasuryCoverMonths,
    basicsCoverageDays,
    entities: last?.entities ?? [],
    silverRatioPct,
    silverRatioTrend,
    valueDwellMonths: last?.valueDwellMonths ?? null,
    livingAllowanceSharePct,
  };
}
