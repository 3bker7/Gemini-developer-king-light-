/**
 * Chain Step 3, chain-plan element 2 (B20 business-requests engine).
 *
 * A business request is BORN FROM A NAMED REAL SHORTAGE SIGNAL — never
 * from a generic rich/smart motive. This module is a PURE READ over
 * laborOffice (the CV waitlist) + chains (live building status) +
 * spending stats (unmetFood / leisureRevenue) + the warehouse.
 * It keeps no state of its own. The one piece of history it needs —
 * "stalled for a full month" — is the previous month's stall snapshot
 * carried in LastMonthStats.stalledChainSlots (written by the monthly
 * processor from this same module's snapshot helper): a slot stalled
 * at two consecutive month ends has stood still a full month.
 *
 * Priority of signals (plan): food > work > service > leisure.
 * A signal names a THEME; the matching citizen is chosen in
 * privateLand.ts (skill first, then wealth). B20 themes join the
 * requestable pool automatically the moment their CHAIN_RECIPES row
 * lands (elements 4–6) — the pool is computed from the recipes, not
 * hardcoded.
 */
import { BASE_BUY_PRICES, THEMES } from './constants';
import {
  CHAIN_RECIPES,
  getChainBuildingStatus,
  isChainTheme,
  slotTheme,
} from './chains';
import { makeSlotKey } from './production';
import { ageYears } from './citizens';
import { getActiveCVs, scoreCitizenForTheme } from './laborOffice';
import type {
  BusinessSignalKind,
  BusinessSignalSource,
  ChainState,
  Citizen,
  Cube,
  LastMonthStats,
  PriceMap,
  ResourceKey,
  SlotIndex,
  ThemeId,
  Warehouse,
} from './types';

/** Priority class of a business signal (plan: food > work > service > leisure). */
export const SIGNAL_PRIORITY: Record<BusinessSignalKind, number> = {
  food: 0,
  work: 1,
  service: 2,
  leisure: 3,
};

export interface BusinessSignal {
  kind: BusinessSignalKind;
  source: BusinessSignalSource;
  themeId: ThemeId;
  reasonAr: string;
  /** Cube id of the stalled building behind a stall signal, if any. */
  stalledCubeId?: number | null;
  /** Adults waiting without work behind a work signal, if any. */
  waitingAdults?: number;
}

/** Arabic names for the themes/resources this engine names in reasons. */
const THEME_AR: Partial<Record<ThemeId, string>> = {
  wheat_farm: 'مزرعة قمح',
  cotton_farm: 'مزرعة قطن',
  flax_farm: 'مزرعة كتان',
  mill: 'طاحونة',
  bakery: 'مخبز',
  weaver: 'نسّاج',
  clothing_factory: 'مصنع ملابس',
  clothing_shop: 'محل ملابس',
  // Chain-plan elements 5–6: the chain crafts name themselves in
  // Arabic in signal reasons (the fallback printed the raw theme id).
  tannery: 'دباغة',
  shoe_workshop: 'ورشة أحذية',
  blacksmith: 'ورشة حدّاد',
  carpenter: 'منجرة',
  cafe: 'مقهى',
  restaurant: 'مطعم',
  shop: 'محل',
  hotel: 'فندق',
  pasture: 'مرعى',
};

const RESOURCE_AR: Record<string, string> = {
  wheat: 'قمح',
  flour: 'دقيق',
  cotton: 'قطن',
  flax: 'كتان',
  cloth: 'قماش',
  clothes: 'ملابس',
  bread: 'خبز',
  crops: 'محاصيل',
};

/**
 * Themes a citizen may request land for: every chain producer theme
 * (their recipes are the kingdom's real businesses) plus the two
 * classic private trades. Computed live — flax_farm, tannery and
 * shoe_workshop enter the pool the moment elements 4–6 register them.
 */
export function getRequestableBusinessThemes(): ThemeId[] {
  const pool = new Set<ThemeId>(Object.keys(CHAIN_RECIPES) as ThemeId[]);
  pool.add('shop');
  pool.add('hotel');
  return [...pool].filter((t) => t in THEMES);
}

function themeAr(themeId: ThemeId): string {
  return THEME_AR[themeId] ?? themeId;
}

function hasThemeBuilding(cubes: readonly Cube[], themeId: ThemeId): boolean {
  for (const cube of cubes) {
    if (slotTheme(cube, 0) === themeId || slotTheme(cube, 1) === themeId) {
      return true;
    }
  }
  return false;
}

