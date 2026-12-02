import {
  BASE_BUY_PRICES,
  FOOD_PER_PERSON_PER_DAY,
  FOOD_RESOURCES,
  getStorageHeadroom,
  GRAND_MARKET_SELL_BONUS,
  INFLATION_BASKET_WEIGHTS,
  PEOPLE_PER_WATER_PER_DAY,
  PRICE_BANDS,
  SCARCITY_CEILING_CAP,
  SCARCITY_CRITICAL_COVER_DAYS,
  SCARCITY_FULL_COVER_DAYS,
  SCARCITY_MID_CEILING,
  SELL_PRICE_RATIO,
  TRADE_OFFICE_BUY_DISCOUNT,
  TRADED_RESOURCES,
} from './constants';
import { hasThemeBuilt } from './people';
import { STRINGS } from './strings';
import type {
  BourseHistoryMap,
  Cube,
  PriceMap,
  PriceMoveSummary,
  TradedResourceKey,
  TradeVolumeMap,
  Warehouse,
} from './types';

/**
 * م1 mean-reversion rate (per daily rollover) — FROZEN at 0.10 by the
 * م8 calibration gate (2026-12-01, tests/audit/sim-mizan-battery.ts).
 * The staged cut to 0.05 was put to its proof run and FAILED: at 0.05
 * the basket's monthly volatility broke the ≤ 8-point band (GREEDY 9,
 * HONEST 10), KIND accumulated 8,481 silver of wage arrears, and a
 * basic good pinned at its band edge. Per the Mizan plan's staged
 * rule the reversion therefore STANDS at 0.10, justified by the
 * measured failure; the calibration hook was removed at the freeze.
 */
export const REVERSION_RATE = 0.1;

export function getEffectiveBuyPrice(baseBuyPrice: number, cubes?: Cube[]): number {
  const hasOffice = cubes ? hasThemeBuilt(cubes, 'trade_office') : false;
  if (!hasOffice) return baseBuyPrice;
  return Math.max(1, Math.round(baseBuyPrice * (1 - TRADE_OFFICE_BUY_DISCOUNT)));
}

export function getSellPrice(buyPrice: number, cubes?: Cube[]): number {
  const hasGrandMarket = cubes ? hasThemeBuilt(cubes, 'grand_market') : false;
  const baseSell = Math.floor(buyPrice * SELL_PRICE_RATIO);
  if (!hasGrandMarket) return Math.max(0, baseSell);
  return Math.max(1, Math.floor(buyPrice * SELL_PRICE_RATIO * (1 + GRAND_MARKET_SELL_BONUS)));
}

export function generateTickerForMove(move: PriceMoveSummary | null): string {
  if (!move || move.percentChange === 0) {
    return move
      ? STRINGS.bourse.tickerFlat(move.resource)
      : STRINGS.bourse.defaultTicker;
  }
  const absPct = Math.abs(Math.round(move.percentChange));
  if (move.percentChange > 0) {
    return STRINGS.bourse.tickerUp(move.resource, absPct);
  }
  return STRINGS.bourse.tickerDown(move.resource, absPct);
}

export function computeInflationIndex(prices: PriceMap): number {
  let weightedSum = 0;
  let totalWeight = 0;

  for (const [key, weight] of Object.entries(INFLATION_BASKET_WEIGHTS) as Array<
    [TradedResourceKey, number]
  >) {
    const base = BASE_BUY_PRICES[key];
    const current = prices[key] ?? base;
    if (base > 0 && weight > 0) {
      weightedSum += weight * (current / base);
      totalWeight += weight;
    }
  }

  if (totalWeight <= 0) return 100;
  return Math.round((100 * weightedSum) / totalWeight);
}

