/**
 * B22 — the single price law (Chain Step 3, chain-plan element 1, M1-أ).
 *
 * Every price in the game is derived from live bourse prices through this
 * module; no system reads a raw anchor. The anchors (BASE_BUY_PRICES,
 * DISEASES[].feeGold, THEMES[].cost, the clothes anchor 20) are the
 * production cost of the thing, and the live price is the anchor moved by
 * the market inside its band — never a free number.
 *
 * The four violations this element closes (plan §0.2):
 *  1. clinic fees — fixed feeGold table -> derivedClinicFee
 *  2. theme build costs — fixed THEMES[].cost -> derivedBuildCost
 *  3. outfit price — fixed CLOTHING_PRICE 15 -> derivedClothingPrice
 *  4. food unit cost — stays the backbone (spending.ts); element 7 rebinds
 *     it to a real shelf. derivedPrice('food_unit') reads the same formula
 *     from live prices so no second definition drifts in.
 *
 * Invariants (tested in tests/pricing-test.ts):
 *  - At anchor state (createInitialPrices) every derived price returns its
 *    anchor value EXACTLY — no launch shock.
 *  - Clinic fees and build costs never leave the level-1 band [0.8, 1.25]
 *    around their anchor, whatever (even forged) prices arrive.
 *  - Zero stays zero: a free treatment (common cold) and a free build
 *    (palace) cost 0 at any prices.
 *  - A player cannot inflate a derived price by trading against himself:
 *    every index here is a band-clamped average of band-clamped bourse
 *    prices, and one day's bourse move is bounded by the rollover rule.
 */
import {
  BASE_BUY_PRICES,
  PRICE_BANDS,
  THEMES,
} from './constants';
import {
  computeBourseAdvice,
  computeInflationIndex,
  type BourseAdviceKind,
} from './economy';
import type {
  BourseHistoryMap,
  PriceMap,
  ThemeId,
  TradedResourceKey,
  Warehouse,
} from './types';

/** Level-1 band — the only band a derived price may move in (plan §1). */
export const PRICE_LAW_BAND = PRICE_BANDS.level1;

/** Clamp any multiplier into the level-1 band; non-finite input is the anchor (1). */
export function clampToPriceBand(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(PRICE_LAW_BAND.lo, Math.min(PRICE_LAW_BAND.hi, value));
}

/**
 * The kingdom's price index: the inflation basket's live price over its
 * anchor price, clamped to the level-1 band. 1 exactly at anchor state.
 * Missing or forged prices fall back to the anchors (index 1) — a broken
 * price feed never shocks fees or build costs.
 */
export function priceIndex(prices?: PriceMap): number {
  if (!prices) return 1;
  return clampToPriceBand(computeInflationIndex(prices) / 100);
}

/**
 * Chain Step 3, element 7 (Mizan م7): the FOOD basket index — the mean
 * live/anchor ratio over the food goods alone (100 = genesis anchors).
 * The class-inflation detector reads this against the asset basket:
 * food climbing while assets stay calm is the owner's silver-flood
 * scenario (§5-3) made visible. Unbanded (a measurement, not a price);
 * a missing price reads as its anchor, never as zero.
 */
const FOOD_BASKET_KEYS: readonly TradedResourceKey[] = [
  'fish',
  'crops',
  'wheat',
  'flour',
  'bread',
  'lamb',
  'beef',
  'fruit',
];

const ASSET_BASKET_KEYS: readonly TradedResourceKey[] = [
  'wood',
  'stone',
  'iron',
  'copper',
  'goldOre',
  'gem',
];

function basketIndex(keys: readonly TradedResourceKey[], prices?: PriceMap): number {
  if (!prices) return 100;
  let sum = 0;
  let n = 0;
  for (const key of keys) {
    const anchor = BASE_BUY_PRICES[key];
    const live = prices[key];
    if (!anchor || anchor <= 0) continue;
    sum += (typeof live === 'number' && live > 0 ? live : anchor) / anchor;
    n += 1;
  }
  return n > 0 ? Math.round((sum / n) * 100) : 100;
}

export function foodBasketIndex(prices?: PriceMap): number {
  return basketIndex(FOOD_BASKET_KEYS, prices);
}

export function assetBasketIndex(prices?: PriceMap): number {
  return basketIndex(ASSET_BASKET_KEYS, prices);
}

/**
 * (1) Clinic fee: the disease's anchor fee moved by the price index.
 * The anchor fee is the treatment's production cost (medicine + the
 * clinician's time); the index is the kingdom's general price level.
 * A free treatment stays free at any prices.
 */