/**
 * Which upstream theme would unblock a stalled building, from the
 * SHORTAGE ITSELF (not a guess): read the building's own store and
 * the warehouse to see which input is actually missing, or which
 * downstream theme would drain a full store.
 * Returns null when the stall has no business answer — water
 * (the sea/wells are the king's domain, not a citizen's shop),
 * no_workers (a new building competes for the same scarce hands),
 * or a missing input whose producer is not a requestable theme
 * (restaurant meat: the pasture recipe is not a chain recipe yet).
 */
function stallThemeFor(
  themeId: ThemeId,
  state: 'no_input' | 'storage_full',
  store: { wheat: number; flour: number; cotton: number; cloth: number; leather: number },
  warehouse: Warehouse,
  prices?: PriceMap
): ThemeId | null {
  const w = (k: ResourceKey): number =>
    Math.max(0, Math.floor(warehouse[k] ?? 0));
  if (state === 'no_input') {
    switch (themeId) {
      case 'mill':
        return store.wheat < 2 ? 'wheat_farm' : null;
      case 'bakery':
        return store.flour < 1 ? 'mill' : null;
      case 'weaver':
        // Chain-plan element 4 (flax): the weaver is starved only when
        // BOTH fibers are short (the status function guarantees it) —
        // and the farm it needs is the CHEAPER fiber's farm by live
        // bourse price that day (ties fall to flax, the cheaper
        // anchor). Missing prices fall back to the anchors (flax 7 <
        // cotton 8), so direct callers keep a deterministic answer.
        return (prices?.flax ?? BASE_BUY_PRICES.flax) <=
          (prices?.cotton ?? BASE_BUY_PRICES.cotton)
          ? 'flax_farm'
          : 'cotton_farm';
      case 'clothing_factory':
        return store.cloth < 2 ? 'weaver' : null;
      // Chain Step 3, chain-plan element 5 (leather → shoes): a
      // shoe workshop starved of leather needs the tannery that makes
      // it. A TANNERY starved of hide has no business answer — the
      // hide comes from the pasture, and the pasture is not a
      // requestable theme (same rule as the restaurant's meat).
      case 'shoe_workshop':
        return store.leather < 2 ? 'tannery' : null;
      case 'cafe':
        return w('crops') < 1 ? 'wheat_farm' : null;
      case 'restaurant':
        // Bread is the only restaurant input a citizen's business can
        // supply; meat comes from the pasture (not requestable yet)
        // and water from the sea/wells.
        return w('bread') < 1 ? 'bakery' : null;
      default:
        return null;
    }
  }
  // storage_full: the store is full, so a DOWNSTREAM consumer is missing.
  switch (themeId) {
    case 'wheat_farm':
      return 'mill';
    case 'cotton_farm':
      return 'weaver';
    case 'flax_farm':
      // Chain-plan element 4: a full flax field needs the same weaver
      // a full cotton field needs.
      return 'weaver';
    case 'mill':
      return 'bakery';
    case 'bakery':
      return 'restaurant';
    case 'weaver':
      return 'clothing_factory';
    case 'clothing_factory':
      // Clothes pile up in the factory store: the kingdom needs the
      // retail outlet that drains them.
      return 'clothing_shop';
    // Chain Step 3, chain-plan element 5 (leather → shoes): a full
    // tannery needs the shoe workshop that drains its leather; a full
    // shoe workshop needs the clothing shop that sells its shoes.
    case 'tannery':
      return 'shoe_workshop';
    case 'shoe_workshop':
      return 'clothing_shop';
    default:
      return null;
  }
}

/** Food-chain themes: a stall there is a FOOD signal, not a service one. */
const FOOD_CHAIN_THEMES: ReadonlySet<ThemeId> = new Set([
  'wheat_farm',
  'mill',
  'bakery',
  'cafe',
  'restaurant',
]);

/**
 * Month-end snapshot of stalled chain slots, for LastMonthStats.
 * A slot counts when its live status is no_input or storage_full —
 * no_workers and degraded are labour/upkeep failures, not missing
 * businesses, and carry no business signal.
 */
export function snapshotStalledChainSlots(
  cubes: readonly Cube[],
  chains: ChainState,
  warehouse: Warehouse,
  staffedSlots: ReadonlySet<string>
): string[] {
  const out: string[] = [];
  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    for (const slot of [0, 1] as SlotIndex[]) {
      const themeId = slotTheme(cube, slot);
      if (!isChainTheme(themeId)) continue;
      const status = getChainBuildingStatus(
        cubes as Cube[],
        chains,
        warehouse,
        cube.id,
        slot,
        staffedSlots as Set<string>
      );
      if (!status) continue;
      if (status.state === 'no_input' || status.state === 'storage_full') {
        out.push(makeSlotKey(cube.id, slot));
      }
    }
  }
  return out;
}

