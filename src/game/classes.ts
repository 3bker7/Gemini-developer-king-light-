import { FOOD_RESOURCES, WAGE_BY_THEME } from './constants';
import { ageYears } from './citizens';
import { HUNGER_AVG_SCORE_THRESHOLD, meanNeedHistory7 } from './needs';
import { addCitizenMemory } from './personality';
import { STRINGS } from './strings';
import { currentOutfit } from './wardrobe';
import type {
  Citizen,
  CitizenClassId,
  ClassTransition,
  Cube,
  OfficeFax,
  PrivateAd,
  Warehouse,
} from './types';

/**
 * V5 Prompt 9 — Class economy (economy of طبقات) + amendment A2.
 *
 * Truth rules for everything in this module:
 * - A citizen's class is DERIVED, never assigned: a pure function of his
 *   real wealth, real monthly income, real employment, real owned
 *   businesses and the outfit he is actually wearing — with hysteresis,
 *   so a citizen hovering at a boundary cannot flicker month to month.
 * - The kingdom's class distribution is COMPUTED from the citizens every
 *   time it is shown; no aggregate is ever stored and trusted.
 * - No gold is minted anywhere here: generosity and theft move existing
 *   gold/food between real owners; fines move citizen gold to the
 *   treasury; upkeep (A2) is a real treasury sink for imported
 *   maintenance materials, and a building whose upkeep is unpaid is
 *   honestly `degraded` — out of production — until it is paid again.
 * - Private projects close only on evidence: an owner who cannot afford
 *   his own posted wage three months running loses the project
 *   (original plan §3: weak demand and losses close projects).
 */

// ============================================================================
// E1: Class derivation (five classes of the original plan §1)
// ============================================================================

export const CLASS_RANK: Record<CitizenClassId, number> = {
  unemployed: 0,
  working: 1,
  middle: 2,
  rich: 3,
  investor: 4,
};

export const CLASS_BY_RANK: readonly CitizenClassId[] = [
  'unemployed',
  'working',
  'middle',
  'rich',
  'investor',
];

export const CLASS_LABELS_AR: Record<CitizenClassId, string> = {
  unemployed: 'بلا عمل',
  working: 'الطبقة العاملة',
  middle: 'الطبقة المتوسطة',
  rich: 'الأغنياء',
  investor: 'المستثمرون',
};

export const CLASS_HISTORY_CAP = 12;

/** Score = wealth + 3 months of income + business capital + dress signal. */
export const CLASS_SCORE_INCOME_MONTHS = 3;
export const CLASS_SCORE_PER_BUSINESS = 60;
/** Purchase band of the worn outfit: 0 plain, 1 dressed, 2 fine. */
export const CLASS_SCORE_BAND_BONUS: Record<0 | 1 | 2, number> = {
  0: 0,
  1: 10,
  2: 25,
};

/** Enter/exit score bands (exit < enter = the hysteresis gap). */
export const CLASS_BANDS = {
  investor: { enter: 220, exit: 150 },
  rich: { enter: 420, exit: 330 },
  middle: { enter: 140, exit: 105 },
} as const;

export interface ClassInputs {
  wealth: number;
  monthlyIncome: number;
  employed: boolean;
  ownedBusinesses: number;
  /** Purchase band of the outfit actually worn (null = default dress). */
  outfitBand: 0 | 1 | 2 | null;
  score: number;
}

export interface ClassContext {
  ownedBusinessesByCitizen: Map<number, number>;
  incomeByCitizen: Map<number, number>;
}

function isBusinessTheme(themeId: string | null): boolean {
  if (!themeId) return false;
  if (themeId === 'house' || themeId === 'palace') return false;
  // A business employs people: it has a wage line in the economy.
  return (WAGE_BY_THEME[themeId as keyof typeof WAGE_BY_THEME] ?? 0) > 0;
}