// ── «السوق يعضّ بالدفتر» 12-أ: the scarcity-elastised ceiling ─────────
// The ceiling is a pure function of ONE real state: Days of Cover =
// the kingdom's available stock of the good ÷ its expected daily
// consumption. Cover ≥ 2 days → the level band's own ceiling (the
// market is fed; nothing widens). Cover in [1, 2) → the ceiling climbs
// gradually toward SCARCITY_MID_CEILING (1.6). Cover in [0, 1) → it
// climbs toward the hard SCARCITY_CEILING_CAP (2.0) — never past it,
// whatever the cover. The floor NEVER moves: band.lo is the cost floor
// and stays exactly as law. Every gold piece of a scarcity price is
// still paid by a real buyer from a real balance — widening the
// ceiling mints nothing; it only stops forbidding a price the market
// is genuinely trying to pay.
export function scarcityCeilingMultiplier(
  coverDays: number,
  baseHi: number
): number {
  if (!Number.isFinite(coverDays) || coverDays >= SCARCITY_FULL_COVER_DAYS) {
    return baseHi;
  }
  const mid = Math.max(baseHi, SCARCITY_MID_CEILING);
  if (coverDays >= SCARCITY_CRITICAL_COVER_DAYS) {
    const t = SCARCITY_FULL_COVER_DAYS - coverDays; // 0 at cover 2 → 1 at cover 1
    return baseHi + (mid - baseHi) * t;
  }
  const t = SCARCITY_CRITICAL_COVER_DAYS - Math.max(0, coverDays); // 0 at cover 1 → 1 at cover 0
  return Math.min(SCARCITY_CEILING_CAP, mid + (SCARCITY_CEILING_CAP - mid) * t);
}

export interface BourseCoverInput {
  warehouse: Warehouse;
  population: number;
  /** Trailing recorded bourse sales per day (the bourse memory's sold ring). */
  soldHistory: BourseHistoryMap;
}

/**
 * Days of Cover per traded good, from real recorded quantities only:
 * subsistence demand mirrors the people rollover's own eating loop
 * (population × FOOD_PER_PERSON_PER_DAY spread evenly over the food
 * types actually in stock; water at population ÷ PEOPLE_PER_WATER_PER_DAY)
 * plus market demand = the trailing average of the good's recorded
 * daily bourse sales. A good with no measurable demand gets NO entry
 * (its cover is unbounded — the base band applies). Stock is the
 * warehouse stock: the same stock the bourse trades and the bourse
 * memory snapshots.
 */
export function computeBourseCoverDays(
  input: BourseCoverInput
): Partial<Record<TradedResourceKey, number>> {
  const { warehouse, soldHistory } = input;
  const population = Math.max(0, Math.floor(input.population));
  const stockedFoodCount = FOOD_RESOURCES.filter(
    (k) => (warehouse[k] ?? 0) > 0
  ).length;
  const foodDivisor = Math.max(1, stockedFoodCount);
  const out: Partial<Record<TradedResourceKey, number>> = {};
  for (const resource of TRADED_RESOURCES) {
    const stock = Math.max(0, Math.floor(warehouse[resource] ?? 0));
    let demand = 0;
    if (population > 0) {
      if ((FOOD_RESOURCES as readonly string[]).includes(resource)) {
        demand += (population * FOOD_PER_PERSON_PER_DAY) / foodDivisor;
      } else if (resource === 'water') {
        demand += population / PEOPLE_PER_WATER_PER_DAY;
      }
    }
    const sold = soldHistory[resource];
    if (sold && sold.length > 0) {
      demand += sold.reduce((a, b) => a + b, 0) / sold.length;
    }
    if (demand > 0) out[resource] = stock / demand;
  }
  return out;
}

/** One resource's rollover, with its full cause chain (element 3). */
export interface BourseMoveDetail {
  resource: TradedResourceKey;
  previousPrice: number;
  newPrice: number;
  percentChange: number;
  /** Days of cover the ceiling was computed from (null = no scarcity input). */
  coverDays: number | null;
  /** The ceiling multiplier actually applied (band hi, or scarcity-widened). */
  ceilingMultiplier: number;
  /** The three additive components of the raw move, in gold. */
  reversionComponent: number;
  pressureComponent: number;
  noiseComponent: number;
}

