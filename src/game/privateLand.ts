import { BASE_BUY_PRICES, THEMES } from './constants';
import { derivedBuildCost } from './pricing';
import {
  computeBusinessSignals,
  getRequestableBusinessThemes,
  type BusinessSignal,
} from './businessSignals';
import {
  ageYears,
  createPoliceRecord,
  getTopAttribute,
  isValidLandRejectionReason,
  sumCitizenWealth,
  type LandRejectionReasonId,
} from './citizens';
import {
  formatTransferLabelAr,
  transferGold,
  type GoldStateSlice,
} from './goldLedger';
import { getStaffedWorkplaceSlots, scoreCitizenForTheme } from './laborOffice';
import { makeSlotKey } from './production';
import { skillLevelFor } from './skills';
import { addCitizenMemory } from './personality';
import { findPalaceCube, getCubePurchasePrice } from './production';
import type {
  BusinessSignalKind,
  BusinessSignalSource,
  ChainState,
  Citizen,
  Cube,
  LandRequest,
  LastMonthStats,
  LedgerKind,
  PalaceOfPeople,
  PoliceRecord,
  PriceMap,
  ThemeId,
  TradedResourceKey,
  Warehouse,
} from './types';

export const LAND_DENIAL_COOLDOWN_MONTHS = 3;
export const LAND_REQUEST_EXPIRY_MONTHS = 2;
/**
 * Chain Step 3, element 2: one signal may father at most two requests
 * for the same theme in one month (flood limit, plan §4).
 */
export const LAND_REQUESTS_PER_THEME_PER_MONTH = 2;
/**
 * Chain Step 3, element 2: the self-contribution threshold — a
 * requester must own at least this share of (land price + derived
 * build cost). 50%, borrowed from the istisna' self-contribution
 * logic (25% there; higher here because this is full ownership, not
 * financing). Reachability is VERIFIED in the element-10 simulation,
 * not claimed here.
 */
export const SELF_CONTRIBUTION_SHARE = 0.5;
export const PRIVATE_LAND_PRICE_MULTIPLIER = 3;
export const PRIVATE_LAND_MAX_SHARE = 0.25;
export const PRIVATE_BUILD_MAX_RETRIES = 3;

let landRequestSeq = 1;

export interface PrivateLandLedgerItem {
  kind: LedgerKind;
  amount: number;
  labelAr: string;
}

export function getOwnedCubeCount(cubes: Cube[]): number {
  let count = 0;
  for (const c of cubes) {
    if (c.owner === 'player') count += 1;
  }
  return count;
}

export function countPrivatePlots(cubes: Cube[]): number {
  let count = 0;
  for (const c of cubes) {
    if (c.owner === 'player' && typeof c.privateOwnerId === 'number') {
      count += 1;
    }
  }
  return count;
}

// Hardening 3: Uses Math.floor and live owned-cube counts so kingdom can never drift majority-private
export function getPrivatePlotCap(cubes: Cube[]): number {
  return Math.floor(getOwnedCubeCount(cubes) * PRIVATE_LAND_MAX_SHARE);
}

export function isEligiblePrivateTargetCube(
  cubes: Cube[],
  cube: Cube,
  pendingCubeIds: ReadonlySet<number>,
  palaceCubeId: number | null,
  campCubeId: number | null = null,
  embassyCubeIds?: ReadonlySet<number>
): boolean {
  if (cube.owner !== 'player') return false;
  if (cube.privateOwnerId != null) return false;
  if (cube.collateralLoanId != null) return false;
  if (cube.themeId !== null || cube.secondThemeId !== null) return false;
  if (cube.isRocky) return false;
  if (palaceCubeId !== null && cube.id === palaceCubeId) return false;
  if (campCubeId !== null && cube.id === campCubeId) return false;
  if (embassyCubeIds && embassyCubeIds.has(cube.id)) return false;
  if (pendingCubeIds.has(cube.id)) return false;
  return true;
}

/**
 * Which business a citizen intends, from his strongest attribute — the
 * wealth thresholds compare against the DERIVED build cost (B22), not
 * the anchor, so a wood-price spike really does push a man from a
 * restaurant toward a cafe. Absent prices -> the anchor cost.
 */
