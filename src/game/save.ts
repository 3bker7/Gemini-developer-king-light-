import {
  AWAY_MODAL_MIN_SECONDS,
  BASE_BUY_PRICES,
  createEmptyTradeVolumes,
  createEmptyWarehouse,
  GRID_SIZE,
  getStorageHeadroom,
  LEVEL_1_POPULATION_FLOOR,
  MAX_LEDGER_ENTRIES,
  ISTISNA_COLLATERAL_ID,
  MAX_OFFLINE_POP_DELTA,
  MAX_OFFLINE_SECONDS,
  OFFLINE_PRODUCTION_WINDOW_SECONDS,
  pastureSpecFor,
  MONTH_DAYS,
  SAVE_KEY,
  SAVE_VERSION,
  SEEDED_ROCKY_COORDS,
  SEEDED_VILLAGE_COORDS,
  STARTING_REPUTATION,
  THEMES,
  TOTAL_CUBES,
  TRADED_RESOURCES,
  VILLAGE_JOIN_MIN_REPUTATION,
  VILLAGE_JOIN_REQUIRED_DAYS,
  VILLAGE_NAMES,
} from './constants';
import {
  appendOrMergeFaxes,
  sanitizeOfficeFaxesOnHydrate,
} from './advisor';
import {
  sanitizeArrivalCampOnHydrate,
  syncArrivalCamp,
} from './arrivalCamp';
import {
  BANK_START_GOLD,
  PALACE_START_GOLD,
  TRUST_START,
  bankLoanMigrationRefundDue,
  sanitizeBankCubesOnHydrate,
  sanitizeBankLoansOnHydrate,
  sanitizePeoplesBankOnHydrate,
} from './bank';
import {
  capPopulationForHydrate,
  cleanAmount,
  cleanDayAndMonths,
  cleanVillagesJoined,
  sanitizePricesOnHydrate,
  sanitizeReservedOnHydrate,
  sanitizeTradeVolumesOnHydrate,
  sanitizeWarehouseOnHydrate,
} from './cleanAmounts';
import { stampSaveIntegrity, verifySaveIntegrity } from './saveIntegrity';
import {
  advanceClock,
  CLOCK_CONSTANTS,
  sanitizeClockOnHydrate,
} from './clock';
import {
  reconcileCitizens,
  reseedPoliceRecordSeq,
  sanitizeCitizensOnHydrate,
  sumCitizenWealth,
} from './citizens';
import { reseedDecreeCounter, sanitizeDecreesOnHydrate } from './decrees';
import {
  computeBourseCoverDays,
  computeInflationIndex,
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
import { createSeededRng, hashSeedString } from './rng';
import { reseedGoldLedgerCounter, transferGold } from './goldLedger';
import { runMonthlyProcessor } from './monthlyProcessor';
import {
  migrateMinimumWageGold,
  sanitizeSalarySystemOnHydrate,
} from './payroll';
import { sanitizeConstructionIstisnaOnHydrate } from './construction';
import { sweepExitedCitizenSilver } from './wageSettlement';
import { purseAdd, SILVER_PER_GOLD } from './silver';
import {
  sanitizeEternalRecordOnHydrate,
  sanitizePalaceOfPeopleOnHydrate,
} from './mortality';
import { aggregateDailyFood, appendNeedHistory7 } from './needs';
import {
  recordPopulationCauses,
  sanitizePopulationLedgerOnHydrate,
} from './family';
import { sanitizeHealthStateOnHydrate } from './health';
import {
  getCemeteryStats,
  sanitizeCemeteryOnHydrate,
  sanitizeEstatesOnHydrate,
  sanitizeTrustsOnHydrate,
  sanitizeTrustsSilverOnHydrate,
} from './inheritance';
import {
  sanitizeAssetSharesOnHydrate,
  sanitizeResidenceRight,
  sanitizeShareOffersOnHydrate,
} from './assetShares';
import {
  sanitizeCultureOnHydrate,
  sanitizeDecisionLogOnHydrate,
} from './priors';
import { sanitizeMizanSnapshotsOnHydrate } from './mizanDetectors';
import { sanitizeWagePressureOnHydrate } from './wagePressure';
import {
  applyArrearsPenalty,
  computeNeedsAndSatisfaction,
  processDayRolloverPeople,
} from './people';
import {
  cleanupEmigratedPrivateOwners,
  reseedPrivateAdSeq,
  syncPrivateAds,
} from './privateJobs';
import { sanitizePrivateLandOnHydrate } from './privateLand';
import {
  CHAIN_MANAGED_THEMES,
  computeStaffing,
  findPalaceCube,
  getSeaFishOutput,
  isAdjacentToOwned,
  makeSlotKey,
  sanitizeCubesOnHydrate,
} from './production';
import {
  advanceChainTick,
  sanitizeChainStateOnHydrate,
} from './chains';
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
import { createZeroLastMonthStats } from './spending';
import { STRINGS } from './strings';
import { computeTaxMoodDelta, sanitizeTaxPolicyOnHydrate } from './taxPolicy';
import type {
  AdvisorBriefing,
  AwayReportData,
  BankLoan,
  Cube,
  DeceasedRecord,
  Decree,
  GameState,
  LastMonthStats,
  LedgerEntry,
  OfficeFax,
  PalaceOfPeople,
  PayrollRecord,
  PeoplesBank,
  PersistedSaveData,
  PoliceRecord,
  PriceMoveSummary,
  PrivateAd,
  ProvinceEvent,
  SlotIndex,
  TaxPolicy,
  ThemeId,
  TradedResourceKey,
} from './types';

// Anti-cheat (Mega-audit Tier 3): every serialized save carries an
// HMAC integrity stamp (saveIntegrity.ts) verified before any load
// applies it; production timestamps still derive from Date.now deltas,
// and server time remains the multiplayer-era hardening.

export function serializeGameState(state: GameState, now: number): PersistedSaveData {
  const save: PersistedSaveData = {
    version: SAVE_VERSION,
    cubes: state.cubes,
    warehouse: state.warehouse,
    gold: state.gold,
    population: state.population,
    satisfaction: state.satisfaction,
    reputation: state.reputation,
    hungerFlag: state.hungerFlag,
    day: state.day,
    tickInDay: state.tickInDay,
    clock: state.clock,
    prices: state.prices,
    previousPrices: state.previousPrices,
    priceHistory: state.priceHistory,
    stockHistory: state.stockHistory,
    dailyBought: state.dailyBought,
    dailySold: state.dailySold,
    tickerMessage: state.tickerMessage,
    level: state.level,
    objectives: state.objectives,
    villagesJoined: state.villagesJoined,
    level2CompletedShown: state.level2CompletedShown,
    muted: state.muted,
    lastSavedAt: now,
    citizenWealth: state.citizenWealth,
    arrears: state.arrears,
    lastPayroll: state.lastPayroll,
    salarySystem: state.salarySystem,
    minimumWageGold: state.minimumWageGold,
    treasurySilver: state.treasurySilver,
    dailyShopGold: state.dailyShopGold,
    inflationIndex: state.inflationIndex,
    ledger: state.ledger,
    lastInflationWarnMonth: state.lastInflationWarnMonth,
    citizens: state.citizens,
    nextCitizenId: state.nextCitizenId,
    totalMonths: state.totalMonths,
    officeFaxes: state.officeFaxes,
    policeRecords: state.policeRecords,
    lastMonthStats: state.lastMonthStats,
    monthlyBusinessTax: state.monthlyBusinessTax,
    landRequests: state.landRequests,
    privateAds: state.privateAds,
    lastSpentMonth: state.lastSpentMonth,
    palaceOfPeople: state.palaceOfPeople,
    bankTrust: state.bankTrust,
    bankLoans: state.bankLoans,
    peoplesBank: state.peoplesBank,
    constructionIstisna: state.constructionIstisna,
    valveConstructionMonth: state.valveConstructionMonth,
    valveConstructionReleased: state.valveConstructionReleased,
    lastBankNetWorthWarnMonth: state.lastBankNetWorthWarnMonth,
    advisorBriefing: state.advisorBriefing,
    taxPolicy: state.taxPolicy,
    decrees: state.decrees,
    camp: state.camp,
    pendingArrivals: state.pendingArrivals,
    provinceEvents: state.provinceEvents,
    ...(state.myWorldPos !== undefined ? { myWorldPos: state.myWorldPos } : {}),
    ...(state.kingdomNameAr !== undefined ? { kingdomNameAr: state.kingdomNameAr } : {}),
    ...(state.rulerName !== undefined ? { rulerName: state.rulerName } : {}),
    ...(state.embassyPlots.length > 0 ? { embassyPlots: state.embassyPlots } : {}),
    ...(state.borderOpen === false ? { borderOpen: false } : {}),
    ...(state.visaHistory && state.visaHistory.length > 0 ? { visaHistory: state.visaHistory } : {}),
    ...(state.lastMarketClaimAt !== undefined ? { lastMarketClaimAt: state.lastMarketClaimAt } : {}),
    ...(state.lastEmbassyPaymentAt !== undefined ? { lastEmbassyPaymentAt: state.lastEmbassyPaymentAt } : {}),
    prayerLog: state.prayerLog,
    lastPrayerTriggerKey: state.lastPrayerTriggerKey,
    prayerBonusPool: state.prayerBonusPool,
    eternalRecord: state.eternalRecord,
    lastDeathMonth: state.lastDeathMonth,
    visualSelection: state.visualSelection,
    chains: state.chains,
    populationLedger: state.populationLedger,
    estates: state.estates,
    cemetery: state.cemetery,
    inheritanceTrusts: state.inheritanceTrusts,
    inheritanceTrustsSilver: state.inheritanceTrustsSilver,
    assetShares: state.assetShares,
    shareOffers: state.shareOffers,
    decisionLog: state.decisionLog,
    cultureVector: state.cultureVector,
    cultureLedger: state.cultureLedger,
    mizanSnapshots: state.mizanSnapshots,
    wagePressure: state.wagePressure,
    health: state.health,
    reservedByResource: state.reservedByResource,
  };
  // The stamp is computed LAST, over the finished object.
  return stampSaveIntegrity(save);
}

export function saveGameToStorage(state: GameState): void {
  try {
    const payload = serializeGameState(state, Date.now());
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function clearSavedGame(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Ignore storage errors
  }
}

// Migrates v1 saves seamlessly into v2: fills new resources/prices, seeds rocky cells & villages,
// and places the Ruler's Palace on the empty owned cell nearest the centroid (or centroid with full refund).
function migrateSaveToV2(raw: PersistedSaveData): PersistedSaveData {
  const rockySet = new Set(SEEDED_ROCKY_COORDS.map(([r, c]) => `${r},${c}`));
  const villageMap = new Map<string, string>();
  SEEDED_VILLAGE_COORDS.forEach(([r, c], idx) => {
    villageMap.set(`${r},${c}`, VILLAGE_NAMES[idx % VILLAGE_NAMES.length]);
  });

  // Tier 3 (E2): migration no longer trusts the raw gold figure —
  // Infinity (JSON 1e999) and string values are cleaned like hydrate.
  let gold = cleanAmount(raw.gold);

  const cubes: Cube[] = raw.cubes.map((c) => {
    const key = `${c.row},${c.col}`;
    const vName = villageMap.get(key) ?? null;
    const canBeVillage = c.owner === 'neutral' && vName !== null && !c.themeId;

    return {
      ...c,
      isRocky: typeof c.isRocky === 'boolean' ? c.isRocky : rockySet.has(key),
      isVillage: typeof c.isVillage === 'boolean' ? c.isVillage : canBeVillage,
      villageName:
        typeof c.villageName === 'string'
          ? c.villageName
          : canBeVillage
            ? vName
            : null,
      villageLoyaltyDays:
        typeof c.villageLoyaltyDays === 'number' ? c.villageLoyaltyDays : 0,
      privateOwnerId:
        typeof c.privateOwnerId === 'number' ? c.privateOwnerId : null,
      privateIntendedTheme: c.privateIntendedTheme ?? null,
      privateBuildRetries:
        typeof c.privateBuildRetries === 'number' ? c.privateBuildRetries : 0,
    };
  });

  // Ensure the Palace exists on an owned cell
  const hasPalace = cubes.some((c) => c.owner === 'player' && c.themeId === 'palace');
  if (!hasPalace) {
    const owned = cubes.filter((c) => c.owner === 'player');
    if (owned.length > 0) {
      const avgRow = owned.reduce((s, c) => s + c.row, 0) / owned.length;
      const avgCol = owned.reduce((s, c) => s + c.col, 0) / owned.length;

      const distSq = (c: Cube) =>
        (c.row - avgRow) * (c.row - avgRow) + (c.col - avgCol) * (c.col - avgCol);

      const emptyOwned = owned
        .filter((c) => c.themeId === null && c.secondThemeId === null)
        .sort((a, b) => distSq(a) - distSq(b));

      const target =
        emptyOwned.length > 0
          ? emptyOwned[0]
          : [...owned].sort((a, b) => distSq(a) - distSq(b))[0];

      // Refund any themes at full gold cost if we had to occupy the centroid cell
      if (target.themeId && THEMES[target.themeId]) {
        gold += THEMES[target.themeId].cost;
      }
      if (target.secondThemeId && THEMES[target.secondThemeId]) {
        gold += THEMES[target.secondThemeId].cost;
      }

      const idx = target.row * GRID_SIZE + target.col;
      cubes[idx] = {
        ...target,
        themeId: 'palace',
        secondThemeId: null,
        builtAt: Date.now(),
        secondBuiltAt: null,
        progress: 0,
        secondProgress: 0,
        shortage: null,
        secondShortage: null,
        isVillage: false,
        villageName: null,
        villageLoyaltyDays: 0,
        privateOwnerId: null,
        privateIntendedTheme: null,
        privateBuildRetries: 0,
      };
    }
  }

  return {
    ...raw,
    version: SAVE_VERSION,
    cubes,
    gold: cleanAmount(gold),
    warehouse: { ...createEmptyWarehouse(), ...raw.warehouse },
    prices: { ...BASE_BUY_PRICES, ...raw.prices },
    previousPrices: { ...BASE_BUY_PRICES, ...raw.previousPrices },
    dailyBought: { ...createEmptyTradeVolumes(), ...raw.dailyBought },
    dailySold: { ...createEmptyTradeVolumes(), ...raw.dailySold },
    villagesJoined: typeof raw.villagesJoined === 'number' ? raw.villagesJoined : 0,
  };
}

export interface LoadedSaveResult {
  save: PersistedSaveData | null;
  /** True only when a stamped save failed its integrity check. */
  tampered: boolean;
}

/**
 * Mega-audit Tier 3 anti-cheat: the load path verifies the integrity
 * stamp BEFORE migration (migration rewrites content, so it must run
 * on verified bytes). A tampered save is quarantined under a separate
 * key for later inspection, the live key is cleared, and the caller
 * starts a fresh kingdom with the player-facing notice — the edited
 * values are never applied. Legacy (unstamped) saves are accepted and
 * restamped after migration, so no existing player is bricked.
 */
export function loadPersistedSaveWithStatus(): LoadedSaveResult {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { save: null, tampered: false };
    const parsed = JSON.parse(raw) as Partial<PersistedSaveData>;
    if (
      !parsed ||
      (parsed.version !== 1 && parsed.version !== 2) ||
      !Array.isArray(parsed.cubes) ||
      parsed.cubes.length !== TOTAL_CUBES ||
      !parsed.warehouse ||
      typeof parsed.gold !== 'number'
    ) {
      return { save: null, tampered: false };
    }
    if (verifySaveIntegrity(parsed) === 'tampered') {
      try {
        localStorage.setItem(`${SAVE_KEY}:quarantined`, raw);
        localStorage.removeItem(SAVE_KEY);
      } catch {
        // Quarantine is best-effort; rejection is the guarantee.
      }
      console.warn('[save] integrity check failed — save quarantined');
      return { save: null, tampered: true };
    }
    const migrated = migrateSaveToV2(parsed as PersistedSaveData);
    // Migration rewrote the content (and legacy saves carried no
    // stamp): restamp so the stored lineage stays verifiable.
    stampSaveIntegrity(migrated);
    return { save: migrated, tampered: false };
  } catch {
    return { save: null, tampered: false };
  }
}

export function loadPersistedSave(): PersistedSaveData | null {
  return loadPersistedSaveWithStatus().save;
}

function sanitizeLastMonthStats(raw: Partial<LastMonthStats> | undefined): LastMonthStats {
  const zero = createZeroLastMonthStats();
  if (!raw || typeof raw !== 'object') return zero;
  const opt = (v: unknown): number | undefined =>
    typeof v === 'number' && Number.isFinite(v)
      ? Math.max(0, Math.floor(v))
      : undefined;
  return {
    foodRevenue: typeof raw.foodRevenue === 'number' && Number.isFinite(raw.foodRevenue) ? Math.max(0, Math.floor(raw.foodRevenue)) : 0,
    leisureRevenue: typeof raw.leisureRevenue === 'number' && Number.isFinite(raw.leisureRevenue) ? Math.max(0, Math.floor(raw.leisureRevenue)) : 0,
    businessTax: typeof raw.businessTax === 'number' && Number.isFinite(raw.businessTax) ? Math.max(0, Math.floor(raw.businessTax)) : 0,
    importSink: typeof raw.importSink === 'number' && Number.isFinite(raw.importSink) ? Math.max(0, Math.floor(raw.importSink)) : 0,
    leisureSink: typeof raw.leisureSink === 'number' && Number.isFinite(raw.leisureSink) ? Math.max(0, Math.floor(raw.leisureSink)) : 0,
    unmetFood: typeof raw.unmetFood === 'number' && Number.isFinite(raw.unmetFood) ? Math.max(0, Math.floor(raw.unmetFood)) : 0,
    taxWithheld: typeof raw.taxWithheld === 'number' && Number.isFinite(raw.taxWithheld) ? Math.max(0, Math.floor(raw.taxWithheld)) : 0,
    grantsPaid: typeof raw.grantsPaid === 'number' && Number.isFinite(raw.grantsPaid) ? Math.max(0, Math.floor(raw.grantsPaid)) : 0,
    // V5 Prompt 9 optional stats — preserved when present and valid.
    ...(opt(raw.upkeepDue) !== undefined ? { upkeepDue: opt(raw.upkeepDue) } : {}),
    ...(opt(raw.upkeepPaid) !== undefined ? { upkeepPaid: opt(raw.upkeepPaid) } : {}),
    ...(opt(raw.theftsAttempted) !== undefined ? { theftsAttempted: opt(raw.theftsAttempted) } : {}),
    ...(opt(raw.theftsCaught) !== undefined ? { theftsCaught: opt(raw.theftsCaught) } : {}),
    ...(opt(raw.generosityGiven) !== undefined ? { generosityGiven: opt(raw.generosityGiven) } : {}),
    ...(opt(raw.projectsClosed) !== undefined ? { projectsClosed: opt(raw.projectsClosed) } : {}),
    // V5 Prompt 11 optional stats — preserved when present and valid.
    ...(opt(raw.estatesSettled) !== undefined ? { estatesSettled: opt(raw.estatesSettled) } : {}),
    ...(opt(raw.inheritanceToHeirs) !== undefined ? { inheritanceToHeirs: opt(raw.inheritanceToHeirs) } : {}),
    ...(opt(raw.inheritanceToPalace) !== undefined ? { inheritanceToPalace: opt(raw.inheritanceToPalace) } : {}),
    ...(opt(raw.trustsReleased) !== undefined ? { trustsReleased: opt(raw.trustsReleased) } : {}),
    ...(opt(raw.unburiedGraves) !== undefined ? { unburiedGraves: opt(raw.unburiedGraves) } : {}),
    // V5 Prompt 12 optional stats — preserved when present and valid.
    ...(opt(raw.sickCitizens) !== undefined ? { sickCitizens: opt(raw.sickCitizens) } : {}),
    ...(opt(raw.newIllnessCases) !== undefined ? { newIllnessCases: opt(raw.newIllnessCases) } : {}),
    ...(opt(raw.recoveredCitizens) !== undefined ? { recoveredCitizens: opt(raw.recoveredCitizens) } : {}),
    ...(opt(raw.diseaseDeaths) !== undefined ? { diseaseDeaths: opt(raw.diseaseDeaths) } : {}),
    ...(opt(raw.clinicFeesCollected) !== undefined ? { clinicFeesCollected: opt(raw.clinicFeesCollected) } : {}),
    ...(opt(raw.clinicFeesWaived) !== undefined ? { clinicFeesWaived: opt(raw.clinicFeesWaived) } : {}),
    ...(opt(raw.medicineUsed) !== undefined ? { medicineUsed: opt(raw.medicineUsed) } : {}),
    ...(opt(raw.medicineStockTotal) !== undefined ? { medicineStockTotal: opt(raw.medicineStockTotal) } : {}),
    // Chain Step 3, element 2: stalled chain slot keys ("cubeId:slot")
    // from last month's end — a forged or malformed entry is dropped.
    ...(Array.isArray(raw.stalledChainSlots)
      ? {
          stalledChainSlots: raw.stalledChainSlots.filter(
            (k): k is string => typeof k === 'string' && /^\d+:[01]$/.test(k)
          ),
        }
      : {}),
  };
}

export function simulateOfflineProgress(
  saved: PersistedSaveData,
  now: number
): { restored: PersistedSaveData; awayReport: AwayReportData | null } {
  const rawElapsedSeconds = Math.max(0, Math.floor((now - saved.lastSavedAt) / 1000));
  const wasCapped = rawElapsedSeconds > MAX_OFFLINE_SECONDS;
  const elapsedSeconds = Math.min(MAX_OFFLINE_SECONDS, rawElapsedSeconds);

  if (elapsedSeconds <= 0) {
    // Tier 3: even the no-op restore is system-produced — restamp it.
    return {
      restored: stampSaveIntegrity({ ...saved, lastSavedAt: now }),
      awayReport: null,
    };
  }

  // Mega-audit Tier 6 (F4): ONE seeded rng stream for the whole
  // offline simulation. The seed derives only from the save's own
  // identity and the away window's length, so the same save restored
  // after the same elapsed time replays bit-for-bit — the audit's
  // failed determinism gate (§3.8) is now a testable invariant
  // (tests/offline-determinism-test.ts). The stream is threaded into
  // every randomized decision below: citizen reconciliation, the
  // monthly processor (health, mortality, inheritance, spending,
  // conversations) and the bourse rollover. Live play never builds
  // this stream; its defaults stay Math.random.
  const offlineSeed = hashSeedString(
    [
      saved.lastSavedAt,
      saved.day,
      saved.totalMonths ?? 0,
      saved.nextCitizenId ?? 0,
      saved.gold,
      saved.population,
      Array.isArray(saved.citizens) ? saved.citizens.length : 0,
      Array.isArray(saved.citizens)
        ? saved.citizens.reduce(
            (sum, c) => sum + (c.id ?? 0) * 31 + (c.wealth ?? 0),
            0
          )
        : 0,
      elapsedSeconds,
    ].join('|')
  );
  const offlineRng = createSeededRng(offlineSeed);

  // Mega-audit Tier 6 (F4, second half): the engine's id counters are
  // module-level (police records, ledger entries, decrees, private
  // ads) — a second restore in the same process would keep counting
  // from wherever the first restore stopped and mint different ids
  // for identical events. Reseed each counter to EXACTLY the highest
  // suffix in the save being restored, before anything below mints.
  reseedPoliceRecordSeq(saved.policeRecords);
  reseedGoldLedgerCounter(saved.ledger);
  reseedDecreeCounter(saved.decrees);
  reseedPrivateAdSeq(saved.privateAds);

  // Mega-audit Tier 3 (E2/E3/E4/E8): the offline restore used to spread
  // the raw save's warehouse/prices/volumes verbatim and trust its
  // gold, population, day and months — the same forged values hydrate
  // now rejects sailed through the "while you were away" path instead.
  // Every input crosses the shared cleaning pass first, exactly as in
  // hydrateGameState.
  const cleanedDayMonths = cleanDayAndMonths(saved.day, saved.totalMonths);
  const startDay = cleanedDayMonths.day;
  let nextCubes: Cube[] = sanitizeCubesOnHydrate(saved.cubes, now);
  let nextWarehouse = sanitizeWarehouseOnHydrate(saved.warehouse);
  let nextGold = cleanAmount(saved.gold);
  const startPopulation = capPopulationForHydrate(
    saved.population,
    nextCubes,
    Array.isArray(saved.citizens) ? saved.citizens.length : 0
  );
  let nextPopulation = startPopulation;
  let nextReputation =
    typeof saved.reputation === 'number' && Number.isFinite(saved.reputation)
      ? Math.max(0, Math.min(100, saved.reputation))
      : STARTING_REPUTATION;
  let nextHungerFlag = saved.hungerFlag;
  const offlineLevel: 1 | 2 = saved.level === 2 ? 2 : 1;
  let nextPrices = sanitizePricesOnHydrate(saved.prices, offlineLevel);
  let nextPreviousPrices = sanitizePricesOnHydrate(
    saved.previousPrices,
    offlineLevel
  );
  // Mega-audit Tier 6 (F5): the bourse's memory rides the offline
  // days too — every offline rollover below appends its close.
  let nextPriceHistory = sanitizeBourseHistoryOnHydrate(saved.priceHistory, 1);
  let nextStockHistory = sanitizeBourseHistoryOnHydrate(saved.stockHistory, 0);
  let nextSoldHistory = sanitizeBourseHistoryOnHydrate(saved.soldHistory, 0);
  let nextBourseCoverDays = sanitizeCoverDaysOnHydrate(saved.bourseCoverDays);
  let nextMarketStory = sanitizeMarketStoryOnHydrate(saved.marketStory);
  let nextDailyBought = sanitizeTradeVolumesOnHydrate(saved.dailyBought);
  let nextDailySold = sanitizeTradeVolumesOnHydrate(saved.dailySold);
  let nextTicker = saved.tickerMessage;
  let nextVillagesJoined = cleanVillagesJoined(saved.villagesJoined);
  let nextCitizenWealth = cleanAmount(saved.citizenWealth);
  const startArrears = cleanAmount(saved.arrears);
  let nextArrears = startArrears;
  let nextLastPayroll: PayrollRecord | null = saved.lastPayroll ?? null;
  let nextInflationIndex = computeInflationIndex(nextPrices);
  // «السوق يعضّ» 4-أ: `let`, not `const` — an offline liquidation's
  // closure sale appends real treasury entries, and the دفتر must
  // carry them exactly like a live day's.
  let nextLedger: LedgerEntry[] = Array.isArray(saved.ledger)
    ? [...saved.ledger]
    : [];

  // Element 6.2 & H6: Monotonic totalMonths + sanitize citizens, private plots & ads BEFORE offline production
  // Tier 3: startTotalMonths comes from the cleaned day/months pair.
  const startTotalMonths = cleanedDayMonths.totalMonths;
  let nextTotalMonths = startTotalMonths;

  const savedPoliceRecords: PoliceRecord[] = Array.isArray(saved.policeRecords)
    ? saved.policeRecords
    : [];
  const savedOfficeFaxes: OfficeFax[] = sanitizeOfficeFaxesOnHydrate(
    saved.officeFaxes
  );

  const hydratedCitizens = sanitizeCitizensOnHydrate(
    saved.citizens,
    startTotalMonths,
    nextCubes,
    startPopulation,
    nextCitizenWealth,
    savedPoliceRecords,
    offlineRng
  );
  let nextCitizens = hydratedCitizens.citizens;
  let nextCitizenId = Math.max(
    hydratedCitizens.nextCitizenId,
    Math.min(
      hydratedCitizens.nextCitizenId + 1_000_000,
      typeof saved.nextCitizenId === 'number' && Number.isFinite(saved.nextCitizenId)
        ? Math.floor(saved.nextCitizenId)
        : 1
    )
  );
  nextCitizenWealth = hydratedCitizens.citizenWealth;
  let nextPoliceRecords = hydratedCitizens.policeRecords;
  let nextOfficeFaxes: OfficeFax[] = [...savedOfficeFaxes];

  // Sanitize private plots, land requests & ads before offline staffing/production
  const cleanPrivate = sanitizePrivateLandOnHydrate(
    nextCubes,
    nextCitizens,
    saved.landRequests
  );
  nextCubes = sanitizeBankCubesOnHydrate(cleanPrivate.cubes, startTotalMonths);
  let nextLandRequests = cleanPrivate.landRequests;

  const initialPrivateAds: PrivateAd[] = Array.isArray(saved.privateAds)
    ? saved.privateAds
    : [];
  const syncedAds = syncPrivateAds({
    cubes: nextCubes,
    citizens: nextCitizens,
    privateAds: initialPrivateAds,
    totalMonths: startTotalMonths,
    minimumWageGold: migrateMinimumWageGold(saved.minimumWageGold),
  });
  let nextPrivateAds = syncedAds.privateAds;
  nextCitizens = syncedAds.citizens;

  let nextLastMonthStats = sanitizeLastMonthStats(saved.lastMonthStats);
  let nextMonthlyBusinessTax =
    typeof saved.monthlyBusinessTax === 'number' &&
    Number.isFinite(saved.monthlyBusinessTax)
      ? Math.max(0, Math.floor(saved.monthlyBusinessTax))
      : 0;
  let nextLastSpentMonth =
    typeof saved.lastSpentMonth === 'number' &&
    Number.isFinite(saved.lastSpentMonth)
      ? Math.max(0, Math.trunc(saved.lastSpentMonth))
      : 0;

  let nextPalaceOfPeople: PalaceOfPeople = sanitizePalaceOfPeopleOnHydrate(
    saved.palaceOfPeople,
    PALACE_START_GOLD
  );
  let nextEternalRecord = sanitizeEternalRecordOnHydrate(saved.eternalRecord);
  let nextLastDeathMonth =
    typeof saved.lastDeathMonth === 'number' &&
    Number.isFinite(saved.lastDeathMonth)
      ? Math.trunc(saved.lastDeathMonth)
      : -1;
  let nextBankTrust =
    typeof saved.bankTrust === 'number'
      ? Math.max(0, Math.min(100, Math.floor(saved.bankTrust)))
      : TRUST_START;
  let nextBankLoans: BankLoan[] = sanitizeBankLoansOnHydrate(saved.bankLoans);
  // Sheikh fix (audit item 3): the same qard-hasan migration as the
  // live hydrate, applied before the offline months run — the
  // increase an old contract already collected above its principal
  // is refunded palace → treasury (capped by the palace's real
  // gold), and land pledge markers naming no live contract are
  // released (the Istisna' facility's own marker is preserved).
  const bankMigrationRefund = Math.min(
    bankLoanMigrationRefundDue(saved.bankLoans),
    nextPalaceOfPeople.gold
  );
  if (bankMigrationRefund > 0) {
    nextPalaceOfPeople = {
      ...nextPalaceOfPeople,
      gold: nextPalaceOfPeople.gold - bankMigrationRefund,
    };
    nextGold += bankMigrationRefund;
  }
  const livePledgeLoanIds = new Set(
    nextBankLoans.filter((l) => l.status === 'active').map((l) => l.id)
  );
  nextCubes = nextCubes.map((c) =>
    c.collateralLoanId != null &&
    c.collateralLoanId !== ISTISNA_COLLATERAL_ID &&
    !livePledgeLoanIds.has(c.collateralLoanId)
      ? { ...c, collateralLoanId: null }
      : c
  );
  // Board queue #2: the Istisna' contract + the valve's monthly
  // construction counters thread the offline months, sanitized once
  // here (the contract's repayable is recomputed from its identity,
  // never trusted from the file).
  let nextConstructionIstisna = sanitizeConstructionIstisnaOnHydrate(
    saved.constructionIstisna
  );
  const nextValveConstructionMonth =
    typeof saved.valveConstructionMonth === 'number' &&
    Number.isFinite(saved.valveConstructionMonth)
      ? Math.max(0, Math.trunc(saved.valveConstructionMonth))
      : 0;
  const nextValveConstructionReleased =
    typeof saved.valveConstructionReleased === 'number' &&
    Number.isFinite(saved.valveConstructionReleased)
      ? Math.max(0, Math.trunc(saved.valveConstructionReleased))
      : 0;
  let nextPeoplesBank: PeoplesBank = saved.peoplesBank
    ? sanitizePeoplesBankOnHydrate(saved.peoplesBank)
    : {
        gold: BANK_START_GOLD,
        portfolio: {},
        totalTrades: 0,
        lastTradeMonth: null,
        lastTradeAr: null,
      };
  let nextLastBankNetWorthWarnMonth =
    typeof saved.lastBankNetWorthWarnMonth === 'number'
      ? saved.lastBankNetWorthWarnMonth
      : 0;
  const nextTaxPolicy: TaxPolicy = sanitizeTaxPolicyOnHydrate(saved.taxPolicy);
  // Board repair V1: the wage system threads the offline months —
  // sanitized once here (a pending switch resolves inside the
  // processor at its boundary), the floor at its migrated live
  // value, and the treasury's silver purse beside the gold.
  let nextSalarySystem = sanitizeSalarySystemOnHydrate(
    saved.salarySystem,
    startTotalMonths
  );
  let nextTreasurySilver =
    typeof saved.treasurySilver === 'number' &&
    Number.isFinite(saved.treasurySilver)
      ? Math.min(99, Math.max(0, Math.floor(saved.treasurySilver)))
      : 0;
  const nextMinimumWageGold = migrateMinimumWageGold(saved.minimumWageGold);
  let nextDecrees: Decree[] = sanitizeDecreesOnHydrate(saved.decrees);
  let nextAdvisorBriefing: AdvisorBriefing | null = saved.advisorBriefing ?? null;

  // Prompt 7 Element 5: Sanitize provinceEvents & arrival camp before offline loops (provinces always derived fresh)
  let nextProvinceEvents: ProvinceEvent[] = sanitizeProvinceEventsOnHydrate(
    saved.provinceEvents,
    nextCubes.length
  );
  let currentProvinces = computeProvinces({
    cubes: nextCubes,
    citizens: nextCitizens,
    population: nextPopulation,
  });
  const savedEmbassyCubeIds = new Set<number>(
    Array.isArray(saved.embassyPlots)
      ? saved.embassyPlots
          .filter((p) => p && typeof p.cubeId === 'number')
          .map((p) => p.cubeId)
      : []
  );
  const hydratedCamp = sanitizeArrivalCampOnHydrate(
    nextCitizens,
    nextCubes,
    startTotalMonths,
    saved.camp,
    savedEmbassyCubeIds.size > 0 ? savedEmbassyCubeIds : undefined
  );
  nextCitizens = hydratedCamp.citizens;
  let nextCamp = hydratedCamp.camp;
  let nextPendingArrivals = hydratedCamp.pendingArrivals;
  const offlineProvinceEvents: ProvinceEvent[] = [];

  const pricesBeforeAway = { ...nextPrices };
  const resourcesProduced: Partial<Record<TradedResourceKey, number>> = {};
  const goldEarnedByShops = 0;

  // Element 6.2: Pass nextCitizens so unfilled private businesses produce 0 offline
  const staffing = computeStaffing(nextCubes, nextPopulation, nextCitizens);

  interface OfflineSlotTask {
    cube: Cube;
    slot: SlotIndex;
    themeId: ThemeId;
    cycles: number;
    remainder: number;
  }

  const tasks: OfflineSlotTask[] = [];
  for (const cube of nextCubes) {
    if (cube.owner !== 'player') continue;
    const slots: Array<{ slot: SlotIndex; themeId: ThemeId | null; progress: number }> = [
      { slot: 0, themeId: cube.themeId, progress: cube.progress },
      { slot: 1, themeId: cube.secondThemeId, progress: cube.secondProgress },
    ];
    for (const s of slots) {
      if (!s.themeId) continue;
      // V5 Prompt 7: chain buildings are NOT batch-produced offline —
      // they run through the real chain engine below (physical stores
      // and carried legs), never the warehouse-teleport batch path.
      if (CHAIN_MANAGED_THEMES.has(s.themeId)) continue;
      const def = THEMES[s.themeId];
      if (def.cycleSeconds === null) continue;
      if (!staffing.staffedSlots.has(makeSlotKey(cube.id, s.slot))) continue;

      // Mega-audit Tier 2-C: the sea fishes with its seated crew, offline
      // exactly as live (production.ts seaCrewPaceFactor). The batch
      // window's elapsed time is scaled by the crew share seated at save
      // time: a full crew fishes the whole window, an empty boat catches
      // nothing while the king is away — "offline = survival, not
      // growth" now holds for fish too. Same inherited convention as
      // live: before the labor office has ever seated a crown worker
      // (a new kingdom's first month), the abstract staffing gate alone
      // decides — matching cannot seat anyone before the first
      // month-end, and a kingdom must not starve on that technicality.
      // Board queue #2: the batch window is capped at the chain
      // engine's shared 12-real-hour production window — one
      // offline month used to land ~3,600 fish from a single
      // staffed sea (uncapped elapsed cycles) against ~500 eaten,
      // flattening every food divergence between kingdoms. The
      // sea crew scaling below applies on top of the capped
      // window, exactly as before; the live path is untouched.
      let effectiveElapsed = Math.min(
        elapsedSeconds,
        OFFLINE_PRODUCTION_WINDOW_SECONDS
      );
      if (s.themeId === 'sea' && THEMES.sea.workers > 0) {
        let seated = 0;
        let anyCrownJob = false;
        for (const c of nextCitizens) {
          if (c.jobCubeId !== null && c.employerId == null) anyCrownJob = true;
          if (
            c.jobCubeId === cube.id &&
            (c.jobSlot ?? 0) === s.slot &&
            c.jobThemeId === 'sea'
          ) {
            seated += 1;
          }
        }
        if (anyCrownJob) {
          effectiveElapsed =
            effectiveElapsed * Math.min(1, seated / THEMES.sea.workers);
        }
      }
      const totalProg = s.progress + effectiveElapsed;
      // Chain element 0: a cattle pasture's offline cycle is its own
      // (240s), exactly as live — the animal kind is one fact.
      const cycleSeconds =
        s.themeId === 'pasture'
          ? pastureSpecFor(cube).cycleSeconds
          : def.cycleSeconds;
      const cycles = Math.floor(totalProg / cycleSeconds);
      const remainder = totalProg % cycleSeconds;
      tasks.push({ cube, slot: s.slot, themeId: s.themeId, cycles, remainder });
    }
  }

  const addProduced = (key: TradedResourceKey, amount: number) => {
    if (amount <= 0) return;
    nextWarehouse[key] = (nextWarehouse[key] ?? 0) + amount;
    resourcesProduced[key] = (resourcesProduced[key] ?? 0) + amount;
  };

  const setSlotProgress = (t: OfflineSlotTask, shortage: Cube['shortage']) => {
    if (t.slot === 0) {
      t.cube.progress = t.remainder;
      t.cube.shortage = shortage;
    } else {
      t.cube.secondProgress = t.remainder;
      t.cube.secondShortage = shortage;
    }
  };

  // Phase 1: independent producers (no inputs)
  // Tier 4 (D3): every batch inflow stops at the storage capacity —
  // the audit's 312,852 food for 36 people was produced HERE, one
  // uncapped offline batch at a time. Surplus cycles simply do not
  // produce (the slot keeps its remainder progress as before).
  for (const t of tasks) {
    const def = THEMES[t.themeId];
    if (t.themeId === 'sea') {
      const perCycle = getSeaFishOutput(nextCubes, t.cube).amount;
      const fishCycles =
        perCycle > 0
          ? Math.min(
              t.cycles,
              Math.floor(
                getStorageHeadroom(nextCubes, nextWarehouse, 'fish') /
                  perCycle
              )
            )
          : 0;
      addProduced('fish', fishCycles * perCycle);
      setSlotProgress(t, null);
    } else if (!def.inputs || def.inputs.length === 0) {
      if (def.outputResource && def.outputAmount) {
        const cappedCycles = Math.min(
          t.cycles,
          Math.floor(
            getStorageHeadroom(
              nextCubes,
              nextWarehouse,
              def.outputResource
            ) / def.outputAmount
          )
        );
        addProduced(def.outputResource, cappedCycles * def.outputAmount);
      }
      setSlotProgress(t, null);
    }
  }

  // Phase 2: input-consuming resource producers (farms, pastures, bakeries, workshops, jewelers)
  const orderedConsumers: ThemeId[] = [
    'wheat_farm',
    'farm',
    'pasture',
    'bakery',
    'workshop',
    'jeweler',
  ];

  for (const targetTheme of orderedConsumers) {
    for (const t of tasks) {
      if (t.themeId !== targetTheme) continue;
      const themeDef = THEMES[t.themeId];
      // Chain element 0: pasture consumes/produces by its animal spec.
      const spec = t.themeId === 'pasture' ? pastureSpecFor(t.cube) : null;
      const def = spec
        ? {
            ...themeDef,
            inputs: [{ resource: 'crops' as const, amount: spec.inputCrops }],
            outputResource: spec.outputResource,
            outputAmount: spec.outputAmount,
          }
        : themeDef;
      const inputs = def.inputs ?? [];
      let affordable = t.cycles;
      for (const inp of inputs) {
        affordable = Math.min(
          affordable,
          Math.floor((nextWarehouse[inp.resource] ?? 0) / inp.amount)
        );
      }
      // Tier 4 (D3): output room binds too — inputs are only consumed
      // for cycles whose output actually fits in storage.
      if (def.outputResource && def.outputAmount) {
        affordable = Math.min(
          affordable,
          Math.floor(
            getStorageHeadroom(
              nextCubes,
              nextWarehouse,
              def.outputResource
            ) / def.outputAmount
          )
        );
      }
      for (const inp of inputs) {
        nextWarehouse[inp.resource] = Math.max(
          0,
          (nextWarehouse[inp.resource] ?? 0) - affordable * inp.amount
        );
      }
      if (def.outputResource && def.outputAmount) {
        addProduced(def.outputResource, affordable * def.outputAmount);
      }
      const shortage: Cube['shortage'] =
        affordable < t.cycles
          ? t.themeId === 'pasture'
            ? 'no_crops'
            : t.themeId === 'bakery'
              ? 'no_wheat'
              : t.themeId === 'workshop'
                ? 'no_iron_wood'
                : t.themeId === 'jeweler'
                  ? 'no_gold_gem'
                  : 'no_water'
          : null;
      setSlotProgress(t, shortage);
    }
  }

  nextCitizenWealth = sumCitizenWealth(nextCitizens);

  // V5 Prompt 7: offline chain simulation runs the SAME chain engine as
  // live play (per-building stores, carried legs, recipes) — bounded to a
  // maintenance window of 12 real hours of ticks, per the locked decision
  // "offline = survival, not growth": beyond the window the chain honestly
  // pauses with its stock intact; nothing is created from nothing.
  // Board queue #2: the chain window and the batch window are now
  // the SAME shared constant (constants.ts) — one offline
  // production convention for the whole engine.
  const OFFLINE_CHAIN_MAX_TICKS = OFFLINE_PRODUCTION_WINDOW_SECONDS;
  let nextChains = sanitizeChainStateOnHydrate(saved.chains, nextCubes);
  // V5 Prompt 10 (E3): the population-cause ledger + the away window's
  // own cause totals. Offline uses the SAME rules as live play (the
  // daily people rollover, the clamped materializing reconcile, and the
  // unified monthly processor), so every offline delta is named too.
  let nextPopulationLedger = sanitizePopulationLedgerOnHydrate(
    saved.populationLedger
  );
  // V5 Prompt 11: inheritance state rides the same offline months — the
  // processor settles estates by the identical rules (survival, not
  // growth: settlement moves existing gold, it creates none).
  let nextEstates = sanitizeEstatesOnHydrate(saved.estates, nextEternalRecord);
  let nextCemetery = sanitizeCemeteryOnHydrate(saved.cemetery, nextEternalRecord);
  let nextInheritanceTrusts = sanitizeTrustsOnHydrate(
    saved.inheritanceTrusts,
    nextCitizens,
    nextPalaceOfPeople.heldEstates,
    nextEstates
  );
  // Chain Step 3 (B29): the faraid state rides the offline months by
  // the identical rules — silver trusts canonical (folded x100 from
  // gold only for pre-B29 saves), AssetShare ledger and offers
  // sanitized against the living registry and the real map.
  const offlineCitizensById = new Map(nextCitizens.map((c) => [c.id, c]));
  const offlineCubeIds = new Set(nextCubes.map((c) => c.id));
  let nextInheritanceTrustsSilver: Record<number, number> =
    saved.inheritanceTrustsSilver !== undefined
      ? sanitizeTrustsSilverOnHydrate(
          saved.inheritanceTrustsSilver,
          nextCitizens,
          nextPalaceOfPeople.heldEstates * SILVER_PER_GOLD +
            (nextPalaceOfPeople.silver ?? 0),
          nextEstates
        )
      : Object.fromEntries(
          Object.entries(nextInheritanceTrusts).map(([k, v]) => [
            k,
            v * SILVER_PER_GOLD,
          ])
        );
  let nextAssetShares = sanitizeAssetSharesOnHydrate(
    saved.assetShares,
    offlineCubeIds,
    offlineCitizensById,
    nextTotalMonths
  );
  let nextShareOffers = sanitizeShareOffersOnHydrate(
    saved.shareOffers,
    offlineCubeIds,
    offlineCitizensById
  );
  // Chain Step 3 (Step-5 hooks): decision log + culture cache ride
  // the offline months the same way (culture echoed untouched).
  let nextDecisionLog = sanitizeDecisionLogOnHydrate(saved.decisionLog);
  const offlineCulture = sanitizeCultureOnHydrate(
    saved.cultureVector,
    saved.cultureLedger
  );
  let nextCultureVector = offlineCulture.vector;
  let nextCultureLedger = offlineCulture.ledger;
  // Chain Step 3, element 7 (Mizan م7): the snapshot ring rides the
  // offline months the same way (measured fresh at each boundary).
  let nextMizanSnapshots = sanitizeMizanSnapshotsOnHydrate(saved.mizanSnapshots);
  // Mizan م4: the wage-pressure market state rides the offline
  // months the same way (evolved fresh at each boundary).
  let nextWagePressure = sanitizeWagePressureOnHydrate(saved.wagePressure);
  for (const cube of nextCubes) {
    if (cube.residenceRight) {
      cube.residenceRight = sanitizeResidenceRight(
        cube.residenceRight,
        offlineCitizensById,
        nextTotalMonths
      );
    }
  }
  const offlineInheritance = {
    settled: 0,
    toHeirs: 0,
    toPalace: 0,
    newGraves: 0,
  };
  // V5 Prompt 12: health state rides the same offline months — the
  // processor treats and buries by the identical rules (survival, not
  // growth: treatment moves existing gold, it creates none).
  let nextHealth = sanitizeHealthStateOnHydrate(saved.health, nextCubes);
  const offlineHealth = { newCases: 0, recovered: 0, treated: 0, deaths: 0 };
  const offlineCauses = { births: 0, arrivals: 0, deaths: 0, emigrated: 0 };
  {
    const chainTicks = Math.min(elapsedSeconds, OFFLINE_CHAIN_MAX_TICKS);
    for (let i = 0; i < chainTicks; i++) {
      const res = advanceChainTick({
        cubes: nextCubes,
        warehouse: nextWarehouse,
        chains: nextChains,
        population: nextPopulation,
        citizens: nextCitizens,
        prices: nextPrices,
        // Chain Step 3 (element 2 M4/M5): the away window's production
        // settles purchase orders by the identical live rules — the
        // same gold slice rides every offline tick, so a private mill
        // selling flour while the king is away is paid exactly like a
        // live sale. The ledger day is the day the king left (the
        // compressed production window has no finer day clock).
        gold: {
          gold: nextGold,
          citizenWealth: nextCitizenWealth,
          palaceOfPeople: nextPalaceOfPeople,
          peoplesBank: nextPeoplesBank,
          ledger: nextLedger,
          day: startDay,
          citizens: nextCitizens,
        },
      });
      nextCubes = res.cubes;
      nextWarehouse = res.warehouse;
      nextChains = res.chains;
      if (res.gold) {
        nextGold = res.gold.gold;
        nextCitizenWealth = res.gold.citizenWealth;
        nextPalaceOfPeople = res.gold.palaceOfPeople;
        nextPeoplesBank = res.gold.peoplesBank;
        if (res.gold.citizens) nextCitizens = res.gold.citizens;
        // Adopt the slice's ledger wholesale (it is nextLedger plus
        // the settlements, cap-applied) so the paper trail survives
        // the away window exactly as the live trail does.
        nextLedger.length = 0;
        nextLedger.push(...res.gold.ledger);
      }
    }
  }

  // Proportional day rollovers driven by the living clock (1 real sec = 24 game sec, capped at 90 game days)
  const startClock = sanitizeClockOnHydrate(saved.clock);
  const offlineClockStep = advanceClock(startClock, elapsedSeconds);
  const nextClock = offlineClockStep.clock;
  const daysElapsed = offlineClockStep.daysWrapped;
  const nextTickInDay = Math.floor(
    nextClock.secondsOfDay / CLOCK_CONSTANTS.GAME_SECONDS_PER_TICK
  );
  const nextDay = startDay + daysElapsed;

  for (let d = 0; d < daysElapsed; d++) {
    const dayTaxMoodDelta = computeTaxMoodDelta(
      nextTaxPolicy,
      nextCitizenWealth,
      nextPopulation
    );
    const peopleRes = processDayRolloverPeople(
      nextCubes,
      nextWarehouse,
      nextPopulation,
      nextReputation,
      saved.level,
      dayTaxMoodDelta,
      nextCitizens,
      nextTotalMonths
    );
    nextWarehouse = peopleRes.warehouse;
    nextPopulation = peopleRes.population;
    nextReputation = peopleRes.reputation;
    nextHungerFlag = peopleRes.hungerFlag;

    // Update independent villages loyalty across offline days
    for (let i = 0; i < nextCubes.length; i++) {
      const c = nextCubes[i];
      if (!c.isVillage || c.owner === 'player') continue;
      if (isAdjacentToOwned(nextCubes, c) && nextReputation >= VILLAGE_JOIN_MIN_REPUTATION) {
        c.villageLoyaltyDays += 1;
        if (c.villageLoyaltyDays >= VILLAGE_JOIN_REQUIRED_DAYS) {
          c.owner = 'player';
          c.isVillage = false;
          c.themeId = 'house';
          c.secondThemeId = 'house';
          c.builtAt = now;
          c.secondBuiltAt = now;
          nextVillagesJoined += 1;
          if (c.villageName) {
            nextTicker = STRINGS.bourse.tickerVillageJoined(c.villageName);
          }

          // Prompt 7 Element 5.3: Record offline village join & any resulting province formation idempotently
          const curDay = startDay + d + 1;
          const curEventMonth =
            Math.floor((Math.max(1, curDay) - 1) / MONTH_DAYS) + 1;
          const prevProvs = currentProvinces;
          currentProvinces = computeProvinces({
            cubes: nextCubes,
            citizens: nextCitizens,
            population: nextPopulation,
          });
          const joinedProv = findProvinceForCube(currentProvinces, c.id);
          const provTitle = formatProvinceTitle(
            joinedProv ? joinedProv.nameAr : PALACE_PROVINCE_NAME
          );
          const joinLabel = c.villageName
            ? `انضمت قرية ${c.villageName} إلى ${provTitle}`
            : `انضمت قرية جديدة إلى ${provTitle}`;
          const joinAdditions: ProvinceEvent[] = [
            createProvinceEvent('village_joined', curEventMonth, c.id, joinLabel),
            ...diffProvincesForEvents(prevProvs, currentProvinces, curEventMonth),
          ];
          const recEv = recordProvinceEvents(nextProvinceEvents, joinAdditions);
          nextProvinceEvents = recEv.events;
          if (recEv.added.length > 0) {
            offlineProvinceEvents.push(...recEv.added);
          }
        }
      } else {
        c.villageLoyaltyDays = 0;
      }
    }

    // «السوق يعضّ» 12-أ: the offline close measures cover and widens
    // the scarcity ceiling exactly like a live one — one law everywhere.
    const prevCoverDaysOffline = nextBourseCoverDays;
    const coverDaysOffline = computeBourseCoverDays({
      warehouse: nextWarehouse,
      population: nextPopulation,
      soldHistory: nextSoldHistory,
    });
    const bourseRes = rolloverBoursePrices(
      nextPrices,
      nextDailyBought,
      nextDailySold,
      saved.level,
      offlineRng,
      coverDaysOffline
    );
    nextPrices = bourseRes.prices;
    nextPreviousPrices = bourseRes.previousPrices;
    nextTicker = bourseRes.tickerMessage;
    nextInflationIndex = bourseRes.inflationIndex;
    // Mega-audit Tier 6 (F5): the offline day's close is remembered
    // exactly like a live one.
    const histRes = pushBourseDayHistory(
      nextPriceHistory,
      nextStockHistory,
      nextPrices,
      nextWarehouse
    );
    nextPriceHistory = histRes.priceHistory;
    nextStockHistory = histRes.stockHistory;
    nextSoldHistory = pushBourseSoldHistory(nextSoldHistory, nextDailySold);
    nextBourseCoverDays = coverDaysOffline;
    const storyCtxOffline = {
      day: startDay + d + 1,
      month: nextTotalMonths,
      stockOf: (resource: TradedResourceKey) =>
        Math.max(0, Math.floor(nextWarehouse[resource] ?? 0)),
    };
    nextMarketStory = appendMarketStory(nextMarketStory, [
      ...buildPriceMoveEntries(bourseRes.moves, storyCtxOffline),
      ...buildScarcityEntries(
        prevCoverDaysOffline,
        coverDaysOffline,
        saved.level,
        storyCtxOffline
      ),
    ]);
    nextDailyBought = createEmptyTradeVolumes();
    nextDailySold = createEmptyTradeVolumes();

    // «السوق يعضّ» 4-أ: the offline day runs the same solvency pass —
    // a business can go insolvent while the king is away, and its
    // liquidation is settled by the same closure sale, then reported
    // in the same story log the king reads on return.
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
          day: startDay + d + 1,
          citizens: nextCitizens,
        },
        day: startDay + d + 1,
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
          true
        );
      }
      if (solvency.story.length > 0) {
        nextMarketStory = appendMarketStory(nextMarketStory, solvency.story);
      }
    }
  }

  // Clamp offline population before running monthly processor so all offices see final population
  const rawPopDelta = nextPopulation - startPopulation;
  const clampedPopDelta = Math.max(
    -MAX_OFFLINE_POP_DELTA,
    Math.min(MAX_OFFLINE_POP_DELTA, rawPopDelta)
  );
  const popFloor = saved.level === 1 ? LEVEL_1_POPULATION_FLOOR : 0;
  nextPopulation = Math.max(popFloor, startPopulation + clampedPopDelta);

  const targetTotalMonths = Math.floor((Math.max(1, nextDay) - 1) / MONTH_DAYS);
  const monthsToRun = Math.min(3, Math.max(0, targetTotalMonths - startTotalMonths));

  let births = 0;
  let cvsFiled = 0;
  let marriages = 0;
  let housingGranted = 0;
  let faxesSent = 0;
  let citizenSpentTotal = 0;
  let businessTaxTotal = 0;
  let loanInstallmentsPaid = 0;
  let loanDeferredAdded = 0;
  let bankTradesCount = 0;

  // Reconcile offline population delta into citizens before monthly ticks (and for sub-month away periods)
  if (nextCitizens.length !== nextPopulation) {
    const prevBeforeRec = nextCitizens;
    const rec = reconcileCitizens({
      citizens: nextCitizens,
      nextCitizenId,
      population: nextPopulation,
      totalMonths: nextTotalMonths,
      citizenWealth: nextCitizenWealth,
      policeRecords: nextPoliceRecords,
      rng: offlineRng,
      // Board repair V1: offline arrivals enter on the return day.
      currentDay: nextDay,
    });
    nextCitizens = rec.citizens;
    nextCitizenId = rec.nextCitizenId;
    nextCitizenWealth = rec.citizenWealth;
    nextPoliceRecords = rec.policeRecords;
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
    births += rec.birthsCount;
    cvsFiled += rec.cvsFiledCount;
    // V5 Prompt 10 (E3): the clamped offline delta materializes HERE —
    // name its causes and record them under the month in progress.
    offlineCauses.births += rec.birthsCount;
    offlineCauses.arrivals += rec.arrivalsCount;
    offlineCauses.emigrated += rec.emigratedCount;
    nextPopulationLedger = recordPopulationCauses(
      nextPopulationLedger,
      nextTotalMonths,
      {
        births: rec.birthsCount,
        arrivals: rec.arrivalsCount,
        emigrated: rec.emigratedCount,
      }
    );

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

    // Board repair V1 (mint rule): citizens who left while the king
    // was away settle their held silver fractions into the purse.
    const exitedOfflineSilver = sweepExitedCitizenSilver(
      prevBeforeRec,
      nextCitizens
    );
    if (exitedOfflineSilver > 0) {
      const swept = purseAdd(
        { gold: nextGold, silver: nextTreasurySilver },
        exitedOfflineSilver
      );
      nextGold = swept.gold;
      nextTreasurySilver = swept.silver;
    }
  }

  // Element 6.1: Run the SAME unified monthly processor for each full month crossed (cap 3).
  // Land requests may generate or expire offline, and are NEVER auto-approved.
  let payrollPaid = 0;
  const offlineDeaths: DeceasedRecord[] = [];
  for (let m = 0; m < monthsToRun; m++) {
    const monthBoundaryDay = (startTotalMonths + m + 1) * MONTH_DAYS + 1;
    const mp = runMonthlyProcessor({
      cubes: nextCubes,
      warehouse: nextWarehouse,
      prices: nextPrices,
      inflationIndex: nextInflationIndex,
      population: nextPopulation,
      gold: nextGold,
      arrears: nextArrears,
      salaryMode: nextSalarySystem.mode,
      salarySystem: nextSalarySystem,
      treasurySilver: nextTreasurySilver,
      minimumWageGold: nextMinimumWageGold,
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
      taxPolicy: nextTaxPolicy,
      decrees: nextDecrees,
      advisorBriefing: nextAdvisorBriefing,
      provinces: currentProvinces,
      camp: nextCamp,
      provinceEvents: nextProvinceEvents,
      embassyCubeIds: savedEmbassyCubeIds.size > 0 ? savedEmbassyCubeIds : undefined,
      hungerFlag: nextHungerFlag,
      skipBriefing: m < monthsToRun - 1,
      isOffline: true,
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
      day: monthBoundaryDay,
      now,
      rng: offlineRng,
      priceHistory: nextPriceHistory,
      stockHistory: nextStockHistory,
    });
    nextChains = mp.chains;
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
    offlineHealth.newCases += mp.summary.health.newCases;
    offlineHealth.recovered += mp.summary.health.recovered;
    offlineHealth.treated += mp.summary.health.treated;
    offlineHealth.deaths += mp.summary.health.deaths;
    offlineInheritance.settled += mp.summary.inheritance.settled;
    offlineInheritance.toHeirs += mp.summary.inheritance.toHeirs;
    offlineInheritance.toPalace += mp.summary.inheritance.toPalace;
    offlineInheritance.newGraves += mp.summary.inheritance.newGraves;
    offlineCauses.births += mp.summary.populationCauses.births;
    offlineCauses.arrivals += mp.summary.populationCauses.arrivals;
    offlineCauses.deaths += mp.summary.populationCauses.deaths;
    offlineCauses.emigrated += mp.summary.populationCauses.emigrated;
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
    currentProvinces = mp.provinces;
    nextCamp = mp.camp;
    nextPendingArrivals = mp.pendingArrivals;
    nextProvinceEvents = mp.provinceEvents;
    nextEternalRecord = mp.eternalRecord;
    nextLastDeathMonth = mp.lastDeathMonth;
    if (mp.deaths.length > 0) {
      offlineDeaths.push(...mp.deaths);
    }
    if (mp.addedProvinceEvents.length > 0) {
      offlineProvinceEvents.push(...mp.addedProvinceEvents);
    }
    if (mp.offlineBankStats) {
      loanInstallmentsPaid += mp.offlineBankStats.loanInstallmentsPaid;
      loanDeferredAdded += mp.offlineBankStats.loanDeferredAdded;
      bankTradesCount += mp.offlineBankStats.bankTradesCount;
    }

    // Mega-audit Tier 4 (D2): the level-1 population floor binds the
    // offline path too. The clamp above only floors the population
    // the processor STARTS from — deaths inside the month (mortality
    // and disease) could still carry a level-1 kingdom to zero while
    // the king was away, where live play floors at 5 (people.ts).
    // The floor is restored after every processor month; restored
    // citizens are arrivals/births, named in the causes and the
    // population ledger like every other offline movement.
    if (saved.level === 1 && nextPopulation < LEVEL_1_POPULATION_FLOOR) {
      const recFloor = reconcileCitizens({
        citizens: nextCitizens,
        nextCitizenId,
        population: LEVEL_1_POPULATION_FLOOR,
        totalMonths: nextTotalMonths,
        citizenWealth: nextCitizenWealth,
        policeRecords: nextPoliceRecords,
        rng: offlineRng,
        currentDay: nextDay,
      });
      nextCitizens = recFloor.citizens;
      nextCitizenId = recFloor.nextCitizenId;
      nextCitizenWealth = recFloor.citizenWealth;
      nextPoliceRecords = recFloor.policeRecords;
      nextPopulation = LEVEL_1_POPULATION_FLOOR;
      births += recFloor.birthsCount;
      offlineCauses.births += recFloor.birthsCount;
      offlineCauses.arrivals += recFloor.arrivalsCount;
      nextPopulationLedger = recordPopulationCauses(
        nextPopulationLedger,
        nextTotalMonths,
        {
          births: recFloor.birthsCount,
          arrivals: recFloor.arrivalsCount,
          deaths: 0,
          emigrated: 0,
        }
      );
    }

    payrollPaid += mp.paid;
    births += mp.summary.births;
    cvsFiled += mp.summary.cvsFiled;
    marriages += mp.summary.marriages;
    housingGranted += mp.summary.housingGranted;
    faxesSent += mp.summary.faxesSent;
    citizenSpentTotal += mp.citizenSpentTotal;
    businessTaxTotal += mp.businessTaxCollected;

    nextLedger.push(...mp.ledgerItems);
  }
  const arrearsAdded = Math.max(0, nextArrears - startArrears);
  nextCitizenWealth = sumCitizenWealth(nextCitizens);

  // Prompt 7 Element 5.3: Final camp & province event reconciliation after offline loops (covers sub-month away periods)
  const finalProvinces = computeProvinces({
    cubes: nextCubes,
    citizens: nextCitizens,
    population: nextPopulation,
  });
  const finalCampSync = syncArrivalCamp(
    nextCitizens,
    nextCubes,
    nextTotalMonths,
    nextCamp.cubeId,
    savedEmbassyCubeIds.size > 0 ? savedEmbassyCubeIds : undefined
  );
  nextCitizens = finalCampSync.citizens;
  nextCamp = finalCampSync.camp;
  nextPendingArrivals = finalCampSync.pendingArrivals;

  const finalEventMonth = Math.max(
    1,
    Math.floor((Math.max(1, nextDay) - 1) / MONTH_DAYS) + 1
  );
  const finalDiffEvs: ProvinceEvent[] = diffProvincesForEvents(
    currentProvinces,
    finalProvinces,
    finalEventMonth
  );
  if (nextPendingArrivals > 0) {
    const palaceCube = findPalaceCube(nextCubes);
    const campRefCubeId = nextCamp.cubeId ?? palaceCube?.id ?? 0;
    finalDiffEvs.push(
      createProvinceEvent(
        'camp_full',
        finalEventMonth,
        campRefCubeId,
        `مخيم الوصول ممتلئ — ${nextPendingArrivals} قادم في الطريق`
      )
    );
  }
  if (finalDiffEvs.length > 0) {
    const recFinal = recordProvinceEvents(nextProvinceEvents, finalDiffEvs);
    nextProvinceEvents = recFinal.events;
    if (recFinal.added.length > 0) {
      offlineProvinceEvents.push(...recFinal.added);
    }
  }

  // Element 6.1 & H5: On return, if deferredDue > 0 after offline months, warn king (merged via offline flood control)
  const activeLoanOnReturn = nextBankLoans.find((l) => l.status === 'active');
  if (activeLoanOnReturn && activeLoanOnReturn.deferredDue > 0 && monthsToRun > 0) {
    nextOfficeFaxes = appendOrMergeFaxes(
      nextOfficeFaxes,
      [
        {
          id: `fax-bank-offline-${nextTotalMonths}`,
          month: nextTotalMonths,
          office: 'bank',
          textAr: `تراكمت أقساط بقيمة ${activeLoanOnReturn.deferredDue} أثناء غيابك — تُدفع مع قسط الشهر القادم`,
          status: 'unread',
        },
      ],
      true
    );
    if (nextOfficeFaxes.length > 30) {
      nextOfficeFaxes = nextOfficeFaxes.slice(nextOfficeFaxes.length - 30);
    }
  }

  const trimmedLedger =
    nextLedger.length > MAX_LEDGER_ENTRIES
      ? nextLedger.slice(nextLedger.length - MAX_LEDGER_ENTRIES)
      : nextLedger;

  // V5 Prompt 6 Element 3: On offline return, append ONE entry per living citizen from restored state access
  if (daysElapsed > 0 && nextCitizens.length > 0) {
    const returnFoodAgg = aggregateDailyFood({
      warehouse: nextWarehouse,
      population: nextPopulation,
      citizens: nextCitizens,
      totalMonths: nextTotalMonths,
    });
    nextCitizens = nextCitizens.map((c) => {
      const score = returnFoodAgg.scores.get(c.id);
      if (score === undefined) return c;
      return {
        ...c,
        needHistory7: appendNeedHistory7(c.needHistory7, score),
      };
    });
  }

  const finalTaxMoodDelta = computeTaxMoodDelta(
    nextTaxPolicy,
    nextCitizenWealth,
    nextPopulation
  );
  const finalEval = computeNeedsAndSatisfaction(
    nextCubes,
    nextWarehouse,
    nextPopulation,
    nextHungerFlag,
    finalTaxMoodDelta,
    nextCitizens,
    nextTotalMonths
  );
  // Mega-audit Tier 2 (S3): proportional arrears penalty (people.ts),
  // identical to the live and monthly paths.
  const finalSatisfaction = applyArrearsPenalty(
    finalEval.satisfaction,
    nextArrears,
    nextPopulation
  );

  let biggestPriceMove: PriceMoveSummary | null = null;
  if (daysElapsed > 0) {
    for (const res of TRADED_RESOURCES) {
      const before = pricesBeforeAway[res];
      const after = nextPrices[res];
      const pct = before > 0 ? ((after - before) / before) * 100 : 0;
      if (
        !biggestPriceMove ||
        Math.abs(pct) > Math.abs(biggestPriceMove.percentChange)
      ) {
        biggestPriceMove = {
          resource: res,
          previousPrice: before,
          newPrice: after,
          percentChange: pct,
        };
      }
    }
  }

  const restored: PersistedSaveData = {
    ...saved,
    version: SAVE_VERSION,
    cubes: nextCubes,
    warehouse: nextWarehouse,
    gold: cleanAmount(nextGold),
    population: nextPopulation,
    satisfaction: finalSatisfaction,
    reputation: nextReputation,
    hungerFlag: nextHungerFlag,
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
    citizenWealth: nextCitizenWealth,
    arrears: nextArrears,
    salarySystem: nextSalarySystem,
    minimumWageGold: nextMinimumWageGold,
    treasurySilver: nextTreasurySilver,
    lastPayroll: nextLastPayroll,
    dailyShopGold: 0,
    inflationIndex: nextInflationIndex,
    ledger: trimmedLedger,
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
    valveConstructionMonth: nextValveConstructionMonth,
    valveConstructionReleased: nextValveConstructionReleased,
    lastBankNetWorthWarnMonth: nextLastBankNetWorthWarnMonth,
    advisorBriefing: nextAdvisorBriefing,
    taxPolicy: nextTaxPolicy,
    decrees: nextDecrees,
    camp: nextCamp,
    pendingArrivals: nextPendingArrivals,
    provinceEvents: nextProvinceEvents,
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
    reservedByResource: sanitizeReservedOnHydrate(saved.reservedByResource),
    lastSavedAt: now,
  };
  // H5: Ensure derived `provinces` is NEVER carried through into persisted save data
  delete (restored as unknown as Record<string, unknown>).provinces;
  // Tier 3: the restore rewrote the save — restamp it so the next load
  // verifies the system-produced content, not the pre-away original.
  stampSaveIntegrity(restored);

  const awayReport: AwayReportData | null =
    rawElapsedSeconds >= AWAY_MODAL_MIN_SECONDS
      ? {
          elapsedSeconds,
          daysElapsed,
          wasCapped,
          goldEarnedByShops,
          resourcesProduced,
          populationDelta: nextPopulation - startPopulation,
          biggestPriceMove,
          payrollPaid,
          arrearsAdded,
          births,
          cvsFiled,
          marriages,
          housingGranted,
          faxesSent,
          citizenSpentTotal,
          businessTaxTotal,
          loanInstallmentsPaid,
          loanDeferredAdded,
          bankTradesCount,
          provinceEvents: offlineProvinceEvents,
          ...(offlineDeaths.length > 0 ? { deaths: offlineDeaths } : {}),
          // V5 Prompt 10 (E3): the away window's population movement,
          // fully named — net of these causes === populationDelta above.
          populationCauses: { ...offlineCauses },
          // V5 Prompt 11: estates settled while away, named with amounts.
          ...(offlineInheritance.settled > 0
            ? {
                inheritance: {
                  ...offlineInheritance,
                  unburied: getCemeteryStats(nextCemetery, nextCubes).queued,
                },
              }
            : {}),
          // V5 Prompt 12: the away window's health, named with counts.
          ...(offlineHealth.newCases > 0 ||
          offlineHealth.recovered > 0 ||
          offlineHealth.deaths > 0
            ? {
                health: {
                  ...offlineHealth,
                  sickNow: nextCitizens.filter((c) => c.illness).length,
                },
              }
            : {}),
        }
      : null;

  return { restored, awayReport };
}