export interface BourseRolloverResult {
  prices: PriceMap;
  previousPrices: PriceMap;
  biggestMove: PriceMoveSummary | null;
  moves: BourseMoveDetail[];
  tickerMessage: string;
  inflationIndex: number;
}

export function rolloverBoursePrices(
  currentPrices: PriceMap,
  dailyBought: TradeVolumeMap,
  dailySold: TradeVolumeMap,
  level: 1 | 2,
  // Mega-audit Tier 6 (F4): the offline path threads its seeded rng
  // through here so identical saves roll identical prices; live play
  // keeps the Math.random default, bit-for-bit the old behaviour.
  rng: () => number = Math.random,
  // «السوق يعضّ» 12-أ: Days of Cover per good (computeBourseCoverDays).
  // Absent → the ceiling is the level band's hi exactly as before this
  // package existed (bit-for-bit the old behaviour for every caller
  // that does not measure cover).
  coverDays?: Partial<Record<TradedResourceKey, number>>
): BourseRolloverResult {
  const previousPrices: PriceMap = { ...BASE_BUY_PRICES, ...currentPrices };
  const nextPrices: PriceMap = { ...BASE_BUY_PRICES, ...currentPrices };

  const band = level === 1 ? PRICE_BANDS.level1 : PRICE_BANDS.level2;
  const noiseRange = level === 1 ? 0.035 : 0.07;

  let biggestMove: PriceMoveSummary | null = null;
  const moves: BourseMoveDetail[] = [];

  for (const resource of TRADED_RESOURCES) {
    const prev = previousPrices[resource];
    const base = BASE_BUY_PRICES[resource];

    const revert = (base - prev) * REVERSION_RATE;
    const netSold = (dailySold[resource] ?? 0) - (dailyBought[resource] ?? 0);
    const pressurePct = Math.max(-0.06, Math.min(0.06, -netSold * 0.004));
    const noisePct = (rng() * 2 - 1) * noiseRange;

    const raw = prev + revert + prev * (pressurePct + noisePct);
    const minPrice = Math.max(1, Math.floor(base * band.lo));
    const coverRaw = coverDays?.[resource];
    const cover =
      typeof coverRaw === 'number' && Number.isFinite(coverRaw)
        ? Math.max(0, coverRaw)
        : null;
    const ceilingMultiplier =
      cover !== null ? scarcityCeilingMultiplier(cover, band.hi) : band.hi;
    const maxPrice = Math.ceil(base * ceilingMultiplier);
    const clampedNext = Math.max(minPrice, Math.min(maxPrice, Math.round(raw)));

    nextPrices[resource] = clampedNext;

    const pctChange = prev > 0 ? ((clampedNext - prev) / prev) * 100 : 0;
    moves.push({
      resource,
      previousPrice: prev,
      newPrice: clampedNext,
      percentChange: pctChange,
      coverDays: cover,
      ceilingMultiplier,
      reversionComponent: revert,
      pressureComponent: prev * pressurePct,
      noiseComponent: prev * noisePct,
    });
    if (
      !biggestMove ||
      Math.abs(pctChange) > Math.abs(biggestMove.percentChange)
    ) {
      biggestMove = {
        resource,
        previousPrice: prev,
        newPrice: clampedNext,
        percentChange: pctChange,
      };
    }
  }

  return {
    prices: nextPrices,
    previousPrices,
    biggestMove,
    moves,
    tickerMessage: generateTickerForMove(biggestMove),
    inflationIndex: computeInflationIndex(nextPrices),
  };
}

// ── Mega-audit Tier 6 (F5): BOURSE MEMORY + §7.4 PRICE ADVICE ──────────
// The audit (§7.4/D.2): "price history is exactly 1 day deep; volume is
// tracked for exactly one day and displayed nowhere — no honest advice
// can be built on a 1-day horizon." The fix is the memory itself: a
// 7-day ring buffer of daily closes plus the warehouse snapshot taken
// at the same rollover, pushed by BOTH rollover paths (live reducer
// and offline simulation) so the memory is one truth everywhere.