export function pickIntendedBusinessTheme(
  citizen: Citizen,
  availableWealth: number,
  prices?: PriceMap
): ThemeId {
  const top = getTopAttribute(citizen.attrs);
  if (top === 'social') {
    return availableWealth < derivedBuildCost('restaurant', prices) + 40 ? 'cafe' : 'restaurant';
  }
  if (top === 'intelligence') {
    return availableWealth < derivedBuildCost('hotel', prices) + 60 ? 'shop' : 'hotel';
  }
  return 'shop';
}

function manhattanDistance(a: Cube, b: Cube): number {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
}

// Element 3.5: Process pending private construction on approved empty private plots
export function processPrivateConstruction(input: {
  cubes: Cube[];
  citizens: Citizen[];
  warehouse: Warehouse;
  prices: PriceMap;
  gold: number;
  palaceOfPeople?: PalaceOfPeople;
  now?: number;
}): {
  cubes: Cube[];
  citizens: Citizen[];
  warehouse: Warehouse;
  gold: number;
  citizenWealth: number;
  palaceOfPeople: PalaceOfPeople;
  ledgerItems: PrivateLandLedgerItem[];
  importSink: number;
  builtCount: number;
  revertedCount: number;
} {
  const now = input.now ?? Date.now();
  const nextCubes = input.cubes.map((c) => ({ ...c }));
  let goldSlice: GoldStateSlice = {
    gold: Math.max(0, Math.floor(input.gold)),
    citizens: input.citizens.map((c) => ({
      ...c,
      attrs: { ...c.attrs },
      parentIds: c.parentIds ? ([c.parentIds[0], c.parentIds[1]] as [number, number]) : null,
    })),
    citizenWealth: sumCitizenWealth(input.citizens),
    palaceOfPeople: {
      ...(input.palaceOfPeople ?? { gold: 0, heldEstates: 0 }),
      gold: Math.max(0, Math.floor(input.palaceOfPeople?.gold ?? 0)),
      heldEstates: Math.max(0, Math.floor(input.palaceOfPeople?.heldEstates ?? 0)),
    },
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
  const nextWarehouse: Warehouse = { ...input.warehouse };
  let importSink = 0;
  let builtCount = 0;
  let revertedCount = 0;
  const ledgerItems: PrivateLandLedgerItem[] = [];

  const getOwner = (id: number): Citizen | undefined =>
    goldSlice.citizens?.find((c) => c.id === id);

  for (let i = 0; i < nextCubes.length; i++) {
    const cube = nextCubes[i];
    if (cube.owner !== 'player') continue;
    if (typeof cube.privateOwnerId !== 'number') continue;
    if (cube.themeId !== null || cube.secondThemeId !== null) continue;

    const owner = getOwner(cube.privateOwnerId);
    if (!owner) {
      // Owner no longer exists — revert safely to crown
      cube.privateOwnerId = null;
      cube.privateIntendedTheme = null;
      cube.privateBuildRetries = 0;
      revertedCount += 1;
      continue;
    }

    const themeId: ThemeId = cube.privateIntendedTheme ?? 'shop';
    const def = THEMES[themeId];
    // B22: the citizen's own build is charged its derived cost too —
    // the king's price and the citizen's price are one law.
    const goldCost = derivedBuildCost(themeId, input.prices);

    let warehouseCharge = 0;
    let importCharge = 0;
    const matDraws: Array<{ res: TradedResourceKey; qty: number }> = [];

    if (def.materialCosts) {
      for (const [res, needed] of Object.entries(def.materialCosts) as Array<
        [TradedResourceKey, number]
      >) {
        if (needed <= 0) continue;
        const have = Math.max(0, nextWarehouse[res] ?? 0);
        const fromWh = Math.min(have, needed);
        const missing = needed - fromWh;
        const unitPrice = input.prices[res] ?? BASE_BUY_PRICES[res] ?? 1;
        if (fromWh > 0) {
          warehouseCharge += fromWh * unitPrice;
          matDraws.push({ res, qty: fromWh });
        }
        if (missing > 0) {
          importCharge += Math.round(missing * unitPrice * 1.25);
        }
      }
    }

    const totalCost = goldCost + warehouseCharge + importCharge;
    if (owner.wealth >= totalCost) {
      let nextSlice = goldSlice;
      let paidOk = true;
      if (warehouseCharge > 0) {
        const txWh = transferGold(nextSlice, {
          from: 'citizens',
          to: 'treasury',
          citizenId: owner.id,
          amount: warehouseCharge,
          kind: 'materials',
          labelAr: 'خامات بناء خاص',
          exact: true,
        });
        paidOk = txWh.ok;
        if (txWh.ok) nextSlice = txWh.state;
      }
      const palaceAmount = goldCost + importCharge;
      if (paidOk && palaceAmount > 0) {
        const txPalace = transferGold(nextSlice, {
          from: 'citizens',
          to: 'palace',
          citizenId: owner.id,
          amount: palaceAmount,
          kind: 'build',
          labelAr: 'تكلفة بناء خاص واستيراد خامات',
          exact: true,
        });
        paidOk = txPalace.ok;
        if (txPalace.ok) nextSlice = txPalace.state;
      }

      if (paidOk) {
        goldSlice = nextSlice;
        for (const draw of matDraws) {
          nextWarehouse[draw.res] = Math.max(
            0,
            (nextWarehouse[draw.res] ?? 0) - draw.qty
          );
        }
        if (warehouseCharge > 0) {
          ledgerItems.push({
            kind: 'materials',
            amount: warehouseCharge,
            labelAr: formatTransferLabelAr('citizens', 'treasury', 'خامات بناء خاص'),
          });
        }
        importSink += importCharge;

        cube.themeId = themeId;
        cube.builtAt = now;
        cube.progress = 0;
        cube.shortage = null;
        cube.privateIntendedTheme = null;
        cube.privateBuildRetries = 0;
        builtCount += 1;
      }
    } else {
      const retries = (cube.privateBuildRetries ?? 0) + 1;
      if (retries >= PRIVATE_BUILD_MAX_RETRIES) {
        cube.privateOwnerId = null;
        cube.privateIntendedTheme = null;
        cube.privateBuildRetries = 0;
        revertedCount += 1;
      } else {
        cube.privateBuildRetries = retries;
      }
    }
  }

  return {
    cubes: nextCubes,
    citizens: goldSlice.citizens ?? input.citizens,
    warehouse: nextWarehouse,
    gold: goldSlice.gold,
    citizenWealth: goldSlice.citizenWealth,
    palaceOfPeople: goldSlice.palaceOfPeople,
    ledgerItems,
    importSink,
    builtCount,
    revertedCount,
  };
}

// Element 3.2 & 3.3: Expire unanswered requests (>2 months) & generate at most 1 new request per month
/**
 * Chain Step 3, element 2: the self-contribution threshold — the
 * wealth a requester must hold to ask for a theme on a plot.
 * 50% of (land price + DERIVED build cost, B22 — never the anchor).
 */
export function selfContributionThreshold(
  landPrice: number,
  themeId: ThemeId,
  prices?: PriceMap
): number {
  return Math.ceil(
    SELF_CONTRIBUTION_SHARE *
      (Math.max(0, Math.floor(landPrice)) + derivedBuildCost(themeId, prices))
  );
}

/**
 * Chain Step 3, element 2: the character test — ambition above
 * average (ambitious/driven, the top two steps of the axis) OR a
 * real practised skill in the theme's own profession. Skill is an
 * eligibility condition that cannot be bought.
 */
export function meetsBusinessRequesterTraits(
  citizen: Citizen,
  themeId: ThemeId
): boolean {
  const ambition = citizen.traits?.ambition;
  if (ambition === 'ambitious' || ambition === 'driven') return true;
  return skillLevelFor(citizen, themeId) > 0;
}

/** Crown slots whose crew is full — a citizen seated in one may not request. */
function computeFullCrewSlotKeys(
  cubes: Cube[],
  citizens: Citizen[],
  population: number
): Set<string> {
  const slots = getStaffedWorkplaceSlots(cubes, population);
  const seated = new Map<string, number>();
  for (const c of citizens) {
    if (c.jobCubeId === null || c.jobThemeId === null) continue;
    if (c.employerId != null) continue; // a private crew is not a crown crew
    const key = makeSlotKey(c.jobCubeId, c.jobSlot === 1 ? 1 : 0);
    seated.set(key, (seated.get(key) ?? 0) + 1);
  }
  const full = new Set<string>();
  for (const s of slots) {
    if ((seated.get(s.slotKey) ?? 0) >= s.crewSize) full.add(s.slotKey);
  }
  return full;
}

export function runMonthlyLandRequests(input: {
  cubes: Cube[];
  citizens: Citizen[];
  landRequests: LandRequest[];
  totalMonths: number;
  population: number;
  campCubeId?: number | null;
  embassyCubeIds?: ReadonlySet<number>;
  /** B22: live bourse prices for the derived build cost. */
  prices?: PriceMap;
  /** Chain Step 3, element 2: the signal engine's inputs (all optional
   * for direct callers; the monthly processor always passes them). */
  chains?: ChainState;
  warehouse?: Warehouse;
  lastMonthStats?: LastMonthStats;
  staffedSlots?: ReadonlySet<string>;
}): {
  landRequests: LandRequest[];
  generated: LandRequest[];
  expiredCount: number;
} {
  const currentMonth = Math.max(0, Math.trunc(input.totalMonths));
  const campCubeId = input.campCubeId ?? null;
  const embassyCubeIds = input.embassyCubeIds;
  const palace = findPalaceCube(input.cubes);
  const palaceCubeId = palace ? palace.id : null;

  const citizenById = new Map<number, Citizen>();
  for (const c of input.citizens) {
    citizenById.set(c.id, c);
  }

  const ownedPlotByCitizen = new Set<number>();
  for (const cube of input.cubes) {
    if (cube.owner === 'player' && typeof cube.privateOwnerId === 'number') {
      ownedPlotByCitizen.add(cube.privateOwnerId);
    }
  }

  // 1. Prune expired (>= 2 months old) or invalidated requests
  const kept: LandRequest[] = [];
  const pendingCubeIds = new Set<number>();
  const pendingCitizenIds = new Set<number>();
  let expiredCount = 0;

  for (const req of input.landRequests) {
    const ageMonths = currentMonth - req.month;
    if (ageMonths >= LAND_REQUEST_EXPIRY_MONTHS) {
      expiredCount += 1;
      continue;
    }
    const cit = citizenById.get(req.citizenId);
    const cube = input.cubes[req.cubeId];
    if (
      !cit ||
      ownedPlotByCitizen.has(cit.id) ||
      !cube ||
      cube.owner !== 'player' ||
      cube.privateOwnerId != null ||
      cube.themeId !== null ||
      cube.secondThemeId !== null ||
      cube.isRocky ||
      (palaceCubeId !== null && cube.id === palaceCubeId) ||
      (campCubeId !== null && cube.id === campCubeId) ||
      (embassyCubeIds && embassyCubeIds.has(cube.id)) ||
      pendingCubeIds.has(cube.id) ||
      pendingCitizenIds.has(cit.id)
    ) {
      expiredCount += 1;
      continue;
    }
    kept.push(req);
    pendingCubeIds.add(cube.id);
    pendingCitizenIds.add(cit.id);
  }

  // 2. Cap check: privatePlots < floor(ownedCubes * 0.25)
  const privatePlots = countPrivatePlots(input.cubes);
  const cap = getPrivatePlotCap(input.cubes);
  if (privatePlots >= cap) {
    return { landRequests: kept, generated: [], expiredCount };
  }

  // Collect all currently eligible target cubes
  const eligibleCubes = input.cubes.filter((cube) =>
    isEligiblePrivateTargetCube(
      input.cubes,
      cube,
      pendingCubeIds,
      palaceCubeId,
      campCubeId,
      embassyCubeIds
    )
  );
  if (eligibleCubes.length === 0) {
    return { landRequests: kept, generated: [], expiredCount };
  }

  // 3. Chain Step 3, element 2: signals first — a request is born
  // from a named real shortage, never from a generic motive. With no
  // signal there is no request, however rich or clever a citizen is.
  const signals: BusinessSignal[] =
    input.chains && input.warehouse && input.lastMonthStats && input.staffedSlots
      ? computeBusinessSignals({
          cubes: input.cubes,
          chains: input.chains,
          warehouse: input.warehouse,
          citizens: input.citizens,
          totalMonths: currentMonth,
          lastMonthStats: input.lastMonthStats,
          staffedSlots: input.staffedSlots,
          // Chain-plan element 4 (flax): the weaver's stall names the
          // cheaper fiber's farm by live bourse price.
          prices: input.prices,
        })
      : [];
  if (signals.length === 0) {
    return { landRequests: kept, generated: [], expiredCount };
  }

  const fullCrewSlotKeys = computeFullCrewSlotKeys(
    input.cubes,
    input.citizens,
    input.population
  );

  const generated: LandRequest[] = [];
  const themeMonthCount = new Map<ThemeId, number>();
  for (const r of kept) {
    if (r.month === currentMonth) {
      themeMonthCount.set(
        r.businessThemeId,
        (themeMonthCount.get(r.businessThemeId) ?? 0) + 1
      );
    }
  }

  for (const signal of signals) {
    const theme = signal.themeId;
    if ((themeMonthCount.get(theme) ?? 0) >= LAND_REQUESTS_PER_THEME_PER_MONTH) {
      continue;
    }

    interface Candidate {
      citizen: Citizen;
      targetCube: Cube;
      price: number;
      skill: number;
    }
    const candidates: Candidate[] = [];
    for (const c of input.citizens) {
      if (ageYears(c, currentMonth) < 18) continue;
      if (ownedPlotByCitizen.has(c.id)) continue;
      if (pendingCitizenIds.has(c.id)) continue;
      // The denial cooldown is per-THEME (element 2): a refusal for a
      // mill does not silence the same citizen's bakery request. A
      // theme-less denial (pre-element-2 saves) still silences all.
      if (
        typeof c.deniedLandMonth === 'number' &&
        currentMonth - c.deniedLandMonth < LAND_DENIAL_COOLDOWN_MONTHS &&
        (c.deniedLandTheme == null || c.deniedLandTheme === theme)
      ) {
        continue;
      }
      // Not seated in a full crown crew. A private employee is not in
      // a crown crew at all, so the rule does not silence him.
      if (c.jobCubeId !== null && c.jobThemeId !== null) {
        const key = makeSlotKey(c.jobCubeId, c.jobSlot === 1 ? 1 : 0);
        if (fullCrewSlotKeys.has(key)) continue;
      }
      // The work signal is for the jobless: its requester must be
      // jobless, or the signal's point (give the unemployed a
      // business) is lost to an employed citizen.
      if (
        signal.kind === 'work' &&
        (c.jobCubeId !== null || c.employerId != null)
      ) {
        continue;
      }
      if (!meetsBusinessRequesterTraits(c, theme)) continue;

      // Target cube = eligible cube nearest to his home cube (fallback to palace)
      const refCube =
        (c.homeCubeId !== null ? input.cubes[c.homeCubeId] : null) ?? palace;
      const sortedTargets = [...eligibleCubes].sort((a, b) => {
        if (refCube) {
          const da = manhattanDistance(a, refCube);
          const db = manhattanDistance(b, refCube);
          if (da !== db) return da - db;
        }
        return a.id - b.id;
      });
      const targetCube = sortedTargets[0];
      if (!targetCube) continue;

      const price =
        PRIVATE_LAND_PRICE_MULTIPLIER * getCubePurchasePrice(input.cubes, targetCube);
      // Self-contribution: 50% of (land price + derived build cost).
      if (c.wealth < selfContributionThreshold(price, theme, input.prices)) {
        continue;
      }

      candidates.push({
        citizen: c,
        targetCube,
        price,
        skill: skillLevelFor(c, theme),
      });
    }

    if (candidates.length === 0) continue;

    // The skilled unemployed outranks the rich unskilled: skill first,
    // then wealth, then id (deterministic).
    candidates.sort((a, b) => {
      if (b.skill !== a.skill) return b.skill - a.skill;
      if (b.citizen.wealth !== a.citizen.wealth) {
        return b.citizen.wealth - a.citizen.wealth;
      }
      return a.citizen.id - b.citizen.id;
    });

    const best = candidates[0];
    landRequestSeq += 1;
    const buildCost = derivedBuildCost(theme, input.prices);
    const newReq: LandRequest = {
      id: `lreq-${currentMonth}-${best.citizen.id}-${landRequestSeq}`,
      citizenId: best.citizen.id,
      cubeId: best.targetCube.id,
      price: best.price,
      month: currentMonth,
      businessThemeId: theme,
      signal: signal.kind,
      source: signal.source,
      reasonAr: signal.reasonAr,
      selfContribution: best.citizen.wealth,
      totalCost: best.price + buildCost,
      crewNeeded: THEMES[theme]?.workers ?? 1,
    };
    generated.push(newReq);
    pendingCitizenIds.add(best.citizen.id);
    pendingCubeIds.add(best.targetCube.id);
    themeMonthCount.set(theme, (themeMonthCount.get(theme) ?? 0) + 1);
  }

  return {
    landRequests: [...kept, ...generated],
    generated,
    expiredCount,
  };
}

// Element 3.4: Resolve pending land request (Approve or Reject)
// Hardening 3: consumes request atomically, uses stored request.price, re-validates all invariants
export function resolveLandRequest(input: {
  cubes: Cube[];
  citizens: Citizen[];
  landRequests: LandRequest[];
  policeRecords: PoliceRecord[];
  gold: number;
  totalMonths: number;
  requestId: string;
  approve: boolean;
  campCubeId?: number | null;
  /**
   * Chain Step 3, element 2: the king's ready-made rejection reason.
   * Recorded on the citizen and drives the per-theme cooldown. When
   * absent (or forged) it defaults to 'not_needed' — a rejection is
   * never recorded reason-less. The reason picker itself is the
   * element-9 UI pass; until then the default is recorded honestly.
   */
  rejectReason?: string;
}): {
  cubes: Cube[];
  citizens: Citizen[];
  landRequests: LandRequest[];
  policeRecords: PoliceRecord[];
  gold: number;
  citizenWealth: number;
  resolved: boolean;
  approved: boolean;
  ledgerItem: PrivateLandLedgerItem | null;
} {
  const reqIndex = input.landRequests.findIndex((r) => r.id === input.requestId);
  if (reqIndex === -1) {
    return {
      cubes: input.cubes,
      citizens: input.citizens,
      landRequests: input.landRequests,
      policeRecords: input.policeRecords,
      gold: input.gold,
      citizenWealth: sumCitizenWealth(input.citizens),
      resolved: false,
      approved: false,
      ledgerItem: null,
    };
  }

  const req = input.landRequests[reqIndex];
  const remainingRequests = input.landRequests.filter((r) => r.id !== req.id);
  const currentMonth = Math.max(0, Math.trunc(input.totalMonths));

  if (!input.approve) {
    // Chain Step 3, element 2: a rejection is recorded with its theme
    // and reason — the cooldown that follows applies only to later
    // requests for the SAME theme.
    const reason: LandRejectionReasonId = isValidLandRejectionReason(
      input.rejectReason
    )
      ? input.rejectReason
      : 'not_needed';
    const nextCitizens = input.citizens.map((c) =>
      c.id === req.citizenId
        ? addCitizenMemory(
            {
              ...c,
              deniedLandMonth: currentMonth,
              deniedLandTheme: req.businessThemeId,
              deniedLandReason: reason,
            },
            {
              month: currentMonth,
              kind: 'land_denied',
              cubeId: req.cubeId,
              amount: null,
            }
          )
        : c
    );
    return {
      cubes: input.cubes,
      citizens: nextCitizens,
      landRequests: remainingRequests,
      policeRecords: input.policeRecords,
      gold: input.gold,
      citizenWealth: sumCitizenWealth(nextCitizens),
      resolved: true,
      approved: false,
      ledgerItem: null,
    };
  }

  // Re-validate before approval (Hardening 3)
  const citizen = input.citizens.find((c) => c.id === req.citizenId);
  const cube = input.cubes[req.cubeId];
  const palace = findPalaceCube(input.cubes);
  const alreadyOwnsPlot = input.cubes.some(
    (c) => c.owner === 'player' && c.privateOwnerId === req.citizenId
  );
  const capReached =
    countPrivatePlots(input.cubes) >= getPrivatePlotCap(input.cubes);

  const isValid =
    Boolean(citizen) &&
    citizen!.wealth >= req.price &&
    !alreadyOwnsPlot &&
    Boolean(cube) &&
    cube.owner === 'player' &&
    cube.privateOwnerId == null &&
    cube.collateralLoanId == null &&
    cube.themeId === null &&
    cube.secondThemeId === null &&
    !cube.isRocky &&
    (!palace || cube.id !== palace.id) &&
    (input.campCubeId == null || cube.id !== input.campCubeId) &&
    !capReached;

  if (!isValid || !citizen || !cube) {
    // Request lapses silently
    return {
      cubes: input.cubes,
      citizens: input.citizens,
      landRequests: remainingRequests,
      policeRecords: input.policeRecords,
      gold: input.gold,
      citizenWealth: sumCitizenWealth(input.citizens),
      resolved: true,
      approved: false,
      ledgerItem: null,
    };
  }

  const slice: GoldStateSlice = {
    gold: Math.max(0, Math.floor(input.gold)),
    citizens: input.citizens,
    citizenWealth: sumCitizenWealth(input.citizens),
    palaceOfPeople: { gold: 0, heldEstates: 0 },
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
  const saleLabel = `بيع أرض للمواطن ${citizen.name}`;
  const tx = transferGold(slice, {
    from: 'citizens',
    to: 'treasury',
    citizenId: citizen.id,
    amount: req.price,
    kind: 'land',
    labelAr: saleLabel,
    exact: true,
  });
  if (!tx.ok) {
    return {
      cubes: input.cubes,
      citizens: input.citizens,
      landRequests: remainingRequests,
      policeRecords: input.policeRecords,
      gold: input.gold,
      citizenWealth: sumCitizenWealth(input.citizens),
      resolved: true,
      approved: false,
      ledgerItem: null,
    };
  }

  const rawNextCitizens = tx.state.citizens ?? input.citizens;
  const nextCitizens = rawNextCitizens.map((c) =>
    c.id === citizen.id
      ? addCitizenMemory(
          {
            ...c,
            // Bought land: no denial stands against this citizen any more.
            deniedLandMonth: null,
            deniedLandTheme: null,
            deniedLandReason: null,
          },
          {
            month: currentMonth,
            kind: 'land_bought',
            cubeId: cube.id,
            amount: req.price,
          }
        )
      : c
  );

  const nextCubes = input.cubes.map((c) =>
    c.id === cube.id
      ? {
          ...c,
          privateOwnerId: citizen.id,
          privateIntendedTheme: req.businessThemeId,
          privateBuildRetries: 0,
        }
      : c
  );

  // Prune any other pending requests for the same cube or same citizen
  const prunedRequests = remainingRequests.filter(
    (r) => r.cubeId !== cube.id && r.citizenId !== citizen.id
  );

  const policeRec = createPoliceRecord(
    currentMonth,
    'land_sale',
    `بيع الأرض (${cube.row + 1}، ${cube.col + 1}) للمواطن ${citizen.name} بمبلغ ${req.price} ذهب`,
    [citizen.id]
  );

  return {
    cubes: nextCubes,
    citizens: nextCitizens,
    landRequests: prunedRequests,
    policeRecords: [...input.policeRecords, policeRec],
    gold: tx.state.gold,
    citizenWealth: tx.state.citizenWealth,
    resolved: true,
    approved: true,
    ledgerItem: {
      kind: 'land',
      amount: tx.moved,
      labelAr: formatTransferLabelAr('citizens', 'treasury', saleLabel),
    },
  };
}

// Hardening 3: Clear privateOwnerId pointing at non-existent/duplicate citizens on hydrate
export function sanitizePrivateLandOnHydrate(
  cubes: Cube[],
  citizens: Citizen[],
  rawRequests: LandRequest[] | undefined
): { cubes: Cube[]; landRequests: LandRequest[] } {
  const livingIds = new Set<number>(citizens.map((c) => c.id));
  const seenOwners = new Set<number>();
  const cap = getPrivatePlotCap(cubes);

  const cleanCubes = cubes.map((cube) => {
    const rawOwner = cube.privateOwnerId;
    if (
      cube.owner === 'player' &&
      typeof rawOwner === 'number' &&
      livingIds.has(rawOwner) &&
      !seenOwners.has(rawOwner) &&
      seenOwners.size < cap
    ) {
      seenOwners.add(rawOwner);
      return {
        ...cube,
        privateOwnerId: rawOwner,
        privateIntendedTheme: cube.privateIntendedTheme ?? null,
        privateBuildRetries:
          typeof cube.privateBuildRetries === 'number'
            ? Math.max(0, Math.floor(cube.privateBuildRetries))
            : 0,
      };
    }
    if (
      cube.privateOwnerId !== null ||
      cube.privateIntendedTheme !== null ||
      cube.privateBuildRetries !== 0
    ) {
      return {
        ...cube,
        privateOwnerId: null,
        privateIntendedTheme: null,
        privateBuildRetries: 0,
      };
    }
    return cube;
  });

  const cleanRequests: LandRequest[] = [];
  if (Array.isArray(rawRequests)) {
    const usedCubes = new Set<number>();
    const usedCitizens = new Set<number>();
    for (const r of rawRequests) {
      if (!r || typeof r !== 'object') continue;
      if (
        typeof r.id !== 'string' ||
        typeof r.citizenId !== 'number' ||
        typeof r.cubeId !== 'number' ||
        typeof r.price !== 'number' ||
        r.price <= 0 ||
        typeof r.month !== 'number' ||
        !(r.businessThemeId in THEMES)
      ) {
        continue;
      }
      if (!livingIds.has(r.citizenId) || seenOwners.has(r.citizenId)) continue;
      const cube = cleanCubes[r.cubeId];
      if (!cube || cube.owner !== 'player' || cube.privateOwnerId != null) continue;
      if (cube.themeId !== null || cube.secondThemeId !== null || cube.isRocky) continue;
      if (usedCubes.has(r.cubeId) || usedCitizens.has(r.citizenId)) continue;
      usedCubes.add(r.cubeId);
      usedCitizens.add(r.citizenId);
      // Chain Step 3, element 2: pre-signal requests (no signal fields)
      // stay valid with neutral legacy defaults — the reason sentence
      // says exactly that they predate the signal engine. Forged
      // signal/source values fall back to the same legacy defaults;
      // numbers are floored and clamped to >= 0.
      const rawSignal = r as Partial<LandRequest>;
      const validSignals: Array<BusinessSignalKind> = [
        'food',
        'work',
        'service',
        'leisure',
      ];
      const validSources: Array<BusinessSignalSource> = [
        'unemployment',
        'stall',
        'unmet_demand',
        'missing_link',
        'missing_service',
        'legacy',
      ];
      const citizenNow = citizens.find((c) => c.id === r.citizenId);
      cleanRequests.push({
        id: r.id,
        citizenId: r.citizenId,
        cubeId: r.cubeId,
        price: Math.floor(r.price),
        month: Math.trunc(r.month),
        businessThemeId: r.businessThemeId,
        signal:
          typeof rawSignal.signal === 'string' &&
          (validSignals as string[]).includes(rawSignal.signal)
            ? (rawSignal.signal as BusinessSignalKind)
            : 'work',
        source:
          typeof rawSignal.source === 'string' &&
          (validSources as string[]).includes(rawSignal.source)
            ? (rawSignal.source as BusinessSignalSource)
            : 'legacy',
        reasonAr:
          typeof rawSignal.reasonAr === 'string' &&
          rawSignal.reasonAr.trim().length > 0
            ? rawSignal.reasonAr
            : 'طلب قُدّم قبل ربط الطلبات بإشارات النقص',
        selfContribution:
          typeof rawSignal.selfContribution === 'number' &&
          Number.isFinite(rawSignal.selfContribution)
            ? Math.max(0, Math.floor(rawSignal.selfContribution))
            : Math.max(0, Math.floor(citizenNow?.wealth ?? 0)),
        totalCost:
          typeof rawSignal.totalCost === 'number' &&
          Number.isFinite(rawSignal.totalCost)
            ? Math.max(0, Math.floor(rawSignal.totalCost))
            : Math.floor(r.price) +
              derivedBuildCost(r.businessThemeId),
        crewNeeded:
          typeof rawSignal.crewNeeded === 'number' &&
          Number.isFinite(rawSignal.crewNeeded)
            ? Math.max(0, Math.floor(rawSignal.crewNeeded))
            : THEMES[r.businessThemeId]?.workers ?? 1,
      });
    }
  }

  return { cubes: cleanCubes, landRequests: cleanRequests };
}
