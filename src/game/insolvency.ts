// «السوق يعضّ بالدفتر» (4-أ + 4-ب): the business bankruptcy machine.
//
// The board's design, built on the ledger that already exists: a
// private business declares three solvency states, and transitions
// are LEDGER RULES ONLY — no dice, no narrative events.
//
//   Solvent → Illiquid: the business's cash (the owner's one wallet —
//     this engine's truth: the closure sale already settles from it)
//     is below its real obligations — the next payroll's wage bill for
//     its filled seats + one production cycle's input cost at today's
//     wholesale prices — for 2 consecutive days. Rich in stock, dead
//     by timing.
//   Illiquid/Solvent → Insolvent: net equity (cash + stock at today's
//     wholesale market value − the recorded unpaid wages on its ads)
//     is negative for 3 consecutive days → FORCED LIQUIDATION through
//     the existing closure-sale settlement (closureSale.ts): stock
//     sold at market, unpaid wages paid FIRST, surplus to the owner,
//     what cannot be paid is forgiven — bankruptcy ends the claim with
//     the business. Workers are released with their state intact and
//     the owner remains a citizen who can work for a wage: nobody is
//     deleted, nothing is minted, and there is NO external buyer of
//     last resort (the board refused one as disguised minting).
//
// Cash Coverage Days (4-ب) is measured per business from its own
// books: cash ÷ average daily spend of the current month (wages +
// purchases + upkeep from privateBooks over the days elapsed); a
// business with no recorded spend yet reads the display cap.
import { BASE_BUY_PRICES, MONTH_DAYS } from './constants';
import {
  CHAIN_RECIPES,
  CHAIN_RESOURCE_KEYS,
  slotTheme,
} from './chains';
import { ageYears } from './citizens';
import {
  sellClosedBusinessStock,
  type ClosureDebt,
} from './closureSale';
import type { GoldStateSlice } from './goldLedger';
import { addCitizenMemory } from './personality';
import { wholesalePrice } from './pricing';
import { addToPrivateBooks } from './privateBooks';
import { makeSlotKey } from './production';
import { STRINGS } from './strings';
import type {
  ChainState,
  Citizen,
  Cube,
  MarketStoryEntry,
  OfficeFax,
  PriceMap,
  PrivateAd,
  PrivateSolvencyRecord,
  TradedResourceKey,
  Warehouse,
} from './types';

export const ILLIQUID_CONSECUTIVE_DAYS = 2;
export const INSOLVENT_CONSECUTIVE_DAYS = 3;
export const CASH_COVER_DISPLAY_CAP = 999;

export interface BusinessLedgerMetrics {
  /** The owner's liquid wealth — the business's cash (one wallet). */
  cash: number;
  /** Filled seats' monthly wages: the next payroll's real due. */
  wageBill: number;
  /** One production cycle's inputs at today's wholesale prices. */
  inputCost: number;
  /** wageBill + inputCost — what the cash must cover. */
  obligations: number;
  /** Store stock at today's wholesale market value (meal/drink = 0: they spoil). */
  stockValue: number;
  /** Recorded unpaid wages on the business's ads — its ledger liabilities. */
  unpaidWages: number;
  /** cash + stockValue − unpaidWages. */
  equity: number;
  /** Cash Coverage Days (4-ب), display-capped. */
  cashCoverDays: number;
}

function priceable(resource: string): resource is TradedResourceKey {
  return BASE_BUY_PRICES[resource as TradedResourceKey] !== undefined;
}