export const BOURSE_HISTORY_DAYS = 7;

function appendCapped(
  list: readonly number[] | undefined,
  value: number
): number[] {
  const next = [...(list ?? []), value];
  return next.length > BOURSE_HISTORY_DAYS
    ? next.slice(next.length - BOURSE_HISTORY_DAYS)
    : next;
}

/**
 * Record one day's close: the post-rollover prices and the warehouse
 * stock at that moment, per traded resource. Pure — returns new maps.
 */
export function pushBourseDayHistory(
  priceHistory: BourseHistoryMap,
  stockHistory: BourseHistoryMap,
  prices: PriceMap,
  warehouse: Warehouse
): { priceHistory: BourseHistoryMap; stockHistory: BourseHistoryMap } {
  const nextPrices: BourseHistoryMap = { ...priceHistory };
  const nextStock: BourseHistoryMap = { ...stockHistory };
  for (const resource of TRADED_RESOURCES) {
    const price = prices[resource];
    if (typeof price === 'number' && Number.isFinite(price) && price > 0) {
      nextPrices[resource] = appendCapped(nextPrices[resource], Math.floor(price));
    }
    const stock = warehouse[resource];
    nextStock[resource] = appendCapped(
      nextStock[resource],
      typeof stock === 'number' && Number.isFinite(stock)
        ? Math.max(0, Math.floor(stock))
        : 0
    );
  }
  return { priceHistory: nextPrices, stockHistory: nextStock };
}

/**
 * Record one day's bourse SALES volume into the sold ring — the market
 * leg of the Days-of-Cover demand rate (12-أ). Same ring discipline as
 * the price/stock memory: 7 days, floored, non-negative. Pure.
 */
export function pushBourseSoldHistory(
  soldHistory: BourseHistoryMap,
  dailySold: TradeVolumeMap
): BourseHistoryMap {
  const next: BourseHistoryMap = { ...soldHistory };
  for (const resource of TRADED_RESOURCES) {
    const v = dailySold[resource];
    next[resource] = appendCapped(
      next[resource],
      typeof v === 'number' && Number.isFinite(v)
        ? Math.max(0, Math.floor(v))
        : 0
    );
  }
  return next;
}

/**
 * Hydrate whitelist for the bourse memory: only traded resources,
 * only finite numbers, floored, capped at the ring size (oldest
 * dropped). A forged history can invent neither a trend nor a crash —
 * and the advice rule below additionally requires a FULL 7-day buffer
 * before it speaks at all.
 */
export function sanitizeBourseHistoryOnHydrate(
  raw: unknown,
  minValue: number
): BourseHistoryMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: BourseHistoryMap = {};
  for (const resource of TRADED_RESOURCES) {
    const list = (raw as Record<string, unknown>)[resource];
    if (!Array.isArray(list)) continue;
    const cleaned: number[] = [];
    for (const v of list) {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      cleaned.push(Math.max(minValue, Math.floor(v)));
    }
    if (cleaned.length > 0) {
      out[resource] =
        cleaned.length > BOURSE_HISTORY_DAYS
          ? cleaned.slice(cleaned.length - BOURSE_HISTORY_DAYS)
          : cleaned;
    }
  }
  return out;
}

/**
 * Hydrate whitelist for the measured Days-of-Cover map: traded
 * resources only, finite numbers, clamped to [0, 999]. A forged cover
 * can at worst widen a ceiling the scarcity function itself caps at
 * the hard 2.0 — and the map is re-measured at the next rollover.
 */
export function sanitizeCoverDaysOnHydrate(
  raw: unknown
): Partial<Record<TradedResourceKey, number>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Partial<Record<TradedResourceKey, number>> = {};
  for (const resource of TRADED_RESOURCES) {
    const v = (raw as Record<string, unknown>)[resource];
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[resource] = Math.max(0, Math.min(999, v));
    }
  }
  return out;
}

export type BourseAdviceKind = 'buy' | 'sell' | 'urgent_sell' | 'hold';

