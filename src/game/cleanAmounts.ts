// Mega-audit Tier 3 (EXPLOITS E2/E4/E8): the shared cleaning pass for
// every value that crosses a trust boundary (a loaded save, the offline
// restore, a cloud-sync payload). One rule everywhere: a value is a
// finite number or it is worthless — strings are NEVER coerced (the old
// `Math.max(0, saved.gold)` silently turned "5000" into gold and let
// NaN/Infinity through), amounts are floored to integers, and every
// account is capped at a plausibility ceiling no honest game can reach
// (constants.ts). Cleaning only ever clamps or zeroes forged value; it
// never mints and never burns honest value below the caps.
import {
  BASE_BUY_PRICES,
  createEmptyTradeVolumes,
  createEmptyWarehouse,
  HOUSE_CAPACITY,
  LEVEL_1_POPULATION_FLOOR,
  MAX_GOLD,
  MAX_PLAUSIBLE_TOTAL_MONTHS,
  MAX_WAREHOUSE_STOCK,
  MONTH_DAYS,
  POPULATION_CHANGE_STEP,
  PRICE_BANDS,
  SCARCITY_CEILING_CAP,
  STARTING_POPULATION,
  TOTAL_CUBES,
  TRADED_RESOURCES,
} from './constants';
import type {
  Cube,
  PriceMap,
  TradeVolumeMap,
  TradedResourceKey,
  Warehouse,
} from './types';

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Gold account value: finite -> floor -> [0, MAX_GOLD]; anything else -> fallback. */
export function cleanAmount(v: unknown, fallback = 0): number {
  if (!isFiniteNumber(v)) return fallback;
  return Math.max(0, Math.min(MAX_GOLD, Math.floor(v)));
}

/** Signed display/record amount (ledger entries): finite -> trunc -> [-MAX_GOLD, MAX_GOLD]. */
export function cleanSignedAmount(v: unknown, fallback = 0): number {
  if (!isFiniteNumber(v)) return fallback;
  return Math.max(-MAX_GOLD, Math.min(MAX_GOLD, Math.trunc(v)));
}

/** Stock quantity: finite -> floor -> [0, MAX_WAREHOUSE_STOCK]; anything else -> 0. */
export function cleanStock(v: unknown): number {
  if (!isFiniteNumber(v)) return 0;
  return Math.max(0, Math.min(MAX_WAREHOUSE_STOCK, Math.floor(v)));
}

/** Small counter: finite -> trunc -> [0, max]; anything else -> fallback. */
export function cleanCounter(v: unknown, max: number, fallback = 0): number {
  if (!isFiniteNumber(v)) return fallback;
  return Math.max(0, Math.min(max, Math.trunc(v)));
}

/**
 * RED-05: the warehouse used to pass hydrate verbatim — negative,
 * Infinity, 1e12 and even string quantities survived into needs,
 * production and trade. Every known resource key is cleaned; unknown
 * keys are dropped; missing keys start empty.
 */
export function sanitizeWarehouseOnHydrate(raw: unknown): Warehouse {
  const out = createEmptyWarehouse();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(out) as Array<keyof Warehouse>) {
    out[key] = cleanStock(obj[key as string]);
  }
  // Chain Step 3, chain-plan element 0 (meat split migration): a legacy
  // save's unnamed meat stock becomes LAMB 1:1 — every existing pasture
  // was a sheep pasture, so no unit changes kind, none is created and
  // none is lost. The legacy key itself is dropped (unknown keys never
  // survive this pass).
  const legacyMeat = cleanStock(obj['meat']);
  if (legacyMeat > 0) out.lamb = Math.min(MAX_WAREHOUSE_STOCK, out.lamb + legacyMeat);
  return out;
}

/** Daily trade volumes get the warehouse treatment (same forgery class). */
export function sanitizeTradeVolumesOnHydrate(raw: unknown): TradeVolumeMap {
  const out = createEmptyTradeVolumes();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(out) as Array<keyof TradeVolumeMap>) {
    out[key] = cleanStock(obj[key as string]);
  }
  return out;
}

/** Market escrow (Tier 3 E5): stock reserved by world-market listings. */
export function sanitizeReservedOnHydrate(
  raw: unknown
): Partial<Record<TradedResourceKey, number>> {
  const out: Partial<Record<TradedResourceKey, number>> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const obj = raw as Record<string, unknown>;
  for (const res of TRADED_RESOURCES) {
    const qty = cleanStock(obj[res]);
    if (qty > 0) out[res] = qty;
  }
  return out;
}