export function computeBusinessMetrics(input: {
  cube: Cube;
  owner: Citizen | undefined;
  ads: readonly PrivateAd[];
  chains: ChainState;
  prices?: PriceMap;
  day: number;
}): BusinessLedgerMetrics {
  const { cube, owner, ads, chains, prices } = input;
  const cash = owner
    ? Math.max(0, Math.floor(Number.isFinite(owner.wealth) ? owner.wealth : 0))
    : 0;

  let wageBill = 0;
  let unpaidWages = 0;
  for (const ad of ads) {
    if (ad.filledBy !== null && ad.filledBy !== undefined) {
      wageBill += Math.max(0, Math.floor(ad.wage ?? 0));
    }
    unpaidWages += Math.max(0, Math.floor(ad.unpaidWage ?? 0));
  }

  let inputCost = 0;
  let stockValue = 0;
  for (const slot of [0, 1] as const) {
    const theme = slotTheme(cube, slot);
    const recipe = theme ? CHAIN_RECIPES[theme] : undefined;
    if (recipe) {
      if (
        recipe.inputResource &&
        recipe.inputResource !== 'meal' &&
        recipe.inputResource !== 'drink' &&
        priceable(recipe.inputResource)
      ) {
        inputCost +=
          Math.max(0, recipe.inputAmount) *
          wholesalePrice(recipe.inputResource, prices);
      }
      for (const wi of recipe.warehouseInputs ?? []) {
        if (priceable(wi.resource)) {
          inputCost +=
            Math.max(0, wi.amount) * wholesalePrice(wi.resource, prices);
        }
      }
    }
    const store = chains.stores[makeSlotKey(cube.id, slot)];
    if (store) {
      for (const resource of CHAIN_RESOURCE_KEYS) {
        if (resource === 'meal' || resource === 'drink') continue;
        const amount = Math.max(0, Math.floor(store[resource] ?? 0));
        if (amount > 0 && priceable(resource)) {
          stockValue += amount * wholesalePrice(resource, prices);
        }
      }
    }
  }

  const obligations = wageBill + inputCost;
  const equity = cash + stockValue - unpaidWages;

  const books = cube.privateBooks;
  const spent = books
    ? Math.max(0, books.wages) + Math.max(0, books.purchases) + Math.max(0, books.upkeep)
    : 0;
  const daysElapsed = ((Math.max(1, Math.floor(input.day)) - 1) % MONTH_DAYS) + 1;
  const avgDailySpend = spent / daysElapsed;
  const cashCoverDays =
    avgDailySpend > 0
      ? Math.min(CASH_COVER_DISPLAY_CAP, cash / avgDailySpend)
      : cash > 0
        ? CASH_COVER_DISPLAY_CAP
        : 0;

  return {
    cash,
    wageBill,
    inputCost,
    obligations,
    stockValue,
    unpaidWages,
    equity,
    cashCoverDays,
  };
}

export interface SolvencyEvaluation {
  record: PrivateSolvencyRecord;
  transition: 'illiquid' | 'insolvent' | 'recovered' | null;
}

/** One day of the state machine for one business. Pure. */
export function evaluateBusinessSolvency(
  prev: PrivateSolvencyRecord | undefined,
  metrics: BusinessLedgerMetrics,
  day: number
): SolvencyEvaluation {
  if (prev && prev.lastDay === day) return { record: prev, transition: null };
  const short = metrics.obligations > 0 && metrics.cash < metrics.obligations;
  const negEquity = metrics.equity < 0;
  const shortDays = short ? (prev?.shortDays ?? 0) + 1 : 0;
  const negEquityDays = negEquity ? (prev?.negEquityDays ?? 0) + 1 : 0;

  let state: PrivateSolvencyRecord['state'] = prev?.state ?? 'solvent';
  let transition: SolvencyEvaluation['transition'] = null;
  if (state !== 'insolvent' && negEquityDays >= INSOLVENT_CONSECUTIVE_DAYS) {
    state = 'insolvent';
    transition = 'insolvent';
  } else if (state === 'solvent' && shortDays >= ILLIQUID_CONSECUTIVE_DAYS) {
    state = 'illiquid';
    transition = 'illiquid';
  } else if (state === 'illiquid' && !short) {
    state = 'solvent';
    transition = 'recovered';
  }

  const record: PrivateSolvencyRecord = {
    state,
    shortDays,
    negEquityDays,
    cashCoverDays: Math.round(metrics.cashCoverDays * 10) / 10,
    lastEquity: Math.floor(metrics.equity),
    sinceDay: !prev || prev.state !== state ? day : prev.sinceDay,
    lastDay: day,
  };
  return { record, transition };
}

export interface SolvencyPassInput {
  citizens: Citizen[];
  cubes: Cube[];
  privateAds: PrivateAd[];
  chains: ChainState;
  warehouse: Warehouse;
  prices?: PriceMap;
  gold: GoldStateSlice;
  day: number;
  totalMonths: number;
}