/** Builds the real-state context class derivation reads from. */
export function buildClassContext(
  citizens: readonly Citizen[],
  cubes: readonly Cube[],
  privateAds?: readonly PrivateAd[]
): ClassContext {
  const ownedBusinessesByCitizen = new Map<number, number>();
  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    if (typeof cube.privateOwnerId !== 'number') continue;
    let count = 0;
    if (isBusinessTheme(cube.themeId)) count += 1;
    if (isBusinessTheme(cube.secondThemeId)) count += 1;
    if (count > 0) {
      ownedBusinessesByCitizen.set(
        cube.privateOwnerId,
        (ownedBusinessesByCitizen.get(cube.privateOwnerId) ?? 0) + count
      );
    }
  }

  const adWageByWorker = new Map<number, number>();
  if (privateAds) {
    for (const ad of privateAds) {
      if (ad.filledBy !== null) {
        adWageByWorker.set(ad.filledBy, Math.max(0, Math.floor(ad.wage)));
      }
    }
  }

  const incomeByCitizen = new Map<number, number>();
  for (const c of citizens) {
    let income = 0;
    if (typeof c.employerId === 'number') {
      income =
        adWageByWorker.get(c.id) ??
        (c.jobThemeId ? (WAGE_BY_THEME[c.jobThemeId] ?? 0) : 0);
    } else if (c.jobCubeId !== null && c.jobThemeId) {
      income = WAGE_BY_THEME[c.jobThemeId] ?? 0;
    }
    incomeByCitizen.set(c.id, income);
  }

  return { ownedBusinessesByCitizen, incomeByCitizen };
}

export function classInputsFor(
  citizen: Citizen,
  ctx: ClassContext
): ClassInputs {
  const wealth = Math.max(0, Math.floor(citizen.wealth));
  const monthlyIncome = ctx.incomeByCitizen.get(citizen.id) ?? 0;
  const ownedBusinesses = ctx.ownedBusinessesByCitizen.get(citizen.id) ?? 0;
  const employed = citizen.jobCubeId !== null;
  const outfit = currentOutfit(citizen);
  const outfitBand = outfit ? outfit.band : null;
  const score =
    wealth +
    monthlyIncome * CLASS_SCORE_INCOME_MONTHS +
    ownedBusinesses * CLASS_SCORE_PER_BUSINESS +
    (outfitBand !== null ? CLASS_SCORE_BAND_BONUS[outfitBand] : 0);
  return {
    wealth,
    monthlyIncome,
    employed,
    ownedBusinesses,
    outfitBand,
    score,
  };
}

function highestBand(
  inputs: ClassInputs,
  mode: 'enter' | 'exit'
): CitizenClassId {
  const band = (id: keyof typeof CLASS_BANDS) => CLASS_BANDS[id][mode];
  if (
    inputs.ownedBusinesses >= 1 &&
    inputs.score >= band('investor')
  ) {
    return 'investor';
  }
  if (inputs.score >= band('rich')) return 'rich';
  if (inputs.score >= band('middle')) return 'middle';
  if (inputs.employed || inputs.ownedBusinesses >= 1) return 'working';
  return 'unemployed';
}

/**
 * Pure class derivation with hysteresis. Same inputs + same previous
 * class -> same result, always. A citizen keeps his class while its
 * (lower) exit condition still holds, so boundary oscillation is
 * mathematically impossible without a real change of state.
 */
export function deriveClassFromInputs(
  inputs: ClassInputs,
  prevClass: CitizenClassId | null | undefined
): CitizenClassId {
  const enter = highestBand(inputs, 'enter');
  if (prevClass === null || prevClass === undefined) return enter;
  const prevRank = CLASS_RANK[prevClass];
  if (CLASS_RANK[enter] >= prevRank) return enter;
  const exit = highestBand(inputs, 'exit');
  return CLASS_BY_RANK[Math.min(prevRank, Math.max(CLASS_RANK[enter], CLASS_RANK[exit]))];
}

/**
 * Derives the class of every citizen. Minors (under 18) inherit the
 * highest class among the adults of their own household — a child is
 * as rich as the house that feeds him; with no adult in the household
 * he is derived from his own (usually empty) inputs.
 */
