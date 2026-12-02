import {
  createEmptyTradeVolumes,
  createInitialPrices,
  createInitialWarehouse,
  GRID_SIZE,
  FOOD_PER_PERSON_PER_DAY,
  getStorageHeadroom,
  LEVEL_1_FOOD_TARGET,
  LEVEL_1_SATISFACTION_TARGET,
  LEVEL_2_CUBES_TARGET,
  LEVEL_2_GOLD_TARGET,
  LEVEL_2_POPULATION_TARGET,
  MAX_CLOUD_CLAIM_PER_COLLECT,
  MAX_LEDGER_ENTRIES,
  MAX_PLAUSIBLE_TOTAL_MONTHS,
  VALVE_CONSTRUCTION_MONTHLY_CAP,
  MAX_VISA_ARRIVALS_PER_ACTION,
  MAX_WAREHOUSE_STOCK,
  MONTH_DAYS,
  OBJECTIVE_REWARDS,
  SEEDED_ROCKY_COORDS,
  SEEDED_VILLAGE_COORDS,
  START_OWNED_MIN_COL,
  START_OWNED_MIN_ROW,
  STARTING_CROPS,
  STARTING_DAY,
  STARTING_GOLD,
  STARTING_HOUSES_COL,
  STARTING_HOUSES_ROW,
  STARTING_PALACE_COL,
  STARTING_PALACE_ROW,
  STARTING_POPULATION,
  STARTING_REPUTATION,
  GENESIS_MINIMUM_WAGE_GOLD,
  ISTISNA_COLLATERAL_ID,
  MINIMUM_WAGE_DECREE_MAX,
  MINIMUM_WAGE_DECREE_MIN,
  SALARY_SWITCH_LOCK_MONTHS,
  STARTING_WATER,
  THEMES,
  TOTAL_CUBES,
  VILLAGE_JOIN_MIN_REPUTATION,
  VILLAGE_JOIN_REQUIRED_DAYS,
  VILLAGE_NAMES,
} from './constants';
import { appendOrMergeFaxes, sanitizeOfficeFaxesOnHydrate } from './advisor';
import {
  sanitizeArrivalCampOnHydrate,
  syncArrivalCamp,
} from './arrivalCamp';
import {
  BANK_START_GOLD,
  PALACE_START_GOLD,
  TRUST_START,
  bankLoanMigrationRefundDue,
  executeBuybackCube,
  executeRepayLoanFull,
  executeTakeLoan,
  sanitizeBankCubesOnHydrate,
  sanitizeBankLoansOnHydrate,
  sanitizePeoplesBankOnHydrate,
} from './bank';
import {
  applyConstructionFunding,
  createConstructionIstisna,
  describeFundingSourcesAr,
  executeActivateIstisna,
  executeRepayIstisnaFull,
  istisnaOverdue,
  planConstructionFunding,
  sanitizeConstructionIstisnaOnHydrate,
} from './construction';
import { derivedBuildCost } from './pricing';
import {
  capPopulationForHydrate,
  cleanAmount,
  cleanDayAndMonths,
  cleanStock,
  cleanSignedAmount,
  cleanVillagesJoined,
  sanitizePricesOnHydrate,
  sanitizeReservedOnHydrate,
  sanitizeTradeVolumesOnHydrate,
  sanitizeWarehouseOnHydrate,
} from './cleanAmounts';
import { verifySaveIntegrity } from './saveIntegrity';
import {
  advanceClock,
  CLOCK_CONSTANTS,
  createInitialClock,
  sanitizeClockOnHydrate,
} from './clock';
import {
  generateInitialCitizens,
  reconcileCitizens,
  sanitizeCitizensOnHydrate,
  sumCitizenWealth,
} from './citizens';
import {
  addCitizenMemory,
  computeKingdomCulturePressure,
} from './personality';
import {
  getGrossPayrollBase,
  logDecree,
  sanitizeDecreesOnHydrate,
} from './decrees';
import {
  computeBourseCoverDays,
  computeInflationIndex,
  executeTrade,
  getEffectiveBuyPrice,
  pushBourseDayHistory,
  pushBourseSoldHistory,
  rolloverBoursePrices,
  sanitizeBourseHistoryOnHydrate,
  sanitizeCoverDaysOnHydrate,
} from './economy';
import {
  appendMarketStory,
  buildPriceMoveEntries,
  buildScarcityEntries,
  sanitizeMarketStoryOnHydrate,
} from './marketStory';
import { runDailySolvencyPass } from './insolvency';
import {
  appendGoldLedgerEntry,
  createOpeningEndowmentLedger,
  syncGoldLedgerCounter,
  transferGold,
} from './goldLedger';
import { runMonthlyProcessor } from './monthlyProcessor';
import {
  migrateMinimumWageGold,
  sanitizeSalarySystemOnHydrate,
} from './payroll';
import {
  settleDailyWageDay,
  sweepExitedCitizenSilver,
} from './wageSettlement';
import { purseAdd, SILVER_PER_GOLD } from './silver';
import {
  acceptShareOffer,
  cancelShareOffer,
  createShareOffer,
  sanitizeAssetSharesOnHydrate,
  sanitizeResidenceRight,
  sanitizeShareOffersOnHydrate,
  type ShareTradingSlice,
} from './assetShares';
import {
  sanitizeCultureOnHydrate,
  sanitizeDecisionLogOnHydrate,
} from './priors';
import { sanitizeMizanSnapshotsOnHydrate } from './mizanDetectors';
import {
  genesisWagePressure,
  sanitizeWagePressureOnHydrate,
} from './wagePressure';
import {
  sanitizeEternalRecordOnHydrate,
  sanitizePalaceOfPeopleOnHydrate,
} from './mortality';
import { aggregateDailyFood, appendNeedHistory7 } from './needs';
import {
  recordPopulationCauses,
  repairHouseholdLinksOnHydrate,
  sanitizePopulationLedgerOnHydrate,
} from './family';
import {
  createEmptyHealthState,
  sanitizeHealthStateOnHydrate,
} from './health';
import {
  sanitizeCemeteryOnHydrate,
  sanitizeEstatesOnHydrate,
  sanitizeTrustsOnHydrate,
  sanitizeTrustsSilverOnHydrate,
  shareManagerScore,
} from './inheritance';
import {
  applyArrearsPenalty,
  computeNeedsAndSatisfaction,
  getTotalFood,
  processDayRolloverPeople,
} from './people';
import {
  appendPrayerLog,
  detectPrayerCrossing,
  getStaffedMosqueCubes,
  PRAYER_BUFF_DURATION_MINUTES,
  PRAYER_SESSION_MAX_MINUTES,
  sanitizeLastPrayerTriggerKeyOnHydrate,
  sanitizePrayerBonusPoolOnHydrate,
  sanitizePrayerLogOnHydrate,
  selectPrayerAttendees,
  totalGameMinutes,
} from './prayer';
import {
  cleanupEmigratedPrivateOwners,
  syncPrivateAds,
} from './privateJobs';
import {
  resolveLandRequest,
  sanitizePrivateLandOnHydrate,
} from './privateLand';
import {
  advanceProductionTick,
  canPlaceThemeOnCube,
  checkMaterialCosts,
  getCubePurchasePrice,
  isAdjacentToOwned,
  isPurchasableNeutralCube,
  sanitizeCubesOnHydrate,
  validateBulkCubePurchase,
} from './production';
import {
  advanceChainTick,
  capHideToDocumentedCycles,
  createEmptyChainState,
  sanitizeChainStateOnHydrate,
} from './chains';
import { sellClosedBusinessStock } from './closureSale';
import { addToPrivateBooks } from './privateBooks';
import {
  computeProvinces,
  createProvinceEvent,
  diffProvincesForEvents,
  findProvinceForCube,
  formatProvinceTitle,
  PALACE_PROVINCE_NAME,
  recordProvinceEvents,
  sanitizeProvinceEventsOnHydrate,
} from './provinces';
import { clearSavedGame } from './save';
import {
  createZeroLastMonthStats,
  settleOnlineCitizenImport,
} from './spending';
import { STRINGS, nameOrFallbackAr } from './strings';
import {
  canActivatePackage,
  canSetBuildingVariant,
  claimPackage,
  DEFAULT_VISUAL_SELECTION,
  isPackageId,
  sanitizeVisualSelectionOnHydrate,
  type PackageId,
  type VisualSelection,
} from './themePackages';
import {
  computeTaxMoodDelta,
  DEFAULT_TAX_POLICY,
  normalizeTaxPolicy,
  projectTaxPolicyMonthlyImpact,
  sanitizeTaxPolicyOnHydrate,
} from './taxPolicy';
import type {
  AudioCue,
  ConstructionIstisna,
  Cube,
  EmbassyPlotMarker,
  GameState,
  LastMonthStats,
  LedgerEntry,
  LedgerKind,
  ObjectiveState,
  OfficeFaxStatus,
  PastureAnimalType,
  PersistedSaveData,
  PriceMap,
  PrivateAd,
  Province,
  ProvinceEvent,
  SalarySystemMode,
  SalarySystemState,
  SlotIndex,
  TaxPolicyMode,
  ThemeId,
  ToastItem,
  ToastTone,
  TradedResourceKey,
  VisaGrantRecord,
} from './types';
import {
  applyVisaArrivalsLocally,
  applyVisaDepartureLocally,
} from './visas';
import { sanitizeEmbassyPlotsOnHydrate } from '../net/worldEmbassies';
import type { CitizenSnapshot } from '../net/worldTypes';

let toastCounter = 1;
let audioCounter = 1;
let prayerSessionCounter = 1;
let ledgerCounter = 1;

function createToast(
  message: string,
  tone: ToastTone,
  focusCubeId?: number
): ToastItem {
  toastCounter += 1;
  return { id: `toast-${toastCounter}`, message, tone, focusCubeId };
}

function appendToasts(existing: ToastItem[], additions: ToastItem[]): ToastItem[] {
  if (additions.length === 0) return existing;
  return [...existing, ...additions].slice(-3);
}

function appendLedger(
  existing: LedgerEntry[],
  day: number,
  kind: LedgerKind,
  amount: number,
  labelAr: string
): LedgerEntry[] {
  return appendGoldLedgerEntry(existing, day, kind, amount, labelAr);
}

// Mega-audit Tier 2 (S3): arrears cost a proportional satisfaction
// penalty (people.ts) instead of the old binary cap at 50 that pinned
// every indebted kingdom to the same number.
function applyArrearsCap(
  satisfaction: number,
  arrears: number,
  population: number
): number {
  return applyArrearsPenalty(satisfaction, arrears, population);
}

// Board queue #2: overdue Istisna installments are real unpaid
// obligations of the crown, so they ride the SAME proportional
// arrears channel as unpaid wages wherever satisfaction is
// recomputed — but they are never stored INTO state.arrears (that
// pool is wages owed to citizens and is paid out to them; the
// Istisna is owed to the bank and settles there).
function arrearsWithIstisna(
  arrears: number,
  istisna: ConstructionIstisna | undefined
): number {
  return arrears + istisnaOverdue(istisna);
}