export interface SolvencyPassResult {
  citizens: Citizen[];
  cubes: Cube[];
  privateAds: PrivateAd[];
  chains: ChainState;
  warehouse: Warehouse;
  gold: GoldStateSlice;
  story: MarketStoryEntry[];
  faxes: OfficeFax[];
  liquidatedCubeIds: number[];
}

function fmt1(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/**
 * The daily solvency pass: evaluate every private business once per
 * game day, record transitions into the market-story log, and settle
 * insolvencies by forced liquidation. Idempotent per day (a business
 * whose record already carries this day is skipped), so the live tick
 * and the offline loop can both call it without double-counting.
 */
export function runDailySolvencyPass(
  input: SolvencyPassInput
): SolvencyPassResult {
  const day = Math.max(1, Math.floor(input.day));
  let citizens: Citizen[] = (input.gold.citizens ?? input.citizens).map(
    (c) => ({ ...c })
  );
  let cubes: Cube[] = input.cubes;
  let privateAds: PrivateAd[] = input.privateAds;
  let chains = input.chains;
  let warehouse = input.warehouse;
  let gold: GoldStateSlice = { ...input.gold, citizens };

  const story: MarketStoryEntry[] = [];
  const faxes: OfficeFax[] = [];
  const liquidatedCubeIds: number[] = [];

  const adsByCube = new Map<number, PrivateAd[]>();
  for (const ad of privateAds) {
    const arr = adsByCube.get(ad.cubeId);
    if (arr) arr.push(ad);
    else adsByCube.set(ad.cubeId, [ad]);
  }
  const citizenById = new Map(citizens.map((c) => [c.id, c]));

  const nextCubes = cubes.map((cube) => {
    if (cube.owner !== 'player') return cube;
    if (typeof cube.privateOwnerId !== 'number') return cube;
    if (!cube.themeId || cube.themeId === 'house') return cube;
    const ownerId = cube.privateOwnerId;
    const owner = citizenById.get(ownerId);
    if (!owner) return cube;
    const ads = adsByCube.get(cube.id) ?? [];

    const metrics = computeBusinessMetrics({
      cube,
      owner,
      ads,
      chains,
      prices: input.prices,
      day,
    });
    const { record, transition } = evaluateBusinessSolvency(
      cube.privateSolvency,
      metrics,
      day
    );

    let nextCube: Cube =
      record === cube.privateSolvency
        ? cube
        : { ...cube, privateSolvency: record };

    const baseCauses = [
      `النقد: ${metrics.cash} ذهب`,
      `الالتزامات (أجور ${metrics.wageBill} + مدخلات دورة ${metrics.inputCost}): ${metrics.obligations} ذهب`,
      `قيمة المخزون بسعر السوق: ${metrics.stockValue} ذهب`,
      `أجور متأخرة مسجلة: ${metrics.unpaidWages} ذهب`,
      `صافي المركز: ${metrics.equity} ذهب`,
      `تغطية النقد: ${fmt1(metrics.cashCoverDays)} يوم`,
    ];
    if (transition === 'illiquid') {
      story.push({
        day,
        month: input.totalMonths,
        kind: 'illiquid',
        cubeId: cube.id,
        ownerId,
        causes: [
          ...baseCauses,
          `أيام قصور متتالية: ${record.shortDays}`,
        ],
        textAr: STRINGS.marketStory.illiquid(owner.name),
      });
    }

    if (record.state !== 'insolvent') return nextCube;

    // ── Forced liquidation ──────────────────────────────────────────
    if (transition === 'insolvent') {
      story.push({
        day,
        month: input.totalMonths,
        kind: 'insolvent',
        cubeId: cube.id,
        ownerId,
        causes: [
          ...baseCauses,
          `أيام صافٍ سالب متتالية: ${record.negEquityDays}`,
        ],
        textAr: STRINGS.marketStory.insolvent(owner.name),
      });
    }
    const debts: ClosureDebt[] = ads
      .filter(
        (a) =>
          (a.unpaidWage ?? 0) > 0 && typeof a.unpaidWorkerId === 'number'
      )
      .map((a) => ({
        workerId: a.unpaidWorkerId as number,
        amount: a.unpaidWage as number,
      }));
    const sale = sellClosedBusinessStock({
      cubeId: cube.id,
      ownerId,
      chains,
      warehouse,
      cubes,
      prices: input.prices,
      gold,
      debts,
    });
    chains = sale.chains;
    warehouse = sale.warehouse;
    gold = sale.gold;
    citizens = (gold.citizens ?? citizens).map((c) => ({ ...c }));
    gold = { ...gold, citizens };
    citizenById.clear();
    for (const c of citizens) citizenById.set(c.id, c);

    // Release the seated workers with their state intact (the same
    // release the private payroll performs: job fields cleared, the
    // CV re-filed for adults — they re-enter the labour market whole).
    const releasedIds = new Set<number>();
    for (const ad of ads) {
      if (ad.filledBy !== null && ad.filledBy !== undefined) {
        releasedIds.add(ad.filledBy);
      }
    }
    if (releasedIds.size > 0) {
      citizens = citizens.map((c) => {
        if (!releasedIds.has(c.id)) return c;
        if (c.jobCubeId !== cube.id) return c;
        const released: Citizen = {
          ...c,
          jobCubeId: null,
          jobSlot: null,
          jobThemeId: null,
          employerId: null,
          jobSinceMonth: null,
        };
        if (ageYears(released, input.totalMonths) >= 14) {
          released.cvFiled = true;
          released.cvFiledMonth = input.totalMonths;
        }
        return released;
      });
      gold = { ...gold, citizens };
      citizenById.clear();
      for (const c of citizens) citizenById.set(c.id, c);
    }
    privateAds = privateAds.filter((a) => a.cubeId !== cube.id);

    const ownerAfter = citizenById.get(ownerId);
    if (ownerAfter) {
      const withMemory = addCitizenMemory(ownerAfter, {
        month: input.totalMonths,
        kind: 'job_lost',
        cubeId: cube.id,
        amount: null,
      });
      citizens = citizens.map((c) => (c.id === ownerId ? withMemory : c));
      gold = { ...gold, citizens };
      citizenById.clear();
      for (const c of citizens) citizenById.set(c.id, c);
    }

    nextCube = addToPrivateBooks(
      {
        ...nextCube,
        themeId: null,
        secondThemeId: null,
        progress: 0,
        secondProgress: 0,
        shortage: null,
        secondShortage: null,
        privateIntendedTheme: null,
        privateIdleMonths: 0,
        privateNoSaleMonths: 0,
        degraded: false,
        privateSolvency: undefined,
      },
      sale.saleTotal > 0 ? { sales: sale.saleTotal } : {}
    );
    liquidatedCubeIds.push(cube.id);
    story.push({
      day,
      month: input.totalMonths,
      kind: 'liquidated',
      cubeId: cube.id,
      ownerId,
      causes: [
        `حصيلة بيع المخزون بسعر السوق: ${sale.saleTotal} ذهب (للمخزن ${sale.crownBoughtValue} · تصدير ${sale.exportedValue})`,
        `أجور متأخرة سُددت أولاً: ${sale.debtsPaid} ذهب`,
        `ما بقي للمالك: ${sale.ownerReceived} ذهب`,
        ...(sale.unsold.length > 0
          ? [
              `بضاعة لم تُبع وبقيت للإنقاذ: ${sale.unsold
                .map((u) => `${u.amount} ${u.resource}`)
                .join('، ')}`,
            ]
          : []),
      ],
      textAr: STRINGS.marketStory.liquidated(
        owner.name,
        sale.saleTotal,
        sale.debtsPaid
      ),
    });
    faxes.push({
      id: `insolvency-${day}-${cube.id}`,
      month: input.totalMonths,
      office: 'labor',
      textAr: `صُفّي عمل ${owner.name} قسرًا بعد إعسار دفتري (صافي مركز سالب ${INSOLVENT_CONSECUTIVE_DAYS} أيام متتالية) — بيع مخزونه بسعر السوق (${sale.saleTotal} ذهب) وسُددت أجوره المتأخرة أولاً (${sale.debtsPaid} ذهب)، وعاد صاحبُه عاملًا بأجر`,
      status: 'unread',
    });
    return nextCube;
  });

  cubes = nextCubes;
  return {
    citizens,
    cubes,
    privateAds,
    chains,
    warehouse,
    gold,
    story,
    faxes,
    liquidatedCubeIds,
  };
}
