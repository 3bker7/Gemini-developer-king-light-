import { normalizeStore } from './chains';
import { deriveCitizenClasses } from './classes';
import {
  computeCitizenMood,
  MOOD_CELEBRATION_THRESHOLD,
  MOOD_MOURNING_THRESHOLD,
} from './decisions';
import { ageYears, sumCitizenWealth } from './citizens';
import {
  ageWardrobeOneMonth,
  currentOutfit,
  currentShoes,
  getWardrobe,
  makePurchasedOutfit,
  makePurchasedShoes,
  CLOTHING_BUY_RESERVE,
  MAX_OUTFITS_PER_CITIZEN,
  WEAR_MAX,
} from './wardrobe';
import { derivedClothingPrice, derivedShoesPrice } from './pricing';
import { BASE_BUY_PRICES } from './constants';
import {
  explainFoodShortage,
  listFoodPointsOfSale,
  posGoods,
  shelfStockOf,
  totalShelfStock,
  RETAIL_FOOD_AR,
  type FoodPointOfSale,
  type RetailFoodKey,
} from './foodChannel';
import {
  formatTransferLabelAr,
  transferGold,
  type CitizenGoldShare,
  type GoldStateSlice,
} from './goldLedger';
import { getTotalFood } from './people';
import { computeStaffing, makeSlotKey } from './production';
import type {
  ChainState,
  Citizen,
  Cube,
  DecisionRecord,
  FoodResourceKey,
  LastMonthStats,
  LedgerKind,
  PalaceOfPeople,
  PriceMap,
  SlotIndex,
  ThemeId,
  Warehouse,
} from './types';

export const LEISURE_VENUE_MONTHLY_CAP = 20;

/**
 * V5 Prompt 6 Element 4: Deterministic 32-bit unsigned hash over (citizenId + totalMonths)
 * used to decide whether a citizen revisits their preferred leisure venue (~70% of months).
 */