export function deriveCitizenClasses(
  citizens: readonly Citizen[],
  cubes: readonly Cube[],
  totalMonths: number,
  privateAds?: readonly PrivateAd[]
): Map<number, CitizenClassId> {
  const ctx = buildClassContext(citizens, cubes, privateAds);
  const result = new Map<number, CitizenClassId>();
  const adultBestByHousehold = new Map<number, number>();

  for (const c of citizens) {
    if (ageYears(c, totalMonths) < 18) continue;
    const cls = deriveClassFromInputs(
      classInputsFor(c, ctx),
      c.wealthClass
    );
    result.set(c.id, cls);
    const rank = CLASS_RANK[cls];
    const prev = adultBestByHousehold.get(c.householdId);
    if (prev === undefined || rank > prev) {
      adultBestByHousehold.set(c.householdId, rank);
    }
  }
  for (const c of citizens) {
    if (result.has(c.id)) continue;
    const inherited = adultBestByHousehold.get(c.householdId);
    if (inherited !== undefined) {
      result.set(c.id, CLASS_BY_RANK[inherited]);
    } else {
      result.set(
        c.id,
        deriveClassFromInputs(classInputsFor(c, ctx), c.wealthClass)
      );
    }
  }
  return result;
}

/**
 * Applies derived classes onto citizens, recording transitions.
 * Returns the same array reference when nothing changed.
 */
export function applyDerivedClasses(
  citizens: Citizen[],
  cubes: readonly Cube[],
  totalMonths: number,
  privateAds?: readonly PrivateAd[]
): { citizens: Citizen[]; changed: number } {
  const derived = deriveCitizenClasses(citizens, cubes, totalMonths, privateAds);
  let changed = 0;
  const next = citizens.map((c) => {
    const cls = derived.get(c.id);
    if (!cls || cls === c.wealthClass) return c;
    changed += 1;
    const history = [...(c.classHistory ?? []), { month: totalMonths, classId: cls }].slice(
      -CLASS_HISTORY_CAP
    );
    return { ...c, wealthClass: cls, classHistory: history };
  });
  return { citizens: changed > 0 ? next : citizens, changed };
}

/** The kingdom's class distribution — computed from citizens, never stored. */
export function computeClassDistribution(
  citizens: readonly Citizen[],
  cubes: readonly Cube[],
  totalMonths: number,
  privateAds?: readonly PrivateAd[]
): Record<CitizenClassId, number> {
  const derived = deriveCitizenClasses(citizens, cubes, totalMonths, privateAds);
  const dist: Record<CitizenClassId, number> = {
    unemployed: 0,
    working: 0,
    middle: 0,
    rich: 0,
    investor: 0,
  };
  for (const cls of derived.values()) dist[cls] += 1;
  return dist;
}

/** CitizenCard "WHY": the deciding factors of this citizen's class, in Arabic. */
export function explainClassAr(
  citizen: Citizen,
  citizens: readonly Citizen[],
  cubes: readonly Cube[],
  totalMonths: number,
  privateAds?: readonly PrivateAd[]
): { classId: CitizenClassId; labelAr: string; reasonsAr: string[] } {
  const ctx = buildClassContext(citizens, cubes, privateAds);
  const inputs = classInputsFor(citizen, ctx);
  const derived = deriveCitizenClasses(citizens, cubes, totalMonths, privateAds);
  const classId = derived.get(citizen.id) ?? 'unemployed';
  const reasons: string[] = [];
  if (inputs.ownedBusinesses > 0) {
    reasons.push(`يملك ${inputs.ownedBusinesses} ${inputs.ownedBusinesses === 1 ? 'مشروع خاص' : 'مشاريع خاصة'} تدرّ عليه دخلًا`);
  }
  if (citizen.jobCubeId !== null && citizen.jobThemeId) {
    const jobName = STRINGS.themes[citizen.jobThemeId]?.name ?? 'عمل';
    reasons.push(
      typeof citizen.employerId === 'number'
        ? `يعمل ${jobName} عند صاحب مشروع خاص بأجر شهري نحو ${inputs.monthlyIncome} ذهب`
        : `يعمل ${jobName} بأجر شهري نحو ${inputs.monthlyIncome} ذهب`
    );
  } else if (inputs.ownedBusinesses === 0) {
    reasons.push('بلا عمل وبلا مشروع في الوقت الحالي');
  }
  reasons.push(`ثروته الحالية ${inputs.wealth} ذهب`);
  if (inputs.outfitBand === 2) {
    reasons.push('يرتدي ملابس فاخرة اشتراها بنفسه');
  } else if (inputs.outfitBand === 1) {
    reasons.push('يرتدي ملابس جيدة اشتراها بنفسه');
  }
  if (ageYears(citizen, totalMonths) < 18) {
    reasons.push('قاصر — طبقته هي طبقة أسرته التي يعيش في كنفها');
  }
  return { classId, labelAr: CLASS_LABELS_AR[classId], reasonsAr: reasons };
}