/**
 * RED-10: prices pass through their own PRICE_BANDS interval — the same
 * bands the daily rollover enforces and the Firestore bourse rules
 * enforce server-side. A forged price (1, 1e9, -5) lands on the nearest
 * honest edge; a missing/non-finite price falls back to the base price.
 */
export function sanitizePricesOnHydrate(raw: unknown, level: 1 | 2): PriceMap {
  const out: PriceMap = { ...BASE_BUY_PRICES };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const obj = raw as Record<string, unknown>;
  const band = level === 2 ? PRICE_BANDS.level2 : PRICE_BANDS.level1;
  for (const res of TRADED_RESOURCES) {
    const base = BASE_BUY_PRICES[res];
    const v = obj[res];
    if (!isFiniteNumber(v)) continue;
    const min = Math.max(1, Math.floor(base * band.lo));
    // «السوق يعضّ» 12-أ: a price the scarcity band legally reached (up
    // to the hard 2.0 cap) must survive a save/load — clamping it back
    // to the level band would silently repeal the band every load.
    // Above the cap is forged and still clamps. The floor is unchanged.
    const max = Math.ceil(base * Math.max(band.hi, SCARCITY_CEILING_CAP));
    out[res] = Math.max(min, Math.min(max, Math.round(v)));
  }
  return out;
}

export const MAX_PLAUSIBLE_DAY = (MAX_PLAUSIBLE_TOTAL_MONTHS + 1) * MONTH_DAYS;

/**
 * RED-09: the save's own clock counters are cross-checked against each
 * other and a hard plausibility ceiling. totalMonths is derived from
 * day when it claims less, and neither counter may exceed 1,000 game
 * years — a forged day = 30,000,001 can no longer mint 1,000,001 months
 * of ages, cooldowns and loan history. (The integrity stamp is the
 * primary defense; this bounds legacy unstamped saves.)
 */
export function cleanDayAndMonths(
  dayRaw: unknown,
  totalMonthsRaw: unknown
): { day: number; totalMonths: number } {
  const day = isFiniteNumber(dayRaw)
    ? Math.max(1, Math.min(MAX_PLAUSIBLE_DAY, Math.floor(dayRaw)))
    : 1;
  const derivedMonths = Math.floor((day - 1) / MONTH_DAYS);
  const givenMonths = isFiniteNumber(totalMonthsRaw)
    ? Math.max(0, Math.trunc(totalMonthsRaw))
    : 0;
  const totalMonths = Math.min(
    MAX_PLAUSIBLE_TOTAL_MONTHS,
    Math.max(givenMonths, derivedMonths)
  );
  return { day: Math.min(day, (totalMonths + 1) * MONTH_DAYS), totalMonths };
}

/**
 * RED-07: population is finite-checked and capped by the game's own
 * real ceiling. Organic growth is housing-gated (people.ts grows only
 * while population < house capacity, in steps of POPULATION_CHANGE_STEP),
 * and a save can never honestly claim more citizens than it lists — so
 * the cap is max(housing capacity + one growth step, citizens actually
 * listed, the level-1 floor). A forged population = Infinity used to
 * hang hydrate forever in the reconcile growth loop; 100,000 used to
 * invent 100,000 citizens quadratically. Non-finite input falls back
 * to the listed count (or the founding size when nothing is listed).
 */
export function capPopulationForHydrate(
  populationRaw: unknown,
  cubes: Cube[],
  listedCount: number
): number {
  let houseUnits = 0;
  if (Array.isArray(cubes)) {
    for (const c of cubes) {
      if (!c || c.owner !== 'player') continue;
      if (c.themeId === 'house') houseUnits += 1;
      if (c.secondThemeId === 'house') houseUnits += 1;
    }
  }
  const housingCap = houseUnits * HOUSE_CAPACITY;
  // Listed citizens raise the cap only within a generous transient
  // slack (arrival-camp and homeless citizens honestly number in the
  // dozens): a save LISTING 100,000 records must not raise the ceiling
  // to 100,000 — the records themselves are bounded again inside the
  // citizens sanitizer (MAX_HYDRATE_CITIZEN_RECORDS).
  const cap = Math.max(
    housingCap + POPULATION_CHANGE_STEP,
    Math.min(Math.max(0, Math.floor(listedCount) || 0), housingCap + 1024),
    LEVEL_1_POPULATION_FLOOR
  );
  if (!isFiniteNumber(populationRaw)) {
    return Math.min(listedCount > 0 ? listedCount : STARTING_POPULATION, cap);
  }
  return Math.max(0, Math.min(cap, Math.floor(populationRaw)));
}

/** villagesJoined is a pure counter: bounded by the board itself (RED-14). */
export function cleanVillagesJoined(v: unknown): number {
  return cleanCounter(v, TOTAL_CUBES, 0);
}