export function derivedClinicFee(
  def: { feeGold: number },
  prices?: PriceMap
): number {
  const anchor = Math.max(0, Math.floor(def.feeGold));
  if (anchor === 0) return 0;
  return Math.max(0, Math.round(anchor * priceIndex(prices)));
}

/**
 * The material index for one theme: the amount-weighted mean of
 * (live price / anchor) over the theme's own build materials. A theme
 * that needs 2 wood and 1 stone moves twice as much with wood as with
 * stone — the price follows what the build actually consumes. Themes
 * with no materialCosts fall back to the basket price index, so every
 * build cost is still derived from live prices, never from a raw anchor.
 */
export function materialPriceIndex(
  themeId: ThemeId,
  prices?: PriceMap
): number {
  const materials = THEMES[themeId].materialCosts;
  if (materials) {
    let weightedSum = 0;
    let totalWeight = 0;
    for (const [res, amount] of Object.entries(materials) as Array<
      [TradedResourceKey, number]
    >) {
      const anchor = BASE_BUY_PRICES[res];
      const qty = Math.max(0, amount ?? 0);
      if (anchor > 0 && qty > 0) {
        const live = prices?.[res] ?? anchor;
        weightedSum += qty * (live / anchor);
        totalWeight += qty;
      }
    }
    if (totalWeight > 0) {
      return clampToPriceBand(weightedSum / totalWeight);
    }
  }
  return priceIndex(prices);
}

/**
 * (2) Build cost: the theme's anchor cost moved by its own material
 * index. At anchor state this returns THEMES[].cost exactly; a wood
 * shortage raises wooden buildings and leaves stone ones alone.
 * A free theme stays free at any prices.
 */
export function derivedBuildCost(
  themeId: ThemeId,
  prices?: PriceMap
): number {
  const anchor = Math.max(0, Math.floor(THEMES[themeId].cost));
  if (anchor === 0) return 0;
  return Math.max(0, Math.round(anchor * materialPriceIndex(themeId, prices)));
}

/**
 * (3) Outfit price: the live bourse price of clothes at purchase time
 * (anchor 20). The bourse already band-clamps the price; the defensive
 * clamp here uses the WIDE level-2 band so a forged price feed cannot
 * charge more than the market ever could, and never below 1. A poor
 * citizen defers the purchase — the reserve rule in spending.ts is
 * unchanged, only the price it compares against is now alive.
 */
export function derivedClothingPrice(prices?: PriceMap): number {
  const anchor = BASE_BUY_PRICES.clothes;
  const live = prices?.clothes ?? anchor;
  const lo = Math.max(1, Math.floor(anchor * PRICE_BANDS.level2.lo));
  const hi = Math.ceil(anchor * PRICE_BANDS.level2.hi);
  return Math.max(1, Math.min(hi, Math.round(live < lo ? lo : live)));
}

/**
 * Chain Step 3, chain-plan element 5 (leather → shoes): the shoes price
 * — the same law as the outfit price, on the shoes anchor (16): the
 * live bourse price of shoes, clamped to the wide level-2 band
 * [9, 26] (16 x [0.6, 1.6] — floor(9.6) = 9, ceil(25.6) = 26). The
 * citizen pays the price of the day he buys, never a frozen number.
 */
export function derivedShoesPrice(prices?: PriceMap): number {
  const anchor = BASE_BUY_PRICES.shoes;
  const live = prices?.shoes ?? anchor;
  const lo = Math.max(1, Math.floor(anchor * PRICE_BANDS.level2.lo));
  const hi = Math.ceil(anchor * PRICE_BANDS.level2.hi);
  return Math.max(1, Math.min(hi, Math.round(live < lo ? lo : live)));
}

/**
 * Chain Step 3, chain-plan element 6 (iron/tools): the REPAIR service
 * price law — the B22 amendment names it explicitly: a service's price
 * is derived, never fixed. Sharpening/repair fee for ONE kit tool =
 * round(live tool price × 0.1 × service stress index), where the
 * stress index = pending repair demand / available craftsmen, clamped
 * to the same band the price law uses everywhere [0.8, 1.25]: idle
 * craftsmen discount their service toward the floor, a queue of
 * waiting work raises it toward the cap, and no queue can push it past
 * the cap. No craftsmen at all -> null: the service does not exist
 * that month and no fee may be charged for it (toolService.ts records
 * the demand as unmet instead of inventing a price). The fee is in
 * whole gold like every price in the game. Individual citizens' tool
 * service (item 25) inherits this law unchanged.
 */
export function repairStressIndex(
  pendingRepairs: number,
  availableCraftsmen: number
): number | null {
  if (!Number.isFinite(availableCraftsmen) || availableCraftsmen <= 0) {
    return null;
  }
  const demand = Math.max(0, Math.floor(pendingRepairs));
  const raw = demand / availableCraftsmen;
  return Math.min(PRICE_LAW_BAND.hi, Math.max(PRICE_LAW_BAND.lo, raw));
}