/** Sanitizes saved class fields on hydrate: valid values pass through
 * byte-identical; garbage is dropped (class is re-derived, never trusted). */
export function sanitizeClassFieldsOnHydrate(raw: {
  wealthClass?: unknown;
  classHistory?: unknown;
}): { wealthClass?: CitizenClassId; classHistory?: ClassTransition[] } {
  const valid: readonly string[] = [
    'unemployed',
    'working',
    'middle',
    'rich',
    'investor',
  ];
  const out: { wealthClass?: CitizenClassId; classHistory?: ClassTransition[] } = {};
  if (typeof raw.wealthClass === 'string' && valid.includes(raw.wealthClass)) {
    out.wealthClass = raw.wealthClass as CitizenClassId;
  }
  if (Array.isArray(raw.classHistory)) {
    const clean: ClassTransition[] = [];
    for (const e of raw.classHistory) {
      if (
        e &&
        typeof e === 'object' &&
        typeof (e as ClassTransition).month === 'number' &&
        Number.isFinite((e as ClassTransition).month) &&
        typeof (e as ClassTransition).classId === 'string' &&
        valid.includes((e as ClassTransition).classId)
      ) {
        clean.push({
          month: Math.max(0, Math.trunc((e as ClassTransition).month)),
          classId: (e as ClassTransition).classId as CitizenClassId,
        });
      }
    }
    out.classHistory = clean.slice(-CLASS_HISTORY_CAP);
  }
  return out;
}

// ============================================================================
// E4: A2 — Kingdom upkeep that scales with size
// ============================================================================

/** Gold per built theme slot per month (imported maintenance materials). */
export const UPKEEP_PER_BUILT_SLOT = 2;
/** +1 gold per full 10 citizens (roads, lighting, water watch). */
export const UPKEEP_CITIZENS_PER_STEP = 10;
/** +1 gold per full 8 owned land cubes (borders, paths, wells). */
export const UPKEEP_LAND_PER_STEP = 8;

export interface UpkeepDue {
  total: number;
  /** Per-cube building upkeep only (kingdom-wide terms are not per-cube). */
  perCube: Map<number, number>;
  kingdomTerms: number;
}

/**
 * Mega-audit Tier 4 (D4): the founding grace ramp. The audit measured
 * month-1 upkeep (22–26) above month-1 income (0–10) under every
 * policy — a new kingdom was billed like an old one before it had a
 * single taxpayer. Upkeep now scales in with the kingdom's age (the
 * totalMonths of the month being processed): month 1 free (the
 * founding works are new — nothing needs maintenance yet), then
 * 25% / 50% / 75%, full from month 5. This is a smaller OBLIGATION,
 * not minted gold: late-game upkeep is untouched, so the ramp is a
 * real difficulty curve — pressure rises as the kingdom grows.
 */
export const UPKEEP_FULL_RAMP_MONTH = 5;

export function upkeepAgeFactor(totalMonths: number): number {
  const month = Math.max(1, Math.floor(totalMonths) || 1);
  if (month >= UPKEEP_FULL_RAMP_MONTH) return 1;
  return (month - 1) / (UPKEEP_FULL_RAMP_MONTH - 1);
}

export function computeUpkeepDue(
  cubes: readonly Cube[],
  population: number,
  totalMonths: number = UPKEEP_FULL_RAMP_MONTH
): UpkeepDue {
  const factor = upkeepAgeFactor(totalMonths);
  const perCube = new Map<number, number>();
  let total = 0;
  let ownedCubes = 0;
  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    ownedCubes += 1;
    // The palace is the crown's own household, not municipal maintenance.
    if (cube.themeId === 'palace') continue;
    const slots =
      (cube.themeId ? 1 : 0) + (cube.secondThemeId ? 1 : 0);
    if (slots === 0) continue;
    const due = Math.round(slots * UPKEEP_PER_BUILT_SLOT * factor);
    perCube.set(cube.id, due);
    total += due;
  }
  const kingdomTerms = Math.round(
    (Math.floor(Math.max(0, population) / UPKEEP_CITIZENS_PER_STEP) +
      Math.floor(ownedCubes / UPKEEP_LAND_PER_STEP)) *
      factor
  );
  total += kingdomTerms;
  return { total, perCube, kingdomTerms };
}