function numArraysEqual(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function provincesEqual(a: Province[], b: Province[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const pa = a[i];
    const pb = b[i];
    if (
      pa.id !== pb.id ||
      pa.centerCubeId !== pb.centerCubeId ||
      pa.nameAr !== pb.nameAr ||
      pa.color !== pb.color ||
      pa.houseCount !== pb.houseCount ||
      pa.population !== pb.population ||
      pa.staffedWorkplaces !== pb.staffedWorkplaces ||
      pa.privatePlots !== pb.privatePlots ||
      !numArraysEqual(pa.cubeIds, pb.cubeIds) ||
      !numArraysEqual(pa.landCubeIds, pb.landCubeIds) ||
      !numArraysEqual(pa.seaCubeIds, pb.seaCubeIds)
    ) {
      return false;
    }
  }
  return true;
}

function createInitialObjectives(): ObjectiveState[] {
  return [
    {
      id: 'build_sea',
      level: 1,
      completed: false,
      rewardGold: OBJECTIVE_REWARDS.build_sea,
    },
    {
      id: 'build_farm',
      level: 1,
      completed: false,
      rewardGold: OBJECTIVE_REWARDS.build_farm,
    },
    {
      id: 'hold_30_food',
      level: 1,
      completed: false,
      rewardGold: OBJECTIVE_REWARDS.hold_30_food,
    },
    {
      id: 'reach_60_satisfaction',
      level: 1,
      completed: false,
      rewardGold: OBJECTIVE_REWARDS.reach_60_satisfaction,
    },
    {
      id: 'reach_25_pop',
      level: 2,
      completed: false,
      rewardGold: OBJECTIVE_REWARDS.reach_25_pop,
    },
    {
      id: 'own_15_cubes',
      level: 2,
      completed: false,
      rewardGold: OBJECTIVE_REWARDS.own_15_cubes,
    },
    {
      id: 'hold_200_gold',
      level: 2,
      completed: false,
      rewardGold: OBJECTIVE_REWARDS.hold_200_gold,
    },
    {
      // Mega-audit Tier 4 (D6): the dead deserve a cemetery — a
      // level-2 duty next to the other growth objectives.
      id: 'build_cemetery',
      level: 2,
      completed: false,
      rewardGold: OBJECTIVE_REWARDS.build_cemetery,
    },
  ];
}

export function createInitialCubes(now: number): Cube[] {
  const rockySet = new Set(SEEDED_ROCKY_COORDS.map(([r, c]) => `${r},${c}`));
  const villageMap = new Map<string, string>();
  SEEDED_VILLAGE_COORDS.forEach(([r, c], idx) => {
    villageMap.set(`${r},${c}`, VILLAGE_NAMES[idx % VILLAGE_NAMES.length]);
  });

  const cubes: Cube[] = [];
  for (let row = 0; row < GRID_SIZE; row++) {
    for (let col = 0; col < GRID_SIZE; col++) {
      const id = row * GRID_SIZE + col;
      const key = `${row},${col}`;
      const isOwned =
        row >= START_OWNED_MIN_ROW && col >= START_OWNED_MIN_COL;
      const isPalace =
        row === STARTING_PALACE_ROW && col === STARTING_PALACE_COL;
      const isStartingHouses =
        row === STARTING_HOUSES_ROW && col === STARTING_HOUSES_COL;
      const villageName = !isOwned ? villageMap.get(key) ?? null : null;

      cubes.push({
        id,
        row,
        col,
        owner: isOwned ? 'player' : 'neutral',
        themeId: isPalace ? 'palace' : isStartingHouses ? 'house' : null,
        secondThemeId: isStartingHouses ? 'house' : null,
        builtAt: isPalace || isStartingHouses ? now : null,
        secondBuiltAt: isStartingHouses ? now : null,
        progress: 0,
        secondProgress: 0,
        shortage: null,
        secondShortage: null,
        isRocky: rockySet.has(key),
        isVillage: villageName !== null,
        villageName,
        villageLoyaltyDays: 0,
        privateOwnerId: null,
        privateIntendedTheme: null,
        privateBuildRetries: 0,
      });
    }
  }
  return cubes;
}

// ── Mega-audit Tier 2 (S7): genesis endowment variance ──────────────────
// The owner's design: kingdoms should begin under DIFFERENT circumstances
// («زي حظ كده» — luck in circumstances, never rigged outcomes). Every
// other kingdom in the audit started from the identical endowment, so
// five opposite kings were also fighting identical luck. A seeded new
// game now rolls its opening endowment inside honest bands around the
// classic values. The bands are anchor-safe BY CONSTRUCTION: food never
// drops below the 1.2 coverage cap the fresh satisfaction score already
// saturates at (crops >= 12 for 10 citizens), and water never drops
// below 1 unit per citizen — so a FRESH kingdom's satisfaction is
// exactly 85 for every seed, while its treasury, stores and reputation
// genuinely differ. Gold stays conserved: the rolled amounts are what
// the opening endowment ledger records, nothing is minted later.
// With NO seed the classic endowment is returned untouched, so every
// existing test and tool that builds a fresh state keeps its numbers.
export interface GenesisEndowment {
  treasuryGold: number;
  palaceGold: number;
  bankGold: number;
  crops: number;
  water: number;
  fish: number;
  reputation: number;
  citizenWealth: number;
}

export function classicGenesisEndowment(): GenesisEndowment {
  return {
    treasuryGold: STARTING_GOLD,
    palaceGold: PALACE_START_GOLD,
    bankGold: BANK_START_GOLD,
    crops: STARTING_CROPS,
    water: STARTING_WATER,
    fish: 0,
    reputation: STARTING_REPUTATION,
    citizenWealth: 0,
  };
}

export function rollGenesisEndowment(seed: number): GenesisEndowment {
  let a = (Math.floor(Math.abs(seed)) ^ 0x9e3779b9) >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const band = (min: number, max: number): number =>
    min + Math.floor(next() * (max - min + 1));
  return {
    // Tier 4: bands re-centred on the raised endowment (owner:
    // starting gold 1,500) — variance kept, centre moved.
    treasuryGold: band(1200, 1800),
    palaceGold: band(800, 1400),
    bankGold: band(4000, 6000),
    // Tier 4 (D1): seeded kingdoms get 9–12 days of food and 8–13
    // days of water, like the classic 10/10 — luck varies the
    // buffer, never removes it.
    crops: band(90, 120),
    water: band(40, 64),
    // No second food type at genesis: a stocked fish store would trip
    // the entertainment variety bonus (+15) and move the fresh anchor
    // off exactly 85 (measured: fish > 0 -> satisfaction 87). Variety
    // is something a reign EARNS by building, not a birth circumstance.
    fish: 0,
    reputation: band(42, 60),
    citizenWealth: band(0, 80),
  };
}

export function createFreshGameState(
  now = Date.now(),
  genesisSeed?: number,
  rng?: () => number
): GameState {
  const endowment =
    typeof genesisSeed === 'number' && Number.isFinite(genesisSeed)
      ? rollGenesisEndowment(genesisSeed)
      : classicGenesisEndowment();
  const cubes = createInitialCubes(now);
  const warehouse = createInitialWarehouse();
  warehouse.crops = endowment.crops;
  warehouse.water = endowment.water;
  warehouse.fish = endowment.fish;
  const prices = createInitialPrices();
  // Gold-meter fix (diagnosis 2026-12-01, spec C): the founders'
  // traits were the one unpinned draw at genesis — generateInitial-
  // Citizens defaulted to Math.random, so two processes building the
  // "same" fresh kingdom got different people and therefore different
  // years (the offline seed covers ids + wealth, never traits). An
  // optional seeded rng now threads through for TEST FIXTURES that
  // need a reproducible kingdom; production callers pass nothing and
  // keep the Math.random default, unchanged.
  const initialPop = generateInitialCitizens(
    cubes,
    STARTING_POPULATION,
    0,
    endowment.citizenWealth,
    rng
  );
  const evalNeeds = computeNeedsAndSatisfaction(
    cubes,
    warehouse,
    STARTING_POPULATION,
    false,
    0,
    initialPop.citizens,
    0
  );

  return {
    cubes,
    warehouse,
    gold: endowment.treasuryGold,
    population: STARTING_POPULATION,
    satisfaction: evalNeeds.satisfaction,
    reputation: endowment.reputation,
    hungerFlag: false,
    needs: evalNeeds.needs,
    day: STARTING_DAY,
    tickInDay: Math.floor(
      CLOCK_CONSTANTS.DEFAULT_START_SECONDS_OF_DAY /
        CLOCK_CONSTANTS.GAME_SECONDS_PER_TICK
    ),
    clock: createInitialClock(),
    prices,
    previousPrices: { ...prices },
    priceHistory: {},
    stockHistory: {},
    soldHistory: {},
    bourseCoverDays: {},
    marketStory: [],
    dailyBought: createEmptyTradeVolumes(),
    dailySold: createEmptyTradeVolumes(),
    tickerMessage: STRINGS.bourse.defaultTicker,
    level: 1,
    objectives: createInitialObjectives(),
    villagesJoined: 0,
    lastJoinedVillageCubeId: null,
    lastJoinedVillageSeq: 0,
    level2UnlockedNotice: false,
    level2CompletedNotice: false,
    level2CompletedShown: false,
    muted: false,
    lastSavedAt: now,
    // Mega-audit Tier 4 (D1) + amendment B8: the founding toast IS
    // the first lesson — it names the food buffer the player can see
    // in his stores, how many days it lasts, and food production as
    // mission one. The advisor repeats the guidance monthly (with a
    // deep-link to the farm) until a food building stands.
    toasts: [
      createToast(
        STRINGS.toasts.foundingMission(
          Math.floor(
            endowment.crops /
              (STARTING_POPULATION * FOOD_PER_PERSON_PER_DAY)
          )
        ),
        'info'
      ),
    ],
    pendingAudioCue: null,
    citizenWealth: sumCitizenWealth(initialPop.citizens),
    arrears: 0,
    lastPayroll: null,
    // Wage system (board repair V1): a new reign starts on the
    // DAILY system — the cheaper pre-choice default — with no lock
    // and no choice made. At the first month boundary the advisor
    // presents the real choice with the player's own crew numbers;
    // the 3-month lock runs from that choice.
    salarySystem: {
      mode: 'daily',
      lockedUntilMonth: 0,
      pendingMode: null,
      pendingEffectiveMonth: 0,
      choiceMade: false,
      choicePending: false,
      unpaidSilver: 0,
      monthDueSilver: 0,
      monthPaidSilver: 0,
    },
    // Wage floor (board repair V1): LIVE from genesis at 12 gold —
    // the owner's 1,000 at the current economy's measured scale
    // (see constants.ts for the redenomination condition).
    minimumWageGold: GENESIS_MINIMUM_WAGE_GOLD,
    // The treasury's silver purse starts empty.
    treasurySilver: 0,
    dailyShopGold: 0,
    inflationIndex: 100,
    ledger: createOpeningEndowmentLedger({
      treasuryGold: endowment.treasuryGold,
      palaceGold: endowment.palaceGold,
      bankGold: endowment.bankGold,
      citizenGold: sumCitizenWealth(initialPop.citizens),
    }),
    lastInflationWarnMonth: 0,
    citizens: initialPop.citizens,
    nextCitizenId: initialPop.nextCitizenId,
    totalMonths: 0,
    officeFaxes: [],
    policeRecords: [],
    lastMonthStats: createZeroLastMonthStats(),
    monthlyBusinessTax: 0,
    landRequests: [],
    privateAds: [],
    lastSpentMonth: 0,
    palaceOfPeople: { gold: endowment.palaceGold, heldEstates: 0 },
    bankTrust: TRUST_START,
    bankLoans: [],
    peoplesBank: { gold: endowment.bankGold, portfolio: {}, totalTrades: 0, lastTradeMonth: null, lastTradeAr: null },
    // Board queue #2: no Istisna facility until the king activates
    // it at the People's Bank; the valve's monthly construction
    // release starts unspent.
    constructionIstisna: createConstructionIstisna(),
    valveConstructionMonth: 0,
    valveConstructionReleased: 0,
    lastBankNetWorthWarnMonth: 0,
    advisorBriefing: null,
    taxPolicy: { ...DEFAULT_TAX_POLICY },
    decrees: [],
    provinces: [],
    camp: { cubeId: null, residentIds: [] },
    pendingArrivals: 0,
    provinceEvents: [],
    lastDefectedCubeId: null,
    lastDefectedSeq: 0,
    embassyPlots: [],
    borderOpen: true,
    visaHistory: [],
    lastImportedFoodUnits: 0,
    prayerLog: [],
    lastPrayerTriggerKey: null,
    prayerBonusPool: {},
    activePrayer: null,
    prayerBanner: null,
    eternalRecord: [],
    lastDeathMonth: -1,
    visualSelection: {
      packageId: DEFAULT_VISUAL_SELECTION.packageId,
      overrides: {},
      ownedPackages: [...DEFAULT_VISUAL_SELECTION.ownedPackages],
    },
    chains: createEmptyChainState(),
    populationLedger: [],
    estates: [],
    cemetery: { graves: [] },
    inheritanceTrusts: {},
    inheritanceTrustsSilver: {},
    assetShares: [],
    shareOffers: [],
    decisionLog: [],
    cultureVector: {},
    cultureLedger: { checkpoint: {}, entries: [] },
    mizanSnapshots: [],
    wagePressure: genesisWagePressure(),
    health: createEmptyHealthState(),
    reservedByResource: {},
  };
}

export function hydrateGameState(saved: PersistedSaveData): GameState {
  // Mega-audit Tier 3 (E8, RED-13): TOTALITY first. Hydrate used to
  // throw on structurally broken input (warehouse: null, cubes: "x")
  // and crash the callers that lacked the storage layer's pre-checks
  // (notably APPLY_CLOUD_SAVE). A save that is not even shaped like a
  // save hydrates to a fresh kingdom instead of throwing.
  if (
    !saved ||
    typeof saved !== 'object' ||
    !Array.isArray(saved.cubes) ||
    saved.cubes.length !== TOTAL_CUBES ||
    !saved.warehouse ||
    typeof saved.warehouse !== 'object' ||
    Array.isArray(saved.warehouse)
  ) {
    return createFreshGameState();
  }
  // Mega-audit Tier 3 anti-cheat (owner requirement): a save carrying
  // an integrity stamp that does not match its contents was edited by
  // hand — it is never silently trusted. (Unstamped legacy saves pass
  // as 'legacy' and are restamped on the next write; the storage layer
  // quarantines tampered LOCAL saves and shows the player the notice.)
  if (verifySaveIntegrity(saved) === 'tampered') {
    return createFreshGameState();
  }
  // Tier 3 (E2/E8): every scalar crosses the shared cleaning pass —
  // gold accounts capped, day/months cross-checked and bounded.
  const arrears = cleanAmount(saved.arrears);
  // Board queue #2: the Istisna contract is rebuilt by its own
  // sanitizer (repayable recomputed from the contract identity,
  // never trusted), and the valve's monthly construction counters
  // are bounded to their only honest ranges.
  const hydratedIstisna = sanitizeConstructionIstisnaOnHydrate(
    saved.constructionIstisna
  );
  const hydratedValveMonth =
    typeof saved.valveConstructionMonth === 'number' &&
    Number.isFinite(saved.valveConstructionMonth)
      ? Math.max(0, Math.min(MAX_PLAUSIBLE_TOTAL_MONTHS, Math.trunc(saved.valveConstructionMonth)))
      : 0;
  const hydratedValveReleased =
    typeof saved.valveConstructionReleased === 'number' &&
    Number.isFinite(saved.valveConstructionReleased)
      ? Math.max(0, Math.min(VALVE_CONSTRUCTION_MONTHLY_CAP, Math.trunc(saved.valveConstructionReleased)))
      : 0;
  const { day: safeDay, totalMonths } = cleanDayAndMonths(
    saved.day,
    saved.totalMonths
  );
  // Tier 3 (E3): the board is sanitized BEFORE anything reads it —
  // citizens, private land, health and provinces all validate against
  // the cleaned board, never the raw claim.
  const sanitizedCubes = sanitizeCubesOnHydrate(saved.cubes, Date.now());
  const safePop = capPopulationForHydrate(
    saved.population,
    sanitizedCubes,
    Array.isArray(saved.citizens) ? saved.citizens.length : 0
  );
  const savedCitizenWealth = cleanAmount(saved.citizenWealth);
  const savedPoliceRecords = Array.isArray(saved.policeRecords)
    ? saved.policeRecords
    : [];
  const savedOfficeFaxes = sanitizeOfficeFaxesOnHydrate(saved.officeFaxes);
  const taxPolicy = sanitizeTaxPolicyOnHydrate(saved.taxPolicy);
  const decrees = sanitizeDecreesOnHydrate(saved.decrees);
  const advisorBriefing = saved.advisorBriefing ?? null;

  const sanitizedRaw = sanitizeCitizensOnHydrate(
    saved.citizens,
    totalMonths,
    sanitizedCubes,
    safePop,
    savedCitizenWealth,
    savedPoliceRecords
  );
  // V5 Prompt 10 (E1): repair household links on load — minors follow a
  // living resident parent, provable orphans are re-homed to an adult
  // sibling, parentIds self-references are cleaned. Nobody is invented
  // or deleted; the count and identities are exactly the sanitizer's.
  const sanitized = {
    ...sanitizedRaw,
    citizens: repairHouseholdLinksOnHydrate(sanitizedRaw.citizens, totalMonths),
  };

  // Element 6.2 & H3: Sanitize private plots, land requests & private ads on hydrate
  const cleanPrivate = sanitizePrivateLandOnHydrate(
    sanitizedCubes,
    sanitized.citizens,
    saved.landRequests
  );
  // Tier 3 (E3): bank-cube fields (ask price band, seizure month) are
  // clamped on the cleaned board; the result is the board every later
  // system — and the returned state — actually uses.
  const finalCubes = sanitizeBankCubesOnHydrate(
    cleanPrivate.cubes,
    totalMonths
  );
  const rawPrivateAds: PrivateAd[] = Array.isArray(saved.privateAds)
    ? saved.privateAds
    : [];
  const syncedAds = syncPrivateAds({
    cubes: cleanPrivate.cubes,
    citizens: sanitized.citizens,
    privateAds: rawPrivateAds,
    totalMonths,
    minimumWageGold: migrateMinimumWageGold(saved.minimumWageGold),
  });

  // V5 Prompt 11: inheritance state hydrates against the SANITIZED
  // eternal record and living registry — an estate or grave that cannot
  // join to a real death, and a trust that cannot join to a living heir
  // inside the palace's held custody, are dropped, never invented.
  const hydratedEternalRecord = sanitizeEternalRecordOnHydrate(
    saved.eternalRecord
  );
  const hydratedPalaceForTrusts = sanitizePalaceOfPeopleOnHydrate(
    saved.palaceOfPeople,
    PALACE_START_GOLD
  );
  const hydratedEstates = sanitizeEstatesOnHydrate(
    saved.estates,
    hydratedEternalRecord
  );
  const hydratedCemetery = sanitizeCemeteryOnHydrate(
    saved.cemetery,
    hydratedEternalRecord
  );
  const hydratedTrusts = sanitizeTrustsOnHydrate(
    saved.inheritanceTrusts,
    sanitized.citizens,
    hydratedPalaceForTrusts.heldEstates,
    hydratedEstates
  );
  // Chain Step 3 (B29): silver trusts are canonical. A save WITH the
  // silver field sanitizes it directly (custody = heldEstates x 100
  // + the palace silver purse, backed by in-trust estate shares);
  // a pre-B29 save folds its gold trusts in at exactly x100. The
  // gold field hydrates as the whole-gold MIRROR of the silver store.
  const hydratedCitizensById = new Map(
    sanitized.citizens.map((c) => [c.id, c])
  );
  const hydratedTrustsSilver: Record<number, number> =
    saved.inheritanceTrustsSilver !== undefined
      ? sanitizeTrustsSilverOnHydrate(
          saved.inheritanceTrustsSilver,
          sanitized.citizens,
          hydratedPalaceForTrusts.heldEstates * SILVER_PER_GOLD +
            (hydratedPalaceForTrusts.silver ?? 0),
          hydratedEstates
        )
      : Object.fromEntries(
          Object.entries(hydratedTrusts).map(([k, v]) => [
            k,
            v * SILVER_PER_GOLD,
          ])
        );
  const hydratedTrustsMirror: Record<number, number> = {};
  for (const [k, v] of Object.entries(hydratedTrustsSilver)) {
    const g = Math.floor(v / SILVER_PER_GOLD);
    if (g > 0) hydratedTrustsMirror[Number(k)] = g;
  }
  const hydratedCubeIds = new Set(finalCubes.map((c) => c.id));
  const hydratedAssetShares = sanitizeAssetSharesOnHydrate(
    saved.assetShares,
    hydratedCubeIds,
    hydratedCitizensById,
    totalMonths
  );
  const hydratedShareOffers = sanitizeShareOffersOnHydrate(
    saved.shareOffers,
    hydratedCubeIds,
    hydratedCitizensById
  );
  // Chain Step 3 (Step-5 hooks): the decision log and the culture
  // cache hydrate through their cleaners — the culture vector is
  // rebuilt from its evidence ledger when a ledger exists.
  const hydratedDecisionLog = sanitizeDecisionLogOnHydrate(saved.decisionLog);
  const hydratedCulture = sanitizeCultureOnHydrate(
    saved.cultureVector,
    saved.cultureLedger
  );
  // Residence rights ride on the cubes (spread-preserved by the cube
  // sanitizer) — validate them now that citizens are known.
  for (const cube of finalCubes) {
    if (cube.residenceRight) {
      cube.residenceRight = sanitizeResidenceRight(
        cube.residenceRight,
        hydratedCitizensById,
        totalMonths
      );
    }
  }
  // V5 Prompt 12: clinic medicine stock hydrates against the saved
  // map — stock on a slot that no longer holds a clinic is dropped.
  const hydratedHealth = sanitizeHealthStateOnHydrate(
    saved.health,
    finalCubes
  );

  const rawStats = saved.lastMonthStats as Partial<LastMonthStats> | undefined;
  const lastMonthStats: LastMonthStats =
    rawStats && typeof rawStats === 'object'
      ? {
          foodRevenue:
            typeof rawStats.foodRevenue === 'number' && Number.isFinite(rawStats.foodRevenue)
              ? Math.max(0, Math.floor(rawStats.foodRevenue))
              : 0,
          leisureRevenue:
            typeof rawStats.leisureRevenue === 'number' && Number.isFinite(rawStats.leisureRevenue)
              ? Math.max(0, Math.floor(rawStats.leisureRevenue))
              : 0,
          businessTax:
            typeof rawStats.businessTax === 'number' && Number.isFinite(rawStats.businessTax)
              ? Math.max(0, Math.floor(rawStats.businessTax))
              : 0,
          importSink:
            typeof rawStats.importSink === 'number' && Number.isFinite(rawStats.importSink)
              ? Math.max(0, Math.floor(rawStats.importSink))
              : 0,
          leisureSink:
            typeof rawStats.leisureSink === 'number' && Number.isFinite(rawStats.leisureSink)
              ? Math.max(0, Math.floor(rawStats.leisureSink))
              : 0,
          unmetFood:
            typeof rawStats.unmetFood === 'number' && Number.isFinite(rawStats.unmetFood)
              ? Math.max(0, Math.floor(rawStats.unmetFood))
              : 0,
          taxWithheld:
            typeof rawStats.taxWithheld === 'number' && Number.isFinite(rawStats.taxWithheld)
              ? Math.max(0, Math.floor(rawStats.taxWithheld))
              : 0,
          grantsPaid:
            typeof rawStats.grantsPaid === 'number' && Number.isFinite(rawStats.grantsPaid)
              ? Math.max(0, Math.floor(rawStats.grantsPaid))
              : 0,
          // V5 Prompt 9 optional stats — preserved when present and valid.
          ...(typeof rawStats.upkeepDue === 'number' && Number.isFinite(rawStats.upkeepDue)
            ? { upkeepDue: Math.max(0, Math.floor(rawStats.upkeepDue)) }
            : {}),
          ...(typeof rawStats.upkeepPaid === 'number' && Number.isFinite(rawStats.upkeepPaid)
            ? { upkeepPaid: Math.max(0, Math.floor(rawStats.upkeepPaid)) }
            : {}),
          ...(typeof rawStats.theftsAttempted === 'number' && Number.isFinite(rawStats.theftsAttempted)
            ? { theftsAttempted: Math.max(0, Math.floor(rawStats.theftsAttempted)) }
            : {}),
          ...(typeof rawStats.theftsCaught === 'number' && Number.isFinite(rawStats.theftsCaught)
            ? { theftsCaught: Math.max(0, Math.floor(rawStats.theftsCaught)) }
            : {}),
          ...(typeof rawStats.generosityGiven === 'number' && Number.isFinite(rawStats.generosityGiven)
            ? { generosityGiven: Math.max(0, Math.floor(rawStats.generosityGiven)) }
            : {}),
          ...(typeof rawStats.projectsClosed === 'number' && Number.isFinite(rawStats.projectsClosed)
            ? { projectsClosed: Math.max(0, Math.floor(rawStats.projectsClosed)) }
            : {}),
          // Mega-audit Tier 4 (D5): the Prompt 11/12 optional stats
          // were silently DROPPED by this reconstruction while the
          // save sanitizer preserved them — so a stat the UI shows
          // (new illness cases) read as permanently absent after any
          // load/offline restore. Preserved now, mirroring save.ts.
          ...(typeof rawStats.estatesSettled === 'number' && Number.isFinite(rawStats.estatesSettled)
            ? { estatesSettled: Math.max(0, Math.floor(rawStats.estatesSettled)) }
            : {}),
          ...(typeof rawStats.inheritanceToHeirs === 'number' && Number.isFinite(rawStats.inheritanceToHeirs)
            ? { inheritanceToHeirs: Math.max(0, Math.floor(rawStats.inheritanceToHeirs)) }
            : {}),
          ...(typeof rawStats.inheritanceToPalace === 'number' && Number.isFinite(rawStats.inheritanceToPalace)
            ? { inheritanceToPalace: Math.max(0, Math.floor(rawStats.inheritanceToPalace)) }
            : {}),
          ...(typeof rawStats.trustsReleased === 'number' && Number.isFinite(rawStats.trustsReleased)
            ? { trustsReleased: Math.max(0, Math.floor(rawStats.trustsReleased)) }
            : {}),
          ...(typeof rawStats.unburiedGraves === 'number' && Number.isFinite(rawStats.unburiedGraves)
            ? { unburiedGraves: Math.max(0, Math.floor(rawStats.unburiedGraves)) }
            : {}),
          ...(typeof rawStats.sickCitizens === 'number' && Number.isFinite(rawStats.sickCitizens)
            ? { sickCitizens: Math.max(0, Math.floor(rawStats.sickCitizens)) }
            : {}),
          ...(typeof rawStats.newIllnessCases === 'number' && Number.isFinite(rawStats.newIllnessCases)
            ? { newIllnessCases: Math.max(0, Math.floor(rawStats.newIllnessCases)) }
            : {}),
          ...(typeof rawStats.recoveredCitizens === 'number' && Number.isFinite(rawStats.recoveredCitizens)
            ? { recoveredCitizens: Math.max(0, Math.floor(rawStats.recoveredCitizens)) }
            : {}),
          ...(typeof rawStats.diseaseDeaths === 'number' && Number.isFinite(rawStats.diseaseDeaths)
            ? { diseaseDeaths: Math.max(0, Math.floor(rawStats.diseaseDeaths)) }
            : {}),
          ...(typeof rawStats.clinicFeesCollected === 'number' && Number.isFinite(rawStats.clinicFeesCollected)
            ? { clinicFeesCollected: Math.max(0, Math.floor(rawStats.clinicFeesCollected)) }
            : {}),
          ...(typeof rawStats.clinicFeesWaived === 'number' && Number.isFinite(rawStats.clinicFeesWaived)
            ? { clinicFeesWaived: Math.max(0, Math.floor(rawStats.clinicFeesWaived)) }
            : {}),
          ...(typeof rawStats.medicineUsed === 'number' && Number.isFinite(rawStats.medicineUsed)
            ? { medicineUsed: Math.max(0, Math.floor(rawStats.medicineUsed)) }
            : {}),
          ...(typeof rawStats.medicineStockTotal === 'number' && Number.isFinite(rawStats.medicineStockTotal)
            ? { medicineStockTotal: Math.max(0, Math.floor(rawStats.medicineStockTotal)) }
            : {}),
          // Chain Step 3, element 2: the stall snapshot — preserved
          // here too, mirroring save.ts. Without it the "stalled a
          // full month" signal could never fire after a load, because
          // the previous month's snapshot would always read absent.
          ...(Array.isArray(rawStats.stalledChainSlots)
            ? {
                stalledChainSlots: rawStats.stalledChainSlots.filter(
                  (k): k is string =>
                    typeof k === 'string' && /^\d+:[01]$/.test(k)
                ),
              }
            : {}),
        }
      : createZeroLastMonthStats();

  // Tier 3 (E2/E8): warehouse, prices and trade volumes are cleaned
  // BEFORE the needs evaluation reads them — forged stock or prices
  // can no longer inflate satisfaction, and the inflation index is
  // recomputed from the cleaned prices, never trusted from the save.
  const cleanedWarehouse = sanitizeWarehouseOnHydrate(saved.warehouse);
  // Chain Step 3, chain-plan element 5 (leather → shoes): the hide
  // bound — a save carrying more hide stock than its documented
  // slaughter cycles produced (minus tannery consumption) is cut here,
  // after BOTH the warehouse and the chain state are cleaned (the cap
  // needs the stores and the in-flight legs too, so an honest kingdom
  // never loses a hide it earned).
  const hydratedChains = sanitizeChainStateOnHydrate(saved.chains, cleanPrivate.cubes);
  const cappedHide = capHideToDocumentedCycles(
    cleanedWarehouse,
    hydratedChains.totals,
    hydratedChains.stores,
    hydratedChains.jobs
  );
  const cappedWarehouse = cappedHide.warehouse;
  hydratedChains.stores = cappedHide.stores;
  hydratedChains.jobs = cappedHide.jobs;
  const safeLevel: 1 | 2 = saved.level === 2 ? 2 : 1;
  const cleanedPrices = sanitizePricesOnHydrate(saved.prices, safeLevel);
  const cleanedPreviousPrices = sanitizePricesOnHydrate(
    saved.previousPrices,
    safeLevel
  );
  const cleanedInflationIndex = computeInflationIndex(cleanedPrices);

  const hydratedCitizenWealth = sumCitizenWealth(syncedAds.citizens);
  const taxMoodDelta = computeTaxMoodDelta(
    taxPolicy,
    hydratedCitizenWealth,
    safePop
  );
  const evalNeeds = computeNeedsAndSatisfaction(
    finalCubes,
    cappedWarehouse,
    safePop,
    saved.hungerFlag,
    taxMoodDelta,
    syncedAds.citizens,
    totalMonths
  );

  const defaultObjectives = createInitialObjectives();
  const mergedObjectives = defaultObjectives.map((def) => {
    const found = saved.objectives?.find((o) => o.id === def.id);
    return found ? { ...def, completed: Boolean(found.completed) } : def;
  });

  const rawSavedLedger = Array.isArray(saved.ledger)
    ? saved.ledger.slice(-MAX_LEDGER_ENTRIES)
    : [];
  for (const entry of rawSavedLedger) {
    if (entry && typeof entry.id === 'string') {
      const match = /^led-\d+-(\d+)/.exec(entry.id);
      if (match) {
        const seq = Number(match[1]);
        if (Number.isFinite(seq) && seq > ledgerCounter) {
          ledgerCounter = seq;
        }
      }
    }
  }
  const seenLedgerIds = new Set<string>();
  const savedLedger = rawSavedLedger.map((entry) => {
    let id =
      typeof entry.id === 'string' && entry.id.length > 0
        ? entry.id
        : `led-${entry.day}-${++ledgerCounter}`;
    if (seenLedgerIds.has(id)) {
      ledgerCounter += 1;
      id = `led-${entry.day}-${ledgerCounter}`;
    }
    seenLedgerIds.add(id);
    // Tier 3 (E8, RED-14): ledger amounts are display truth — a forged
    // 1e12 entry would lie in the gold audit forever. Cleaned signed.
    const amount = cleanSignedAmount(entry.amount);
    return id === entry.id && amount === entry.amount
      ? entry
      : { ...entry, id, amount };
  });

  syncGoldLedgerCounter(savedLedger);

  // Tier 3 (E8, RED-14): the saved next-id may exceed the sanitized
  // registry by at most a bounded headroom — a forged 1e12 can no
  // longer shove every future citizen id into absurdity.
  const nextCitizenId = Math.max(
    sanitized.nextCitizenId,
    Math.min(
      sanitized.nextCitizenId + 1_000_000,
      typeof saved.nextCitizenId === 'number' && Number.isFinite(saved.nextCitizenId)
        ? Math.floor(saved.nextCitizenId)
        : 1
    )
  );

  const hydratedEmbassyPlots = sanitizeEmbassyPlotsOnHydrate(
    saved.embassyPlots,
    cleanPrivate.cubes,
    saved.camp?.cubeId ?? null
  );
  const embassyCubeIds =
    hydratedEmbassyPlots.length > 0
      ? new Set(hydratedEmbassyPlots.map((p) => p.cubeId))
      : undefined;

  const hydratedCamp = sanitizeArrivalCampOnHydrate(
    syncedAds.citizens,
    cleanPrivate.cubes,
    totalMonths,
    saved.camp,
    embassyCubeIds
  );
  const hydratedProvinces = computeProvinces({
    cubes: finalCubes,
    citizens: hydratedCamp.citizens,
    population: safePop,
  });
  const hydratedProvinceEvents = sanitizeProvinceEventsOnHydrate(
    saved.provinceEvents,
    cleanPrivate.cubes.length
  );

  // Sheikh fix (audit item 3) — bank-loan migration at hydrate. The
  // sanitizer converts every stored contract to the qard-hasan form
  // (obligation recomputed as exactly the principal — the increase
  // is cancelled on everything not yet paid; a contract already paid
  // up to its principal settles as repaid). The increase an old
  // contract had already collected above its principal is refunded
  // palace → treasury here, capped by the palace's real gold (any
  // unreturnable part is simply never collected). And a land pledge
  // marker survives only while it names a live pledge — an active
  // qard hasan or the Istisna' facility's own marker; a marker left
  // behind by a settled or migrated contract is released.
  const hydratedBankLoans = sanitizeBankLoansOnHydrate(saved.bankLoans);
  const hydratedPalaceBase = sanitizePalaceOfPeopleOnHydrate(
    saved.palaceOfPeople,
    PALACE_START_GOLD
  );
  const bankMigrationRefund = Math.min(
    bankLoanMigrationRefundDue(saved.bankLoans),
    hydratedPalaceBase.gold
  );
  const hydratedPalace =
    bankMigrationRefund > 0
      ? {
          ...hydratedPalaceBase,
          gold: hydratedPalaceBase.gold - bankMigrationRefund,
        }
      : hydratedPalaceBase;
  const livePledgeLoanIds = new Set(
    hydratedBankLoans.filter((l) => l.status === 'active').map((l) => l.id)
  );
  const reconciledCubes = finalCubes.map((c) =>
    c.collateralLoanId != null &&
    c.collateralLoanId !== ISTISNA_COLLATERAL_ID &&
    !livePledgeLoanIds.has(c.collateralLoanId)
      ? { ...c, collateralLoanId: null }
      : c
  );

  return {
    cubes: reconciledCubes,
    warehouse: cappedWarehouse,
    gold: cleanAmount(saved.gold) + bankMigrationRefund,
    population: safePop,
    satisfaction: applyArrearsCap(evalNeeds.satisfaction, arrearsWithIstisna(arrears, hydratedIstisna), safePop),
    reputation:
      typeof saved.reputation === 'number' && Number.isFinite(saved.reputation)
        ? Math.max(0, Math.min(100, saved.reputation))
        : STARTING_REPUTATION,
    hungerFlag: Boolean(saved.hungerFlag),
    needs: evalNeeds.needs,
    day: safeDay,
    tickInDay: Math.floor(
      sanitizeClockOnHydrate(saved.clock).secondsOfDay /
        CLOCK_CONSTANTS.GAME_SECONDS_PER_TICK
    ),
    clock: sanitizeClockOnHydrate(saved.clock),
    prices: cleanedPrices,
    previousPrices: cleanedPreviousPrices,
    // Mega-audit Tier 6 (F5): the bourse's memory survives save/load
    // through its whitelist — a forged trend is dropped, and a legacy
    // save simply starts remembering from its next rollover.
    priceHistory: sanitizeBourseHistoryOnHydrate(saved.priceHistory, 1),
    stockHistory: sanitizeBourseHistoryOnHydrate(saved.stockHistory, 0),
    soldHistory: sanitizeBourseHistoryOnHydrate(saved.soldHistory, 0),
    bourseCoverDays: sanitizeCoverDaysOnHydrate(saved.bourseCoverDays),
    marketStory: sanitizeMarketStoryOnHydrate(saved.marketStory),
    dailyBought: sanitizeTradeVolumesOnHydrate(saved.dailyBought),
    dailySold: sanitizeTradeVolumesOnHydrate(saved.dailySold),
    tickerMessage: saved.tickerMessage || STRINGS.bourse.defaultTicker,
    level: safeLevel,
    objectives: mergedObjectives,
    villagesJoined: cleanVillagesJoined(saved.villagesJoined),
    lastJoinedVillageCubeId: null,
    lastJoinedVillageSeq: 0,
    level2UnlockedNotice: false,
    level2CompletedNotice: false,
    level2CompletedShown: Boolean(saved.level2CompletedShown),
    muted: Boolean(saved.muted),
    lastSavedAt: saved.lastSavedAt,
    toasts: [],
    pendingAudioCue: null,
    citizenWealth: hydratedCitizenWealth,
    arrears,
    lastPayroll:
      saved.lastPayroll && typeof saved.lastPayroll === 'object'
        ? {
            day: cleanAmount(saved.lastPayroll.day),
            workers: cleanAmount(saved.lastPayroll.workers),
            due: cleanAmount(saved.lastPayroll.due),
            paid: cleanAmount(saved.lastPayroll.paid),
          }
        : null,
    // Wage system, hydrate-sanitized under Tier 3's rules by the one
    // shared sanitizer (payroll.ts): an unknown mode falls back to
    // the pre-choice default 'daily', a lock forged into the far
    // future is clamped to at most one lock period from now, a
    // pending switch survives only as a valid mode with a bounded
    // effective month, and the arrears remainder/accumulators are
    // bounded — a tampered save can neither invent a system nor
    // jail the king out of his own choice forever.
    salarySystem: sanitizeSalarySystemOnHydrate(saved.salarySystem, totalMonths),
    // Wage floor, hydrate-migrated (board repair V1): the floor is
    // LIVE at the current scale, so a legacy stored 0 (the Tier 4
    // un-issued decree) migrates to the genesis default 12, a real
    // decree inside [12, MINIMUM_WAGE_DECREE_MAX] is kept, and a
    // forged absurdity collapses to 12 — never to a wage bill the
    // kingdom cannot owe.
    minimumWageGold: migrateMinimumWageGold(saved.minimumWageGold),
    // The treasury's silver purse: a bounded fraction (0-99);
    // anything else is not a purse.
    treasurySilver:
      typeof saved.treasurySilver === 'number' &&
      Number.isFinite(saved.treasurySilver)
        ? Math.min(99, Math.max(0, Math.floor(saved.treasurySilver)))
        : 0,
    dailyShopGold: cleanAmount(saved.dailyShopGold),
    inflationIndex: cleanedInflationIndex,
    ledger: savedLedger,
    lastInflationWarnMonth:
      typeof saved.lastInflationWarnMonth === 'number'
        ? saved.lastInflationWarnMonth
        : 0,
    citizens: hydratedCamp.citizens,
    nextCitizenId,
    totalMonths,
    officeFaxes: savedOfficeFaxes,
    policeRecords: sanitized.policeRecords,
    lastMonthStats,
    monthlyBusinessTax:
      typeof saved.monthlyBusinessTax === 'number' &&
      Number.isFinite(saved.monthlyBusinessTax)
        ? Math.max(0, Math.floor(saved.monthlyBusinessTax))
        : 0,
    landRequests: cleanPrivate.landRequests,
    privateAds: syncedAds.privateAds,
    lastSpentMonth:
      typeof saved.lastSpentMonth === 'number' &&
      Number.isFinite(saved.lastSpentMonth)
        ? Math.max(0, Math.trunc(saved.lastSpentMonth))
        : 0,
    palaceOfPeople: hydratedPalace,
    bankTrust:
      typeof saved.bankTrust === 'number'
        ? Math.max(0, Math.min(100, Math.floor(saved.bankTrust)))
        : TRUST_START,
    bankLoans: hydratedBankLoans,
    constructionIstisna: hydratedIstisna,
    valveConstructionMonth: hydratedValveMonth,
    valveConstructionReleased: hydratedValveReleased,
    peoplesBank: saved.peoplesBank
      ? sanitizePeoplesBankOnHydrate(saved.peoplesBank)
      : {
          gold: BANK_START_GOLD,
          portfolio: {},
          totalTrades: 0,
          lastTradeMonth: null,
          lastTradeAr: null,
        },
    lastBankNetWorthWarnMonth:
      typeof saved.lastBankNetWorthWarnMonth === 'number'
        ? saved.lastBankNetWorthWarnMonth
        : 0,
    advisorBriefing,
    taxPolicy,
    decrees,
    provinces: hydratedProvinces,
    camp: hydratedCamp.camp,
    pendingArrivals: hydratedCamp.pendingArrivals,
    provinceEvents: hydratedProvinceEvents,
    lastDefectedCubeId: null,
    lastDefectedSeq: 0,
    myWorldPos: saved.myWorldPos ?? null,
    kingdomNameAr: saved.kingdomNameAr,
    rulerName: saved.rulerName,
    embassyPlots: hydratedEmbassyPlots,
    borderOpen: saved.borderOpen !== false,
    visaHistory: Array.isArray(saved.visaHistory)
      ? saved.visaHistory.slice(-40)
      : [],
    lastMarketClaimAt:
      typeof saved.lastMarketClaimAt === 'number' &&
      Number.isFinite(saved.lastMarketClaimAt)
        ? saved.lastMarketClaimAt
        : undefined,
    lastEmbassyPaymentAt:
      typeof saved.lastEmbassyPaymentAt === 'number' &&
      Number.isFinite(saved.lastEmbassyPaymentAt)
        ? saved.lastEmbassyPaymentAt
        : undefined,
    lastImportedFoodUnits: 0,
    prayerLog: sanitizePrayerLogOnHydrate(saved.prayerLog),
    lastPrayerTriggerKey: sanitizeLastPrayerTriggerKeyOnHydrate(
      saved.lastPrayerTriggerKey
    ),
    prayerBonusPool: sanitizePrayerBonusPoolOnHydrate(saved.prayerBonusPool),
    activePrayer: null,
    prayerBanner: null,
    eternalRecord: hydratedEternalRecord,
    visualSelection: sanitizeVisualSelectionOnHydrate(saved.visualSelection),
    lastDeathMonth:
      typeof saved.lastDeathMonth === 'number' &&
      Number.isFinite(saved.lastDeathMonth)
        ? Math.trunc(saved.lastDeathMonth)
        : -1,
    chains: hydratedChains,
    populationLedger: sanitizePopulationLedgerOnHydrate(saved.populationLedger),
    estates: hydratedEstates,
    cemetery: hydratedCemetery,
    inheritanceTrusts: hydratedTrustsMirror,
    inheritanceTrustsSilver: hydratedTrustsSilver,
    assetShares: hydratedAssetShares,
    shareOffers: hydratedShareOffers,
    decisionLog: hydratedDecisionLog,
    cultureVector: hydratedCulture.vector,
    cultureLedger: hydratedCulture.ledger,
    mizanSnapshots: sanitizeMizanSnapshotsOnHydrate(saved.mizanSnapshots),
    wagePressure: sanitizeWagePressureOnHydrate(saved.wagePressure),
    health: hydratedHealth,
    reservedByResource: sanitizeReservedOnHydrate(saved.reservedByResource),
  };
}

function isObjectiveSatisfied(state: GameState, objectiveId: string): boolean {
  switch (objectiveId) {
    case 'build_sea':
      return state.cubes.some(
        (c) => c.owner === 'player' && c.themeId === 'sea'
      );
    case 'build_farm':
      return state.cubes.some(
        (c) =>
          c.owner === 'player' &&
          (c.themeId === 'farm' || c.themeId === 'wheat_farm')
      );
    case 'hold_30_food':
      // Strictly counts Fish + Crops + Wheat + Fruit + Meat + Bread (Water never counts)
      return getTotalFood(state.warehouse) >= LEVEL_1_FOOD_TARGET;
    case 'reach_60_satisfaction':
      return state.satisfaction >= LEVEL_1_SATISFACTION_TARGET;
    case 'reach_25_pop':
      return state.population >= LEVEL_2_POPULATION_TARGET;
    case 'own_15_cubes':
      return (
        state.cubes.filter((c) => c.owner === 'player').length >=
        LEVEL_2_CUBES_TARGET
      );
    case 'hold_200_gold':
      return state.gold >= LEVEL_2_GOLD_TARGET;
    case 'build_cemetery':
      return state.cubes.some(
        (c) =>
          c.owner === 'player' &&
          (c.themeId === 'cemetery' || c.secondThemeId === 'cemetery')
      );
    default:
      return false;
  }
}

/**
 * Mega-audit Tier 3 anti-cheat: attach the tamper notice to a fresh
 * state after a rejected save, so the player learns — in plain words —
 * why their kingdom restarted. Used by the storage entry point.
 */
export function appendSaveTamperNotice(state: GameState): GameState {
  return {
    ...state,
    toasts: appendToasts(state.toasts, [
      createToast(STRINGS.toasts.saveTamperedNotice, 'warning'),
    ]),
  };
}

function evaluateObjectivesAndProgression(state: GameState): GameState {
  let workingState = state;
  let warehouse = state.warehouse;
  let level = state.level;
  let level2UnlockedNotice = state.level2UnlockedNotice;
  let level2CompletedNotice = state.level2CompletedNotice;
  let level2CompletedShown = state.level2CompletedShown;
  let pendingAudioCue = state.pendingAudioCue;
  const newToasts: ToastItem[] = [];

  let prevLevel1Completed = true;
  const nextObjectives = state.objectives.map((obj) => {
    if (obj.completed) {
      return obj;
    }
    if (obj.level > level) return obj;
    if (obj.level === 1 && !prevLevel1Completed) {
      return obj;
    }
    if (!isObjectiveSatisfied(workingState, obj.id)) {
      if (obj.level === 1) prevLevel1Completed = false;
      return obj;
    }

    const label = nameOrFallbackAr(STRINGS.objectives.items[obj.id], 'objective');
    let grantPaid = 0;
    if (obj.rewardGold > 0) {
      const tx = transferGold(workingState, {
        from: 'palace',
        to: 'treasury',
        amount: obj.rewardGold,
        kind: 'objective',
        labelAr: `منحة قصر الشعب — ${label}`,
      });
      workingState = tx.state;
      grantPaid = tx.moved;
    }
    newToasts.push(
      createToast(STRINGS.toasts.objectiveCompleted(label, grantPaid), 'success')
    );
    audioCounter += 1;
    pendingAudioCue = { id: audioCounter, cue: 'reward' };
    return { ...obj, completed: true };
  });

  // Never auto-open modals on state changes! Set clickable notice + toast instead.
  if (level === 1) {
    const level1AllDone = nextObjectives
      .filter((o) => o.level === 1)
      .every((o) => o.completed);
    if (level1AllDone) {
      level = 2;
      level2UnlockedNotice = true;
      // Element 2.2: One-time Level 2 materials gift (+8 wood, +4 stone; no ledger entry)
      warehouse = {
        ...warehouse,
        wood: (warehouse.wood ?? 0) + 8,
        stone: (warehouse.stone ?? 0) + 4,
      };
      newToasts.push(createToast(STRINGS.toasts.level2Unlocked, 'success'));
      newToasts.push(
        createToast('هدية المستوى الثاني: +8 خشب، +4 حجر', 'success')
      );
      audioCounter += 1;
      pendingAudioCue = { id: audioCounter, cue: 'levelUp' };
    }
  }

  if (level === 2 && !level2CompletedShown) {
    const level2AllDone = nextObjectives
      .filter((o) => o.level === 2)
      .every((o) => o.completed);
    if (level2AllDone) {
      level2CompletedNotice = true;
      level2CompletedShown = true;
      newToasts.push(createToast(STRINGS.toasts.level2Completed, 'success'));
      audioCounter += 1;
      pendingAudioCue = { id: audioCounter, cue: 'levelUp' };
    }
  }

  return {
    ...workingState,
    warehouse,
    level,
    objectives: nextObjectives,
    level2UnlockedNotice,
    level2CompletedNotice,
    level2CompletedShown,
    toasts: appendToasts(workingState.toasts, newToasts),
    pendingAudioCue,
  };
}

export type GameAction =
  | { type: 'TICK'; skipLocalBourseRoll?: boolean }
  | {
      type: 'PLACE_THEME';
      cubeId: number;
      themeId: ThemeId;
      // Chain Step 3 wiring (element 6 round): a pasture's herd kind
      // may be chosen AT BUILD TIME. Absent = the legacy sheep default;
      // ignored for every other theme. The picker UI rides element 9's
      // UX pass; the mechanism lands here so the choice is real the
      // moment the herd is placed, not a later conversion.
      pastureAnimal?: PastureAnimalType;
    }
  | { type: 'DEMOLISH_THEME'; cubeId: number; slot: SlotIndex }
  | { type: 'BUY_CUBE'; cubeId: number }
  | { type: 'BUY_CUBES_BULK'; cubeIds: number[] }
  | {
      type: 'TRADE_RESOURCE';
      resource: TradedResourceKey;
      side: 'buy' | 'sell';
      quantity: number | 'max';
      maxQuantityCap?: number;
    }
  | {
      type: 'BUY_MATERIALS';
      items: Partial<Record<TradedResourceKey, number>>;
    }
  | {
      type: 'RESOLVE_LAND_REQUEST';
      requestId: string;
      approve: boolean;
      /** Chain Step 3, element 2: the king's ready-made rejection reason. */
      rejectReason?: string;
    }
  // Chain Step 3 (B29): heir share trading under shuf'a — the king
  // brokers the act; the engine (assetShares.ts) enforces adulthood,
  // real holdings, the co-heir window and the protected home.
  | {
      type: 'CREATE_SHARE_OFFER';
      sellerId: number;
      cubeId: number;
      num: number;
      den: number;
      priceSilver: number;
    }
  | { type: 'ACCEPT_SHARE_OFFER'; offerId: number; buyerId: number }
  | { type: 'CANCEL_SHARE_OFFER'; offerId: number; byCitizenId: number }
  | {
      type: 'TAKE_LOAN';
      principal: number;
      termMonths: 3 | 6 | 12;
      collateralCubeIds: number[];
    }
  | { type: 'REPAY_LOAN_FULL' }
  | { type: 'BUYBACK_CUBE'; cubeId: number }
  | { type: 'ACTIVATE_ISTISNA' }
  | { type: 'REPAY_ISTISNA_FULL' }
  | { type: 'SET_TAX_POLICY'; mode: TaxPolicyMode; percent: number }
  // Tier 4 wage system: the king's cadence choice (3-month lock).
  | { type: 'SET_SALARY_SYSTEM'; mode: SalarySystemMode }
  // Tier 4 wage floor: the royal minimum-wage decree (raise-only,
  // never below MINIMUM_WAGE_DECREE_MIN once issued).
  | { type: 'SET_MINIMUM_WAGE'; amount: number }
  | { type: 'SET_FAX_STATUS'; faxId: string; status: OfficeFaxStatus }
  | { type: 'MARK_ALL_FAXES_READ' }
  | {
      type: 'LOG_ADVISOR_ACTION';
      labelAr: string;
      projectedAr: string;
      faxId?: string;
    }
  | {
      type: 'SET_WORLD_PROFILE';
      myWorldPos?: { wx: number; wy: number } | null;
      kingdomNameAr?: string;
      rulerName?: string;
    }
  | {
      type: 'APPLY_CLOUD_SAVE';
      save: PersistedSaveData;
      toastMessage: string;
    }
  | {
      type: 'APPLY_GOLDEN_SAVE';
      save: PersistedSaveData;
      toastMessage: string;
    }
  | {
      type: 'SYNC_WORLD_BOURSE';
      prices: PriceMap;
      previousPrices?: PriceMap;
      inflationIndex: number;
      tickerMessage?: string;
    }
  | { type: 'SET_BORDER_OPEN'; open: boolean }
  // Graphics Round 2: theme-package selection (presentation only)
  | { type: 'SET_VISUAL_PACKAGE'; packageId: PackageId }
  | { type: 'SET_BUILDING_VARIANT'; themeId: ThemeId; packageId: PackageId }
  // Chain Step 3, chain-plan element 0 (meat split): a pasture's herd is
  // the player's choice — sheep (lamb, the legacy default) or cattle
  // (beef). Conversion is a real act with a real cost: the in-flight
  // cycle restarts from zero because the old herd leaves.
  | { type: 'SET_PASTURE_ANIMAL'; cubeId: number; animal: PastureAnimalType }
  // Chain Step 3, element 2 (M4/M5): the owner asks to close his
  // business (plan element 3, closure (c)). The king closes it — the
  // stock is sold at wholesale, the unpaid wages are paid first, the
  // remainder stays with the owner. The button lives on the private
  // business card in the Inspector.
  | { type: 'CLOSE_PRIVATE_PROJECT'; cubeId: number }
  // Graphics Round 3: Skins Store claim — records ownership (free in testing)
  | { type: 'CLAIM_THEME_PACKAGE'; packageId: PackageId }
  | {
      type: 'RESERVE_MARKET_LISTING';
      resource: TradedResourceKey;
      qty: number;
    }
  | {
      type: 'RETURN_MARKET_STOCK';
      resource: TradedResourceKey;
      qty: number;
      toastMessage?: string;
    }
  | {
      type: 'APPLY_MARKET_PURCHASE';
      resource: TradedResourceKey;
      qty: number;
      buyerPays: number;
      sellerNameAr: string;
    }
  | {
      type: 'COLLECT_MARKET_CLAIMS';
      collectedGold: number;
      claimUpdatedAt: number;
    }
  | {
      type: 'SETTLE_CITIZEN_MARKET_IMPORT';
      buyerPays: number;
      boughtQty: number;
    }
  | {
      type: 'SET_EMBASSY_PLOTS';
      plots: EmbassyPlotMarker[];
    }
  | {
      type: 'APPLY_EMBASSY_FEE_PAYMENT';
      amount: number;
      toastMessage?: string;
    }
  | {
      type: 'APPLY_EMBASSY_PRICE_SETTLEMENT';
      amount: number;
      toastMessage?: string;
    }
  | {
      type: 'COLLECT_EMBASSY_PAYMENTS';
      collectedGold: number;
      claimUpdatedAt: number;
    }
  | {
      type: 'APPLY_VISA_DEPARTURE';
      citizenId: number;
      toUid: string;
      toKingdomNameAr: string;
      visaId: string;
    }
  | {
      type: 'APPLY_VISA_ARRIVALS';
      arrivals: Array<{
        visaId: string;
        fromUid: string;
        fromKingdomNameAr: string;
        month: number;
        snapshot: CitizenSnapshot;
      }>;
    }
  | { type: 'DISMISS_TOAST'; id: string }
  | { type: 'PRAYER_CITIZEN_COMPLETED'; sessionId: number; citizenId: number }
  | { type: 'CLEAR_PRAYER_BANNER' }
  | { type: 'CLEAR_LEVEL2_NOTICE' }
  | { type: 'CLEAR_LEVEL2_COMPLETED_NOTICE' }
  | { type: 'TOGGLE_MUTE' }
  | { type: 'NEW_GAME' };

function makeCue(cue: AudioCue) {
  audioCounter += 1;
  return { id: audioCounter, cue };
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'TICK': {
      const prod = advanceProductionTick(
        state.cubes,
        state.warehouse,
        state.gold,
        state.population,
        state.citizens,
        state.prayerBonusPool,
        totalGameMinutes(state.clock),
        state.totalMonths
      );

      // V5 Prompt 7: chain buildings produce into per-building stores and
      // goods travel physically — runs on the production tick's output so
      // needs/satisfaction below already see delivered warehouse stock.
      const chainRes = advanceChainTick({
        cubes: prod.cubes,
        warehouse: prod.warehouse,
        chains: state.chains,
        population: state.population,
        citizens: state.citizens,
        prayerBonusPool: prod.prayerBonusPool,
        nowTotalGameMinutes: totalGameMinutes(state.clock),
        totalMonths: state.totalMonths,
        prices: state.prices,
        // Chain Step 3 (element 2 M4/M5): purchase-order settlements
        // move through the gold slice — the live game always threads
        // it, so no cross-owner leg is ever free in play.
        gold: {
          gold: state.gold,
          citizenWealth: state.citizenWealth,
          palaceOfPeople: state.palaceOfPeople,
          peoplesBank: state.peoplesBank,
          ledger: state.ledger,
          day: state.day,
          citizens: state.citizens,
        },
      });
      let nextChains = chainRes.chains;

      // Chain Step 3, chain-plan element 5 (leather → shoes): the
      // production tick completed pasture cycles on this tick — count
      // them into the chain ledger's slaughter-cycle counters, the sole
      // source for creating hide. The hide itself already landed in
      // the warehouse beside the meat (production.ts); only the
      // COUNTER rides here, so the bound stays exact.
      if (prod.pastureCycles.sheep > 0 || prod.pastureCycles.cattle > 0) {
        nextChains = {
          ...nextChains,
          totals: {
            ...nextChains.totals,
            pastureCyclesSheep:
              nextChains.totals.pastureCyclesSheep + prod.pastureCycles.sheep,
            pastureCyclesCattle:
              nextChains.totals.pastureCyclesCattle + prod.pastureCycles.cattle,
          },
        };
      }

      let nextCubes = chainRes.cubes;
      let nextWarehouse = chainRes.warehouse;
      let nextGold = state.gold;
      let nextDailyShopGold = 0;
      let nextMonthlyBusinessTax = state.monthlyBusinessTax;
      let nextPopulation = state.population;
      let nextReputation = state.reputation;
      let nextHungerFlag = state.hungerFlag;
      let nextDay = state.day;
      const prevTotalGameMin = totalGameMinutes(state.clock);
      const clockStep = advanceClock(state.clock, 1);
      const nextClock = clockStep.clock;
      const nextTotalGameMin = totalGameMinutes(nextClock);
      const dayWrapped = clockStep.daysWrapped > 0;
      let nextTickInDay = Math.floor(
        nextClock.secondsOfDay / CLOCK_CONSTANTS.GAME_SECONDS_PER_TICK
      );
      let nextPrices = state.prices;
      let nextPreviousPrices = state.previousPrices;
      let nextPriceHistory = state.priceHistory;
      let nextStockHistory = state.stockHistory;
      let nextSoldHistory = state.soldHistory ?? {};
      let nextBourseCoverDays = state.bourseCoverDays ?? {};
      let nextMarketStory = state.marketStory ?? [];
      let nextDailyBought = state.dailyBought;
      let nextDailySold = state.dailySold;
      let nextTicker = state.tickerMessage;
      let nextVillagesJoined = state.villagesJoined;
      let lastJoinedVillageCubeId = state.lastJoinedVillageCubeId;
      let lastJoinedVillageSeq = state.lastJoinedVillageSeq;
      let nextCitizenWealth = state.citizenWealth;
      let nextArrears = state.arrears;
      // Board repair V1: the wage-system state and the treasury's
      // silver purse ride the tick (daily settlement + boundaries).
      let nextSalarySystem = state.salarySystem;
      let nextTreasurySilver = state.treasurySilver ?? 0;
      let nextLastPayroll = state.lastPayroll;
      let nextInflationIndex = state.inflationIndex;
      let nextLedger = state.ledger;
      let nextLastInflationWarnMonth = state.lastInflationWarnMonth;
      let nextCitizens = state.citizens;
      let nextCitizenId = state.nextCitizenId;
      let nextTotalMonths = state.totalMonths;
      let nextOfficeFaxes = state.officeFaxes;
      let nextPoliceRecords = state.policeRecords;
      let nextLastMonthStats = state.lastMonthStats;
      let nextLandRequests = state.landRequests;
      let nextPrivateAds = state.privateAds;
      let nextLastSpentMonth = state.lastSpentMonth;
      let nextPalaceOfPeople = state.palaceOfPeople;
      let nextBankTrust = state.bankTrust;
      let nextBankLoans = state.bankLoans;
      let nextPeoplesBank = state.peoplesBank;
      // Chain Step 3 (element 2 M4/M5): adopt the purchase-order
      // settlements the chain tick made (treasury, citizen wealth and
      // the ledger ride the same variables the monthly processor below
      // receives, so a settlement is never overwritten by a later step).
      if (chainRes.gold) {
        nextGold = chainRes.gold.gold;
        nextCitizenWealth = chainRes.gold.citizenWealth;
        nextLedger = chainRes.gold.ledger;
        if (chainRes.gold.citizens) nextCitizens = chainRes.gold.citizens;
        nextPalaceOfPeople = chainRes.gold.palaceOfPeople;
        nextPeoplesBank = chainRes.gold.peoplesBank;
      }
      // Board queue #2: the Istisna contract rides the tick (its
      // installments settle inside the monthly processor).
      let nextConstructionIstisna = state.constructionIstisna;
      let nextLastBankNetWorthWarnMonth = state.lastBankNetWorthWarnMonth;
      let nextAdvisorBriefing = state.advisorBriefing;
      let nextDecrees = state.decrees;
      let nextProvinces = state.provinces;
      let nextCamp = state.camp;
      let nextPendingArrivals = state.pendingArrivals;
      let nextProvinceEvents = state.provinceEvents;
      let nextLastImportedFoodUnits = state.lastImportedFoodUnits ?? 0;
      let nextPrayerLog = state.prayerLog;
      let nextLastPrayerTriggerKey = state.lastPrayerTriggerKey;
      const nextPrayerBonusPool = chainRes.prayerBonusPool;
      let nextActivePrayer = state.activePrayer;
      let nextPrayerBanner = state.prayerBanner;
      let nextEternalRecord = state.eternalRecord;
      let nextLastDeathMonth = state.lastDeathMonth ?? -1;
      // V5 Prompt 10 (E3): named population causes accumulate here.
      let nextPopulationLedger = state.populationLedger;
      // V5 Prompt 11: inheritance & cemetery state.
      let nextEstates = state.estates;
      let nextCemetery = state.cemetery;
      let nextInheritanceTrusts = state.inheritanceTrusts;
      // Chain Step 3 (B29): faraid state threaded the same way.
      let nextInheritanceTrustsSilver = state.inheritanceTrustsSilver;
      let nextAssetShares = state.assetShares;
      let nextShareOffers = state.shareOffers;
      // Chain Step 3 (Step-5 hooks): hook state threaded the same way.
      let nextDecisionLog = state.decisionLog;
      let nextCultureVector = state.cultureVector;
      let nextCultureLedger = state.cultureLedger;
      let nextMizanSnapshots = state.mizanSnapshots;
      // Mizan م4: the wage-pressure market state, threaded the same way.
      let nextWagePressure = state.wagePressure;
      // V5 Prompt 12: clinic medicine stock.
      let nextHealth = state.health;
      const tickEmbassyCubeIds =
        state.embassyPlots.length > 0
          ? new Set(state.embassyPlots.map((p) => p.cubeId))
          : undefined;
      const joinedVillagesThisTick: Array<{ id: number; name: string }> = [];
      const newToasts: ToastItem[] = [];
      let pendingAudioCue = state.pendingAudioCue;

      // V5 Prompt 2 Element 2 (Single prayer trigger site): clock advance -> prayer trigger -> day/month rollover
      const dayForPrayer = dayWrapped ? state.day + 1 : state.day;
      const prayerCross = detectPrayerCrossing(
        prevTotalGameMin,
        nextTotalGameMin,
        dayForPrayer,
        nextClock,
        nextLastPrayerTriggerKey
      );
      if (prayerCross) {
        // Finalize any prior unlogged prayer session before starting a new one
        if (nextActivePrayer && !nextActivePrayer.logged) {
          nextPrayerLog = appendPrayerLog(nextPrayerLog, {
            day: nextActivePrayer.day,
            key: nextActivePrayer.key,
            attendance: nextActivePrayer.completedCitizenIds.length,
          });
          nextActivePrayer = null;
        }

        nextLastPrayerTriggerKey = prayerCross.triggerKey;
        const staffedMosques = getStaffedMosqueCubes(
          nextCubes,
          nextPopulation,
          nextCitizens
        );
        const hasStaffedMosque = staffedMosques.length > 0;
        const attendees = hasStaffedMosque
          ? selectPrayerAttendees(
              {
                clock: nextClock,
                cubes: nextCubes,
                totalMonths: nextTotalMonths,
                population: nextPopulation,
                citizens: nextCitizens,
              },
              staffedMosques
            )
          : [];

        prayerSessionCounter += 1;
        nextPrayerBanner = {
          id: prayerSessionCounter,
          day: dayForPrayer,
          key: prayerCross.entry.key,
          nameAr: prayerCross.entry.nameAr,
          selectedCount: attendees.length,
          hasStaffedMosque,
        };
        pendingAudioCue = makeCue('prayer');

        if (hasStaffedMosque) {
          if (attendees.length > 0) {
            nextActivePrayer = {
              id: prayerSessionCounter,
              day: dayForPrayer,
              key: prayerCross.entry.key,
              nameAr: prayerCross.entry.nameAr,
              triggerAbsMinute: nextTotalGameMin,
              deadlineAbsMinute: nextTotalGameMin + PRAYER_SESSION_MAX_MINUTES,
              attendees,
              completedCitizenIds: [],
              logged: false,
            };
          } else {
            nextPrayerLog = appendPrayerLog(nextPrayerLog, {
              day: dayForPrayer,
              key: prayerCross.entry.key,
              attendance: 0,
            });
          }
        }
      } else if (
        nextActivePrayer &&
        !nextActivePrayer.logged &&
        nextTotalGameMin >= nextActivePrayer.deadlineAbsMinute
      ) {
        // 5 game-minutes after trigger: log actual completions and close the session
        nextPrayerLog = appendPrayerLog(nextPrayerLog, {
          day: nextActivePrayer.day,
          key: nextActivePrayer.key,
          attendance: nextActivePrayer.completedCitizenIds.length,
        });
        nextActivePrayer = null;
      }

      if (dayWrapped) {
        nextDailyShopGold = 0;
        nextDay += 1;

        const dayTaxMoodDelta = computeTaxMoodDelta(
          state.taxPolicy,
          nextCitizenWealth,
          nextPopulation
        );
        const peopleRes = processDayRolloverPeople(
          nextCubes,
          nextWarehouse,
          nextPopulation,
          nextReputation,
          state.level,
          dayTaxMoodDelta,
          nextCitizens,
          nextTotalMonths
        );
        nextWarehouse = peopleRes.warehouse;
        nextPopulation = peopleRes.population;
        nextReputation = peopleRes.reputation;
        nextHungerFlag = peopleRes.hungerFlag;

        // Element 1.5 & 7.2: Restore citizens.length === population & clean up emigrated private owners
        const citizensBeforeRollover = nextCitizens;
        if (nextCitizens.length !== nextPopulation) {
          const prevBeforeRec = nextCitizens;
          const rec = reconcileCitizens({
            citizens: nextCitizens,
            nextCitizenId,
            population: nextPopulation,
            totalMonths: nextTotalMonths,
            citizenWealth: nextCitizenWealth,
            policeRecords: nextPoliceRecords,
            // Board repair V1: today's arrivals are stamped with
            // their entry day (pro-rated first advance).
            currentDay: nextDay,
            // Tier 2-C: day-rollover births get the same culture drift
            // as monthly-processor births — one rule for every child
            // born in this kingdom.
            culturePressure: computeKingdomCulturePressure(
              nextCitizens,
              nextCubes
            ),
          });
          nextCitizens = rec.citizens;
          nextCitizenId = rec.nextCitizenId;
          nextCitizenWealth = rec.citizenWealth;
          nextPoliceRecords = rec.policeRecords;
          // V5 Prompt 10 (E3): the daily growth/shrink that the people
          // rollover just decided is materialized HERE, by reconcile —
          // so its causes (births into households / arrivals /
          // emigration) are recorded under the month in progress. The
          // satisfaction-driven target itself is unchanged; only its
          // explanation is new. Zero unexplained deltas.
          nextPopulationLedger = recordPopulationCauses(
            nextPopulationLedger,
            nextTotalMonths,
            {
              births: rec.birthsCount,
              arrivals: rec.arrivalsCount,
              emigrated: rec.emigratedCount,
            }
          );
          if (rec.localEmigratedWealth > 0) {
            const emigTx = transferGold(
              {
                gold: nextGold,
                citizenWealth: nextCitizenWealth + rec.localEmigratedWealth,
                palaceOfPeople: nextPalaceOfPeople,
                peoplesBank: nextPeoplesBank,
                ledger: nextLedger,
                day: nextDay,
              },
              {
                from: 'citizens',
                to: 'palace',
                amount: rec.localEmigratedWealth,
                kind: 'gift',
                labelAr: 'تصفية تركة مهاجر',
                exact: true,
              }
            );
            if (emigTx.ok) {
              nextPalaceOfPeople = emigTx.state.palaceOfPeople;
            }
          }

          const emig = cleanupEmigratedPrivateOwners({
            cubes: nextCubes,
            previousCitizens: prevBeforeRec,
            citizens: nextCitizens,
            privateAds: nextPrivateAds,
            policeRecords: nextPoliceRecords,
            totalMonths: nextTotalMonths,
          });
          nextCubes = emig.cubes;
          nextCitizens = emig.citizens;
          nextPrivateAds = emig.privateAds;
          nextPoliceRecords = emig.policeRecords;
        }

        // Board repair V1 (mint rule): citizens who left at this
        // rollover settle their held silver fractions back into the
        // treasury purse — value moved, never destroyed.
        const exitedSilverToday = sweepExitedCitizenSilver(
          citizensBeforeRollover,
          nextCitizens
        );
        if (exitedSilverToday > 0) {
          const swept = purseAdd(
            { gold: nextGold, silver: nextTreasurySilver },
            exitedSilverToday
          );
          nextGold = swept.gold;
          nextTreasurySilver = swept.silver;
        }

        if (peopleRes.hungerFlag) {
          newToasts.push(createToast(STRINGS.toasts.hungerOccurred, 'warning'));
        }
        if (peopleRes.popEvent === 'grow') {
          newToasts.push(createToast(STRINGS.toasts.newFamilies, 'success'));
        } else if (peopleRes.popEvent === 'shrink') {
          newToasts.push(createToast(STRINGS.toasts.familiesLeft, 'warning'));
        }

        // Element 3.1: When online in Shared World, disable local daily bourse roll (worldBourse/current owns prices).
        // In local mode (skipLocalBourseRoll falsy), run exact Prompt 2 daily roll.
        if (!action.skipLocalBourseRoll) {
          // «السوق يعضّ» 12-أ: measure Days of Cover from the real
          // stock + population + recorded sales BEFORE the roll, and
          // let the scarcity band widen the ceiling for this close.
          const prevCoverDays = nextBourseCoverDays;
          const coverDays = computeBourseCoverDays({
            warehouse: nextWarehouse,
            population: nextPopulation,
            soldHistory: nextSoldHistory,
          });
          const bourseRes = rolloverBoursePrices(
            nextPrices,
            nextDailyBought,
            nextDailySold,
            state.level,
            Math.random,
            coverDays
          );
          nextPrices = bourseRes.prices;
          nextPreviousPrices = bourseRes.previousPrices;
          nextTicker = bourseRes.tickerMessage;
          nextInflationIndex = bourseRes.inflationIndex;
          // Mega-audit Tier 6 (F5): the day's close enters the
          // bourse's 7-day memory (prices + warehouse snapshot).
          const histRes = pushBourseDayHistory(
            nextPriceHistory,
            nextStockHistory,
            nextPrices,
            nextWarehouse
          );
          nextPriceHistory = histRes.priceHistory;
          nextStockHistory = histRes.stockHistory;
          nextSoldHistory = pushBourseSoldHistory(
            nextSoldHistory,
            nextDailySold
          );
          nextBourseCoverDays = coverDays;
          // «السوق يعضّ» 4-ج: the day's significant moves and any
          // good entering extreme scarcity enter the forensic log
          // with their measured cause chains.
          const storyCtx = {
            day: nextDay,
            month: nextTotalMonths,
            stockOf: (resource: TradedResourceKey) =>
              Math.max(0, Math.floor(nextWarehouse[resource] ?? 0)),
          };
          nextMarketStory = appendMarketStory(nextMarketStory, [
            ...buildPriceMoveEntries(bourseRes.moves, storyCtx),
            ...buildScarcityEntries(
              prevCoverDays,
              coverDays,
              state.level,
              storyCtx
            ),
          ]);
          nextDailyBought = createEmptyTradeVolumes();
          nextDailySold = createEmptyTradeVolumes();
        } else {
          nextDailyBought = createEmptyTradeVolumes();
          nextDailySold = createEmptyTradeVolumes();
        }

        // «السوق يعضّ» 4-أ: the daily solvency pass — every private
        // business is measured once per day against its own ledger
        // (cash vs obligations, net equity), transitions are written
        // to the market-story log, and an insolvent business is
        // liquidated through the closure sale before the monthly
        // heartbeat sees this day. Idempotent per day by design.
        {
          const solvency = runDailySolvencyPass({
            citizens: nextCitizens,
            cubes: nextCubes,
            privateAds: nextPrivateAds,
            chains: nextChains,
            warehouse: nextWarehouse,
            prices: nextPrices,
            gold: {
              gold: nextGold,
              citizenWealth: nextCitizenWealth,
              palaceOfPeople: nextPalaceOfPeople,
              peoplesBank: nextPeoplesBank,
              ledger: nextLedger,
              day: nextDay,
              citizens: nextCitizens,
            },
            day: nextDay,
            totalMonths: nextTotalMonths,
          });
          nextCitizens = solvency.citizens;
          nextCitizenWealth = solvency.gold.citizenWealth;
          nextCubes = solvency.cubes;
          nextPrivateAds = solvency.privateAds;
          nextChains = solvency.chains;
          nextWarehouse = solvency.warehouse;
          nextGold = solvency.gold.gold;
          nextPalaceOfPeople = solvency.gold.palaceOfPeople;
          nextPeoplesBank = solvency.gold.peoplesBank;
          nextLedger = solvency.gold.ledger;
          if (solvency.faxes.length > 0) {
            nextOfficeFaxes = appendOrMergeFaxes(
              nextOfficeFaxes,
              solvency.faxes,
              false
            );
          }
          if (solvency.story.length > 0) {
            nextMarketStory = appendMarketStory(
              nextMarketStory,
              solvency.story
            );
          }
        }

        // Element 5.3: Once per month, warn if inflation index > 130 at rollover
        const currentMonth = Math.floor((nextDay - 1) / MONTH_DAYS) + 1;
        if (
          nextInflationIndex > 130 &&
          nextLastInflationWarnMonth < currentMonth
        ) {
          nextLastInflationWarnMonth = currentMonth;
          newToasts.push(
            createToast(
              `تحذير الخزنة: مؤشر الغلاء مرتفع (${nextInflationIndex}) — راجع نشرة البورصة`,
              'warning'
            )
          );
        }

        // Unified monthly heartbeat on days 31, 61, 91...
        if ((nextDay - 1) % MONTH_DAYS === 0 && nextDay > 1) {
          const mp = runMonthlyProcessor({
            cubes: nextCubes,
            warehouse: nextWarehouse,
            prices: nextPrices,
            priceHistory: nextPriceHistory,
            stockHistory: nextStockHistory,
            inflationIndex: nextInflationIndex,
            population: nextPopulation,
            gold: nextGold,
            arrears: nextArrears,
            salaryMode: nextSalarySystem?.mode,
            salarySystem: nextSalarySystem,
            treasurySilver: nextTreasurySilver,
            minimumWageGold: state.minimumWageGold,
            citizenWealth: nextCitizenWealth,
            citizens: nextCitizens,
            nextCitizenId,
            totalMonths: nextTotalMonths,
            officeFaxes: nextOfficeFaxes,
            policeRecords: nextPoliceRecords,
            monthlyBusinessTax: nextMonthlyBusinessTax,
            landRequests: nextLandRequests,
            privateAds: nextPrivateAds,
            lastSpentMonth: nextLastSpentMonth,
            lastMonthStats: nextLastMonthStats,
            palaceOfPeople: nextPalaceOfPeople,
            bankTrust: nextBankTrust,
            bankLoans: nextBankLoans,
            peoplesBank: nextPeoplesBank,
            constructionIstisna: nextConstructionIstisna,
            dailyBought: nextDailyBought,
            dailySold: nextDailySold,
            lastBankNetWorthWarnMonth: nextLastBankNetWorthWarnMonth,
            taxPolicy: state.taxPolicy,
            decrees: nextDecrees,
            advisorBriefing: nextAdvisorBriefing,
            provinces: nextProvinces,
            camp: nextCamp,
            provinceEvents: nextProvinceEvents,
            embassyCubeIds: tickEmbassyCubeIds,
            hungerFlag: nextHungerFlag,
            isOffline: false,
            eternalRecord: nextEternalRecord,
            lastDeathMonth: nextLastDeathMonth,
            estates: nextEstates,
            cemetery: nextCemetery,
            inheritanceTrusts: nextInheritanceTrusts,
            inheritanceTrustsSilver: nextInheritanceTrustsSilver,
            assetShares: nextAssetShares,
            shareOffers: nextShareOffers,
            decisionLog: nextDecisionLog,
            cultureVector: nextCultureVector,
            cultureLedger: nextCultureLedger,
            mizanSnapshots: nextMizanSnapshots,
            wagePressure: nextWagePressure,
            health: nextHealth,
            chains: nextChains,
            populationLedger: nextPopulationLedger,
            day: nextDay,
          });
          nextChains = mp.chains;
          nextTotalMonths = mp.totalMonths;
          nextPopulation = mp.population;
          nextCubes = mp.cubes;
          nextWarehouse = mp.warehouse;
          nextGold = mp.gold;
          nextArrears = mp.arrears;
          nextSalarySystem = mp.salarySystem;
          nextTreasurySilver = mp.treasurySilver;
          nextCitizenWealth = mp.citizenWealth;
          nextLastPayroll = mp.lastPayroll;
          nextCitizens = mp.citizens;
          nextCitizenId = mp.nextCitizenId;
          nextOfficeFaxes = mp.officeFaxes;
          nextPoliceRecords = mp.policeRecords;
          nextLastMonthStats = mp.lastMonthStats;
          nextMonthlyBusinessTax = mp.monthlyBusinessTax;
          nextLandRequests = mp.landRequests;
          nextPrivateAds = mp.privateAds;
          nextLastSpentMonth = mp.lastSpentMonth;
          nextPalaceOfPeople = mp.palaceOfPeople;
          nextBankTrust = mp.bankTrust;
          nextBankLoans = mp.bankLoans;
          nextPeoplesBank = mp.peoplesBank;
          nextConstructionIstisna = mp.constructionIstisna;
          nextDailyBought = mp.dailyBought as any;
          nextDailySold = mp.dailySold as any;
          nextLastBankNetWorthWarnMonth = mp.lastBankNetWorthWarnMonth;
          nextAdvisorBriefing = mp.advisorBriefing;
          nextDecrees = mp.decrees;
          nextProvinces = mp.provinces;
          nextCamp = mp.camp;
          nextPendingArrivals = mp.pendingArrivals;
          nextProvinceEvents = mp.provinceEvents;
          nextEternalRecord = mp.eternalRecord;
          nextLastDeathMonth = mp.lastDeathMonth;
          nextPopulationLedger = mp.populationLedger;
          nextEstates = mp.estates;
          nextCemetery = mp.cemetery;
          nextInheritanceTrusts = mp.inheritanceTrusts;
          nextInheritanceTrustsSilver = mp.inheritanceTrustsSilver;
          nextAssetShares = mp.assetShares;
          nextShareOffers = mp.shareOffers;
          nextDecisionLog = mp.decisionLog;
          nextCultureVector = mp.cultureVector;
          nextCultureLedger = mp.cultureLedger;
          nextMizanSnapshots = mp.mizanSnapshots;
          nextWagePressure = mp.wagePressure;
          nextHealth = mp.health;
          nextLastImportedFoodUnits = mp.importedFoodUnits;

          for (const item of mp.ledgerItems) {
            nextLedger = appendLedger(
              nextLedger,
              item.day,
              item.kind,
              item.amount,
              item.labelAr
            );
          }

          if (nextArrears === 0) {
            newToasts.push(
              createToast(
                `تم صرف رواتب الشهر: ${mp.paid} ذهب لـ${mp.lastPayroll.workers} عامل`,
                'info'
              )
            );
          } else {
            newToasts.push(
              createToast(
                `تحذير: الخزنة لم تكفِ الرواتب — متأخرات ${nextArrears} ذهب`,
                'warning'
              )
            );
          }

          if (mp.summary.landRequestsGenerated > 0) {
            newToasts.push(
              createToast('وصل طلب جديد لشراء أرض في قصر الشعب', 'info')
            );
          }
        }

        // Board repair V1 — REAL daily settlement: on the daily
        // system, today's wages are paid TODAY, at the day rollover,
        // in exact silver (wageSettlement.ts). On a boundary day the
        // monthly heartbeat above has already run (a pending switch
        // resolved there governs from this day; the arrears retry
        // and the accumulator reset happened there), so this payment
        // is the new month's day 1. Totals accumulate into the
        // salary state for the boundary's payroll record.
        if (nextSalarySystem?.mode === 'daily') {
          const dayOfMonth = ((nextDay - 1) % MONTH_DAYS) + 1;
          const dailyRes = settleDailyWageDay({
            citizens: nextCitizens,
            cubes: nextCubes,
            population: nextPopulation,
            minimumWageGold: state.minimumWageGold,
            taxPolicy: state.taxPolicy,
            // Mizan م4: on a boundary day the heartbeat above already
            // evolved this month's factors (nextWagePressure); on
            // ordinary days it is the standing market state.
            wagePressure: nextWagePressure.factors,
            treasury: { gold: nextGold, silver: nextTreasurySilver },
            palaceGold: nextPalaceOfPeople.gold,
            arrears: {
              gold: nextArrears,
              silver: nextSalarySystem.unpaidSilver ?? 0,
            },
            dayOfMonth,
          });
          nextCitizens = dailyRes.citizens;
          nextGold = dailyRes.treasury.gold;
          nextTreasurySilver = dailyRes.treasury.silver;
          nextPalaceOfPeople = {
            ...nextPalaceOfPeople,
            gold: dailyRes.palaceGold,
          };
          nextArrears = dailyRes.arrears.gold;
          nextCitizenWealth = sumCitizenWealth(nextCitizens);
          nextSalarySystem = {
            ...nextSalarySystem,
            unpaidSilver: dailyRes.arrears.silver,
            monthDueSilver:
              (nextSalarySystem.monthDueSilver ?? 0) + dailyRes.dueSilver,
            monthPaidSilver:
              (nextSalarySystem.monthPaidSilver ?? 0) + dailyRes.paidSilver,
          };
          for (const item of dailyRes.ledgerItems) {
            nextLedger = appendLedger(
              nextLedger,
              nextDay,
              item.kind,
              item.amount,
              item.labelAr
            );
          }
        }

        // WP3 Independent Village Loyalty Check at Day Rollover
        const now = Date.now();
        let villageJoinedThisDay = false;
        nextCubes = nextCubes.map((cube) => {
          if (!cube.isVillage || cube.owner === 'player') return cube;
          if (
            isAdjacentToOwned(nextCubes, cube) &&
            nextReputation >= VILLAGE_JOIN_MIN_REPUTATION
          ) {
            const nextDays = cube.villageLoyaltyDays + 1;
            if (nextDays >= VILLAGE_JOIN_REQUIRED_DAYS) {
              villageJoinedThisDay = true;
              nextVillagesJoined += 1;
              lastJoinedVillageCubeId = cube.id;
              lastJoinedVillageSeq += 1;
              const vName = cube.villageName ?? 'الواحة';
              joinedVillagesThisTick.push({ id: cube.id, name: vName });
              nextTicker = STRINGS.bourse.tickerVillageJoined(vName);
              newToasts.push(
                createToast(STRINGS.toasts.villageJoined(vName), 'success', cube.id)
              );
              return {
                ...cube,
                owner: 'player' as const,
                isVillage: false,
                villageLoyaltyDays: 0,
                themeId: 'house' as const,
                secondThemeId: 'house' as const,
                builtAt: now,
                secondBuiltAt: now,
                progress: 0,
                secondProgress: 0,
              };
            }
            return { ...cube, villageLoyaltyDays: nextDays };
          }
          if (cube.villageLoyaltyDays !== 0) {
            return { ...cube, villageLoyaltyDays: 0 };
          }
          return cube;
        });

        pendingAudioCue = makeCue(villageJoinedThisDay ? 'levelUp' : 'day');
      }

      // Recompute provinces at end of TICK; keep existing references if unchanged
      const recomputedProvinces = computeProvinces({
        cubes: nextCubes,
        citizens: nextCitizens,
        population: nextPopulation,
      });
      if (
        !provincesEqual(nextProvinces, recomputedProvinces) ||
        joinedVillagesThisTick.length > 0
      ) {
        const eventMonth =
          Math.floor((Math.max(1, nextDay) - 1) / MONTH_DAYS) + 1;
        const additions: ProvinceEvent[] = [];
        for (let i = 0; i < joinedVillagesThisTick.length; i++) {
          const jv = joinedVillagesThisTick[i];
          const joinedProv = findProvinceForCube(recomputedProvinces, jv.id);
          const provTitle = formatProvinceTitle(
            joinedProv ? joinedProv.nameAr : PALACE_PROVINCE_NAME
          );
          additions.push(
            createProvinceEvent(
              'village_joined',
              eventMonth,
              jv.id,
              `انضمت قرية ${jv.name} إلى ${provTitle}`
            )
          );
        }
        additions.push(
          ...diffProvincesForEvents(nextProvinces, recomputedProvinces, eventMonth)
        );
        if (additions.length > 0) {
          nextProvinceEvents = recordProvinceEvents(
            nextProvinceEvents,
            additions
          ).events;
        }
        nextProvinces = recomputedProvinces;
        const campSync = syncArrivalCamp(
          nextCitizens,
          nextCubes,
          nextTotalMonths,
          nextCamp.cubeId,
          tickEmbassyCubeIds
        );
        nextCitizens = campSync.citizens;
        if (
          campSync.camp.cubeId !== nextCamp.cubeId ||
          !numArraysEqual(campSync.camp.residentIds, nextCamp.residentIds)
        ) {
          nextCamp = campSync.camp;
        }
        nextPendingArrivals = campSync.pendingArrivals;
      }

      if (dayWrapped) {
        // V5 Prompt 6 Element 3: Append each living citizen's daily food score into needHistory7 (cap 7)
        const dayFoodAgg = aggregateDailyFood({
          warehouse: nextWarehouse,
          population: nextPopulation,
          citizens: nextCitizens,
          totalMonths: nextTotalMonths,
        });
        nextCitizens = nextCitizens.map((c) => {
          const score = dayFoodAgg.scores.get(c.id);
          if (score === undefined) return c;
          return {
            ...c,
            needHistory7: appendNeedHistory7(c.needHistory7, score),
          };
        });
      }

      const tickTaxMoodDelta = computeTaxMoodDelta(
        state.taxPolicy,
        nextCitizenWealth,
        nextPopulation
      );
      const evalNeeds = computeNeedsAndSatisfaction(
        nextCubes,
        nextWarehouse,
        nextPopulation,
        nextHungerFlag,
        tickTaxMoodDelta,
        nextCitizens,
        nextTotalMonths
      );

      const updated: GameState = {
        ...state,
        cubes: nextCubes,
        warehouse: nextWarehouse,
        gold: Math.max(0, nextGold),
        population: Math.max(0, nextPopulation),
        satisfaction: applyArrearsCap(evalNeeds.satisfaction, arrearsWithIstisna(nextArrears, nextConstructionIstisna), nextPopulation),
        reputation: nextReputation,
        hungerFlag: nextHungerFlag,
        needs: evalNeeds.needs,
        day: nextDay,
        tickInDay: nextTickInDay,
        clock: nextClock,
        prices: nextPrices,
        previousPrices: nextPreviousPrices,
        priceHistory: nextPriceHistory,
        stockHistory: nextStockHistory,
        soldHistory: nextSoldHistory,
        bourseCoverDays: nextBourseCoverDays,
        marketStory: nextMarketStory,
        dailyBought: nextDailyBought,
        dailySold: nextDailySold,
        tickerMessage: nextTicker,
        villagesJoined: nextVillagesJoined,
        lastJoinedVillageCubeId,
        lastJoinedVillageSeq,
        citizenWealth: nextCitizenWealth,
        arrears: nextArrears,
        salarySystem: nextSalarySystem,
        treasurySilver: nextTreasurySilver,
        lastPayroll: nextLastPayroll,
        dailyShopGold: nextDailyShopGold,
        inflationIndex: nextInflationIndex,
        ledger: nextLedger,
        lastInflationWarnMonth: nextLastInflationWarnMonth,
        citizens: nextCitizens,
        nextCitizenId,
        totalMonths: nextTotalMonths,
        officeFaxes: nextOfficeFaxes,
        policeRecords: nextPoliceRecords,
        lastMonthStats: nextLastMonthStats,
        monthlyBusinessTax: nextMonthlyBusinessTax,
        landRequests: nextLandRequests,
        privateAds: nextPrivateAds,
        lastSpentMonth: nextLastSpentMonth,
        palaceOfPeople: nextPalaceOfPeople,
        bankTrust: nextBankTrust,
        bankLoans: nextBankLoans,
        peoplesBank: nextPeoplesBank,
        constructionIstisna: nextConstructionIstisna,
        lastBankNetWorthWarnMonth: nextLastBankNetWorthWarnMonth,
        advisorBriefing: nextAdvisorBriefing,
        decrees: nextDecrees,
        provinces: nextProvinces,
        camp: nextCamp,
        pendingArrivals: nextPendingArrivals,
        provinceEvents: nextProvinceEvents,
        lastImportedFoodUnits: nextLastImportedFoodUnits,
        prayerLog: nextPrayerLog,
        lastPrayerTriggerKey: nextLastPrayerTriggerKey,
        prayerBonusPool: nextPrayerBonusPool,
        activePrayer: nextActivePrayer,
        prayerBanner: nextPrayerBanner,
        eternalRecord: nextEternalRecord,
        lastDeathMonth: nextLastDeathMonth,
        chains: nextChains,
        populationLedger: nextPopulationLedger,
        estates: nextEstates,
        cemetery: nextCemetery,
        inheritanceTrusts: nextInheritanceTrusts,
        inheritanceTrustsSilver: nextInheritanceTrustsSilver,
        assetShares: nextAssetShares,
        shareOffers: nextShareOffers,
        decisionLog: nextDecisionLog,
        cultureVector: nextCultureVector,
        cultureLedger: nextCultureLedger,
        mizanSnapshots: nextMizanSnapshots,
        wagePressure: nextWagePressure,
        health: nextHealth,
        toasts: appendToasts(state.toasts, newToasts),
        pendingAudioCue,
      };

      return evaluateObjectivesAndProgression(updated);
    }

    case 'PLACE_THEME': {
      const cube = state.cubes[action.cubeId];
      if (!cube) return state;

      const theme = THEMES[action.themeId];
      // Board queue #2: the gold gate is no longer the treasury
      // alone — the funding plan (treasury → palace valve →
      // Istisna) is computed after placement validity below, so an
      // empty treasury no longer freezes construction while the
      // palace and the bank hold real gold.

      const matCheck = checkMaterialCosts(
        state.warehouse,
        action.themeId,
        state.level
      );
      if (!matCheck.ok) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast(STRINGS.toasts.notEnoughMaterials, 'warning'),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }

      if (cube.collateralLoanId != null) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast('لا يمكن البناء على أرض مرهونة لقرض حسن قائم', 'warning'),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }

      if (state.embassyPlots.some((p) => p.cubeId === cube.id)) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast('هذه الأرض مخصصة لمقر سفارة دبلوماسية', 'warning'),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }

      const check = canPlaceThemeOnCube(cube, action.themeId, state.level);
      if (!check.valid || check.targetSlot === null) {
        const msg =
          check.reason === 'rocky_required'
            ? STRINGS.toasts.rockyRequired
            : STRINGS.toasts.invalidPlacement;
        return {
          ...state,
          toasts: appendToasts(state.toasts, [createToast(msg, 'warning')]),
          pendingAudioCue: makeCue('error'),
        };
      }

      const nextWarehouse = { ...state.warehouse };
      // Element 2.1: Material costs apply ONLY in Level 2+; waived completely in Level 1
      if (state.level >= 2 && theme.materialCosts) {
        for (const [res, amt] of Object.entries(theme.materialCosts) as Array<
          [TradedResourceKey, number]
        >) {
          if (amt > 0) {
            nextWarehouse[res] = Math.max(0, (nextWarehouse[res] ?? 0) - amt);
          }
        }
      }

      // Board queue #2: fund the build through the construction
      // funding order (treasury → palace valve → Istisna, the last
      // through the eligibility gate). Funding runs BEFORE the cube
      // is written, and the cube write starts from the funded state
      // so a pledge recorded by the draw (condition 6) survives.
      // The materials gate above is untouched — funding covers gold
      // only, never materials, and never twice for one build.
      let baseState: GameState = state;
      let fundingNote: string | null = null;
      // B22: the build is charged its DERIVED cost (anchor moved by its
      // own material index), never the raw THEMES[].cost anchor.
      const buildCost = derivedBuildCost(action.themeId, state.prices);
      if (buildCost > 0) {
        const plan = planConstructionFunding(state, buildCost, action.themeId);
        if (!plan.ok) {
          return {
            ...state,
            toasts: appendToasts(state.toasts, [
              createToast(
                plan.istisnaBlock
                  ? `تعذّر البناء — ${plan.istisnaBlock.detailAr}`
                  : STRINGS.toasts.notEnoughGold,
                'warning'
              ),
            ]),
            pendingAudioCue: makeCue('error'),
          };
        }
        const applied = applyConstructionFunding(
          state,
          plan,
          'build',
          `بناء ${STRINGS.themes[action.themeId].name}`
        );
        if (!applied) {
          return {
            ...state,
            toasts: appendToasts(state.toasts, [
              createToast(STRINGS.toasts.notEnoughGold, 'warning'),
            ]),
            pendingAudioCue: makeCue('error'),
          };
        }
        baseState = applied.state;
        fundingNote = describeFundingSourcesAr(plan, applied.marginRate);
      }

      const now = Date.now();
      const nextCubes = baseState.cubes.map((c) => {
        if (c.id !== action.cubeId) return c;
        // Build-time herd choice: stamped only on a pasture placement,
        // validated against the two real kinds — anything else keeps
        // the sheep default rather than inventing a third herd.
        const herdStamp =
          action.themeId === 'pasture' &&
          (action.pastureAnimal === 'cattle' || action.pastureAnimal === 'sheep')
            ? { pastureAnimal: action.pastureAnimal }
            : {};
        if (check.targetSlot === 0) {
          return {
            ...c,
            themeId: action.themeId,
            builtAt: now,
            progress: 0,
            shortage: null,
            ...herdStamp,
          };
        }
        return {
          ...c,
          secondThemeId: action.themeId,
          secondBuiltAt: now,
          secondProgress: 0,
          secondShortage: null,
          ...herdStamp,
        };
      });

      const evalNeeds = computeNeedsAndSatisfaction(
        nextCubes,
        nextWarehouse,
        state.population,
        state.hungerFlag,
        computeTaxMoodDelta(state.taxPolicy, state.citizenWealth, state.population),
        state.citizens,
        state.totalMonths
      );

      const updated: GameState = {
        ...baseState,
        cubes: nextCubes,
        warehouse: nextWarehouse,
        satisfaction: applyArrearsCap(evalNeeds.satisfaction, arrearsWithIstisna(state.arrears, baseState.constructionIstisna), state.population),
        needs: evalNeeds.needs,
        toasts: fundingNote
          ? appendToasts(baseState.toasts, [createToast(fundingNote, 'info')])
          : baseState.toasts,
        pendingAudioCue: makeCue('build'),
      };

      return evaluateObjectivesAndProgression(updated);
    }

    case 'DEMOLISH_THEME': {
      const cube = state.cubes[action.cubeId];
      if (!cube || cube.owner !== 'player') return state;
      // Element 5.2 & H5: Crown cannot demolish or confiscate private property or collateral
      if (typeof cube.privateOwnerId === 'number' || cube.collateralLoanId != null) return state;
      if (action.slot === 0 && cube.themeId && THEMES[cube.themeId].nonDemolishable) {
        return state;
      }
      // V5 Prompt 11: a cemetery plot holding graves can never be
      // demolished — the dead are not evicted. An empty plot can.
      const demolishedTheme =
        action.slot === 0 ? cube.themeId : cube.secondThemeId;
      if (
        demolishedTheme === 'cemetery' &&
        state.cemetery.graves.some((g) => g.cubeId === action.cubeId)
      ) {
        return state;
      }

      const nextCubes = state.cubes.map((c) => {
        if (c.id !== action.cubeId) return c;
        if (action.slot === 0) {
          if (c.secondThemeId) {
            return {
              ...c,
              themeId: c.secondThemeId,
              builtAt: c.secondBuiltAt,
              progress: c.secondProgress,
              shortage: c.secondShortage,
              secondThemeId: null,
              secondBuiltAt: null,
              secondProgress: 0,
              secondShortage: null,
            };
          }
          return {
            ...c,
            themeId: null,
            builtAt: null,
            progress: 0,
            shortage: null,
          };
        }
        return {
          ...c,
          secondThemeId: null,
          secondBuiltAt: null,
          secondProgress: 0,
          secondShortage: null,
        };
      });

      const evalNeeds = computeNeedsAndSatisfaction(
        nextCubes,
        state.warehouse,
        state.population,
        state.hungerFlag,
        computeTaxMoodDelta(state.taxPolicy, state.citizenWealth, state.population),
        state.citizens,
        state.totalMonths
      );

      return {
        ...state,
        cubes: nextCubes,
        satisfaction: applyArrearsCap(evalNeeds.satisfaction, arrearsWithIstisna(state.arrears, state.constructionIstisna), state.population),
        needs: evalNeeds.needs,
      };
    }

    case 'BUY_CUBE': {
      const cube = state.cubes[action.cubeId];
      if (!cube || !isPurchasableNeutralCube(state.cubes, cube)) return state;

      const price = getCubePurchasePrice(state.cubes, cube);
      // Board queue #2: land is the first link of construction —
      // the same funding order applies (treasury → valve → Istisna),
      // except the bank never commissions land (eligibility
      // condition 4: istisna' is for buildings only).
      const plan = planConstructionFunding(state, price, null);
      if (!plan.ok) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast(
              plan.istisnaBlock
                ? `تعذّر الشراء — ${plan.istisnaBlock.detailAr}`
                : STRINGS.toasts.notEnoughGold,
              'warning'
            ),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }
      const applied = applyConstructionFunding(state, plan, 'land', 'شراء أرض');
      if (!applied) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast(STRINGS.toasts.notEnoughGold, 'warning'),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }

      const nextCubes = applied.state.cubes.map((c) =>
        c.id === action.cubeId ? { ...c, owner: 'player' as const } : c
      );

      const fundingNote = describeFundingSourcesAr(plan, applied.marginRate);
      const updated: GameState = {
        ...applied.state,
        cubes: nextCubes,
        toasts: appendToasts(state.toasts, [
          createToast(STRINGS.toasts.cubePurchased, 'success'),
          ...(fundingNote ? [createToast(fundingNote, 'info' as const)] : []),
        ]),
        pendingAudioCue: makeCue('build'),
      };

      return evaluateObjectivesAndProgression(updated);
    }

    case 'BUY_CUBES_BULK': {
      const check = validateBulkCubePurchase(state.cubes, action.cubeIds);
      if (check.empty) return state;

      if (!check.valid) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast(
              check.reasonAr ?? 'تعذّر تنفيذ الشراء المتعدد.',
              'warning'
            ),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }

      // Board queue #2: one funding plan for the whole bulk price —
      // the batch is funded once, in the same order, never per-cube
      // (no double-funding, no partial silent sources). Land is
      // never istisna'-financed (eligibility condition 4).
      const plan = planConstructionFunding(state, check.totalPrice, null);
      if (!plan.ok) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast(
              plan.istisnaBlock
                ? `تعذّر الشراء — ${plan.istisnaBlock.detailAr}`
                : STRINGS.toasts.notEnoughGold,
              'warning'
            ),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }

      const count = check.uniqueIds.length;
      const labelAr = count === 1 ? 'شراء أرض' : `شراء ${count} أراضٍ`;
      const applied = applyConstructionFunding(state, plan, 'land', labelAr);
      if (!applied) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast(STRINGS.toasts.notEnoughGold, 'warning'),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }

      const successMsg =
        count === 1
          ? `تم شراء أرض واحدة بمبلغ ${check.totalPrice} ذهب`
          : `تم شراء ${count} أراضٍ بمبلغ ${check.totalPrice} ذهب`;
      const fundingNote = describeFundingSourcesAr(plan, applied.marginRate);

      const updated: GameState = {
        ...applied.state,
        // Purchased cubes come from the validator's working set;
        // every other cube keeps the funding-applied state.
        cubes: applied.state.cubes.map((c) =>
          check.uniqueIds.includes(c.id) ? check.workingCubes[c.id] : c
        ),
        toasts: appendToasts(state.toasts, [
          createToast(successMsg, 'success'),
          ...(fundingNote ? [createToast(fundingNote, 'info' as const)] : []),
        ]),
        pendingAudioCue: makeCue('build'),
      };

      return evaluateObjectivesAndProgression(updated);
    }

    case 'TRADE_RESOURCE': {
      if (state.level < 2) return state;
      const result = executeTrade(
        state.cubes,
        state.gold,
        state.warehouse,
        state.prices,
        state.dailyBought,
        state.dailySold,
        action.resource,
        action.side,
        action.quantity,
        action.maxQuantityCap,
        state.palaceOfPeople.gold
      );

      const partialNotice = result.palaceLimited
        ? `باع ${result.tradedQty} من ${result.requestedQty} — صندوق قصر الشعب لا يملك أكثر من ذلك`
        : null;

      if (result.tradedQty <= 0) {
        return {
          ...state,
          toasts: partialNotice
            ? appendToasts(state.toasts, [createToast(partialNotice, 'warning')])
            : state.toasts,
          pendingAudioCue: makeCue('error'),
        };
      }

      let afterTransfer: GameState = state;
      if (result.totalGoldMoved > 0) {
        const resName = nameOrFallbackAr(STRINGS.resources[action.resource], 'resource');
        const tx = transferGold(state, {
          from: action.side === 'buy' ? 'treasury' : 'palace',
          to: action.side === 'buy' ? 'palace' : 'treasury',
          amount: result.totalGoldMoved,
          kind: 'trade',
          labelAr:
            action.side === 'buy'
              ? `بورصة: شراء ${result.tradedQty} ${resName}`
              : `بورصة: بيع ${result.tradedQty} ${resName}`,
          exact: true,
        });
        if (!tx.ok) {
          return {
            ...state,
            pendingAudioCue: makeCue('error'),
          };
        }
        afterTransfer = tx.state;
      }

      const evalNeeds = computeNeedsAndSatisfaction(
        state.cubes,
        result.warehouse,
        state.population,
        state.hungerFlag,
        computeTaxMoodDelta(state.taxPolicy, state.citizenWealth, state.population),
        state.citizens,
        state.totalMonths
      );

      const updated: GameState = {
        ...afterTransfer,
        warehouse: result.warehouse,
        dailyBought: result.dailyBought,
        dailySold: result.dailySold,
        satisfaction: applyArrearsCap(evalNeeds.satisfaction, arrearsWithIstisna(state.arrears, state.constructionIstisna), state.population),
        needs: evalNeeds.needs,
        toasts: partialNotice
          ? appendToasts(afterTransfer.toasts, [createToast(partialNotice, 'warning')])
          : afterTransfer.toasts,
        pendingAudioCue: makeCue('trade'),
      };

      return evaluateObjectivesAndProgression(updated);
    }

    case 'BUY_MATERIALS': {
      // Mega-audit Tier 3 (E8, RED-12): quantities are cleaned BEFORE
      // pricing — the old filter kept fractional (0.5 wood bought for
      // fractional gold) and Infinity quantities (a NaN charge that
      // silently no-oped the exact transfer while stock was added).
      // Cleaned: finite, floored, at least 1, and never above the
      // warehouse stock ceiling.
      // Tier 4 (D3): the binding headroom is now the gameplay storage
      // capacity (the Tier 3 ceiling remains as the outer bound via
      // the capacity itself being far below it).
      const entries = (
        Object.entries(action.items) as Array<[TradedResourceKey, number | undefined]>
      )
        .map(([res, qty]): [TradedResourceKey, number] => {
          const cleaned =
            typeof qty === 'number' && Number.isFinite(qty)
              ? Math.floor(qty)
              : 0;
          const headroom = Math.min(
            Math.max(0, MAX_WAREHOUSE_STOCK - (state.warehouse[res] ?? 0)),
            getStorageHeadroom(state.cubes, state.warehouse, res)
          );
          return [res, Math.min(cleaned, headroom)];
        })
        .filter((entry): entry is [TradedResourceKey, number] => entry[1] > 0);
      if (entries.length === 0) return state;

      let total = 0;
      for (const [res, qty] of entries) {
        const unitPrice = getEffectiveBuyPrice(state.prices[res], state.cubes);
        total += unitPrice * qty;
      }

      if (total <= 0) return state;
      const tx = transferGold(state, {
        from: 'treasury',
        to: 'palace',
        amount: total,
        kind: 'materials',
        labelAr: 'شراء خامات',
        exact: true,
      });
      if (!tx.ok) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast(STRINGS.toasts.notEnoughGold, 'warning'),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }

      const nextWarehouse = { ...state.warehouse };
      const nextBought = { ...state.dailyBought };
      for (const [res, qty] of entries) {
        nextWarehouse[res] = (nextWarehouse[res] ?? 0) + qty;
        nextBought[res] = (nextBought[res] ?? 0) + qty;
      }

      const evalNeeds = computeNeedsAndSatisfaction(
        state.cubes,
        nextWarehouse,
        state.population,
        state.hungerFlag,
        computeTaxMoodDelta(state.taxPolicy, state.citizenWealth, state.population),
        state.citizens,
        state.totalMonths
      );

      const updated: GameState = {
        ...tx.state,
        warehouse: nextWarehouse,
        dailyBought: nextBought,
        satisfaction: applyArrearsCap(evalNeeds.satisfaction, arrearsWithIstisna(state.arrears, state.constructionIstisna), state.population),
        needs: evalNeeds.needs,
        pendingAudioCue: makeCue('trade'),
      };

      return evaluateObjectivesAndProgression(updated);
    }

    case 'RESOLVE_LAND_REQUEST': {
      const targetRequest = state.landRequests.find(
        (r) => r.id === action.requestId
      );
      const res = resolveLandRequest({
        cubes: state.cubes,
        citizens: state.citizens,
        landRequests: state.landRequests,
        gold: state.gold,
        policeRecords: state.policeRecords,
        totalMonths: state.totalMonths,
        requestId: action.requestId,
        approve: action.approve,
        rejectReason: action.rejectReason,
      });

      if (!res.resolved) {
        if (res.landRequests === state.landRequests) {
          return state;
        }
        return {
          ...state,
          landRequests: res.landRequests,
          toasts: appendToasts(state.toasts, [
            createToast('تعذّر تنفيذ طلب الأرض لانتفاء الشروط', 'warning'),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }

      let nextLedger = state.ledger;
      if (res.ledgerItem) {
        nextLedger = appendLedger(
          nextLedger,
          state.day,
          res.ledgerItem.kind,
          res.ledgerItem.amount,
          res.ledgerItem.labelAr
        );
      }

      const saleAmount = targetRequest?.price ?? res.ledgerItem?.amount ?? 0;
      const nextDecrees = res.approved
        ? logDecree(state.decrees, {
            month: state.totalMonths,
            kind: 'land_sale',
            labelAr: 'الموافقة على بيع أرض لمواطن',
            projectedAr: `إيراد فوري +${saleAmount} ذهب وضريبة أعمال 10% مستقبلاً`,
            projectedValue: saleAmount,
          })
        : logDecree(state.decrees, {
            month: state.totalMonths,
            kind: 'land_reject',
            labelAr: 'رفض طلب شراء أرض',
            projectedAr: 'الاحتفاظ بالأرض لخزينة التاج',
            projectedValue: null,
          });

      const toastMsg = res.approved
        ? `تم بيع الأرض بنجاح (+${res.ledgerItem?.amount ?? 0} ذهب)`
        : 'تم رفض طلب شراء الأرض';

      const updated: GameState = {
        ...state,
        cubes: res.cubes,
        citizens: res.citizens,
        gold: res.gold,
        citizenWealth: res.citizenWealth,
        landRequests: res.landRequests,
        policeRecords: res.policeRecords,
        ledger: nextLedger,
        decrees: nextDecrees,
        toasts: appendToasts(state.toasts, [
          createToast(toastMsg, res.approved ? 'success' : 'info'),
        ]),
        pendingAudioCue: makeCue(res.approved ? 'trade' : 'day'),
      };

      return evaluateObjectivesAndProgression(updated);
    }

    // Chain Step 3 (B29): share trading. The engine mutates a working
    // slice; the reducer hands it deep copies and adopts them only
    // on success — a refused trade leaves the state untouched and
    // the refusal reason reaches the king as a toast.
    case 'CREATE_SHARE_OFFER':
    case 'ACCEPT_SHARE_OFFER':
    case 'CANCEL_SHARE_OFFER': {
      const slice: ShareTradingSlice = {
        citizens: state.citizens.map((c) => ({ ...c })),
        cubes: state.cubes.map((c) => ({ ...c })),
        assetShares: state.assetShares.map((r) => ({
          ...r,
          shares: r.shares.map((s) => ({ ...s })),
        })),
        shareOffers: state.shareOffers.map((o) => ({ ...o })),
      };
      let ok = false;
      let reasonAr = '';
      let ledgerItem: Omit<LedgerEntry, 'id' | 'day'> | null = null;
      let toastAr = '';
      if (action.type === 'CREATE_SHARE_OFFER') {
        const nextOfferId =
          slice.shareOffers.reduce((mx, o) => Math.max(mx, o.id), 0) + 1;
        const res = createShareOffer(slice, {
          sellerId: action.sellerId,
          cubeId: action.cubeId,
          num: action.num,
          den: action.den,
          priceSilver: action.priceSilver,
          month: state.totalMonths,
          nextOfferId,
        });
        ok = res.ok;
        if (res.ok) toastAr = 'سُجّل عرض بيع النصيب — للورثة الشركاء حق الشفعة حتى نهاية الشهر';
        else reasonAr = res.reasonAr;
      } else if (action.type === 'ACCEPT_SHARE_OFFER') {
        const res = acceptShareOffer(
          slice,
          { offerId: action.offerId, buyerId: action.buyerId, month: state.totalMonths },
          (c) => shareManagerScore(c, state.totalMonths)
        );
        ok = res.ok;
        if (res.ok) {
          ledgerItem = res.ledgerItem;
          toastAr =
            res.collapsedToCitizenId !== undefined
              ? 'اكتمل النصيب: عاد الأصل ملكًا كاملًا لشريك واحد'
              : 'تم شراء النصيب بعقد فوري';
        } else reasonAr = res.reasonAr;
      } else {
        ok = cancelShareOffer(slice, action.offerId, action.byCitizenId);
        if (ok) toastAr = 'أُلغي عرض بيع النصيب';
        else reasonAr = 'لا يوجد عرض بهذا الرقم لهذا البائع';
      }
      if (!ok) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast(`تعذّر إتمام عملية النصيب: ${reasonAr}`, 'warning'),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }
      let nextLedger = state.ledger;
      if (ledgerItem) {
        nextLedger = appendLedger(
          nextLedger,
          state.day,
          ledgerItem.kind,
          ledgerItem.amount,
          ledgerItem.labelAr
        );
      }
      const updated: GameState = {
        ...state,
        citizens: slice.citizens,
        cubes: slice.cubes,
        citizenWealth: sumCitizenWealth(slice.citizens),
        assetShares: slice.assetShares,
        shareOffers: slice.shareOffers,
        ledger: nextLedger,
        toasts: appendToasts(state.toasts, [createToast(toastAr, 'success')]),
        pendingAudioCue: makeCue('trade'),
      };
      return evaluateObjectivesAndProgression(updated);
    }

    case 'TAKE_LOAN': {
      const res = executeTakeLoan(state, action);
      if (!res.success) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast(res.errorAr ?? 'تعذر طلب القرض الحسن', 'warning'),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }
      const newLoan = res.state.bankLoans[res.state.bankLoans.length - 1];
      const nextDecrees = newLoan
        ? logDecree(res.state.decrees, {
            month: state.totalMonths,
            kind: 'loan_taken',
            labelAr: `قرض حسن من قصر الشعب (${newLoan.principal} ذهب)`,
            projectedAr: `سيولة +${newLoan.principal} ذهب، يُردّ أصله فقط ${newLoan.repayable} ذهب على ${newLoan.termMonths} أشهر بلا أي زيادة`,
            projectedValue: newLoan.principal,
          })
        : res.state.decrees;
      const updated = {
        ...res.state,
        decrees: nextDecrees,
        toasts: appendToasts(res.state.toasts, [
          createToast('تم استلام القرض الحسن من قصر الشعب بنجاح', 'success'),
        ]),
        pendingAudioCue: makeCue('trade'),
      };
      return evaluateObjectivesAndProgression(updated);
    }

    case 'REPAY_LOAN_FULL': {
      const res = executeRepayLoanFull(state);
      if (!res.success) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast(res.errorAr ?? 'تعذر سداد القرض الحسن', 'warning'),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }
      const nextDecrees = logDecree(res.state.decrees, {
        month: state.totalMonths,
        kind: 'loan_repaid',
        labelAr: 'سداد مبكر كامل للقرض الحسن',
        projectedAr: 'ثقة قصر الشعب +10 وتحرير الأراضي المرهونة',
        projectedValue: 10,
      });
      const updated = {
        ...res.state,
        decrees: nextDecrees,
        toasts: appendToasts(res.state.toasts, [
          createToast('تم السداد الكامل للقرض الحسن وارتفعت ثقة قصر الشعب', 'success'),
        ]),
        pendingAudioCue: makeCue('reward'),
      };
      return evaluateObjectivesAndProgression(updated);
    }

    case 'BUYBACK_CUBE': {
      const res = executeBuybackCube(state, action.cubeId);
      if (!res.success) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast(res.errorAr ?? 'تعذر استرداد الأرض', 'warning'),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }
      const updated = {
        ...res.state,
        toasts: appendToasts(res.state.toasts, [
          createToast('تم استرداد الأرض بنجاح من بنك الشعب', 'success'),
        ]),
        pendingAudioCue: makeCue('trade'),
      };
      return evaluateObjectivesAndProgression(updated);
    }

    case 'ACTIVATE_ISTISNA': {
      // Board queue #2: activating the facility IS the king's
      // choice to let the People's Bank finance construction
      // (Istisna) when the treasury and the palace valve fall
      // short. Every financed build then announces its sources and
      // its fixed margin in a toast — no silent draw ever.
      const res = executeActivateIstisna(state);
      if (!res.success) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast(res.errorAr ?? 'تعذّر تفعيل استصناع البناء', 'warning'),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }
      const updated = {
        ...res.state,
        toasts: appendToasts(res.state.toasts, [
          createToast('تم تفعيل استصناع البناء — بنك الشعب سيستصنع المباني عند نقص الخزينة والصمام ويبيعها للملك بثمن مؤجل معلن', 'success'),
        ]),
        pendingAudioCue: makeCue('trade'),
      };
      return evaluateObjectivesAndProgression(updated);
    }

    case 'REPAY_ISTISNA_FULL': {
      const res = executeRepayIstisnaFull(state);
      if (!res.success) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast(res.errorAr ?? 'تعذّر سداد استصناع البناء', 'warning'),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }
      const updated = {
        ...res.state,
        toasts: appendToasts(res.state.toasts, [
          createToast('تم السداد الكامل لاستصناع البناء وارتفعت ثقة بنك الشعب', 'success'),
        ]),
        pendingAudioCue: makeCue('reward'),
      };
      return evaluateObjectivesAndProgression(updated);
    }

    case 'SET_SALARY_SYSTEM': {
      // Wage system (board repair V1): the king picks the cadence.
      // - The FIRST choice (from the advisor's card at the first
      //   month boundary): picking the running default ('daily')
      //   confirms it and locks from now; picking 'monthly' queues
      //   it for the next boundary like any switch.
      // - A SWITCH never applies mid-month (hacker amendment): it is
      //   recorded as pending and the monthly processor applies it
      //   at the next month boundary, where the 3-month lock starts.
      //   Picking the running mode again cancels a pending switch.
      // A locked request is a no-op — the lock lives in state, so
      // neither the UI nor a replayed action can bypass it.
      const current = state.salarySystem ?? {
        mode: 'daily' as SalarySystemMode,
        lockedUntilMonth: 0,
      };
      if (action.mode !== 'daily' && action.mode !== 'monthly') {
        return state;
      }
      if (!current.choiceMade) {
        if (action.mode === current.mode) {
          return {
            ...state,
            salarySystem: {
              ...current,
              choiceMade: true,
              choicePending: false,
              lockedUntilMonth: state.totalMonths + SALARY_SWITCH_LOCK_MONTHS,
            },
          };
        }
        return {
          ...state,
          salarySystem: {
            ...current,
            choiceMade: true,
            choicePending: false,
            pendingMode: action.mode,
            pendingEffectiveMonth: state.totalMonths + 1,
          },
        };
      }
      if (state.totalMonths < current.lockedUntilMonth) return state;
      if (action.mode === current.mode) {
        // Re-picking the running system cancels a pending switch.
        if (!current.pendingMode) return state;
        return {
          ...state,
          salarySystem: { ...current, pendingMode: null, pendingEffectiveMonth: 0 },
        };
      }
      if (current.pendingMode === action.mode) return state;
      return {
        ...state,
        salarySystem: {
          ...current,
          pendingMode: action.mode,
          pendingEffectiveMonth: state.totalMonths + 1,
        },
      };
    }

    case 'SET_MINIMUM_WAGE': {
      // Wage floor decree (board repair V1): the floor is live from
      // genesis at 12; a decree is valid only at or above that
      // minimum and only ever UPWARD from the current floor — a king
      // may raise his people's floor, never lower it. (Reaching
      // 1,000 is conditional on the atomic redenomination — see
      // constants.ts; the decree's presentation states it.)
      // Invalid or lowering requests are no-ops.
      const amount =
        typeof action.amount === 'number' && Number.isFinite(action.amount)
          ? Math.floor(action.amount)
          : 0;
      if (amount < MINIMUM_WAGE_DECREE_MIN) return state;
      if (amount > MINIMUM_WAGE_DECREE_MAX) return state;
      if (amount <= (state.minimumWageGold ?? 0)) return state;
      return { ...state, minimumWageGold: amount };
    }

    case 'SET_TAX_POLICY': {
      const nextPolicy = normalizeTaxPolicy(action.mode, action.percent);
      if (
        nextPolicy.mode === state.taxPolicy.mode &&
        nextPolicy.percent === state.taxPolicy.percent
      ) {
        return state;
      }

      const grossBase = getGrossPayrollBase({
        lastPayroll: state.lastPayroll,
        cubes: state.cubes,
        population: state.population,
        privateAds: state.privateAds,
      });
      const projectedImpact = projectTaxPolicyMonthlyImpact(
        nextPolicy,
        grossBase
      );
      const moodDelta = computeTaxMoodDelta(
        nextPolicy,
        state.citizenWealth,
        state.population
      );

      const labelAr =
        nextPolicy.mode === 'take'
          ? `ضريبة مرتبات ${nextPolicy.percent}%`
          : nextPolicy.mode === 'grant'
            ? `منحة ملكية على المرتبات ${nextPolicy.percent}%`
            : 'إلغاء ضريبة ومنحة المرتبات';

      const projectedAr =
        nextPolicy.mode === 'take'
          ? `وارد متوقع +${projectedImpact} ذهب/شهر، وأثر المزاج ${moodDelta}`
          : nextPolicy.mode === 'grant'
            ? `كلفة متوقعة ${projectedImpact} ذهب/شهر، وأثر المزاج +${moodDelta}`
            : 'أثر الخزنة 0 ذهب/شهر، وأثر المزاج 0';

      const nextDecrees = logDecree(state.decrees, {
        month: state.totalMonths,
        kind: 'tax_policy',
        labelAr,
        projectedAr,
        projectedValue: projectedImpact,
        taxMode: nextPolicy.mode,
      });

      const evalNeeds = computeNeedsAndSatisfaction(
        state.cubes,
        state.warehouse,
        state.population,
        state.hungerFlag,
        moodDelta,
        state.citizens,
        state.totalMonths
      );

      const updated: GameState = {
        ...state,
        taxPolicy: nextPolicy,
        decrees: nextDecrees,
        satisfaction: applyArrearsCap(evalNeeds.satisfaction, arrearsWithIstisna(state.arrears, state.constructionIstisna), state.population),
        needs: evalNeeds.needs,
        toasts: appendToasts(state.toasts, [
          createToast(`تم اعتماد السياسة المالية: ${labelAr}`, 'info'),
        ]),
        pendingAudioCue: makeCue('day'),
      };

      return evaluateObjectivesAndProgression(updated);
    }

    case 'SET_FAX_STATUS': {
      const validStatuses: ReadonlySet<OfficeFaxStatus> = new Set([
        'unread',
        'read',
        'acted',
        'dismissed',
      ]);
      if (!validStatuses.has(action.status)) return state;
      let changed = false;
      const nextFaxes = state.officeFaxes.map((f) => {
        if (f.id !== action.faxId) return f;
        // Acted faxes never regress to unread
        if (f.status === 'acted' && action.status === 'unread') return f;
        if (f.status === action.status) return f;
        changed = true;
        return { ...f, status: action.status };
      });
      return changed ? { ...state, officeFaxes: nextFaxes } : state;
    }

    case 'MARK_ALL_FAXES_READ': {
      let changed = false;
      const nextFaxes = state.officeFaxes.map((f) => {
        if (f.status !== 'unread') return f;
        changed = true;
        return { ...f, status: 'read' as const };
      });
      return changed ? { ...state, officeFaxes: nextFaxes } : state;
    }

    case 'LOG_ADVISOR_ACTION': {
      const nextFaxes = action.faxId
        ? state.officeFaxes.map((f) =>
            f.id === action.faxId ? { ...f, status: 'acted' as const } : f
          )
        : state.officeFaxes;
      const nextDecrees = logDecree(state.decrees, {
        month: state.totalMonths,
        kind: 'advisor_action',
        labelAr: action.labelAr,
        projectedAr: action.projectedAr,
        projectedValue: null,
      });
      return {
        ...state,
        officeFaxes: nextFaxes,
        decrees: nextDecrees,
      };
    }

    case 'SET_WORLD_PROFILE': {
      return {
        ...state,
        ...(action.myWorldPos !== undefined ? { myWorldPos: action.myWorldPos } : {}),
        ...(action.kingdomNameAr !== undefined ? { kingdomNameAr: action.kingdomNameAr } : {}),
        ...(action.rulerName !== undefined ? { rulerName: action.rulerName } : {}),
      };
    }

    case 'APPLY_CLOUD_SAVE': {
      const hydrated = hydrateGameState(action.save);
      return {
        ...hydrated,
        toasts: appendToasts(hydrated.toasts, [
          createToast(action.toastMessage, 'success'),
        ]),
      };
    }

    case 'APPLY_GOLDEN_SAVE': {
      // QW4: golden restore — the verified golden payload (goldenSave.ts
      // checked both integrity stamps before dispatch) is hydrated
      // exactly like any other save; the whole state is replaced
      // atomically, so a rewind can never half-apply.
      const hydrated = hydrateGameState(action.save);
      return {
        ...hydrated,
        toasts: appendToasts(hydrated.toasts, [
          createToast(action.toastMessage, 'success'),
        ]),
      };
    }

    case 'SYNC_WORLD_BOURSE': {
      // Mega-audit Tier 3 (E5/E8, RED-10): a world-bourse payload is
      // network input, not truth — prices pass the same PRICE_BANDS
      // clamp as hydrate and the inflation index is recomputed from
      // the cleaned prices, never taken from the payload.
      const cleanedBoursePrices = sanitizePricesOnHydrate(action.prices, 2);
      return {
        ...state,
        prices: cleanedBoursePrices,
        previousPrices: action.previousPrices
          ? sanitizePricesOnHydrate(action.previousPrices, 2)
          : state.previousPrices,
        inflationIndex: computeInflationIndex(cleanedBoursePrices),
        ...(action.tickerMessage ? { tickerMessage: action.tickerMessage } : {}),
      };
    }

    case 'CLAIM_THEME_PACKAGE': {
      // Graphics Round 3: the Skins Store claim. Records ownership only —
      // never activates anything. While TESTING_FREE the charge is 0 (the
      // store labels the receipt «مجاني — فترة التجربة»); the post-testing
      // payment hook belongs here, before claimPackage runs.
      if (!isPackageId(action.packageId)) return state;
      const next = claimPackage(state.visualSelection, action.packageId);
      if (next === state.visualSelection) return state;
      return { ...state, visualSelection: next };
    }

    case 'SET_VISUAL_PACKAGE': {
      // Presentation only: swaps the kingdom's theme package. Applying a
      // whole package clears per-building overrides (a clean full apply).
      // Round 3 guard: only OWNED packages can be activated (base always is).
      if (!isPackageId(action.packageId)) return state;
      if (!canActivatePackage(state.visualSelection, action.packageId)) return state;
      const next: VisualSelection = {
        packageId: action.packageId,
        overrides: {},
        ownedPackages: state.visualSelection.ownedPackages,
      };
      if (
        state.visualSelection.packageId === next.packageId &&
        Object.keys(state.visualSelection.overrides).length === 0
      ) {
        return state;
      }
      return { ...state, visualSelection: next };
    }

    case 'SET_BUILDING_VARIANT': {
      // Presentation only: per-building variant override.
      // Round 3 guard: only variants from OWNED packages can be swapped in.
      if (!isPackageId(action.packageId)) return state;
      if (!canSetBuildingVariant(state.visualSelection, action.packageId)) return state;
      const overrides = { ...state.visualSelection.overrides };
      if (action.packageId === state.visualSelection.packageId) {
        delete overrides[action.themeId];
      } else {
        overrides[action.themeId] = action.packageId;
      }
      return {
        ...state,
        visualSelection: {
          packageId: state.visualSelection.packageId,
          overrides,
          ownedPackages: state.visualSelection.ownedPackages,
        },
      };
    }

    case 'SET_PASTURE_ANIMAL': {
      // Chain Step 3, element 0: herd conversion. Guards are the whole
      // contract — a forged action (wrong cube, non-pasture theme, AI or
      // private cube, invalid animal) is a silent no-op, never a crash.
      if (action.animal !== 'sheep' && action.animal !== 'cattle') return state;
      const idx = state.cubes.findIndex((c) => c.id === action.cubeId);
      if (idx < 0) return state;
      const cube = state.cubes[idx];
      if (cube.owner !== 'player') return state;
      if (cube.themeId !== 'pasture' && cube.secondThemeId !== 'pasture') return state;
      if ((cube.pastureAnimal ?? 'sheep') === action.animal) return state;
      // The old herd leaves: both slots' in-flight progress restarts from
      // zero. That lost progress IS the conversion's cost — no gold price
      // is invented for a herd swap.
      const nextCubes = state.cubes.slice();
      nextCubes[idx] = {
        ...cube,
        pastureAnimal: action.animal,
        progress: 0,
        secondProgress: 0,
      };
      return { ...state, cubes: nextCubes };
    }

    case 'CLOSE_PRIVATE_PROJECT': {
      // Chain Step 3, element 2 (M4/M5): the owner asks to close his
      // business (plan element 3, closure (c)). The king closes it —
      // the same effects as the wage rule (theme gone, ads gone, fax,
      // owner memory) plus the closure sale: the stock is sold at
      // wholesale, the unpaid wages are paid first, the remainder
      // stays with the owner. Guards: a forged action (wrong cube,
      // crown cube, no theme, no owner) is a silent no-op, never a
      // crash — exactly like the pasture conversion above.
      const idx = state.cubes.findIndex((c) => c.id === action.cubeId);
      if (idx < 0) return state;
      const cube = state.cubes[idx];
      if (cube.owner !== 'player') return state;
      if (typeof cube.privateOwnerId !== 'number') return state;
      if (!cube.themeId || cube.themeId === 'house') return state;
      const ownerId = cube.privateOwnerId;
      const owner = state.citizens.find((c) => c.id === ownerId);
      const debts = state.privateAds
        .filter(
          (a) =>
            a.cubeId === cube.id &&
            (a.unpaidWage ?? 0) > 0 &&
            typeof a.unpaidWorkerId === 'number'
        )
        .map((a) => ({
          workerId: a.unpaidWorkerId as number,
          amount: a.unpaidWage as number,
        }));
      const sale = sellClosedBusinessStock({
        cubeId: cube.id,
        ownerId,
        chains: state.chains,
        warehouse: state.warehouse,
        cubes: state.cubes,
        prices: state.prices,
        gold: {
          gold: state.gold,
          citizenWealth: state.citizenWealth,
          palaceOfPeople: state.palaceOfPeople,
          peoplesBank: state.peoplesBank,
          ledger: state.ledger,
          day: state.day,
          citizens: state.citizens,
        },
        debts,
      });
      const nextCubes = state.cubes.slice();
      nextCubes[idx] = addToPrivateBooks(
        {
          ...cube,
          themeId: null,
          secondThemeId: null,
          progress: 0,
          secondProgress: 0,
          shortage: null,
          secondShortage: null,
          privateIntendedTheme: null,
          privateNoSaleMonths: 0,
          degraded: false,
        },
        sale.saleTotal > 0 ? { sales: sale.saleTotal } : {}
      );
      const nextCitizens = sale.gold.citizens ?? state.citizens;
      const ownerAfterSale =
        nextCitizens.find((c) => c.id === ownerId) ?? owner;
      const citizensAfter = ownerAfterSale
        ? nextCitizens.map((c) =>
            c.id === ownerId
              ? addCitizenMemory(ownerAfterSale, {
                  month: state.totalMonths,
                  kind: 'job_lost',
                  cubeId: cube.id,
                  amount: null,
                })
              : c
          )
        : nextCitizens;
      return {
        ...state,
        cubes: nextCubes,
        chains: sale.chains,
        warehouse: sale.warehouse,
        gold: sale.gold.gold,
        citizenWealth: sale.gold.citizenWealth,
        palaceOfPeople: sale.gold.palaceOfPeople,
        peoplesBank: sale.gold.peoplesBank,
        ledger: sale.gold.ledger,
        citizens: citizensAfter,
        privateAds: state.privateAds.filter((a) => a.cubeId !== cube.id),
        officeFaxes: appendOrMergeFaxes(
          state.officeFaxes,
          [
            {
              id: `closure-owner-${state.totalMonths}-${cube.id}`,
              month: state.totalMonths,
              office: 'labor',
              textAr: `أُغلق مشروع ${owner?.name ?? 'مواطن'} بطلب المالك — بيعت بضاعته بسعر الجملة (${sale.saleTotal} ذهب) وسُددت أجوره المتأخرة أولاً (${sale.debtsPaid} ذهب)`,
              status: 'unread',
            },
          ],
          false
        ),
        toasts: appendToasts(state.toasts, [
          createToast(
            `أُغلق مشروع ${owner?.name ?? 'مواطن'} بطلب المالك`,
            'info'
          ),
        ]),
      };
    }

    case 'SET_BORDER_OPEN': {
      if (state.borderOpen === action.open) return state;
      return {
        ...state,
        borderOpen: action.open,
        toasts: appendToasts(state.toasts, [
          createToast(
            action.open
              ? 'تم فتح حدود المملكة لتأشيرات السفر'
              : 'تم إغلاق حدود المملكة أمام تأشيرات السفر الجديدة',
            'info'
          ),
        ]),
      };
    }

    case 'RESERVE_MARKET_LISTING': {
      const qty = cleanStock(action.qty);
      if (qty <= 0) return state;
      const cur = Math.max(0, state.warehouse[action.resource] ?? 0);
      const deducted = Math.min(cur, qty);
      if (deducted <= 0) return state;
      return {
        ...state,
        warehouse: {
          ...state.warehouse,
          [action.resource]: cur - deducted,
        },
        // Tier 3 (E5): the deduction is recorded as ESCROW — the only
        // balance RETURN_MARKET_STOCK may ever pay back from.
        reservedByResource: {
          ...state.reservedByResource,
          [action.resource]:
            (state.reservedByResource[action.resource] ?? 0) + deducted,
        },
        toasts: appendToasts(state.toasts, [
          createToast(
            `تم عرض ${deducted} ${STRINGS.resources[action.resource]} في السوق العالمي`,
            'success'
          ),
        ]),
        pendingAudioCue: makeCue('trade'),
      };
    }

    case 'RETURN_MARKET_STOCK': {
      // Mega-audit Tier 3 (E5, RED-03 Critical): the return used to
      // credit the payload quantity with NO local proof — the audit
      // conjured 100,000 fish from nothing. A return may now release
      // at most what this kingdom's own escrow actually holds for
      // that resource (recorded by RESERVE_MARKET_LISTING).
      const qty = cleanStock(action.qty);
      if (qty <= 0) return state;
      const escrow = state.reservedByResource[action.resource] ?? 0;
      const returned = Math.min(qty, escrow);
      if (returned <= 0) return state;
      return {
        ...state,
        warehouse: {
          ...state.warehouse,
          [action.resource]:
            (state.warehouse[action.resource] ?? 0) + returned,
        },
        reservedByResource: {
          ...state.reservedByResource,
          [action.resource]: escrow - returned,
        },
        ...(action.toastMessage
          ? {
              toasts: appendToasts(state.toasts, [
                createToast(action.toastMessage, 'info'),
              ]),
            }
          : {}),
      };
    }

    case 'APPLY_MARKET_PURCHASE': {
      const qty = cleanStock(action.qty);
      const cost = cleanAmount(action.buyerPays);
      if (qty <= 0) return state;
      // Mega-audit Tier 3 (E5, RED-03): a purchase payload must pay
      // real gold. buyerPays = 0 used to grant the full quantity free,
      // and a cost above the treasury was silently forgiven down to 0
      // by Math.max(0, gold - cost) while the goods still arrived.
      // Now: no payment or an unpayable price rejects the purchase.
      if (cost <= 0 || cost > state.gold) {
        return {
          ...state,
          toasts: appendToasts(state.toasts, [
            createToast(STRINGS.toasts.notEnoughGold, 'warning'),
          ]),
          pendingAudioCue: makeCue('error'),
        };
      }
      const nextGold = state.gold - cost;
      const nextLedger =
        cost > 0
          ? appendLedger(
              state.ledger,
              state.day,
              'trade',
              -cost,
              `شراء ${STRINGS.resources[action.resource]} من ${action.sellerNameAr}`
            )
          : state.ledger;
      return evaluateObjectivesAndProgression({
        ...state,
        gold: nextGold,
        warehouse: {
          ...state.warehouse,
          [action.resource]: Math.min(
            MAX_WAREHOUSE_STOCK,
            (state.warehouse[action.resource] ?? 0) + qty
          ),
        },
        ledger: nextLedger,
        toasts: appendToasts(state.toasts, [
          createToast(
            `تم شراء ${qty} ${STRINGS.resources[action.resource]} مقابل ${cost} ذهب`,
            'success'
          ),
        ]),
        pendingAudioCue: makeCue('trade'),
      });
    }

    case 'COLLECT_MARKET_CLAIMS': {
      // Tier 3 (E5, RED-03): the amount is cleaned (NaN used to sail
      // past `amount <= 0` and poison the treasury) and capped at the
      // same per-write bound the Firestore rules enforce; the claim
      // timestamp must be finite — a NaN timestamp defeated the
      // monotonic replay guard and then poisoned it for every later
      // legitimate claim.
      const amount = Math.min(
        MAX_CLOUD_CLAIM_PER_COLLECT,
        cleanAmount(action.collectedGold)
      );
      if (amount <= 0) return state;
      if (
        typeof action.claimUpdatedAt !== 'number' ||
        !Number.isFinite(action.claimUpdatedAt)
      ) {
        return state;
      }
      if (
        state.lastMarketClaimAt !== undefined &&
        action.claimUpdatedAt <= state.lastMarketClaimAt
      ) {
        return state;
      }
      const nextLedger = appendLedger(
        state.ledger,
        state.day,
        'trade',
        amount,
        'مبيعات السوق العالمي'
      );
      return evaluateObjectivesAndProgression({
        ...state,
        gold: state.gold + amount,
        ledger: nextLedger,
        lastMarketClaimAt: action.claimUpdatedAt,
        toasts: appendToasts(state.toasts, [
          createToast(`تم تحصيل ${amount} ذهب من مبيعات السوق العالمي`, 'success'),
        ]),
        pendingAudioCue: makeCue('reward'),
      });
    }

    case 'SETTLE_CITIZEN_MARKET_IMPORT': {
      const pays = Math.max(0, Math.floor(action.buyerPays));
      if (pays <= 0) return state;
      const settledPalace = settleOnlineCitizenImport(state.palaceOfPeople, pays);
      return {
        ...state,
        palaceOfPeople: settledPalace,
        lastImportedFoodUnits: Math.max(
          0,
          (state.lastImportedFoodUnits ?? 0) - Math.max(0, Math.floor(action.boughtQty))
        ),
      };
    }

    case 'SET_EMBASSY_PLOTS': {
      // Tier 3 (E5): embassy plots are network-origin state — they go
      // through the same sanitizer hydrate uses (real cubes only, no
      // palace/camp collisions, deduped) instead of being installed
      // verbatim.
      return {
        ...state,
        embassyPlots: sanitizeEmbassyPlotsOnHydrate(
          action.plots,
          state.cubes,
          state.camp?.cubeId ?? null
        ),
      };
    }

    case 'APPLY_EMBASSY_FEE_PAYMENT': {
      const amount = Math.max(0, Math.floor(action.amount));
      if (amount <= 0) return state;
      const paid = Math.min(state.gold, amount);
      const nextLedger =
        paid > 0
          ? appendLedger(state.ledger, state.day, 'trade', -paid, 'رسوم السفارات الشهرية')
          : state.ledger;
      return {
        ...state,
        gold: Math.max(0, state.gold - paid),
        ledger: nextLedger,
        ...(action.toastMessage
          ? {
              toasts: appendToasts(state.toasts, [
                createToast(action.toastMessage, 'info'),
              ]),
            }
          : {}),
      };
    }

    case 'APPLY_EMBASSY_PRICE_SETTLEMENT': {
      const amount = Math.max(0, Math.floor(action.amount));
      if (amount <= 0) return state;
      const paid = Math.min(state.gold, amount);
      const nextLedger =
        paid > 0
          ? appendLedger(state.ledger, state.day, 'trade', -paid, 'ثمن أرض السفارة')
          : state.ledger;
      return {
        ...state,
        gold: Math.max(0, state.gold - paid),
        ledger: nextLedger,
        ...(action.toastMessage
          ? {
              toasts: appendToasts(state.toasts, [
                createToast(action.toastMessage, 'info'),
              ]),
            }
          : {}),
      };
    }

    case 'COLLECT_EMBASSY_PAYMENTS': {
      // Tier 3 (E5, RED-03): same cleaning as market claims — finite
      // capped amount, finite monotonic timestamp.
      const amount = Math.min(
        MAX_CLOUD_CLAIM_PER_COLLECT,
        cleanAmount(action.collectedGold)
      );
      if (amount <= 0) return state;
      if (
        typeof action.claimUpdatedAt !== 'number' ||
        !Number.isFinite(action.claimUpdatedAt)
      ) {
        return state;
      }
      if (
        state.lastEmbassyPaymentAt !== undefined &&
        action.claimUpdatedAt <= state.lastEmbassyPaymentAt
      ) {
        return state;
      }
      const nextLedger = appendLedger(
        state.ledger,
        state.day,
        'trade',
        amount,
        'عائد استضافة سفارة'
      );
      return evaluateObjectivesAndProgression({
        ...state,
        gold: state.gold + amount,
        ledger: nextLedger,
        lastEmbassyPaymentAt: action.claimUpdatedAt,
        toasts: appendToasts(state.toasts, [
          createToast(`تم تحصيل ${amount} ذهب من عائد استضافة السفارات`, 'success'),
        ]),
        pendingAudioCue: makeCue('reward'),
      });
    }

    case 'APPLY_VISA_DEPARTURE': {
      const dep = applyVisaDepartureLocally(
        state,
        action.citizenId,
        state.totalMonths
      );
      if (!dep) return state;
      const rec: VisaGrantRecord = {
        id: action.visaId,
        month: state.totalMonths,
        direction: 'out',
        citizenName: dep.citizenName,
        toUid: action.toUid,
        toKingdomNameAr: action.toKingdomNameAr,
      };
      const prevHist = state.visaHistory ?? [];
      const nextHist = [...prevHist, rec].slice(-40);
      return {
        ...dep.nextState,
        visaHistory: nextHist,
      };
    }

    case 'APPLY_VISA_ARRIVALS': {
      if (action.arrivals.length === 0) return state;
      const prevHist = state.visaHistory ?? [];
      const seenIds = new Set(prevHist.map((h) => h.id));
      // Tier 3 (E1): one action admits at most a bounded batch (the
      // net layer fetches at most 25 grants per delivery) — a flood
      // payload cannot stampede the camp in a single dispatch.
      const fresh = action.arrivals
        .filter((a) => !seenIds.has(a.visaId))
        .slice(0, MAX_VISA_ARRIVALS_PER_ACTION);
      if (fresh.length === 0) return state;

      const arr = applyVisaArrivalsLocally(
        state,
        fresh.map((f) => f.snapshot),
        state.totalMonths
      );
      const newRecs: VisaGrantRecord[] = fresh.map((f) => ({
        id: f.visaId,
        month: state.totalMonths,
        direction: 'in',
        citizenName: f.snapshot.name,
        toUid: f.fromUid,
        toKingdomNameAr: f.fromKingdomNameAr,
      }));
      return {
        ...arr.nextState,
        visaHistory: [...prevHist, ...newRecs].slice(-40),
        toasts: appendToasts(arr.nextState.toasts, [
          createToast(
            `وصل ${arr.addedCount} مسافر بتأشيرة إلى مملكتك`,
            'success'
          ),
        ]),
      };
    }

    case 'PRAYER_CITIZEN_COMPLETED': {
      const session = state.activePrayer;
      if (!session || session.logged || session.id !== action.sessionId) {
        return state;
      }
      const attendee = session.attendees.find(
        (a) => a.citizenId === action.citizenId
      );
      if (!attendee || session.completedCitizenIds.includes(action.citizenId)) {
        return state;
      }

      const completionMin = totalGameMinutes(state.clock);
      const targetUntil = completionMin + PRAYER_BUFF_DURATION_MINUTES;
      const nextCitizens = state.citizens.map((c) =>
        c.id === action.citizenId
          ? addCitizenMemory(
              {
                ...c,
                prayerBuffUntil: Math.max(c.prayerBuffUntil ?? 0, targetUntil),
              },
              {
                month: state.totalMonths,
                kind: 'prayer_attended',
                cubeId: attendee.mosqueCubeId,
                amount: null,
              }
            )
          : c
      );

      const nextCompleted = [...session.completedCitizenIds, action.citizenId];
      if (nextCompleted.length >= session.attendees.length) {
        return {
          ...state,
          citizens: nextCitizens,
          prayerLog: appendPrayerLog(state.prayerLog, {
            day: session.day,
            key: session.key,
            attendance: nextCompleted.length,
          }),
          activePrayer: null,
        };
      }

      return {
        ...state,
        citizens: nextCitizens,
        activePrayer: {
          ...session,
          completedCitizenIds: nextCompleted,
        },
      };
    }

    case 'CLEAR_PRAYER_BANNER': {
      if (!state.prayerBanner) return state;
      return { ...state, prayerBanner: null };
    }

    case 'DISMISS_TOAST': {
      return {
        ...state,
        toasts: state.toasts.filter((t) => t.id !== action.id),
      };
    }

    case 'CLEAR_LEVEL2_NOTICE': {
      return { ...state, level2UnlockedNotice: false };
    }

    case 'CLEAR_LEVEL2_COMPLETED_NOTICE': {
      return { ...state, level2CompletedNotice: false };
    }

    case 'TOGGLE_MUTE': {
      return { ...state, muted: !state.muted };
    }

    case 'NEW_GAME': {
      clearSavedGame();
      // S7: a real new game rolls its genesis endowment from the moment
      // it starts — every reign begins under different circumstances.
      const newGameNow = Date.now();
      return createFreshGameState(newGameNow, newGameNow);
    }

    default:
      return state;
  }
}