export interface BourseAdvice {
  resource: TradedResourceKey;
  kind: BourseAdviceKind;
  /** Price / base — the engine's own mean-reversion anchor. */
  distanceFromBase: number;
  /** (today − 7 days ago) / 7 days ago, from the ring buffer. */
  change7d: number;
  /** Warehouse stock today minus the snapshot 7 days ago. */
  stockDelta: number;
  textAr: string;
}

/**
 * The §7.4 price-advice rule, exactly as the audit's accountant
 * grounded it in the shipped formula — the ONLY deterministic force
 * in the price engine is the 10%/day mean-reversion to base, so the
 * rule keys on distance-from-base over a full 7-day memory and says
 * "hold" (with its reason in the honesty note) whenever noise would
 * be larger than any signal. Requires a full buffer: with less than
 * 7 recorded days the bourse has no past to judge from, and every
 * resource honestly holds.
 */
export function computeBourseAdvice(
  prices: PriceMap,
  priceHistory: BourseHistoryMap,
  stockHistory: BourseHistoryMap,
  warehouse: Warehouse
): BourseAdvice[] {
  const out: BourseAdvice[] = [];
  for (const resource of TRADED_RESOURCES) {
    const base = BASE_BUY_PRICES[resource];
    const price = prices[resource] ?? base;
    const distance = base > 0 ? price / base : 1;
    const priceHist = priceHistory[resource] ?? [];
    const stockHist = stockHistory[resource] ?? [];
    const stockNow =
      typeof warehouse[resource] === 'number' && Number.isFinite(warehouse[resource])
        ? Math.max(0, Math.floor(warehouse[resource]))
        : 0;
    const fullMemory =
      priceHist.length >= BOURSE_HISTORY_DAYS &&
      stockHist.length >= BOURSE_HISTORY_DAYS;
    if (!fullMemory || base <= 0) {
      out.push({
        resource,
        kind: 'hold',
        distanceFromBase: distance,
        change7d: 0,
        stockDelta: 0,
        textAr: '',
      });
      continue;
    }
    const oldestPrice = priceHist[0];
    const change7d = oldestPrice > 0 ? (price - oldestPrice) / oldestPrice : 0;
    const stockDelta = stockNow - stockHist[0];
    const n = stockHist.length;
    const risingThree =
      stockHist[n - 3] < stockHist[n - 2] &&
      stockHist[n - 2] < stockHist[n - 1] &&
      stockHist[n - 1] <= stockNow &&
      stockNow > stockHist[n - 3];

    let kind: BourseAdviceKind = 'hold';
    let textAr = '';
    if (risingThree && change7d < 0) {
      kind = 'urgent_sell';
      textAr = STRINGS.bourse.adviceUrgentSell(resource);
    } else if (distance <= 0.9 && stockDelta >= 0) {
      kind = 'buy';
      textAr = STRINGS.bourse.adviceBuy(
        resource,
        Math.round((1 - distance) * 100)
      );
    } else if (distance >= 1.1 && change7d > 0.05 && stockDelta > 0) {
      kind = 'sell';
      textAr = STRINGS.bourse.adviceSell(
        resource,
        Math.round((distance - 1) * 100)
      );
    }
    out.push({
      resource,
      kind,
      distanceFromBase: distance,
      change7d,
      stockDelta,
      textAr,
    });
  }
  return out;
}

export interface TradeResult {
  gold: number;
  palaceGold: number;
  warehouse: Warehouse;
  dailyBought: TradeVolumeMap;
  dailySold: TradeVolumeMap;
  tradedQty: number;
  requestedQty: number;
  totalGoldMoved: number;
  palaceLimited: boolean;
}