export function derivedRepairFee(
  prices: PriceMap | undefined,
  pendingRepairs: number,
  availableCraftsmen: number
): number | null {
  const stress = repairStressIndex(pendingRepairs, availableCraftsmen);
  if (stress === null) return null;
  const anchor = BASE_BUY_PRICES.tools;
  const live = prices?.tools ?? anchor;
  // The live price enters the law band-clamped to its anchor, like
  // every derived price — a forged price feed cannot inflate the fee.
  const clampedLive = anchor * clampToPriceBand(live / anchor);
  return Math.max(1, Math.round(clampedLive * 0.1 * stress));
}

/**
 * The wholesale (bulk) price — Element 3's rule, defined here once so
 * the purchase-order engine (element 3) and the shelf channel (element 7)
 * never invent a second one: the live bourse price at the level-1 band
 * floor (0.8). The ~20% gap to the live retail price is the seller's
 * margin; it is a market fact, not a per-good invented markup.
 */
export function wholesalePrice(
  resource: TradedResourceKey,
  prices?: PriceMap
): number {
  const anchor = BASE_BUY_PRICES[resource];
  const live = prices?.[resource] ?? anchor;
  return Math.max(1, Math.round(live * PRICE_LAW_BAND.lo));
}

/**
 * (5) The §7.4 rule as the internal pricing law: any system that buys or
 * sells automatically reads this one signal — never its own hidden rule.
 * It is the same decision computeBourseAdvice publishes to the player
 * (urgent_sell folds into 'sell' here: the machine sells either way).
 * Without a full 7-day memory the signal is 'hold': no honest advice
 * exists yet, so no automatic trade fires on a guess.
 */
export interface BourseTradeSignal {
  action: 'buy' | 'sell' | 'hold';
  kind: BourseAdviceKind;
  distanceFromBase: number;
  change7d: number;
  stockDelta: number;
  textAr: string;
}

export function bourseTradeSignal(
  resource: TradedResourceKey,
  prices: PriceMap,
  priceHistory: BourseHistoryMap,
  stockHistory: BourseHistoryMap,
  warehouse: Warehouse
): BourseTradeSignal {
  const advice = computeBourseAdvice(prices, priceHistory, stockHistory, warehouse).find(
    (a) => a.resource === resource
  );
  if (!advice) {
    return {
      action: 'hold',
      kind: 'hold',
      distanceFromBase: 1,
      change7d: 0,
      stockDelta: 0,
      textAr: '',
    };
  }
  return {
    action: advice.kind === 'buy' ? 'buy' : advice.kind === 'hold' ? 'hold' : 'sell',
    kind: advice.kind,
    distanceFromBase: advice.distanceFromBase,
    change7d: advice.change7d,
    stockDelta: advice.stockDelta,
    textAr: advice.textAr,
  };
}

/**
 * The single dispatcher the plan names: every derived price in the game
 * answers through derivedPrice. The named functions above are the same
 * law with clearer call sites; both are tested to agree exactly.
 */
export type DerivedPriceRequest =
  | { kind: 'clinic'; def: { feeGold: number } }
  | { kind: 'build'; themeId: ThemeId }
  | { kind: 'clothing' }
  | { kind: 'shoes' }
  | { kind: 'wholesale'; resource: TradedResourceKey }
  | { kind: 'repair'; pendingRepairs: number; availableCraftsmen: number }
  | { kind: 'food_unit' };

export function derivedPrice(
  req: DerivedPriceRequest,
  prices?: PriceMap
): number {
  switch (req.kind) {
    case 'clinic':
      return derivedClinicFee(req.def, prices);
    case 'build':
      return derivedBuildCost(req.themeId, prices);
    case 'clothing':
      return derivedClothingPrice(prices);
    case 'shoes':
      return derivedShoesPrice(prices);
    case 'wholesale':
      return wholesalePrice(req.resource, prices);
    case 'repair': {
      // The dispatcher answers a NUMBER like every other kind; "no
      // craftsmen" is 0 here (no service exists to price), while the
      // named function keeps the honest null for its own callers.
      return derivedRepairFee(prices, req.pendingRepairs, req.availableCraftsmen) ?? 0;
    }
    case 'food_unit': {
      // Same formula as spending.ts computeFoodUnitCost, read from live
      // prices: the staple-basket cost of living, ~2 gold at index 100.
      const idx = Math.max(80, Math.min(160, Math.round(priceIndex(prices) * 100)));
      return Math.round((2 * idx) / 100);
    }
  }
}