export interface UpkeepResult {
  cubes: Cube[];
  due: number;
  paid: number;
  degradedCount: number;
  /** The part of `paid` the treasury bore (crown buildings + kingdom terms). */
  treasuryPaid: number;
  /** The part of `paid` the private owners bore from their own wallets. */
  ownerPaid: number;
  /** Per private cube: the upkeep its owner paid this month (the books' upkeep line). */
  ownerPaidByCube: Record<number, number>;
  /** The owner payments, in deterministic cube order, for the caller
   * to execute through transferGold (citizens → palace). Empty when
   * no citizens were provided (legacy callers: the treasury pays all). */
  ownerPayments: Array<{ cubeId: number; ownerId: number; amount: number }>;
}

/**
 * Settles one month of upkeep. Kingdom-wide terms are paid first; then
 * each building in deterministic cube order is paid in full or honestly
 * marked degraded (paid nothing). A degraded building recovers in the
 * first month its upkeep is fully paid again.
 *
 * Chain Step 3 (element 2 M4/M5): a PRIVATE building's upkeep is the
 * OWNER's cost, not a crown subsidy — the owner pays it from his own
 * wallet, and it lands on his business's books as the upkeep line.
 * The function DECIDES who pays what and returns the payments for the
 * caller to execute through transferGold (citizens → palace, the
 * world-market proxy for the imported materials); it moves no money
 * itself, so the caller settles `treasuryPaid` treasury → palace and
 * each owner payment the same way. An owner with several buildings is
 * charged against his REMAINING wealth as the cubes are decided in
 * order, so the decision can never promise more than he holds. When
 * no citizens are provided (legacy callers and unit tests) the treasury
 * pays every building, the old behaviour — the live game always
 * provides them.
 */
export function runUpkeep(
  cubes: Cube[],
  population: number,
  treasuryGold: number,
  totalMonths: number = UPKEEP_FULL_RAMP_MONTH,
  citizens?: Citizen[]
): UpkeepResult {
  const { total, perCube, kingdomTerms } = computeUpkeepDue(
    cubes,
    population,
    totalMonths
  );
  let remaining = Math.max(0, Math.floor(treasuryGold));
  let paid = 0;
  let treasuryPaid = 0;
  let ownerPaid = 0;
  const ownerPaidByCube: Record<number, number> = {};
  const ownerPayments: Array<{ cubeId: number; ownerId: number; amount: number }> = [];
  // An owner's remaining wealth as his buildings are decided in
  // order — one owner, several cubes, one wallet.
  const ownerRemaining = new Map<number, number>();
  if (citizens) {
    for (const c of citizens) {
      ownerRemaining.set(
        c.id,
        Math.max(0, Math.floor(Number.isFinite(c.wealth) ? c.wealth : 0))
      );
    }
  }

  const paidKingdom = Math.min(remaining, kingdomTerms);
  remaining -= paidKingdom;
  paid += paidKingdom;
  treasuryPaid += paidKingdom;

  let degradedCount = 0;
  let changed = false;
  const sortedIds = Array.from(perCube.keys()).sort((a, b) => a - b);
  const paidCubes = new Set<number>();
  const cubeById = new Map(cubes.map((c) => [c.id, c]));
  for (const id of sortedIds) {
    const due = perCube.get(id) ?? 0;
    const cube = cubeById.get(id);
    const ownerId =
      typeof cube?.privateOwnerId === 'number' ? cube.privateOwnerId : null;
    if (ownerId !== null && citizens) {
      const afford = ownerRemaining.get(ownerId) ?? 0;
      if (afford >= due) {
        ownerRemaining.set(ownerId, afford - due);
        paid += due;
        ownerPaid += due;
        ownerPaidByCube[id] = due;
        ownerPayments.push({ cubeId: id, ownerId, amount: due });
        paidCubes.add(id);
      }
      continue;
    }
    if (remaining >= due) {
      remaining -= due;
      paid += due;
      treasuryPaid += due;
      paidCubes.add(id);
    }
  }

  const nextCubes = cubes.map((cube) => {
    const due = perCube.get(cube.id);
    if (due === undefined) {
      if (cube.degraded) {
        changed = true;
        return { ...cube, degraded: false };
      }
      return cube;
    }
    const shouldDegrade = !paidCubes.has(cube.id);
    if (shouldDegrade) degradedCount += 1;
    if (Boolean(cube.degraded) === shouldDegrade) return cube;
    changed = true;
    return { ...cube, degraded: shouldDegrade };
  });

  return {
    cubes: changed ? nextCubes : cubes,
    due: total,
    paid,
    degradedCount,
    treasuryPaid,
    ownerPaid,
    ownerPaidByCube,
    ownerPayments,
  };
}

