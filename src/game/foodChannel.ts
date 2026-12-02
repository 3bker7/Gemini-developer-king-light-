/**
 * B23 food channel (Chain Step 3, chain-plan element 7): the kingdom's
 * food reaches mouths ONLY through points of sale with real shelf
 * stock — a bakery's bread store, a shop's / grand market's shelf.
 * The central warehouse is wholesale-only: it feeds shelves through
 * the chain engine's paid restock legs, never a household directly.
 *
 * This module owns the two honest questions of the channel:
 *  1. Where can food be bought right now? (staffed, standing points
 *     of sale and what physically sits on their shelves)
 *  2. When a household could not eat, WHY — as a composite cause
 *     chain walked backwards from the shelf to the root link
 *     (plan §7-6): shelf ← transport ← warehouse ← producer ← its
 *     own input. No bare «الأكل خلص» exists anywhere in the system:
 *     every unmet unit carries its broken link, and the 100%-causality
 *     gate in the suites proves a cause exists for every shortage the
 *     month reports.
 */
import { getChainBuildingStatus } from './chains';
import { makeSlotKey } from './production';
import type {
  BuildingStore,
  ChainState,
  Cube,
  SlotIndex,
  ThemeId,
  Warehouse,
} from './types';

/** The raw foods a shop shelf stocks (bread sells at the bakery). */
export const SHELF_FOOD_KEYS = ['fish', 'crops', 'fruit', 'lamb', 'beef'] as const;
export type ShelfFoodKey = (typeof SHELF_FOOD_KEYS)[number];
export type RetailFoodKey = ShelfFoodKey | 'bread';

export const RETAIL_FOOD_AR: Record<RetailFoodKey, string> = {
  fish: 'سمك',
  crops: 'خضروات',
  fruit: 'فاكهة',
  lamb: 'لحم ضأن',
  beef: 'لحم بقر',
  bread: 'خبز',
};

export interface FoodPointOfSale {
  cubeId: number;
  slot: SlotIndex;
  themeId: ThemeId;
  /** Owning citizen for a private shop/bakery, else null (crown). */
  ownerId: number | null;
  storeKey: string;
}

/**
 * Every staffed, standing point of sale. A degraded building sells
 * nothing (the audit's rule), an unstaffed one has no seller, and a
 * slot with no store record simply has an empty shelf.
 */
export function listFoodPointsOfSale(
  cubes: readonly Cube[],
  staffedSlots: ReadonlySet<string>,
  citizenIds: ReadonlySet<number>
): FoodPointOfSale[] {
  const out: FoodPointOfSale[] = [];
  for (const cube of cubes) {
    if (cube.owner !== 'player' || cube.degraded) continue;
    const slots: Array<{ slot: SlotIndex; themeId: ThemeId | null }> = [
      { slot: 0, themeId: cube.themeId },
      { slot: 1, themeId: cube.secondThemeId },
    ];
    for (const s of slots) {
      if (s.themeId !== 'shop' && s.themeId !== 'grand_market' && s.themeId !== 'bakery') {
        continue;
      }
      if (!staffedSlots.has(makeSlotKey(cube.id, s.slot))) continue;
      const ownerId =
        typeof cube.privateOwnerId === 'number' && citizenIds.has(cube.privateOwnerId)
          ? cube.privateOwnerId
          : null;
      out.push({
        cubeId: cube.id,
        slot: s.slot,
        themeId: s.themeId,
        ownerId,
        storeKey: makeSlotKey(cube.id, s.slot),
      });
    }
  }
  return out;
}

/** What a point of sale sells: the bakery sells its bread; shops sell
 * the five raw foods. Nothing else is food retail. */
export function posGoods(pos: FoodPointOfSale): readonly RetailFoodKey[] {
  return pos.themeId === 'bakery' ? ['bread'] : SHELF_FOOD_KEYS;
}

export function shelfStockOf(
  chains: ChainState | undefined,
  pos: FoodPointOfSale,
  good: RetailFoodKey
): number {
  if (!chains) return 0;
  const store: BuildingStore | undefined = chains.stores[pos.storeKey];
  return store ? Math.max(0, store[good] ?? 0) : 0;
}