export function hashVenueChoice(citizenId: number, totalMonths: number): number {
  let h = (Math.trunc(citizenId) + Math.trunc(totalMonths)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = h ^ (h >>> 16);
  return h >>> 0;
}

export function shouldVisitPreferredVenue(
  citizenId: number,
  totalMonths: number
): boolean {
  return hashVenueChoice(citizenId, totalMonths) % 10 < 7;
}

const DOMESTIC_FOOD_PILES: readonly FoodResourceKey[] = [
  'fish',
  'crops',
  'wheat',
  'lamb',
  'beef',
  'bread',
];

export function createZeroLastMonthStats(): LastMonthStats {
  return {
    foodRevenue: 0,
    leisureRevenue: 0,
    businessTax: 0,
    importSink: 0,
    leisureSink: 0,
    unmetFood: 0,
    taxWithheld: 0,
    grantsPaid: 0,
  };
}

/**
 * «مؤشر كلفة معيشة» — the living-cost index (Mizan م3's measuring
 * rod): ~2 gold per person per month at index 100. Since element 7
 * this function PRICES NOTHING — households pay the live shelf price
 * for every good. Its remaining jobs are measurement only: the م3
 * allowance's basics basket, and the world market's import unit.
 * Keeping the historical name for compatibility; the concept is the
 * index, not a price.
 */
export function computeFoodUnitCost(inflationIndex: number): number {
  const clamped = Math.max(80, Math.min(160, inflationIndex));
  return Math.round((2 * clamped) / 100);
}

export interface SpendingLedgerItem {
  kind: LedgerKind;
  amount: number;
  labelAr: string;
}

export interface CitizenSpendingInput {
  cubes: Cube[];
  warehouse: Warehouse;
  gold: number;
  population: number;
  inflationIndex: number;
  /**
   * B22: live bourse prices — the outfit price is the live price of
   * clothes. Absent -> the anchor price (20), so legacy callers keep
   * their behaviour.
   */
  prices?: PriceMap;
  citizens: Citizen[];
  totalMonths: number;
  lastSpentMonth: number;
  palaceOfPeople?: PalaceOfPeople;
  staffedSlots?: Set<string>;
  rng?: () => number;
  /** V5 Prompt 8: chain stores (venue meals/drinks, clothing-shop stock). */
  chains?: ChainState;
}

export interface CitizenSpendingResult {
  warehouse: Warehouse;
  gold: number;
  citizens: Citizen[];
  citizenWealth: number;
  palaceOfPeople: PalaceOfPeople;
  lastMonthStats: LastMonthStats;
  lastSpentMonth: number;
  ledgerItems: SpendingLedgerItem[];
  totalCitizenSpent: number;
  treasuryFoodGain: number;
  treasuryLeisureGain: number;
  privateOwnerGains: number;
  foodUnitsSold: number;
  usedImports: boolean;
  importedFoodUnits?: number;
  /** V5 Prompt 8: chain state after venue consumption + clothing sales. */
  chains?: ChainState;
  /** Chain Step 3 (Step-5 hook 1): this month's mood-gated leisure
   *  decisions, for the caller to write through the single decision
   *  log write point (priors.appendDecisionLog). */
  decisionRecords?: DecisionRecord[];
  /** Chain Step 3, element 7 (B23): the month's household shopping
   *  trips — who went, to which point of sale, what was carried home,
   *  and the family's internal funding transfers (head → wife). */
  foodTrips?: FoodTripRecord[];
}

/**
 * One household's monthly food trip (element 7): the buyer is a real
 * named citizen (head or wife by the shorter real path), the venue a
 * real point of sale, the units real shelf stock, and the internal
 * transfers the family's own documented funding of its buyer.
 */
export interface FoodTripRecord {
  householdId: number;
  buyerId: number;
  venueCubeId: number | null;
  units: number;
  paidGold: number;
  internalTransfers: Array<{ fromId: number; amount: number }>;
}

interface StaffedVenueSlot {
  cubeId: number;
  slot: SlotIndex;
  themeId: 'restaurant' | 'cafe' | 'theater' | 'hotel';
  ownerId: number | null;
  remainingCap: number;
}

function consumeDomesticFoodUnits(warehouse: Warehouse, units: number): number {
  let consumed = 0;
  for (let i = 0; i < units; i++) {
    let bestKey: FoodResourceKey | null = null;
    let bestAmt = 0;
    for (const key of DOMESTIC_FOOD_PILES) {
      const amt = warehouse[key] ?? 0;
      if (amt > bestAmt) {
        bestAmt = amt;
        bestKey = key;
      }
    }
    if (!bestKey && (warehouse.fruit ?? 0) > 0) {
      bestKey = 'fruit';
      bestAmt = warehouse.fruit;
    }
    if (!bestKey || bestAmt <= 0) break;
    warehouse[bestKey] = Math.max(0, warehouse[bestKey] - 1);
    consumed += 1;
  }
  return consumed;
}

function getOrderedHouseholdPayers(
  members: Citizen[],
  totalMonths: number
): Citizen[] {
  const adults = members.filter((c) => ageYears(c, totalMonths) >= 14);
  if (adults.length === 0) return [];

  // Head: oldest adult (preferring original/parent generation, tie-break lowest id)
  const sortedForHead = [...adults].sort((a, b) => {
    const aIsParent = a.parentIds === null ? 0 : 1;
    const bIsParent = b.parentIds === null ? 0 : 1;
    if (aIsParent !== bIsParent) return aIsParent - bIsParent;
    const ageDiff = ageYears(b, totalMonths) - ageYears(a, totalMonths);
    if (ageDiff !== 0) return ageDiff;
    return a.id - b.id;
  });

  const head = sortedForHead[0];
  const ordered: Citizen[] = [head];
  const seen = new Set<number>([head.id]);

  // Spouse second
  if (head.spouseId !== null) {
    const spouse = adults.find((c) => c.id === head.spouseId);
    if (spouse && !seen.has(spouse.id)) {
      ordered.push(spouse);
      seen.add(spouse.id);
    }
  }

  // Remaining adult members (adult children) sorted deterministically by id
  const rest = adults
    .filter((c) => !seen.has(c.id))
    .sort((a, b) => a.id - b.id);
  ordered.push(...rest);

  return ordered;
}

function buildSequentialShares(
  payers: Citizen[],
  amount: number
): { shares: CitizenGoldShare[]; total: number } {
  let remaining = Math.max(0, Math.floor(amount));
  let total = 0;
  const shares: CitizenGoldShare[] = [];
  for (const p of payers) {
    if (remaining <= 0) break;
    const take = Math.min(Math.max(0, Math.floor(p.wealth)), remaining);
    if (take > 0) {
      shares.push({ citizenId: p.id, amount: take });
      total += take;
      remaining -= take;
    }
  }
  return { shares, total };
}

// Element 2: Monthly citizen spending engine (runs AFTER payroll inside monthlyProcessor).
// Strict conservation: totalCitizenSpent === treasuryGains + importSink + leisureSink + privateOwnerGains.
export function runCitizenSpending(
  input: CitizenSpendingInput
): CitizenSpendingResult {
  const rng = input.rng ?? Math.random;
  const currentMonth = Math.max(0, Math.trunc(input.totalMonths));

  const currentPalaceGold = Math.max(0, Math.floor(input.palaceOfPeople?.gold ?? 0));
  const currentHeldEstates = Math.max(0, Math.floor(input.palaceOfPeople?.heldEstates ?? 0));
  const basePalace: PalaceOfPeople = {
    ...(input.palaceOfPeople ?? { gold: currentPalaceGold, heldEstates: currentHeldEstates }),
    gold: currentPalaceGold,
    heldEstates: currentHeldEstates,
  };

  // Hardening 2: Idempotent per month — never double-charge the same month
  if (input.lastSpentMonth >= currentMonth) {
    return {
      warehouse: input.warehouse,
      gold: input.gold,
      citizens: input.citizens,
      citizenWealth: sumCitizenWealth(input.citizens),
      palaceOfPeople: basePalace,
      lastMonthStats: createZeroLastMonthStats(),
      lastSpentMonth: input.lastSpentMonth,
      ledgerItems: [],
      totalCitizenSpent: 0,
      treasuryFoodGain: 0,
      treasuryLeisureGain: 0,
      privateOwnerGains: 0,
      foodUnitsSold: 0,
      usedImports: false,
      importedFoodUnits: 0,
      chains: input.chains,
    };
  }

  const nextWarehouse: Warehouse = { ...input.warehouse };
  const initialCitizens: Citizen[] = input.citizens.map((c) => ({
    ...c,
    wealth: Math.max(0, Math.floor(c.wealth)),
    attrs: { ...c.attrs },
    parentIds: c.parentIds ? ([c.parentIds[0], c.parentIds[1]] as [number, number]) : null,
  }));

  let goldSlice: GoldStateSlice = {
    gold: Math.max(0, Math.floor(input.gold)),
    citizens: initialCitizens,
    citizenWealth: sumCitizenWealth(initialCitizens),
    palaceOfPeople: basePalace,
    peoplesBank: {
      gold: 0,
      portfolio: {},
      totalTrades: 0,
      lastTradeMonth: null,
      lastTradeAr: null,
    },
    ledger: [],
    day: 0,
  };

  const getCitizens = (): Citizen[] => goldSlice.citizens ?? [];
  const citizenIdSet = new Set<number>(initialCitizens.map((c) => c.id));

  // V5 Prompt 9 (E2): classes derived once for this pass — consumption
  // baskets differ by class truthfully (see the leisure section below).
  const classById = deriveCitizenClasses(
    initialCitizens,
    input.cubes,
    currentMonth
  );
  const citizenById = {
    has: (id: number) => citizenIdSet.has(id),
  };

  const staffedSlots =
    input.staffedSlots ?? computeStaffing(input.cubes, input.population).staffedSlots;

  // V5 Prompt 8: a working copy of the chain stores this pass may consume
  // (restaurant meals, cafe drinks, clothing-shop stock). The caller's
  // state is never mutated; the updated copy returns in the result. When
  // no chain state is supplied, venue stock reads as unlimited (legacy
  // callers keep their exact old behaviour).
  let nextChains: ChainState | null = input.chains
    ? {
        stores: Object.fromEntries(
          Object.entries(input.chains.stores).map(([k, v]) => [k, normalizeStore(v)])
        ),
        jobs: input.chains.jobs.map((j) => ({ ...j })),
        progress: { ...input.chains.progress },
        nextJobId: input.chains.nextJobId,
        tick: input.chains.tick,
        totals: { ...input.chains.totals },
        specializationByProvince: { ...input.chains.specializationByProvince },
      }
    : null;

  const chainStoreOf = (key: string) => {
    if (!nextChains) return null;
    if (!nextChains.stores[key]) nextChains.stores[key] = normalizeStore(undefined);
    return nextChains.stores[key];
  };

  const venueStock = (venue: StaffedVenueSlot): number => {
    if (!nextChains) return Number.POSITIVE_INFINITY;
    const store = chainStoreOf(makeSlotKey(venue.cubeId, venue.slot));
    if (!store) return Number.POSITIVE_INFINITY;
    if (venue.themeId === 'restaurant') return store.meal;
    if (venue.themeId === 'cafe') return store.drink;
    return Number.POSITIVE_INFINITY;
  };

  // Identify private plot owners (used for Element 2.4 smart-saver check)
  const privateOwnerSet = new Set<number>();
  for (const cube of input.cubes) {
    if (
      cube.owner === 'player' &&
      typeof cube.privateOwnerId === 'number' &&
      citizenById.has(cube.privateOwnerId)
    ) {
      privateOwnerSet.add(cube.privateOwnerId);
    }
  }

  // Check staffed food retail (shop or grand_market) and collect staffed leisure venues
  let hasStaffedFoodSeller = false;
  const venuesByTheme: Record<
    'restaurant' | 'cafe' | 'theater' | 'hotel',
    StaffedVenueSlot[]
  > = {
    restaurant: [],
    cafe: [],
    theater: [],
    hotel: [],
  };

  for (const cube of input.cubes) {
    if (cube.owner !== 'player') continue;
    // V5 Prompt 9 (A2): a degraded building serves no one — its shops do
    // not count as food sellers and its venues host nobody this month.
    if (cube.degraded) continue;
    const ownerId =
      typeof cube.privateOwnerId === 'number' && citizenById.has(cube.privateOwnerId)
        ? cube.privateOwnerId
        : null;
    const slots: Array<{ slot: SlotIndex; themeId: ThemeId | null }> = [
      { slot: 0, themeId: cube.themeId },
      { slot: 1, themeId: cube.secondThemeId },
    ];
    for (const s of slots) {
      if (!s.themeId) continue;
      if (!staffedSlots.has(makeSlotKey(cube.id, s.slot))) continue;
      if (s.themeId === 'shop' || s.themeId === 'grand_market') {
        hasStaffedFoodSeller = true;
      }
      if (
        s.themeId === 'restaurant' ||
        s.themeId === 'cafe' ||
        s.themeId === 'theater' ||
        s.themeId === 'hotel'
      ) {
        venuesByTheme[s.themeId].push({
          cubeId: cube.id,
          slot: s.slot,
          themeId: s.themeId,
          ownerId,
          remainingCap: LEISURE_VENUE_MONTHLY_CAP,
        });
      }
    }
  }

  for (const list of Object.values(venuesByTheme)) {
    list.sort((a, b) =>
      a.cubeId !== b.cubeId ? a.cubeId - b.cubeId : a.slot - b.slot
    );
  }

  const stats = createZeroLastMonthStats();
  let totalCitizenSpent = 0;
  let treasuryFoodGain = 0;
  let treasuryLeisureGain = 0;
  // Step-5 hook 1: mood-gated leisure decisions collected here and
  // returned for the caller's single-write-point decision log.
  const decisionRecords: DecisionRecord[] = [];
  let treasuryClothingGain = 0;
  // Chain Step 3, chain-plan element 5 (leather → shoes): the shoes
  // shelf settles into its own treasury line (the clothes line stays
  // clothes-only, so the ledger names what was actually sold).
  let treasuryShoesGain = 0;
  let privateOwnerGains = 0;
  let foodUnitsSold = 0;
  let importedFoodUnits = 0;

  // 2.2 FOOD SPENDING (essentials BEFORE luxuries)
  // =========================================================================
  // Chain Step 3, chain-plan element 7 (B23) + Mizan م3: the channel is
  // REAL now. Households buy from points of sale — a staffed bakery's
  // bread store, a staffed shop's / grand market's shelf — at the ONE
  // live bourse price of each good (م3: no parallel basics price, no
  // cashier discount; the living allowance is a transfer, never a
  // price). The central warehouse is wholesale-only: no household
  // draws from it. Imports stay the last safety valve in two honest
  // forms: with a point of sale standing, the TREASURY imports the
  // measured shortfall into the warehouse (the restock legs carry it
  // to shelves over the following ticks); with NO point of sale at
  // all, the world market sells through the palace as today (citizens
  // pay the palace 1.5×) — a kingdom with no retail has no shelf for
  // imports to land on, and the cause record says so.
  // Every unmet unit carries its composite cause (foodChannel.ts):
  // the month's stats name the broken links, never a bare shortage.
  const unitCost = computeFoodUnitCost(input.inflationIndex);
  const citizenIdSetForPos = new Set(getCitizens().map((c) => c.id));
  const posList = nextChains
    ? listFoodPointsOfSale(input.cubes, staffedSlots, citizenIdSetForPos)
    : [];
  const retailPrice = (good: RetailFoodKey): number => {
    const live = input.prices?.[good];
    return typeof live === 'number' && live > 0 ? live : BASE_BUY_PRICES[good];
  };
  const cubeByIdForFood = new Map(input.cubes.map((c) => [c.id, c]));
  const distOf = (a: Cube | undefined, b: Cube | undefined): number =>
    a && b ? Math.abs(a.row - b.row) + Math.abs(a.col - b.col) : 0;

  let usedImports = false;
  // Causes-UI sandbox (defect ع-3): causes are collected as records —
  // the sentence plus the root theme explainFoodShortage computed for
  // it — so the root survives into lastMonthStats beside the sentence
  // (foodShortageCauseRoots) instead of being discarded here.
  // Hand-written causes (money / no point of sale / no buyer) record
  // root null: they name their link in words and have no buildable
  // root to deep-link to.
  const foodCauses: Array<{
    sentenceAr: string;
    rootThemeId: ThemeId | null;
  }> = [];
  const foodTrips: FoodTripRecord[] = [];
  let shelfFoodUnitsSold = 0;

  // The treasury import valve (point of sale standing, shelves +
  // warehouse short of the month's mouths): stock lands in the
  // WAREHOUSE as imported crops, priced at the world market's 1.5×
  // the living-cost index unit — the same import price as always,
  // paid by the treasury because the king stocks his market.
  if (posList.length > 0 && nextChains) {
    const shelfTotal = (Object.keys(RETAIL_FOOD_AR) as RetailFoodKey[]).reduce(
      (s, g) => s + totalShelfStock(nextChains, posList, g),
      0
    );
    const warehouseFood = getTotalFood(nextWarehouse);
    const shortfall = Math.max(0, input.population - shelfTotal - warehouseFood);
    if (shortfall > 0) {
      const importUnitPrice = Math.max(1, Math.round(unitCost * 1.5));
      const affordable = Math.floor(Math.max(0, goldSlice.gold) / importUnitPrice);
      const units = Math.min(shortfall, affordable);
      if (units > 0) {
        const tx = transferGold(goldSlice, {
          from: 'treasury',
          to: 'palace',
          amount: units * importUnitPrice,
          kind: 'trade',
          labelAr: 'استيراد غذاء إلى مخزن المملكة',
        });
        if (tx.ok) {
          goldSlice = tx.state;
          nextWarehouse.crops = (nextWarehouse.crops ?? 0) + units;
          usedImports = true;
          importedFoodUnits += units;
          stats.importSink += units * importUnitPrice;
        }
      }
    }
  }

  // Group citizen ids by household deterministically
  const householdIdsMap = new Map<number, number[]>();
  for (const c of getCitizens()) {
    const arr = householdIdsMap.get(c.householdId);
    if (arr) arr.push(c.id);
    else householdIdsMap.set(c.householdId, [c.id]);
  }
  const sortedHouseholds = Array.from(householdIdsMap.entries()).sort(
    (a, b) => a[0] - b[0]
  );

  // Wealth moves INSIDE the citizens seat (the head funding his wife's
  // shopping trip): total citizen wealth unchanged, both legs named in
  // the trip record — the family's own ledger entry (plan §7-3).
  const moveCitizenWealth = (fromId: number, toId: number, amount: number): void => {
    if (amount <= 0 || fromId === toId) return;
    goldSlice = {
      ...goldSlice,
      citizens: (goldSlice.citizens ?? []).map((c) => {
        if (c.id === fromId) return { ...c, wealth: Math.max(0, c.wealth - amount) };
        if (c.id === toId) return { ...c, wealth: c.wealth + amount };
        return c;
      }),
    };
  };

  for (const [, memberIds] of sortedHouseholds) {
    const memberSet = new Set(memberIds);
    const members = getCitizens().filter((c) => memberSet.has(c.id));
    const householdSize = members.length;
    if (householdSize <= 0) continue;

    const payers = getOrderedHouseholdPayers(members, currentMonth);
    const totalPayerWealth = payers.reduce((s, p) => s + p.wealth, 0);

    if (posList.length === 0 || !nextChains) {
      // No point of sale in the kingdom (or no chain state supplied by
      // a legacy caller): the palace import channel, exactly as
      // before this element — citizens pay the palace 1.5× per unit.
      usedImports = true;
      const fullHouseholdCost = Math.round(householdSize * unitCost * 1.5);
      if (totalPayerWealth >= fullHouseholdCost) {
        const { shares, total } = buildSequentialShares(payers, fullHouseholdCost);
        let paid = 0;
        if (total > 0 && shares.length > 0) {
          const tx = transferGold(goldSlice, {
            from: 'citizens',
            to: 'palace',
            amount: total,
            citizenShares: shares,
            kind: 'shop',
            labelAr: 'استيراد غذاء للمواطنين',
          });
          if (tx.ok) {
            goldSlice = tx.state;
            paid = tx.moved;
          }
        }
        stats.importSink += paid;
        totalCitizenSpent += paid;
        importedFoodUnits += householdSize;
      } else {
        const importUnitCost = Math.max(1, Math.round(unitCost * 1.5));
        const boughtUnits = Math.min(
          householdSize,
          Math.floor(totalPayerWealth / importUnitCost)
        );
        if (boughtUnits > 0) {
          const { shares, total } = buildSequentialShares(
            payers,
            boughtUnits * importUnitCost
          );
          let paid = 0;
          if (total > 0 && shares.length > 0) {
            const tx = transferGold(goldSlice, {
              from: 'citizens',
              to: 'palace',
              amount: total,
              citizenShares: shares,
              kind: 'shop',
              labelAr: 'استيراد غذاء للمواطنين',
            });
            if (tx.ok) {
              goldSlice = tx.state;
              paid = tx.moved;
            }
          }
          stats.importSink += paid;
          totalCitizenSpent += paid;
          importedFoodUnits += boughtUnits;
        }
        stats.unmetFood += Math.max(0, householdSize - boughtUnits);
        if (householdSize - boughtUnits > 0) {
          foodCauses.push({
            sentenceAr:
              'لا نقطة بيع في المملكة (لا محل ولا مخبز مُشغّل) — الاستيراد يوزَّع من القصر، ومن لا مال له لا يأكل: ابنِ محلًا واشغّله.',
            rootThemeId: null,
          });
        }
      }
      continue;
    }

    // ---- The shelf channel -------------------------------------------
    // The basket: cheapest stocked good first (a real family drops the
    // dear item first), each good from the nearest point of sale that
    // stocks it. Money is the household's own, spent until the need is
    // met, the shelves are empty, or the purse is.
    const homeCube =
      cubeByIdForFood.get(members[0].homeCubeId ?? -1) ??
      cubeByIdForFood.get(payers[0]?.homeCubeId ?? -1);
    const stockedGoods = (Object.keys(RETAIL_FOOD_AR) as RetailFoodKey[])
      .filter((g) => totalShelfStock(nextChains, posList, g) > 0)
      .sort((a, b) => retailPrice(a) - retailPrice(b));
    const basket = new Map<RetailFoodKey, Array<{ pos: FoodPointOfSale; units: number }>>();
    let remainingNeed = householdSize;
    let remainingMoney = totalPayerWealth;
    for (const good of stockedGoods) {
      if (remainingNeed <= 0) break;
      const price = retailPrice(good);
      let want = Math.min(remainingNeed, Math.floor(remainingMoney / price));
      if (want <= 0) continue;
      const sellers = posList
        .filter(
          (p) => posGoods(p).includes(good) && shelfStockOf(nextChains, p, good) > 0
        )
        .sort(
          (a, b) =>
            distOf(homeCube, cubeByIdForFood.get(a.cubeId)) -
            distOf(homeCube, cubeByIdForFood.get(b.cubeId))
        );
      const legs: Array<{ pos: FoodPointOfSale; units: number }> = [];
      for (const pos of sellers) {
        if (want <= 0) break;
        const take = Math.min(want, shelfStockOf(nextChains, pos, good));
        if (take > 0) {
          legs.push({ pos, units: take });
          want -= take;
        }
      }
      const got = legs.reduce((s, l) => s + l.units, 0);
      if (got > 0) {
        basket.set(good, legs);
        remainingNeed -= got;
        remainingMoney -= got * price;
      }
    }
    const boughtUnits = householdSize - remainingNeed;
    const totalDue = (Object.keys(RETAIL_FOOD_AR) as RetailFoodKey[]).reduce(
      (s, g) =>
        s +
        (basket.get(g)?.reduce((a, l) => a + l.units, 0) ?? 0) * retailPrice(g),
      0
    );

    if (boughtUnits <= 0 || totalDue <= 0) {
      stats.unmetFood += householdSize;
      // The cause: money or stock? If ANY shelf in the kingdom holds
      // food, this household's failure is financial; else walk the
      // cheapest good's chain to its root link.
      const anyStock = stockedGoods.length > 0;
      if (anyStock) {
        foodCauses.push({
          sentenceAr: `أسرة بلا مال كافٍ: الرفوف فيها أكل لكن دخل الأسرة لا يغطي سلة الأساسيات — هنا تعمل معونة المعيشة (م3).`,
          rootThemeId: null,
        });
      } else {
        const cause = explainFoodShortage({
          good: 'crops',
          cubes: input.cubes,
          warehouse: nextWarehouse,
          chains: nextChains,
          posList,
          staffedSlots,
        });
        foodCauses.push({
          sentenceAr: cause.sentenceAr,
          rootThemeId: cause.rootThemeId,
        });
      }
      continue;
    }

    // The buyer (plan §7-3): the head or his wife — the shorter real
    // path from home to the main venue wins, ties go to the head; the
    // sick and the elderly (60+) are never sent while another adult
    // exists. The trip's venue is the first leg's point of sale.
    const firstLeg = [...basket.values()][0]?.[0];
    const venueCube = firstLeg ? cubeByIdForFood.get(firstLeg.pos.cubeId) : undefined;
    const adults = members.filter((c) => ageYears(c, currentMonth) >= 14);
    const head = payers[0] ?? adults[0];
    let buyer: Citizen | undefined = head;
    if (head && venueCube) {
      const candidates: Citizen[] = [];
      const wife =
        typeof head.spouseId === 'number'
          ? members.find((c) => c.id === head.spouseId)
          : undefined;
      const pushCandidate = (c: Citizen | undefined): void => {
        if (c && ageYears(c, currentMonth) >= 14 && !candidates.includes(c)) {
          candidates.push(c);
        }
      };
      pushCandidate(head);
      pushCandidate(wife);
      for (const a of adults) pushCandidate(a);
      const able = candidates.filter((c) => ageYears(c, currentMonth) < 60);
      const pool = able.length > 0 ? able : candidates;
      let best: Citizen | undefined = pool[0];
      let bestDist = Number.POSITIVE_INFINITY;
      for (const c of pool) {
        const d = distOf(cubeByIdForFood.get(c.homeCubeId ?? -1), venueCube);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      buyer = best ?? head;
    }

    // Funding: the payers' shares are computed first; every share that
    // is not the buyer's own moves INTO the buyer's wallet first (the
    // documented internal transfer), then the buyer pays each venue.
    const { shares, total } = buildSequentialShares(payers, totalDue);
    if (total <= 0 || !buyer) {
      stats.unmetFood += householdSize;
      foodCauses.push({
        sentenceAr:
          'أسرة بلا بالغ قادر على الشراء أو بلا مال — لا رحلة شراء هذا الشهر.',
        rootThemeId: null,
      });
      continue;
    }
    const internalTransfers: Array<{ fromId: number; amount: number }> = [];
    for (const share of shares) {
      if (share.citizenId !== buyer.id && share.amount > 0) {
        moveCitizenWealth(share.citizenId, buyer.id, share.amount);
        internalTransfers.push({ fromId: share.citizenId, amount: share.amount });
      }
    }
    // Pay per point of sale: the retail split of every citizen retail
    // spend in this engine — 30% palace fee, 70% to the seller (the
    // treasury for a crown shop, the owner for a private one). The
    // shelf stock is decremented in the SAME operation: a unit is
    // never sold twice and never below zero.
    let paidTotal = 0;
    let soldUnits = 0;
    for (const [good, legs] of basket) {
      const price = retailPrice(good);
      for (const leg of legs) {
        const due = leg.units * price;
        if (due <= 0) continue;
        const store = chainStoreOf(leg.pos.storeKey);
        if (!store || store[good] < leg.units) continue; // re-verified at payment
        const ownerShare = Math.floor(due * 0.7);
        const sinkShare = due - ownerShare;
        let ok = true;
        if (sinkShare > 0) {
          const txSink = transferGold(goldSlice, {
            from: 'citizens',
            to: 'palace',
            citizenId: buyer.id,
            amount: sinkShare,
            kind: 'shop',
            labelAr: 'رسوم بيع غذاء بالتجزئة',
            exact: true,
          });
          if (!txSink.ok) ok = false;
          else goldSlice = txSink.state;
        }
        if (ok && ownerShare > 0) {
          if (leg.pos.ownerId !== null && leg.pos.ownerId !== buyer.id) {
            moveCitizenWealth(buyer.id, leg.pos.ownerId, ownerShare);
            privateOwnerGains += ownerShare;
          } else if (leg.pos.ownerId === buyer.id) {
            // The family buys from its OWN member's shop: full price is
            // paid (kinship discount forbidden — plan §7 hardening);
            // the owner's share simply stays in the family wallet.
            privateOwnerGains += 0;
          } else {
            const txRev = transferGold(goldSlice, {
              from: 'citizens',
              to: 'treasury',
              citizenId: buyer.id,
              amount: ownerShare,
              kind: 'shop',
              labelAr: 'مبيعات غذاء للمواطنين',
              exact: true,
            });
            if (!txRev.ok) ok = false;
            else {
              goldSlice = txRev.state;
              treasuryFoodGain += ownerShare;
              stats.foodRevenue += ownerShare;
            }
          }
        }
        if (!ok) continue;
        store[good] -= leg.units;
        // Own-shop purchase: only the palace fee actually left the
        // family wallet; the owner's share stayed with the buyer.
        paidTotal +=
          leg.pos.ownerId === buyer.id ? sinkShare : due;
        soldUnits += leg.units;
        foodUnitsSold += leg.units;
        shelfFoodUnitsSold += leg.units;
      }
    }
    totalCitizenSpent += paidTotal;
    const unmet = householdSize - soldUnits;
    stats.unmetFood += Math.max(0, unmet);
    foodTrips.push({
      householdId: members[0].householdId,
      buyerId: buyer.id,
      venueCubeId: firstLeg?.pos.cubeId ?? null,
      units: soldUnits,
      paidGold: paidTotal,
      internalTransfers,
    });
    if (unmet > 0) {
      // Partial basket: a cause is ALWAYS recorded (the plan's
      // 100%-causality rule) — money if any shelf still holds food,
      // the producer chain walk if the kingdom's shelves are bare.
      const anyStockLeft = (Object.keys(RETAIL_FOOD_AR) as RetailFoodKey[]).some(
        (g) => totalShelfStock(nextChains, posList, g) > 0
      );
      if (anyStockLeft) {
        foodCauses.push({
          sentenceAr:
            'نفد مال الأسرة قبل اكتمال السلة — الأكل موجود على الرفوف والمال هو الحلقة المكسورة.',
          rootThemeId: null,
        });
      } else {
        const cause = explainFoodShortage({
          good: 'crops',
          cubes: input.cubes,
          warehouse: nextWarehouse,
          chains: nextChains,
          posList,
          staffedSlots,
        });
        foodCauses.push({
          sentenceAr: cause.sentenceAr,
          rootThemeId: cause.rootThemeId,
        });
      }
    }
  }
  stats.shelfFoodUnitsSold = shelfFoodUnitsSold;
  // Dedupe by sentence (first occurrence wins, as the old Set did),
  // cap at 6, and store sentences and roots as aligned arrays.
  const dedupedCauses: typeof foodCauses = [];
  for (const cause of foodCauses) {
    if (dedupedCauses.some((c) => c.sentenceAr === cause.sentenceAr)) {
      continue;
    }
    dedupedCauses.push(cause);
    if (dedupedCauses.length >= 6) break;
  }
  stats.foodShortageCauses = dedupedCauses.map((c) => c.sentenceAr);
  stats.foodShortageCauseRoots = dedupedCauses.map((c) => c.rootThemeId);

  // =========================================================================
  // 2.3 & 2.4 LEISURE SPENDING (aged 15+, max 1 spend/month, venue cap 20/month)
  // =========================================================================
  const pickAvailableVenue = (
    theme: 'restaurant' | 'cafe' | 'theater' | 'hotel'
  ): StaffedVenueSlot | null => {
    const list = venuesByTheme[theme];
    for (const v of list) {
      // V5 Prompt 8: a restaurant/cafe with an empty kitchen store cannot
      // serve — the venue is honestly unavailable, never "open but fake".
      if (v.remainingCap > 0 && venueStock(v) > 0) return v;
    }
    return null;
  };

  const applyLeisureSpend = (
    citizenId: number,
    venue: StaffedVenueSlot,
    price: number
  ): boolean => {
    const citizen = getCitizens().find((c) => c.id === citizenId);
    if (!citizen) return false;
    const spend = Math.min(citizen.wealth, price);
    if (spend < price || spend <= 0) return false;

    const ownerShare = Math.floor(spend * 0.7);
    const sinkShare = spend - ownerShare;
    const ownerExists =
      venue.ownerId !== null && getCitizens().some((c) => c.id === venue.ownerId);

    // 1. Transfer 30% leisure sink: citizens -> palace via transferGold
    let nextSlice = goldSlice;
    if (sinkShare > 0) {
      const txSink = transferGold(nextSlice, {
        from: 'citizens',
        to: 'palace',
        citizenId,
        amount: sinkShare,
        kind: 'shop',
        labelAr: 'رسوم إنفاق ترفيهي',
        exact: true,
      });
      if (!txSink.ok) return false;
      nextSlice = txSink.state;
    }

    // 2. Transfer 70% venue revenue: intra-citizens (private owner) or citizens -> treasury (royal)
    if (ownerShare > 0) {
      if (ownerExists && venue.ownerId !== null) {
        if (venue.ownerId !== citizenId) {
          // Intra-account transfer within 'citizens' (total citizenWealth unchanged)
          nextSlice = {
            ...nextSlice,
            citizens: (nextSlice.citizens ?? []).map((c) => {
              if (c.id === citizenId) return { ...c, wealth: Math.max(0, c.wealth - ownerShare) };
              if (c.id === venue.ownerId) return { ...c, wealth: c.wealth + ownerShare };
              return c;
            }),
          };
        }
        privateOwnerGains += ownerShare;
      } else {
        const txRev = transferGold(nextSlice, {
          from: 'citizens',
          to: 'treasury',
          citizenId,
          amount: ownerShare,
          kind: 'shop',
          labelAr: 'إنفاق المواطنين: مطاعم وترفيه وفنادق',
          exact: true,
        });
        if (!txRev.ok) return false;
        nextSlice = txRev.state;
        treasuryLeisureGain += ownerShare;
        stats.leisureRevenue += ownerShare;
      }
    }

    // V5 Prompt 8: a paid restaurant/cafe visit consumes ONE real
    // prepared unit from the venue's own store — the citizen eats what
    // was actually cooked. Checked before anything is committed: if the
    // kitchen ran dry between picking and paying, the spend fails whole.
    if (nextChains && (venue.themeId === 'restaurant' || venue.themeId === 'cafe')) {
      const store = chainStoreOf(makeSlotKey(venue.cubeId, venue.slot));
      if (!store) return false;
      if (venue.themeId === 'restaurant') {
        if (store.meal <= 0) return false;
        store.meal -= 1;
        nextChains.totals.mealsConsumedByCitizens += 1;
      } else {
        if (store.drink <= 0) return false;
        store.drink -= 1;
        nextChains.totals.drinksConsumedByCitizens += 1;
      }
    }

    // V5 Prompt 6 Element 4: Remember the visited leisure venue cube (only on successful spend)
    nextSlice = {
      ...nextSlice,
      citizens: (nextSlice.citizens ?? []).map((c) =>
        c.id === citizenId ? { ...c, preferredVenueCubeId: venue.cubeId } : c
      ),
    };

    goldSlice = nextSlice;
    venue.remainingCap -= 1;
    totalCitizenSpent += spend;
    stats.leisureSink += sinkShare;
    return true;
  };

  const sortedCitizenIds = getCitizens()
    .map((c) => c.id)
    .sort((a, b) => a - b);

  for (const cid of sortedCitizenIds) {
    const citizen = getCitizens().find((c) => c.id === cid);
    if (!citizen) continue;
    if (ageYears(citizen, currentMonth) < 15) continue;

    // V5 Prompt 10 (E5, B12 foundation): mood colours leisure — it is a
    // pure function of the citizen's real memories, so this is fully
    // inspectable. Deep mourning (a fresh death in the family dominates
    // his memories) skips leisure entirely this month; a citizen in a
    // celebratory mood does not leave his favourite venue to the ~70%
    // hash — he goes. Ordinary moods change NOTHING (legacy behaviour).
    const mood = computeCitizenMood(citizen, currentMonth);
    if (mood <= MOOD_MOURNING_THRESHOLD) {
      // Step-5 hook 1: a consequential decision (leisure skipped in
      // mourning) — recorded for the caller's decision log.
      decisionRecords.push({
        citizenId: citizen.id,
        month: currentMonth,
        action: 'leisure_skipped_mourning',
        factors: [{ key: 'mood', weight: mood }],
        outcome: 0,
      });
      continue;
    }
    const isCelebrating = mood >= MOOD_CELEBRATION_THRESHOLD;
    if (isCelebrating) {
      decisionRecords.push({
        citizenId: citizen.id,
        month: currentMonth,
        action: 'leisure_guaranteed_celebration',
        factors: [{ key: 'mood', weight: mood }],
        outcome: 1,
      });
    }

    // Element 2.4: intelligence >= 65 skips luxury (theater/hotel) while saving toward land
    const isSmartSaver =
      citizen.attrs.intelligence >= 65 && !privateOwnerSet.has(citizen.id);
    // V5 Prompt 9 (E2 + طباع مالية): class bends the leisure basket, and
    // a stingy temperament (Prompt 5 trait) never pays for theater/hotel.
    const cls = classById.get(cid) ?? 'working';
    // S2: both steps of the stingy side of the generosity axis skip
    // paid theater/hotel leisure (the pole 'stingy' and the lean 'tight').
    const isStingy =
      citizen.traits?.generosity === 'stingy' ||
      citizen.traits?.generosity === 'tight';
    const hotelMinWealth =
      cls === 'investor' || cls === 'rich'
        ? 150
        : cls === 'middle'
          ? 200
          : cls === 'working'
            ? 260
            : 320;
    // Element 2.4: intelligence < 35 takes probabilistic leisure chances twice
    const leisureAttempts = citizen.attrs.intelligence < 35 ? 2 : 1;

    let spent = false;
    let triedHotel = false;

    // V5 Prompt 6 Element 4: ~70% of months (deterministic hash), revisit preferred staffed leisure venue
    // V5 Prompt 10: a celebrating citizen (mood >= threshold) always attempts the revisit.
    if (
      citizen.preferredVenueCubeId !== null &&
      (shouldVisitPreferredVenue(citizen.id, currentMonth) || isCelebrating)
    ) {
      const prefCubeId = citizen.preferredVenueCubeId;
      const prefRest = venuesByTheme.restaurant.find(
        (v) => v.cubeId === prefCubeId && v.remainingCap > 0 && venueStock(v) > 0
      );
      const prefCafe = venuesByTheme.cafe.find(
        (v) => v.cubeId === prefCubeId && v.remainingCap > 0 && venueStock(v) > 0
      );
      const prefTheater = venuesByTheme.theater.find(
        (v) => v.cubeId === prefCubeId && v.remainingCap > 0
      );
      const prefHotel = venuesByTheme.hotel.find(
        (v) => v.cubeId === prefCubeId && v.remainingCap > 0
      );

      if (prefRest && citizen.wealth >= 30) {
        spent = applyLeisureSpend(citizen.id, prefRest, 6);
      } else if (prefCafe && citizen.wealth >= 30) {
        spent = applyLeisureSpend(citizen.id, prefCafe, 4);
      } else if (prefTheater && !isSmartSaver && !isStingy && citizen.wealth >= 20) {
        spent = applyLeisureSpend(citizen.id, prefTheater, 3);
      } else if (prefHotel && !isSmartSaver && !isStingy && citizen.wealth >= hotelMinWealth) {
        triedHotel = true;
        for (let attempt = 0; attempt < leisureAttempts; attempt++) {
          if (rng() < 0.05) {
            spent = applyLeisureSpend(citizen.id, prefHotel, 15);
            if (spent) break;
          }
        }
      }
    }

    // 1. Dining: wealth >= 30. V5 Prompt 9 (E2): the basket differs by
    // class — rich & investors demand the restaurant's quality first;
    // working & unemployed protect their coins at the café unless they
    // are truly comfortable (>= 60) and no café can serve them; the
    // middle class keeps the social-based choice it always had.
    if (!spent && citizen.wealth >= 30) {
      if (cls === 'rich' || cls === 'investor') {
        const rest = pickAvailableVenue('restaurant');
        if (rest) {
          spent = applyLeisureSpend(citizen.id, rest, 6);
        } else {
          const cafe = pickAvailableVenue('cafe');
          if (cafe) {
            spent = applyLeisureSpend(citizen.id, cafe, 4);
          }
        }
      } else if (cls === 'working' || cls === 'unemployed') {
        const cafe = pickAvailableVenue('cafe');
        if (cafe) {
          spent = applyLeisureSpend(citizen.id, cafe, 4);
        } else if (citizen.wealth >= 60) {
          const rest = pickAvailableVenue('restaurant');
          if (rest) {
            spent = applyLeisureSpend(citizen.id, rest, 6);
          }
        }
      } else if (citizen.attrs.social >= 40) {
        const rest = pickAvailableVenue('restaurant');
        if (rest) {
          spent = applyLeisureSpend(citizen.id, rest, 6);
        } else {
          const cafe = pickAvailableVenue('cafe');
          if (cafe) {
            spent = applyLeisureSpend(citizen.id, cafe, 4);
          }
        }
      } else {
        const cafe = pickAvailableVenue('cafe');
        if (cafe) {
          spent = applyLeisureSpend(citizen.id, cafe, 4);
        }
      }
    }

    // 2. Theater: spend 3 (not smart-saver, not stingy). V5 Prompt 9:
    // working & unemployed only go when comfortably above essentials.
    const theaterMinWealth =
      cls === 'working' || cls === 'unemployed' ? 35 : 20;
    if (!spent && !isSmartSaver && !isStingy && citizen.wealth >= theaterMinWealth) {
      const theater = pickAvailableVenue('theater');
      if (theater) {
        spent = applyLeisureSpend(citizen.id, theater, 3);
      }
    }

    // 3. Hotel stay: class-scaled wealth gate -> 5% monthly chance, spend 15 (not smart-saver/stingy; 2 rolls if intel < 35)
    if (!spent && !triedHotel && !isSmartSaver && !isStingy && citizen.wealth >= hotelMinWealth) {
      const hotel = pickAvailableVenue('hotel');
      if (hotel) {
        for (let attempt = 0; attempt < leisureAttempts; attempt++) {
          if (rng() < 0.05) {
            spent = applyLeisureSpend(citizen.id, hotel, 15);
            if (spent) break;
          }
        }
      }
    }
  }

  // =========================================================================
  // 2.5 V5 Prompt 8: WARDROBE — monthly wear, then clothing-shop purchases
  // =========================================================================
  if (nextChains) {
    // Wear accrues once per monthly pass, on the outfit being worn AND
    // on the shoes (a citizen with shoes but no outfit ages his shoes
    // too — the old condition skipped him entirely).
    goldSlice = {
      ...goldSlice,
      citizens: getCitizens().map((c) =>
        c.wardrobe ? { ...c, wardrobe: ageWardrobeOneMonth(c.wardrobe) } : c
      ),
    };

    // Staffed clothing shops, deterministic order (cube, then slot).
    const clothingShops: Array<{
      cubeId: number;
      slot: SlotIndex;
      ownerId: number | null;
      key: string;
    }> = [];
    for (const cube of input.cubes) {
      if (cube.owner !== 'player') continue;
      // V5 Prompt 9 (A2): a degraded clothing shop sells nothing.
      if (cube.degraded) continue;
      const ownerId =
        typeof cube.privateOwnerId === 'number' && citizenById.has(cube.privateOwnerId)
          ? cube.privateOwnerId
          : null;
      const slots: Array<{ slot: SlotIndex; themeId: ThemeId | null }> = [
        { slot: 0, themeId: cube.themeId },
        { slot: 1, themeId: cube.secondThemeId },
      ];
      for (const s of slots) {
        if (s.themeId !== 'clothing_shop') continue;
        if (!staffedSlots.has(makeSlotKey(cube.id, s.slot))) continue;
        clothingShops.push({
          cubeId: cube.id,
          slot: s.slot,
          ownerId,
          key: makeSlotKey(cube.id, s.slot),
        });
      }
    }
    clothingShops.sort((a, b) => (a.cubeId !== b.cubeId ? a.cubeId - b.cubeId : a.slot - b.slot));

    if (clothingShops.length > 0) {
      for (const cid of sortedCitizenIds) {
        const citizen = getCitizens().find((c) => c.id === cid);
        if (!citizen) continue;
        if (ageYears(citizen, currentMonth) < 15) continue;
        // Buys only when he has nothing wearable on his back — clothes are
        // a need renewed by wear, not a monthly luxury drain.
        if (currentOutfit(citizen)) continue;
        // B22: the outfit costs the LIVE bourse price of clothes at
        // purchase time — never the abolished fixed 15.
        const clothingPrice = derivedClothingPrice(input.prices);
        if (citizen.wealth < clothingPrice + CLOTHING_BUY_RESERVE) continue;
        const shop = clothingShops.find(
          (s) => (chainStoreOf(s.key)?.clothes ?? 0) > 0
        );
        if (!shop) break;

        // Money movement mirrors applyLeisureSpend exactly: 30% sink to
        // the palace, 70% to the shop owner (private) or treasury (royal),
        // all through the audited transferGold — no gold is minted.
        const spend = clothingPrice;
        const ownerShare = Math.floor(spend * 0.7);
        const sinkShare = spend - ownerShare;
        let nextSlice = goldSlice;
        let ok = true;
        if (sinkShare > 0) {
          const txSink = transferGold(nextSlice, {
            from: 'citizens',
            to: 'palace',
            citizenId: cid,
            amount: sinkShare,
            kind: 'shop',
            labelAr: 'رسوم شراء ملابس',
            exact: true,
          });
          if (!txSink.ok) ok = false;
          else nextSlice = txSink.state;
        }
        if (ok && ownerShare > 0) {
          const ownerExists =
            shop.ownerId !== null && getCitizens().some((c) => c.id === shop.ownerId);
          if (ownerExists && shop.ownerId !== null) {
            if (shop.ownerId !== cid) {
              nextSlice = {
                ...nextSlice,
                citizens: (nextSlice.citizens ?? []).map((c) => {
                  if (c.id === cid) return { ...c, wealth: Math.max(0, c.wealth - ownerShare) };
                  if (c.id === shop.ownerId) return { ...c, wealth: c.wealth + ownerShare };
                  return c;
                }),
              };
            }
            privateOwnerGains += ownerShare;
          } else {
            const txRev = transferGold(nextSlice, {
              from: 'citizens',
              to: 'treasury',
              citizenId: cid,
              amount: ownerShare,
              kind: 'shop',
              labelAr: 'شراء ملابس المواطنين',
              exact: true,
            });
            if (!txRev.ok) ok = false;
            else {
              nextSlice = txRev.state;
              treasuryClothingGain += ownerShare;
            }
          }
        }
        if (!ok) continue;

        // Re-verify the shelf BEFORE committing the gold slice: money and
        // goods move together or not at all.
        const store = chainStoreOf(shop.key);
        if (!store || store.clothes <= 0) continue;
        goldSlice = nextSlice;
        store.clothes -= 1;
        nextChains.totals.clothesSoldToCitizens += 1;
        totalCitizenSpent += spend;
        stats.leisureSink += sinkShare;

        // The bought outfit goes on the citizen's back immediately. A
        // full wardrobe sheds a worn-out outfit to make room (history of
        // rags is not kept once it is truly unwearable AND replaced).
        const buyer = getCitizens().find((c) => c.id === cid);
        if (buyer) {
          const wardrobe = getWardrobe(buyer);
          const outfits = [...wardrobe.outfits];
          if (outfits.length >= MAX_OUTFITS_PER_CITIZEN) {
            const wornIdx = outfits.findIndex((o) => o.wear >= WEAR_MAX);
            if (wornIdx >= 0) outfits.splice(wornIdx, 1);
            else outfits.shift();
          }
          outfits.push(
            makePurchasedOutfit(cid, outfits.length + 1, citizen.wealth, currentMonth)
          );
          // Chain-plan element 5: buying an outfit must NOT delete the
          // citizen's shoes — the wardrobe object is replaced whole, so
          // the shoes ride along (the old code dropped them).
          const nextWardrobe = {
            outfits,
            current: outfits.length - 1,
            shoes: wardrobe.shoes ?? null,
          };
          goldSlice = {
            ...goldSlice,
            citizens: getCitizens().map((c) =>
              c.id === cid ? { ...c, wardrobe: nextWardrobe } : c
            ),
          };
        }
      }
    }

    // ── Chain Step 3, chain-plan element 5 (leather → shoes): the
    // SECOND shelf — shoes. The same shops, the same deterministic
    // order, the same money movement as outfits (30% palace sink,
    // 70% owner/treasury), the same live-price rule (the shoes price
    // of the day, derivedShoesPrice) and the same reserve. A citizen
    // buys only when he has no wearable shoes — shoes are a need
    // renewed by wear, not a monthly luxury drain. One pair at a time:
    // buying replaces the worn-out pair (the old pair is history).
    if (clothingShops.length > 0) {
      for (const cid of sortedCitizenIds) {
        const citizen = getCitizens().find((c) => c.id === cid);
        if (!citizen) continue;
        if (ageYears(citizen, currentMonth) < 15) continue;
        if (currentShoes(citizen)) continue;
        const shoesPrice = derivedShoesPrice(input.prices);
        if (citizen.wealth < shoesPrice + CLOTHING_BUY_RESERVE) continue;
        const shop = clothingShops.find(
          (s) => (chainStoreOf(s.key)?.shoes ?? 0) > 0
        );
        if (!shop) break;

        const spend = shoesPrice;
        const ownerShare = Math.floor(spend * 0.7);
        const sinkShare = spend - ownerShare;
        let nextSlice = goldSlice;
        let ok = true;
        if (sinkShare > 0) {
          const txSink = transferGold(nextSlice, {
            from: 'citizens',
            to: 'palace',
            citizenId: cid,
            amount: sinkShare,
            kind: 'shop',
            labelAr: 'رسوم شراء أحذية',
            exact: true,
          });
          if (!txSink.ok) ok = false;
          else nextSlice = txSink.state;
        }
        if (ok && ownerShare > 0) {
          const ownerExists =
            shop.ownerId !== null && getCitizens().some((c) => c.id === shop.ownerId);
          if (ownerExists && shop.ownerId !== null) {
            if (shop.ownerId !== cid) {
              nextSlice = {
                ...nextSlice,
                citizens: (nextSlice.citizens ?? []).map((c) => {
                  if (c.id === cid) return { ...c, wealth: Math.max(0, c.wealth - ownerShare) };
                  if (c.id === shop.ownerId) return { ...c, wealth: c.wealth + ownerShare };
                  return c;
                }),
              };
            }
            privateOwnerGains += ownerShare;
          } else {
            const txRev = transferGold(nextSlice, {
              from: 'citizens',
              to: 'treasury',
              citizenId: cid,
              amount: ownerShare,
              kind: 'shop',
              labelAr: 'شراء أحذية المواطنين',
              exact: true,
            });
            if (!txRev.ok) ok = false;
            else {
              nextSlice = txRev.state;
              treasuryShoesGain += ownerShare;
            }
          }
        }
        if (!ok) continue;

        // Re-verify the shelf BEFORE committing the gold slice: money
        // and goods move together or not at all.
        const store = chainStoreOf(shop.key);
        if (!store || store.shoes <= 0) continue;
        goldSlice = nextSlice;
        store.shoes -= 1;
        nextChains.totals.shoesSoldToCitizens += 1;
        totalCitizenSpent += spend;
        stats.leisureSink += sinkShare;

        // The bought pair goes on the citizen's feet immediately.
        const buyer = getCitizens().find((c) => c.id === cid);
        if (buyer) {
          const wardrobe = getWardrobe(buyer);
          const nextWardrobe = {
            ...wardrobe,
            shoes: makePurchasedShoes(cid, 1, citizen.wealth, currentMonth),
          };
          goldSlice = {
            ...goldSlice,
            citizens: getCitizens().map((c) =>
              c.id === cid ? { ...c, wardrobe: nextWardrobe } : c
            ),
          };
        }
      }
    }
  }

  // Aggregated ledger entries (royal revenue only; private owner shares are citizen-to-citizen)
  const ledgerItems: SpendingLedgerItem[] = [];
  if (treasuryFoodGain > 0) {
    ledgerItems.push({
      kind: 'shop',
      amount: treasuryFoodGain,
      labelAr: formatTransferLabelAr('citizens', 'treasury', 'مبيعات غذاء للمواطنين'),
    });
  }
  if (treasuryLeisureGain > 0) {
    ledgerItems.push({
      kind: 'shop',
      amount: treasuryLeisureGain,
      labelAr: formatTransferLabelAr(
        'citizens',
        'treasury',
        'إنفاق المواطنين: مطاعم وترفيه وفنادق'
      ),
    });
  }
  if (treasuryClothingGain > 0) {
    ledgerItems.push({
      kind: 'shop',
      amount: treasuryClothingGain,
      labelAr: formatTransferLabelAr('citizens', 'treasury', 'شراء ملابس المواطنين'),
    });
  }
  if (treasuryShoesGain > 0) {
    ledgerItems.push({
      kind: 'shop',
      amount: treasuryShoesGain,
      labelAr: formatTransferLabelAr('citizens', 'treasury', 'شراء أحذية المواطنين'),
    });
  }

  return {
    warehouse: nextWarehouse,
    gold: goldSlice.gold,
    citizens: getCitizens(),
    citizenWealth: goldSlice.citizenWealth,
    palaceOfPeople: goldSlice.palaceOfPeople,
    lastMonthStats: stats,
    lastSpentMonth: currentMonth,
    ledgerItems,
    totalCitizenSpent,
    treasuryFoodGain,
    treasuryLeisureGain,
    privateOwnerGains,
    foodUnitsSold,
    usedImports,
    importedFoodUnits,
    chains: nextChains ?? undefined,
    decisionRecords,
    foodTrips,
  };
}

/**
 * Element M1.4:
 * Pure settlement helper when online citizens purchase imported food from the Global Market.
 * Moves `buyerPays` (capped to the local palace's collected import gold) from the local Palace sink
 * to the remote Global Market sale (seller claim + World Palace); unmet remainder stays in local Palace.
 * Never called in local mode.
 */
export function settleOnlineCitizenImport(
  palaceOfPeople: PalaceOfPeople,
  buyerPays: number
): PalaceOfPeople {
  const safePaid = Math.max(0, Math.floor(buyerPays));
  return {
    ...palaceOfPeople,
    gold: Math.max(0, Math.floor(palaceOfPeople.gold) - safePaid),
  };
}