// ============================================================================
// E5 + closures: the monthly class-economy pass
// ============================================================================

export const GENEROSITY_MIN_WEALTH = 120;
export const GENEROSITY_RECIPIENT_MAX_WEALTH = 25;
export const GENEROSITY_MAX_GIFT = 10;
export const GENEROSITY_GIVER_RESERVE = 100;

export const THEFT_FOOD_UNITS = 2;
export const THEFT_FINE = 5;
export const THEFT_CAUGHT_CHANCE = 0.4;
export const THEFT_CHANCE_DISHONEST = 0.3;
export const THEFT_CHANCE_SLIPPERY = 0.2;
export const THEFT_CHANCE_BALANCED = 0.12;

export const CLOSURE_IDLE_MONTHS = 3;
// Chain Step 3 (element 2 M4/M5): the no-sales closure rule (plan
// element 3, closure (b)) — a private business with zero sales for
// this many completed months running AND an empty store closes.
export const CLOSURE_NO_SALE_MONTHS = 3;

/** Deterministic unit hash in [0,1) — same inputs, same roll, forever. */
export function classUnitHash(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) ^ 0x5bf03635;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface ClassMonthlyPassInput {
  citizens: Citizen[];
  cubes: Cube[];
  warehouse: Warehouse;
  privateAds: PrivateAd[];
  totalMonths: number;
}

export interface ClassMonthlyPassResult {
  citizens: Citizen[];
  cubes: Cube[];
  warehouse: Warehouse;
  privateAds: PrivateAd[];
  newFaxes: OfficeFax[];
  /** Fines collected for the treasury (citizens -> treasury, ledgered by caller). */
  treasuryGain: number;
  theftsAttempted: number;
  theftsCaught: number;
  generosityGiven: number;
  projectsClosed: number;
}

function removeFoodUnits(
  warehouse: Warehouse,
  units: number
): { warehouse: Warehouse; taken: Partial<Record<string, number>> } {
  const next: Warehouse = { ...warehouse };
  const taken: Partial<Record<string, number>> = {};
  let remaining = units;
  const order = [...FOOD_RESOURCES].sort(
    (a, b) => (next[b] ?? 0) - (next[a] ?? 0)
  );
  for (const key of order) {
    if (remaining <= 0) break;
    const avail = Math.max(0, Math.floor(next[key] ?? 0));
    const take = Math.min(avail, remaining);
    if (take > 0) {
      next[key] = avail - take;
      taken[key] = take;
      remaining -= take;
    }
  }
  return { warehouse: next, taken };
}

function totalFoodOf(warehouse: Warehouse): number {
  return FOOD_RESOURCES.reduce(
    (sum, key) => sum + Math.max(0, Math.floor(warehouse[key] ?? 0)),
    0
  );
}

/**
 * One month of class economy, run inside the monthly processor AFTER
 * payroll, spending and private labour matching (jobs and wealth are
 * final for the month). Order inside the pass:
 *   1. classes re-derived (mobility + history)
 *   2. generosity: the generous feed their poor kin (transfers only)
 *   3. conditional theft: desperation + dishonesty, never honest men
 *   4. project closures: owners who cannot pay their own wage bill
 * Everything is deterministic; no Math.random anywhere.
 */