export function totalShelfStock(
  chains: ChainState | undefined,
  posList: readonly FoodPointOfSale[],
  good: RetailFoodKey
): number {
  let sum = 0;
  for (const pos of posList) {
    if (posGoods(pos).includes(good)) sum += shelfStockOf(chains, pos, good);
  }
  return sum;
}

export interface FoodShopStatus {
  /** Units physically on this shelf, per good. */
  shelf: Record<ShelfFoodKey, number>;
  /** Units on restock legs heading to this shelf, per good. */
  inbound: Record<ShelfFoodKey, number>;
  totalOnShelf: number;
}

/** The food shop's own truthful panel data (retail endpoint). */
export function getFoodShopStatus(
  chains: ChainState,
  cubeId: number,
  slot: SlotIndex
): FoodShopStatus {
  const key = makeSlotKey(cubeId, slot);
  const store = chains.stores[key];
  const shelf = {} as Record<ShelfFoodKey, number>;
  const inbound = {} as Record<ShelfFoodKey, number>;
  let totalOnShelf = 0;
  for (const good of SHELF_FOOD_KEYS) {
    shelf[good] = store ? Math.max(0, store[good] ?? 0) : 0;
    totalOnShelf += shelf[good];
    inbound[good] = 0;
  }
  for (const job of chains.jobs) {
    if (job.toKey !== key) continue;
    if ((SHELF_FOOD_KEYS as readonly string[]).includes(job.resource)) {
      inbound[job.resource as ShelfFoodKey] += job.amount;
    }
  }
  return { shelf, inbound, totalOnShelf };
}

/** Producer theme that puts each retail good into the warehouse. */
const PRODUCER_THEME: Record<RetailFoodKey, ThemeId> = {
  fish: 'sea',
  crops: 'farm',
  fruit: 'orchard',
  lamb: 'pasture',
  beef: 'pasture',
  bread: 'bakery',
};

const PRODUCER_AR: Record<RetailFoodKey, string> = {
  fish: 'المنطقة البحرية',
  crops: 'المزرعة',
  fruit: 'البستان',
  lamb: 'المرعى',
  beef: 'المرعى',
  bread: 'المخبز',
};

export interface FoodShortageCause {
  good: RetailFoodKey;
  /** The full composite sentence: shelf state ← its cause ← root. */
  sentenceAr: string;
  /** The theme whose state is the root link, when one exists. */
  rootThemeId: ThemeId | null;
}

function findProducerCube(
  cubes: readonly Cube[],
  themeId: ThemeId
): { cube: Cube; slot: SlotIndex } | null {
  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    if (cube.themeId === themeId) return { cube, slot: 0 };
    if (cube.secondThemeId === themeId) return { cube, slot: 1 };
  }
  return null;
}

/**
 * The composite cause for one good that could not be bought. Walks
 * backwards from the shelf:
 *   shelf empty → is a restock leg already carrying it? → does the
 *   warehouse hold it (transport link broken) → is a producer
 *   standing, and what does ITS status say (recursing one link into
 *   the bread chain: bakery ← mill ← wheat farm)?
 * Always returns a sentence; «unknown» is not an allowed output.
 */