export function computeBusinessSignals(input: {
  cubes: Cube[];
  chains: ChainState;
  warehouse: Warehouse;
  citizens: Citizen[];
  totalMonths: number;
  lastMonthStats: LastMonthStats;
  staffedSlots: ReadonlySet<string>;
  /** Chain-plan element 4 (flax): live bourse prices — the weaver's
   * stall names the cheaper fiber's farm. Optional: absent prices fall
   * back to the anchors (flax 7 < cotton 8). */
  prices?: PriceMap;
}): BusinessSignal[] {
  const byTheme = new Map<ThemeId, BusinessSignal>();
  const put = (s: BusinessSignal): void => {
    if (!byTheme.has(s.themeId)) byTheme.set(s.themeId, s);
  };
  const currentMonth = Math.max(0, Math.trunc(input.totalMonths));
  const prevStalled = new Set<string>(
    Array.isArray(input.lastMonthStats.stalledChainSlots)
      ? input.lastMonthStats.stalledChainSlots.filter(
          (k) => typeof k === 'string' && /^\d+:[01]$/.test(k)
        )
      : []
  );
  const w = (k: ResourceKey): number =>
    Math.max(0, Math.floor(input.warehouse[k] ?? 0));

  // ── 1. Unmet demand (food): households that found no food last month.
  const unmetFood = Math.max(0, Math.floor(input.lastMonthStats.unmetFood ?? 0));
  if (unmetFood > 0) {
    let theme: ThemeId;
    if (w('bread') === 0 && w('flour') > 0) theme = 'bakery';
    else if (w('flour') === 0 && w('wheat') > 0) theme = 'mill';
    else if (w('wheat') === 0) theme = 'wheat_farm';
    else theme = 'restaurant';
    put({
      kind: 'food',
      source: 'unmet_demand',
      themeId: theme,
      reasonAr: `${unmetFood} فردًا من الأسر لم يجدوا طعامًا الشهر الماضي — المملكة تحتاج ${themeAr(theme)}`,
    });
  }

  // ── 2. Stalled chain (a full month): the missing link, named.
  for (const cube of input.cubes) {
    if (cube.owner !== 'player') continue;
    for (const slot of [0, 1] as SlotIndex[]) {
      const themeId = slotTheme(cube, slot);
      if (!isChainTheme(themeId)) continue;
      const key = makeSlotKey(cube.id, slot);
      if (!prevStalled.has(key)) continue;
      const status = getChainBuildingStatus(
        input.cubes,
        input.chains,
        input.warehouse,
        cube.id,
        slot,
        input.staffedSlots as Set<string>
      );
      if (!status) continue;
      if (status.state !== 'no_input' && status.state !== 'storage_full') {
        continue;
      }
      const needed = stallThemeFor(themeId, status.state, status.store, input.warehouse, input.prices);
      if (!needed) continue;
      put({
        kind: FOOD_CHAIN_THEMES.has(themeId) ? 'food' : 'service',
        source: 'stall',
        themeId: needed,
        reasonAr: `${themeAr(themeId)} واقف منذ شهر${status.blockerAr ? `: ${status.blockerAr}` : ''} — المملكة تحتاج ${themeAr(needed)}`,
        stalledCubeId: cube.id,
      });
    }
  }

  // ── 3. Unemployment: the CV waitlist — adults without a job seat
  // for 2+ months. The theme is the longest-waiting adult's best
  // skill theme (the engine then matches the best citizen for it).
  const waiting = getActiveCVs(input.citizens, currentMonth)
    .map((cv) => ({
      cv,
      citizen: input.citizens.find((c) => c.id === cv.citizenId) ?? null,
    }))
    .filter(
      (e) =>
        e.citizen !== null &&
        e.cv.waitingMonths >= 2 &&
        ageYears(e.citizen, currentMonth) >= 18
    );
  if (waiting.length > 0) {
    const longest = waiting[0];
    const pool = getRequestableBusinessThemes();
    let bestTheme: ThemeId = pool[0] ?? 'shop';
    let bestScore = -1;
    for (const theme of pool) {
      const score = scoreCitizenForTheme(longest.citizen!, theme, currentMonth);
      if (score > bestScore || (score === bestScore && theme < bestTheme)) {
        bestScore = score;
        bestTheme = theme;
      }
    }
    put({
      kind: 'work',
      source: 'unemployment',
      themeId: bestTheme,
      reasonAr: `${waiting.length} بالغًا بلا عمل منذ شهرين فأكثر — أقدمهم ينتظر منذ ${longest.cv.waitingMonths} أشهر — والمملكة تحتاج من يبني ${themeAr(bestTheme)}`,
      waitingAdults: waiting.length,
    });
  }

  // ── 4. Missing link: a stocked input with no building that consumes it.
  const LINK_INPUTS: Array<{ theme: ThemeId; input: ResourceKey }> = [
    { theme: 'mill', input: 'wheat' },
    { theme: 'bakery', input: 'flour' },
    { theme: 'weaver', input: 'cotton' },
    // Chain-plan element 4 (flax): stocked flax with no weaver is the
    // same missing link as stocked cotton — the weaver is the consumer
    // of both fibers (the two entries dedupe to one weaver signal).
    { theme: 'weaver', input: 'flax' },
    { theme: 'clothing_factory', input: 'cloth' },
    // Chain Step 3, chain-plan element 5 (leather → shoes): stocked
    // hide with no tannery, stocked leather with no shoe workshop —
    // the hide is read from the WAREHOUSE (it lands there beside the
    // meat); the leather reaches the warehouse by the tannery's
    // overflow leg when no workshop drains it.
    { theme: 'tannery', input: 'hide' },
    { theme: 'shoe_workshop', input: 'leather' },
  ];
  for (const { theme, input: res } of LINK_INPUTS) {
    if (hasThemeBuilding(input.cubes, theme)) continue;
    const stocked = w(res);
    if (stocked <= 0) continue;
    put({
      kind: 'service',
      source: 'missing_link',
      themeId: theme,
      reasonAr: `يوجد ${stocked} ${RESOURCE_AR[res] ?? res} في المخزن ولا توجد ${themeAr(theme)} تستهلكه`,
    });
  }

  // ── 5. Missing service: clothes pile up (or a factory runs) with no
  // clothing shop to sell them. Chain-plan element 5: shoes pile up
  // (or a shoe workshop runs) the same way — the shop's second shelf.
  if (!hasThemeBuilding(input.cubes, 'clothing_shop')) {
    const clothes = w('clothes');
    const shoes = w('shoes');
    const factoryRuns = hasThemeBuilding(input.cubes, 'clothing_factory');
    const workshopRuns = hasThemeBuilding(input.cubes, 'shoe_workshop');
    if (clothes > 0 || shoes > 0 || factoryRuns || workshopRuns) {
      put({
        kind: 'service',
        source: 'missing_service',
        themeId: 'clothing_shop',
        reasonAr:
          clothes > 0 && shoes > 0
            ? `يوجد ${clothes} ملابس و${shoes} أحذية في المخزن ولا يوجد محل ملابس يبيعها`
            : clothes > 0
              ? `يوجد ${clothes} ملابس في المخزن ولا يوجد محل ملابس يبيعها`
              : shoes > 0
                ? `يوجد ${shoes} أحذية في المخزن ولا يوجد محل ملابس يبيعها`
                : factoryRuns
                  ? 'مصنع الملابس يعمل ولا يوجد محل ملابس يبيع إنتاجه'
                  : 'ورشة الأحذية تعمل ولا يوجد محل ملابس يبيع إنتاجها',
      });
    }
  }

  // ── 6. Leisure: proven leisure spending with no leisure venue at all.
  const leisureRevenue = Math.max(
    0,
    Math.floor(input.lastMonthStats.leisureRevenue ?? 0)
  );
  if (
    leisureRevenue > 0 &&
    !hasThemeBuilding(input.cubes, 'cafe') &&
    !hasThemeBuilding(input.cubes, 'hotel')
  ) {
    put({
      kind: 'leisure',
      source: 'missing_service',
      themeId: 'cafe',
      reasonAr: `المواطنون أنفقوا ${leisureRevenue} ذهبًا على الترفيه الشهر الماضي ولا يوجد مقهى أو فندق في المملكة`,
    });
  }

  return [...byTheme.values()].sort((a, b) => {
    const p = SIGNAL_PRIORITY[a.kind] - SIGNAL_PRIORITY[b.kind];
    if (p !== 0) return p;
    return a.themeId < b.themeId ? -1 : a.themeId > b.themeId ? 1 : 0;
  });
}