export function runClassMonthlyPass(
  input: ClassMonthlyPassInput
): ClassMonthlyPassResult {
  const totalMonths = Math.max(0, Math.trunc(input.totalMonths));
  let warehouse: Warehouse = { ...input.warehouse };
  let cubes = input.cubes;
  let privateAds = input.privateAds;
  const newFaxes: OfficeFax[] = [];
  let treasuryGain = 0;
  let theftsAttempted = 0;
  let theftsCaught = 0;
  let generosityGiven = 0;
  let projectsClosed = 0;

  // 1) Classes (mobility is just derivation over new real state)
  const applied = applyDerivedClasses(
    input.citizens,
    cubes,
    totalMonths,
    privateAds
  );
  let citizens = applied.citizens;
  const classById = deriveCitizenClasses(citizens, cubes, totalMonths, privateAds);
  const byId = new Map<number, Citizen>();
  for (const c of citizens) byId.set(c.id, c);
  const mutableCitizens = citizens.map((c) => ({ ...c }));
  const mutableById = new Map<number, Citizen>();
  for (const c of mutableCitizens) mutableById.set(c.id, c);

  // 2) Generosity — a generous citizen with real surplus feeds his
  // poorest kin. Intra-citizen transfer: total citizen wealth conserved.
  const givers = mutableCitizens
    .filter(
      (c) =>
        c.traits?.generosity === 'generous' &&
        ageYears(c, totalMonths) >= 18 &&
        c.wealth >= GENEROSITY_MIN_WEALTH
    )
    .sort((a, b) => a.id - b.id);
  for (const giver of givers) {
    const kin = mutableCitizens.filter(
      (c) =>
        c.id !== giver.id &&
        c.wealth <= GENEROSITY_RECIPIENT_MAX_WEALTH &&
        (c.householdId === giver.householdId ||
          c.spouseId === giver.id ||
          giver.spouseId === c.id ||
          (c.parentIds !== null &&
            (c.parentIds[0] === giver.id || c.parentIds[1] === giver.id)) ||
          (giver.parentIds !== null &&
            (giver.parentIds[0] === c.id || giver.parentIds[1] === c.id)))
    );
    if (kin.length === 0) continue;
    kin.sort((a, b) => a.wealth - b.wealth || a.id - b.id);
    const recipient = kin[0];
    const gift = Math.min(
      GENEROSITY_MAX_GIFT,
      Math.floor(giver.wealth * 0.05),
      giver.wealth - GENEROSITY_GIVER_RESERVE
    );
    if (gift < 3) continue;
    giver.wealth -= gift;
    recipient.wealth += gift;
    generosityGiven += gift;
  }

  // 3) Conditional theft (original plan §2): only the desperate and the
  // not-honest. A hungry jobless man may steal food; if there is no food
  // he may lift a few coins from the richest man in the kingdom. Caught
  // thieves return everything and pay a fine to the treasury.
  const sorted = [...mutableCitizens].sort((a, b) => a.id - b.id);
  for (const thief of sorted) {
    if (ageYears(thief, totalMonths) < 15) continue;
    if (classById.get(thief.id) !== 'unemployed') continue;
    const mean = meanNeedHistory7(thief.needHistory7);
    if (mean === null || mean >= HUNGER_AVG_SCORE_THRESHOLD) continue;
    if (thief.wealth > 5) continue;
    const honesty = thief.traits?.honesty ?? 'balanced';
    // S2: the honest side of the axis (honest/upright) never steals;
    // the dishonest side scales with its step — 'sly' is the pole,
    // 'slippery' leans that way, balanced is the base desperation rate.
    if (honesty === 'honest' || honesty === 'upright') continue;
    const chance =
      honesty === 'sly'
        ? THEFT_CHANCE_DISHONEST
        : honesty === 'slippery'
          ? THEFT_CHANCE_SLIPPERY
          : THEFT_CHANCE_BALANCED;
    if (classUnitHash(thief.id, totalMonths) >= chance) continue;

    theftsAttempted += 1;
    const caught =
      classUnitHash(thief.id * 7 + 1, totalMonths * 3 + 5) < THEFT_CAUGHT_CHANCE;

    if (totalFoodOf(warehouse) >= THEFT_FOOD_UNITS) {
      const { warehouse: after, taken } = removeFoodUnits(
        warehouse,
        THEFT_FOOD_UNITS
      );
      if (caught) {
        // Everything is returned; the warehouse is made whole again.
        theftsCaught += 1;
        const fine = Math.min(thief.wealth, THEFT_FINE);
        if (fine > 0) {
          thief.wealth -= fine;
          treasuryGain += fine;
        }
        thief.opinionOfKing = Math.max(-100, thief.opinionOfKing - 5);
      } else {
        warehouse = after;
        void taken;
      }
    } else {
      // Gold theft from the richest other citizen (never from himself).
      let richest: Citizen | null = null;
      for (const c of mutableCitizens) {
        if (c.id === thief.id) continue;
        if (!richest || c.wealth > richest.wealth) richest = c;
      }
      if (!richest || richest.wealth < 10) continue;
      const amount = Math.min(5, Math.floor(richest.wealth / 4));
      if (amount <= 0) continue;
      if (caught) {
        theftsCaught += 1;
        const fine = Math.min(thief.wealth, THEFT_FINE);
        if (fine > 0) {
          thief.wealth -= fine;
          treasuryGain += fine;
        }
        thief.opinionOfKing = Math.max(-100, thief.opinionOfKing - 5);
      } else {
        richest.wealth -= amount;
        thief.wealth += amount;
      }
    }
  }
  citizens = mutableCitizens;

  // 4) Project closures — a private business that cannot staff itself
  // because its owner cannot afford his own posted wage, three months
  // running, closes. The land stays the owner's; the project does not.
  const adsByCube = new Map<number, PrivateAd[]>();
  for (const ad of privateAds) {
    const arr = adsByCube.get(ad.cubeId);
    if (arr) arr.push(ad);
    else adsByCube.set(ad.cubeId, [ad]);
  }
  const closedCubeIds = new Set<number>();
  const nextCubes = cubes.map((cube) => {
    if (cube.owner !== 'player') return cube;
    if (typeof cube.privateOwnerId !== 'number') return cube;
    if (!cube.themeId || cube.themeId === 'house') return cube;
    const ads = adsByCube.get(cube.id) ?? [];
    if (ads.length === 0) return cube;
    const owner = byId.get(cube.privateOwnerId);
    if (!owner) return cube;
    const staffed = ads.some((a) => a.filledBy !== null);
    if (staffed) {
      return cube.privateIdleMonths ? { ...cube, privateIdleMonths: 0 } : cube;
    }
    const minWage = Math.min(...ads.map((a) => Math.max(0, Math.floor(a.wage))));
    const ownerNow = mutableById.get(cube.privateOwnerId);
    const ownerWealth = ownerNow ? ownerNow.wealth : owner.wealth;
    if (ownerWealth >= minWage) {
      return cube.privateIdleMonths ? { ...cube, privateIdleMonths: 0 } : cube;
    }
    const idle = (cube.privateIdleMonths ?? 0) + 1;
    if (idle < CLOSURE_IDLE_MONTHS) {
      return { ...cube, privateIdleMonths: idle };
    }
    closedCubeIds.add(cube.id);
    projectsClosed += 1;
    newFaxes.push({
      id: `closure-${totalMonths}-${cube.id}`,
      month: totalMonths,
      office: 'labor',
      textAr: `أُغلق مشروع ${owner.name} — عجز عن دفع أجور عماله ${CLOSURE_IDLE_MONTHS} أشهر متتالية`,
      status: 'unread',
    });
    return {
      ...cube,
      themeId: null,
      secondThemeId: null,
      progress: 0,
      secondProgress: 0,
      shortage: null,
      secondShortage: null,
      privateIntendedTheme: null,
      privateIdleMonths: 0,
      degraded: false,
    };
  });
  if (closedCubeIds.size > 0) {
    cubes = nextCubes;
    privateAds = privateAds.filter((a) => !closedCubeIds.has(a.cubeId));
    citizens = citizens.map((c) => {
      const cube = nextCubes.find(
        (x) => closedCubeIds.has(x.id) && x.privateOwnerId === c.id
      );
      if (!cube) return c;
      return addCitizenMemory(c, {
        month: totalMonths,
        kind: 'job_lost',
        cubeId: cube.id,
        amount: null,
      });
    });
  } else {
    cubes = nextCubes;
  }

  return {
    citizens,
    cubes,
    warehouse,
    privateAds,
    newFaxes,
    treasuryGain,
    theftsAttempted,
    theftsCaught,
    generosityGiven,
    projectsClosed,
  };
}