export function explainFoodShortage(input: {
  good: RetailFoodKey;
  cubes: readonly Cube[];
  warehouse: Warehouse;
  chains?: ChainState;
  posList: readonly FoodPointOfSale[];
  staffedSlots?: ReadonlySet<string>;
}): FoodShortageCause {
  const { good, cubes, warehouse, chains, posList } = input;
  const staffed = input.staffedSlots
    ? new Set(input.staffedSlots)
    : new Set<string>();
  const goodAr = RETAIL_FOOD_AR[good];
  const shelf = totalShelfStock(chains, posList, good);
  if (shelf > 0) {
    return {
      good,
      sentenceAr: `«${goodAr}» متوفر على الرفوف (${shelf}) — النقص عند هذه الأسرة مالي لا مخزوني.`,
      rootThemeId: null,
    };
  }
  // Transport link: stock exists upstream, the shelf is empty.
  const inbound = (chains?.jobs ?? []).some(
    (j) => j.resource === good && posList.some((p) => p.storeKey === j.toKey)
  );
  const inWarehouse = Math.max(0, warehouse[good as keyof Warehouse] as number ?? 0);
  if (inWarehouse > 0) {
    return {
      good,
      sentenceAr: inbound
        ? `لا ${goodAr} على الرفوف بعد: ${inWarehouse} في مخزن المملكة وحمّال في الطريق بها إلى الرف — النقص حلقة نقل لم تكتمل.`
        : `لا ${goodAr} على الرفوف: ${inWarehouse} في مخزن المملكة لكن لا طلب نقل وصل بالرف بعد — حلقة النقل هي المكسورة.`,
      rootThemeId: null,
    };
  }
  // Producer link: the warehouse itself is empty of the good.
  const producerTheme = PRODUCER_THEME[good];
  const found = findProducerCube(cubes, producerTheme);
  if (!found) {
    return {
      good,
      sentenceAr: `لا ${goodAr}: مخزن المملكة فارغ ولا يوجد ${PRODUCER_AR[good]} في المملكة أصلًا — ابنِ واحدًا أو استورد.`,
      rootThemeId: producerTheme,
    };
  }
  if (chains && (producerTheme === 'bakery')) {
    const status = getChainBuildingStatus(
      cubes as Cube[],
      chains,
      warehouse,
      found.cube.id,
      found.slot,
      staffed
    );
    if (status && status.state === 'no_input') {
      // One link deeper: the bakery's flour comes from the mill,
      // whose wheat comes from the wheat farm.
      const mill = findProducerCube(cubes, 'mill');
      if (mill) {
        const millStatus = getChainBuildingStatus(cubes as Cube[], chains, warehouse, mill.cube.id, mill.slot, staffed);
        if (millStatus && millStatus.state === 'no_input') {
          const wheatFarm = findProducerCube(cubes, 'wheat_farm');
          if (!wheatFarm) {
            return {
              good,
              sentenceAr: `لا خبز اليوم: المخبز بلا دقيق لأن الطاحونة بلا قمح — ولا مزرعة قمح في المملكة (ابنِ مزرعة قمح).`,
              rootThemeId: 'wheat_farm',
            };
          }
          const farmStatus = getChainBuildingStatus(cubes as Cube[], chains, warehouse, wheatFarm.cube.id, wheatFarm.slot, staffed);
          return {
            good,
            sentenceAr: `لا خبز اليوم: المخبز بلا دقيق لأن الطاحونة بلا قمح — ${farmStatus?.blockerAr ?? 'مزرعة القمح واقفة.'}`,
            rootThemeId: 'wheat_farm',
          };
        }
        return {
          good,
          sentenceAr: `لا خبز اليوم: المخبز بلا دقيق — ${millStatus?.blockerAr ?? 'الطاحونة واقفة.'}`,
          rootThemeId: 'mill',
        };
      }
    }
    if (status && status.state !== 'working') {
      return {
        good,
        sentenceAr: `لا خبز اليوم: ${status.blockerAr}`,
        rootThemeId: 'bakery',
      };
    }
  }
  // General (non-chain) producer: unstaffed first (a building with no
  // crew produces nothing and says so), then the cube's shortage flag.
  if (
    input.staffedSlots &&
    !staffed.has(makeSlotKey(found.cube.id, found.slot))
  ) {
    return {
      good,
      sentenceAr: `لا ${goodAr}: مخزن المملكة فارغ و${PRODUCER_AR[good]} واقف بلا عمال — زِد عدد السكان أو حرّر عاملًا.`,
      rootThemeId: producerTheme,
    };
  }
  const shortage = found.slot === 0 ? found.cube.shortage : found.cube.secondShortage;
  if (shortage === 'no_water') {
    return {
      good,
      sentenceAr: `لا ${goodAr}: مخزن المملكة فارغ و${PRODUCER_AR[good]} واقف لنقص الماء — ابنِ بئرًا.`,
      rootThemeId: producerTheme,
    };
  }
  if (shortage) {
    return {
      good,
      sentenceAr: `لا ${goodAr}: مخزن المملكة فارغ و${PRODUCER_AR[good]} واقف لنقص مدخلاته (${shortage}) — أكمِل سلسلته.`,
      rootThemeId: producerTheme,
    };
  }
  return {
    good,
    sentenceAr: `لا ${goodAr}: مخزن المملكة فارغ و${PRODUCER_AR[good]} لم يُنتج ما يكفي هذا الموسم — النقص في الإنتاج نفسه.`,
    rootThemeId: producerTheme,
  };
}