export function executeTrade(
  cubes: Cube[],
  gold: number,
  warehouse: Warehouse,
  prices: PriceMap,
  dailyBought: TradeVolumeMap,
  dailySold: TradeVolumeMap,
  resource: TradedResourceKey,
  side: 'buy' | 'sell',
  quantity: number | 'max',
  maxQuantityCap?: number,
  palaceGold?: number
): TradeResult {
  const nextWarehouse: Warehouse = { ...warehouse };
  const nextBought: TradeVolumeMap = { ...dailyBought };
  const nextSold: TradeVolumeMap = { ...dailySold };
  const hasCap =
    typeof maxQuantityCap === 'number' && Number.isFinite(maxQuantityCap);
  const cap = hasCap ? Math.max(0, Math.floor(maxQuantityCap)) : Infinity;
  const hasPalaceFund =
    typeof palaceGold === 'number' && Number.isFinite(palaceGold);
  const safePalaceGold = hasPalaceFund
    ? Math.max(0, Math.floor(palaceGold))
    : Infinity;

  if (side === 'buy') {
    const unitPrice = getEffectiveBuyPrice(prices[resource], cubes);
    const maxAffordable = unitPrice > 0 ? Math.floor(gold / unitPrice) : 0;
    const rawQty =
      quantity === 'max'
        ? maxAffordable
        : Math.max(0, Math.min(Math.floor(quantity), maxAffordable));
    // Tier 4 (D3): a buy also stops at the storage room left for the
    // good — the king cannot purchase what his stores cannot hold.
    const actualQty = Math.min(
      rawQty,
      cap,
      getStorageHeadroom(cubes, warehouse, resource)
    );

    if (actualQty <= 0) {
      return {
        gold,
        palaceGold: hasPalaceFund ? safePalaceGold : 0,
        warehouse: nextWarehouse,
        dailyBought: nextBought,
        dailySold: nextSold,
        tradedQty: 0,
        requestedQty: 0,
        totalGoldMoved: 0,
        palaceLimited: false,
      };
    }

    const totalCost = actualQty * unitPrice;
    nextWarehouse[resource] = (nextWarehouse[resource] ?? 0) + actualQty;
    nextBought[resource] = (nextBought[resource] ?? 0) + actualQty;

    return {
      gold: Math.max(0, gold - totalCost),
      palaceGold: hasPalaceFund ? safePalaceGold + totalCost : totalCost,
      warehouse: nextWarehouse,
      dailyBought: nextBought,
      dailySold: nextSold,
      tradedQty: actualQty,
      requestedQty: actualQty,
      totalGoldMoved: totalCost,
      palaceLimited: false,
    };
  }

  // Sell — settled against Palace of the People fund (capped by floor(palaceGold / unitSellPrice))
  const unitSellPrice = getSellPrice(prices[resource], cubes);
  const inStock = Math.max(0, Math.floor(warehouse[resource] ?? 0));
  const rawQty =
    quantity === 'max'
      ? inStock
      : Math.max(0, Math.min(Math.floor(quantity), inStock));
  const requestedQty = Math.min(rawQty, cap);
  const maxFundQty =
    unitSellPrice > 0
      ? hasPalaceFund
        ? Math.floor(safePalaceGold / unitSellPrice)
        : Infinity
      : requestedQty;
  const filledQty = Math.min(requestedQty, maxFundQty);
  const palaceLimited = requestedQty > 0 && filledQty < requestedQty;

  if (filledQty <= 0) {
    return {
      gold,
      palaceGold: hasPalaceFund ? safePalaceGold : 0,
      warehouse: nextWarehouse,
      dailyBought: nextBought,
      dailySold: nextSold,
      tradedQty: 0,
      requestedQty,
      totalGoldMoved: 0,
      palaceLimited,
    };
  }

  const proceeds = filledQty * unitSellPrice;
  nextWarehouse[resource] = Math.max(0, (nextWarehouse[resource] ?? 0) - filledQty);
  nextSold[resource] = (nextSold[resource] ?? 0) + filledQty;

  return {
    gold: Math.max(0, gold + proceeds),
    palaceGold: hasPalaceFund ? Math.max(0, safePalaceGold - proceeds) : 0,
    warehouse: nextWarehouse,
    dailyBought: nextBought,
    dailySold: nextSold,
    tradedQty: filledQty,
    requestedQty,
    totalGoldMoved: proceeds,
    palaceLimited,
  };
}
