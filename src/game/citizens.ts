import {
  HOUSE_CAPACITY,
  MAX_CITIZEN_WEALTH,
  MAX_VISA_CARRIED_WEALTH,
  THEMES,
} from './constants';

// Chain Step 3, chain-plan element 2 (B20): the king's ready-made
// land-request rejection reasons. A rejection is recorded with one of
// these — never reason-less — and the denial cooldown that follows
// applies only to later requests for the SAME theme.
export const LAND_REJECTION_REASONS = [
  { id: 'not_needed', labelAr: 'لا حاجة لهذا النشاط الآن' },
  { id: 'not_ready', labelAr: 'صاحب الطلب غير جاهز بعد' },
  { id: 'land_reserved', labelAr: 'الأرض محجوزة لخطة أخرى' },
  { id: 'cost_too_high', labelAr: 'الكلفة أعلى من قدرته' },
] as const;

export type LandRejectionReasonId =
  (typeof LAND_REJECTION_REASONS)[number]['id'];

export function isValidLandRejectionReason(
  value: unknown
): value is LandRejectionReasonId {
  return (
    typeof value === 'string' &&
    LAND_REJECTION_REASONS.some((r) => r.id === value)
  );
}

// Tier 3 (E4): input bound for the hydrate citizens sanitizer — see
// the boundedRawCitizens note in sanitizeCitizensOnHydrate.
const MAX_HYDRATE_CITIZEN_RECORDS = 5000;
import { capPopulationForHydrate, cleanAmount } from './cleanAmounts';
import {
  applyDerivedClasses,
  sanitizeClassFieldsOnHydrate,
} from './classes';
import { sanitizeIllnessOnHydrate } from './health';
import {
  familyNameOf,
  fullName,
  givenNameOf,
  hasFamilyName,
  pickCitizenName,
  pickFamilyName,
} from './names';
import { sanitizeNeedHistory7OnHydrate } from './needs';
import { sanitizeWardrobeOnHydrate } from './wardrobe';
import {
  addCitizenMemory,
  generateTraits,
  inheritTraits,
  inheritTraitsWithCulture,
  sanitizeAffinitiesOnHydrate,
  sanitizeMemoriesOnHydrate,
  sanitizeOpinionOnHydrate,
  sanitizeTraitsOnHydrate,
} from './personality';
import { sanitizeConversationLogOnHydrate } from './conversations';
import { sanitizePriorsOnHydrate } from './priors';
import { sanitizeSkillsOnHydrate } from './skills';
import type { KingdomCulturePressure } from './personality';
import type {
  Citizen,
  CitizenAttrKey,
  CitizenAttrs,
  Cube,
  PoliceRecord,
  PoliceRecordKind,
  SlotIndex,
  ThemeId,
} from './types';

export const CITIZEN_ATTR_KEYS: readonly CitizenAttrKey[] = [
  'physical',
  'professional',
  'social',
  'health',
  'intelligence',
] as const;

let policeRecordSeq = 1;

/**
 * Mega-audit Tier 6 (F4): deterministic reseed for the offline path.
 * Sets the counter to EXACTLY the highest suffix among the records
 * being restored (1 when none parse), so a replayed restore mints the
 * same ids as the first run. Uniqueness is preserved: new ids start
 * above every id in the restored list itself.
 */
export function reseedPoliceRecordSeq(
  records: readonly PoliceRecord[] | undefined
): void {
  let max = 1;
  if (Array.isArray(records)) {
    for (const rec of records) {
      if (rec && typeof rec.id === 'string') {
        const match = /^pol-\d+-(\d+)/.exec(rec.id);
        if (match) {
          const seq = Number(match[1]);
          if (Number.isFinite(seq) && seq > max) max = seq;
        }
      }
    }
  }
  policeRecordSeq = max;
}

export function createPoliceRecord(
  month: number,
  kind: PoliceRecordKind,
  textAr: string,
  citizenIds: number[]
): PoliceRecord {
  policeRecordSeq += 1;
  return {
    id: `pol-${month}-${policeRecordSeq}`,
    month,
    kind,
    textAr,
    citizenIds: [...citizenIds],
  };
}

export function sanitizePoliceRecordsOnHydrate(
  raw: PoliceRecord[] | undefined
): PoliceRecord[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];

  // Advance sequence counter past any existing pol-<month>-<seq> suffix so future IDs never collide
  for (const rec of raw) {
    if (rec && typeof rec.id === 'string') {
      const match = /^pol-\d+-(\d+)/.exec(rec.id);
      if (match) {
        const seq = Number(match[1]);
        if (Number.isFinite(seq) && seq > policeRecordSeq) {
          policeRecordSeq = seq;
        }
      }
    }
  }

  const seenIds = new Set<string>();
  const clean: PoliceRecord[] = [];
  for (const rec of raw) {
    if (!rec || typeof rec !== 'object') continue;
    const month =
      typeof rec.month === 'number' && Number.isFinite(rec.month)
        ? Math.max(0, Math.trunc(rec.month))
        : 0;
    let id =
      typeof rec.id === 'string' && rec.id.length > 0
        ? rec.id
        : `pol-${month}-${++policeRecordSeq}`;
    if (seenIds.has(id)) {
      policeRecordSeq += 1;
      id = `pol-${month}-${policeRecordSeq}`;
    }
    seenIds.add(id);
    clean.push({
      ...rec,
      id,
      month,
      citizenIds: Array.isArray(rec.citizenIds) ? [...rec.citizenIds] : [],
    });
  }
  return clean;
}

export function ageYears(
  citizen: Pick<Citizen, 'birthMonth'>,
  stateOrMonth: { totalMonths: number } | number
): number {
  const totalMonths =
    typeof stateOrMonth === 'number' ? stateOrMonth : stateOrMonth.totalMonths;
  return Math.trunc(totalMonths) - Math.trunc(citizen.birthMonth);
}

export function rollBellStat(rng: () => number = Math.random): number {
  const raw = Math.round((100 * (rng() + rng() + rng())) / 3);
  return Math.max(0, Math.min(100, raw));
}

export function generateBellAttrs(rng: () => number = Math.random): CitizenAttrs {
  return {
    physical: rollBellStat(rng),
    professional: rollBellStat(rng),
    social: rollBellStat(rng),
    health: rollBellStat(rng),
    intelligence: rollBellStat(rng),
  };
}

// Element 6.2: Inheritance with 10% regression toward 50 and uniform [-10, +10] noise
export function inheritAttrs(
  father: CitizenAttrs,
  mother: CitizenAttrs,
  rng: () => number = Math.random
): CitizenAttrs {
  const result = {} as CitizenAttrs;
  for (const key of CITIZEN_ATTR_KEYS) {
    const noise = rng() * 20 - 10;
    const val = Math.round(((father[key] + mother[key]) / 2) * 0.9 + 50 * 0.1 + noise);
    result[key] = Math.max(1, Math.min(100, val));
  }
  return result;
}

export function getTopAttribute(attrs: CitizenAttrs): CitizenAttrKey {
  let bestKey: CitizenAttrKey = 'physical';
  let bestVal = -1;
  for (const key of CITIZEN_ATTR_KEYS) {
    if (attrs[key] > bestVal) {
      bestVal = attrs[key];
      bestKey = key;
    }
  }
  return bestKey;
}

export function getOwnedHouseUnits(cubes: Cube[]): Array<{ cubeId: number; slot: SlotIndex }> {
  const units: Array<{ cubeId: number; slot: SlotIndex }> = [];
  for (const c of cubes) {
    if (c.owner !== 'player') continue;
    if (c.themeId === 'house') units.push({ cubeId: c.id, slot: 0 });
    if (c.secondThemeId === 'house') units.push({ cubeId: c.id, slot: 1 });
  }
  return units;
}

export function getNextHouseholdId(citizens: Citizen[]): number {
  let maxId = 0;
  for (const c of citizens) {
    if (c.householdId > maxId) maxId = c.householdId;
  }
  return maxId + 1;
}

export function sumCitizenWealth(citizens: Citizen[]): number {
  let total = 0;
  for (const c of citizens) {
    total += c.wealth;
  }
  return total;
}

function distributeWealth(citizens: Citizen[], totalWealth: number): void {
  const amount = Math.max(0, Math.floor(totalWealth));
  if (amount <= 0 || citizens.length === 0) return;
  const adults = citizens.filter((c) => c.cvFiled);
  const targets = adults.length > 0 ? adults : citizens;
  const baseShare = Math.floor(amount / targets.length);
  let rem = amount - baseShare * targets.length;
  for (const c of targets) {
    const extra = rem > 0 ? 1 : 0;
    if (rem > 0) rem -= 1;
    c.wealth += baseShare + extra;
  }
}

// Element 1.4: Generate initial citizens for a fresh game or legacy save migration
export function generateInitialCitizens(
  cubes: Cube[],
  population: number,
  totalMonths: number,
  initialCitizenWealth = 0,
  rng: () => number = Math.random
): { citizens: Citizen[]; nextCitizenId: number } {
  const target = Math.max(0, Math.floor(population));
  if (target === 0) {
    return { citizens: [], nextCitizenId: 1 };
  }

  const houseUnits = getOwnedHouseUnits(cubes);
  const home1 = houseUnits[0]?.cubeId ?? null;
  const home2 = houseUnits[1]?.cubeId ?? home1;

  interface SeedSpec {
    gender: 'm' | 'f';
    age: number;
    householdIdx: number;
    spouseSeedIdx?: number;
    parentSeedIdxs?: [number, number];
    wantsOwnHouse?: boolean;
  }

  // First 10 citizens form 2 realistic households with couples, kids 10-13, teen, worker adults & elder
  const baseSpecs: SeedSpec[] = [
    // Household 1 (home1)
    { gender: 'm', age: 32, householdIdx: 1, spouseSeedIdx: 1 }, // 0: Father 1
    { gender: 'f', age: 29, householdIdx: 1, spouseSeedIdx: 0 }, // 1: Mother 1
    { gender: 'm', age: 13, householdIdx: 1, parentSeedIdxs: [0, 1] }, // 2: Child 13 (turns 14 on month 1)
    { gender: 'f', age: 11, householdIdx: 1, parentSeedIdxs: [0, 1] }, // 3: Child 11 (turns 14 on month 3)
    { gender: 'm', age: 64, householdIdx: 1 }, // 4: Elder
    // Household 2 (home2)
    { gender: 'm', age: 36, householdIdx: 2, spouseSeedIdx: 6 }, // 5: Father 2
    { gender: 'f', age: 33, householdIdx: 2, spouseSeedIdx: 5 }, // 6: Mother 2
    { gender: 'm', age: 16, householdIdx: 2, parentSeedIdxs: [5, 6] }, // 7: Teen 16
    { gender: 'f', age: 12, householdIdx: 2, parentSeedIdxs: [5, 6] }, // 8: Child 12 (turns 14 on month 2)
    { gender: 'f', age: 24, householdIdx: 2 }, // 9: Single worker-age adult in household 2
  ];

  const citizens: Citizen[] = [];
  let nextId = 1;

  // Mega-audit Tier 2 (S1): each founding household carries ONE family
  // name, shared by its members from birth (children inherit it through
  // the household, exactly like later births inherit the father's).
  const foundingFamilyByHousehold: Record<number, string> = {
    1: pickFamilyName(11),
    2: pickFamilyName(47),
  };

  const baseCount = Math.min(target, baseSpecs.length);
  for (let i = 0; i < baseCount; i++) {
    const spec = baseSpecs[i];
    const id = nextId++;
    const homeCubeId = spec.householdIdx === 1 ? home1 : home2;
    const isAdultCv = spec.age >= 14;
    const birthMonth = totalMonths - spec.age;
    citizens.push({
      id,
      name: fullName(
        pickCitizenName(spec.gender, id * 7 + i * 3),
        foundingFamilyByHousehold[spec.householdIdx] ?? ''
      ),
      gender: spec.gender,
      birthMonth,
      householdId: spec.householdIdx,
      homeCubeId,
      spouseId: null,
      parentIds: null,
      jobCubeId: null,
      jobSlot: null,
      jobThemeId: null,
      wealth: 0,
      attrs: generateBellAttrs(rng),
      traits: generateTraits(id, birthMonth),
      memories: [],
      opinionOfKing: 0,
      needHistory7: [],
      preferredVenueCubeId: null,
      cvFiled: isAdultCv,
      cvFiledMonth: isAdultCv ? totalMonths : null,
      housingRequestMonth: null,
      marriedMonth: null,
    });
  }

  // Wire spouse & parent links cleanly for included seed citizens (and inherit traits for founding children)
  for (let i = 0; i < baseCount; i++) {
    const spec = baseSpecs[i];
    if (spec.spouseSeedIdx !== undefined && spec.spouseSeedIdx < baseCount) {
      citizens[i].spouseId = citizens[spec.spouseSeedIdx].id;
      citizens[i].marriedMonth = totalMonths - 6;
    }
    if (
      spec.parentSeedIdxs &&
      spec.parentSeedIdxs[0] < baseCount &&
      spec.parentSeedIdxs[1] < baseCount
    ) {
      const father = citizens[spec.parentSeedIdxs[0]];
      const mother = citizens[spec.parentSeedIdxs[1]];
      citizens[i].parentIds = [father.id, mother.id];
      citizens[i].traits = inheritTraits(
        citizens[i].id,
        citizens[i].birthMonth,
        mother,
        father
      );
    }
  }

  // If migrating an older save with population > 10, fill remaining households cleanly
  let nextHouseholdId = 3;
  let houseCursor = 2;
  while (citizens.length < target) {
    const rem = target - citizens.length;
    const homeCubeId =
      houseCursor < houseUnits.length ? houseUnits[houseCursor++].cubeId : null;
    const hhId = nextHouseholdId++;

    if (rem >= 3) {
      const fatherId = nextId++;
      const motherId = nextId++;
      const childId = nextId++;
      const householdFamily = pickFamilyName(hhId * 131 + 17);
      const fatherAttrs = generateBellAttrs(rng);
      const motherAttrs = generateBellAttrs(rng);
      const fAge = 24 + Math.floor(rng() * 14);
      const mAge = 22 + Math.floor(rng() * 12);
      const cAge = 4 + Math.floor(rng() * 9);
      const fBirth = totalMonths - fAge;
      const mBirth = totalMonths - mAge;
      const cBirth = totalMonths - cAge;
      const fTraits = generateTraits(fatherId, fBirth);
      const mTraits = generateTraits(motherId, mBirth);
      citizens.push(
        {
          id: fatherId,
          name: fullName(pickCitizenName('m', fatherId * 5), householdFamily),
          gender: 'm',
          birthMonth: fBirth,
          householdId: hhId,
          homeCubeId,
          spouseId: motherId,
          parentIds: null,
          jobCubeId: null,
          jobSlot: null,
          jobThemeId: null,
          wealth: 0,
          attrs: fatherAttrs,
          traits: fTraits,
          memories: [],
          opinionOfKing: 0,
          needHistory7: [],
          preferredVenueCubeId: null,
          cvFiled: true,
          cvFiledMonth: totalMonths,
          housingRequestMonth: homeCubeId === null ? totalMonths : null,
          marriedMonth: totalMonths - 3,
        },
        {
          id: motherId,
          name: fullName(pickCitizenName('f', motherId * 5), householdFamily),
          gender: 'f',
          birthMonth: mBirth,
          householdId: hhId,
          homeCubeId,
          spouseId: fatherId,
          parentIds: null,
          jobCubeId: null,
          jobSlot: null,
          jobThemeId: null,
          wealth: 0,
          attrs: motherAttrs,
          traits: mTraits,
          memories: [],
          opinionOfKing: 0,
          needHistory7: [],
          preferredVenueCubeId: null,
          cvFiled: true,
          cvFiledMonth: totalMonths,
          housingRequestMonth: null,
          marriedMonth: totalMonths - 3,
        },
        {
          id: childId,
          name: fullName(
            pickCitizenName(childId % 2 === 0 ? 'f' : 'm', childId * 7),
            householdFamily
          ),
          gender: childId % 2 === 0 ? 'f' : 'm',
          birthMonth: cBirth,
          householdId: hhId,
          homeCubeId,
          spouseId: null,
          parentIds: [fatherId, motherId],
          jobCubeId: null,
          jobSlot: null,
          jobThemeId: null,
          wealth: 0,
          attrs: inheritAttrs(fatherAttrs, motherAttrs, rng),
          traits: inheritTraits(childId, cBirth, mTraits, fTraits),
          memories: [],
          opinionOfKing: 0,
          needHistory7: [],
          preferredVenueCubeId: null,
          cvFiled: cAge >= 14,
          cvFiledMonth: cAge >= 14 ? totalMonths : null,
          housingRequestMonth: null,
          marriedMonth: null,
        }
      );
    } else {
      const id = nextId++;
      const gender: 'm' | 'f' = id % 2 === 0 ? 'f' : 'm';
      const age = 19 + Math.floor(rng() * 20);
      const birthMonth = totalMonths - age;
      citizens.push({
        id,
        name: fullName(
          pickCitizenName(gender, id * 11),
          pickFamilyName(id * 29 + hhId * 3)
        ),
        gender,
        birthMonth,
        householdId: hhId,
        homeCubeId,
        spouseId: null,
        parentIds: null,
        jobCubeId: null,
        jobSlot: null,
        jobThemeId: null,
        wealth: 0,
        attrs: generateBellAttrs(rng),
        traits: generateTraits(id, birthMonth),
        memories: [],
        opinionOfKing: 0,
        needHistory7: [],
        preferredVenueCubeId: null,
        cvFiled: true,
        cvFiledMonth: totalMonths,
        housingRequestMonth: homeCubeId === null ? totalMonths : null,
        marriedMonth: null,
      });
    }
  }

  distributeWealth(citizens, initialCitizenWealth);

  return { citizens, nextCitizenId: nextId };
}

export interface ReconcileVisaArrival {
  name: string;
  gender: 'm' | 'f';
  ageMonths: number;
  attributes: CitizenAttrs;
  wealth: number;
  lastVisaMonth: number;
}

export interface ReconcileInput {
  citizens: Citizen[];
  nextCitizenId: number;
  population: number;
  totalMonths: number;
  citizenWealth: number;
  policeRecords: PoliceRecord[];
  rng?: () => number;
  forcedEmigrateIds?: ReadonlySet<number>;
  visaArrivals?: ReadonlyArray<ReconcileVisaArrival>;
  // Mega-audit Tier 2-C: the kingdom's culture pressure at this
  // reconcile, computed by the caller from real state (institutions +
  // lived sentiment). Applied ONLY to children born in this kingdom to
  // resident parents — arriving families keep the traits they were
  // formed with abroad. Omitted = plain parental inheritance.
  culturePressure?: KingdomCulturePressure | null;
  // Board repair V1: the absolute game day of this reconcile, when
  // the caller knows it. Citizens who ENTER through this call
  // (immigration growth + visa arrivals — never births) are stamped
  // with it as Citizen.arrivedDay, which drives the pro-rated first
  // wage advance. Omitted = arrivals stay unstamped (lifelong
  // treatment), the safe default for legacy callers.
  currentDay?: number;
}

export interface ReconcileResult {
  citizens: Citizen[];
  nextCitizenId: number;
  citizenWealth: number;
  policeRecords: PoliceRecord[];
  birthsCount: number;
  cvsFiledCount: number;
  localEmigratedWealth: number;
  // V5 Prompt 10 (E3): named population causes produced by THIS call, so
  // every population delta can be explained — arrivals added here
  // (singles, couples, couples with a child, visa arrivals) and citizens
  // removed here (emigration priorities + forced visa departures).
  arrivalsCount: number;
  emigratedCount: number;
}

interface BirthCoupleCandidate {
  father: Citizen;
  mother: Citizen;
  marriedMonth: number;
  keyId: number;
  // Set once the couple's dynamic limits (children / house capacity)
  // are exhausted. Counts only ever grow inside one reconcile, so an
  // exhausted couple can never become eligible again in the same call.
  exhausted: boolean;
}

interface BirthCoupleIndex {
  candidates: BirthCoupleCandidate[];
  childrenByHousehold: Map<number, number>;
  membersByHousehold: Map<number, number>;
}

// Mega-audit Tier 3 (E4): the eligibility scan used to be rebuilt from
// scratch on EVERY addition of the reconcile growth loop — two full
// Maps over the whole citizen list per birth — making reconcile
// quadratic (a forged population of 10,000 cost 8 s of frozen load).
// The index is built ONCE per reconcile; births update the two
// household counters incrementally, so picking stays O(candidates)
// worst-case with permanent-exhaustion flags, and the chosen couple is
// exactly the one the old rescan picked (same static sort, same
// dynamic limits re-checked against the same counters).
function buildBirthCoupleIndex(
  citizens: Citizen[],
  totalMonths: number
): BirthCoupleIndex {
  const byId = new Map<number, Citizen>();
  for (const c of citizens) byId.set(c.id, c);

  // Count children per household
  const childrenByHousehold = new Map<number, number>();
  // V5 Prompt 10 (E1/E4): total members per household — fertility is also
  // conditioned on the real house capacity (see below).
  const membersByHousehold = new Map<number, number>();
  for (const c of citizens) {
    membersByHousehold.set(
      c.householdId,
      (membersByHousehold.get(c.householdId) ?? 0) + 1
    );
    if (c.parentIds !== null || ageYears(c, totalMonths) < 18) {
      childrenByHousehold.set(
        c.householdId,
        (childrenByHousehold.get(c.householdId) ?? 0) + 1
      );
    }
  }

  const candidates: BirthCoupleCandidate[] = [];

  const seenPairs = new Set<string>();
  for (const c of citizens) {
    if (c.spouseId === null || c.homeCubeId === null) continue;
    const spouse = byId.get(c.spouseId);
    if (!spouse || spouse.spouseId !== c.id || spouse.homeCubeId === null) continue;

    const a = Math.min(c.id, spouse.id);
    const b = Math.max(c.id, spouse.id);
    const pairKey = `${a}:${b}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const wife = c.gender === 'f' ? c : spouse.gender === 'f' ? spouse : null;
    const husband = c.gender === 'm' ? c : spouse.gender === 'm' ? spouse : null;
    if (!wife || !husband) continue;

    const wifeAge = ageYears(wife, totalMonths);
    if (wifeAge < 18 || wifeAge > 40) continue;

    // V5 Prompt 12 (E8 sweep fix): the father's age was never gated —
    // only the mother's — so an elderly widower who remarried young
    // could father a child 60+ years his junior, breaking the game's
    // own documented parent-gap bound (14–45, family harness). Gate
    // the father symmetrically at the invariant's upper bound.
    if (ageYears(husband, totalMonths) > 45) continue;

    const mMonth = Math.min(
      wife.marriedMonth ?? totalMonths - 1,
      husband.marriedMonth ?? totalMonths - 1
    );
    if (totalMonths - mMonth < 1) continue;

    candidates.push({
      father: husband,
      mother: wife,
      marriedMonth: mMonth,
      keyId: a,
      exhausted: false,
    });
  }

  // Element 6.1: longest-married first, deterministic tie-break by lower id
  candidates.sort((x, y) => {
    if (x.marriedMonth !== y.marriedMonth) return x.marriedMonth - y.marriedMonth;
    return x.keyId - y.keyId;
  });

  return { candidates, childrenByHousehold, membersByHousehold };
}

function pickFromBirthCoupleIndex(
  index: BirthCoupleIndex
): { father: Citizen; mother: Citizen } | null {
  for (const cand of index.candidates) {
    if (cand.exhausted) continue;
    const hhId = cand.mother.householdId;
    const hhChildren = index.childrenByHousehold.get(hhId) ?? 0;
    if (hhChildren >= 4) {
      cand.exhausted = true;
      continue;
    }
    // V5 Prompt 10 (E1/E4, conditional fertility): a birth must fit the
    // house the family actually lives in. HOUSE_CAPACITY is the plan's
    // per-house capacity; one member over it is the plan's rare exception
    // (a newborn in an already-full house) — beyond that, no more births
    // until the household shrinks or moves. Founding households (5
    // members) can therefore still have exactly one more child.
    const hhMembers = index.membersByHousehold.get(hhId) ?? 0;
    if (hhMembers > HOUSE_CAPACITY) {
      cand.exhausted = true;
      continue;
    }
    return { father: cand.father, mother: cand.mother };
  }
  return null;
}

function noteBirthInIndex(index: BirthCoupleIndex, householdId: number): void {
  index.childrenByHousehold.set(
    householdId,
    (index.childrenByHousehold.get(householdId) ?? 0) + 1
  );
  index.membersByHousehold.set(
    householdId,
    (index.membersByHousehold.get(householdId) ?? 0) + 1
  );
}


// Element 1.5: The ONLY function allowed to add or remove citizens.
// Restores citizens.length === population after day rollovers, month boundaries, and hydrate.
export function reconcileCitizens(input: ReconcileInput): ReconcileResult {
  const rng = input.rng ?? Math.random;
  // Mega-audit Tier 3 (E4): a forged population of Infinity used to
  // send the growth loop below into an unbounded run (floor(Infinity)
  // is Infinity). A non-finite target now means "exactly the citizens
  // listed" — reconcile can still shrink, never invent from a lie.
  // (Hydrate additionally caps population by housing before this call.)
  const target = Number.isFinite(input.population)
    ? Math.max(0, Math.floor(input.population))
    : input.citizens.length;
  const totalMonths = Number.isFinite(input.totalMonths)
    ? Math.max(0, Math.trunc(input.totalMonths))
    : 0;
  const list: Citizen[] = input.citizens.map((c) => ({
    ...c,
    attrs: { ...c.attrs },
    traits: c.traits ? { ...c.traits } : generateTraits(c.id, c.birthMonth),
    memories: Array.isArray(c.memories) ? [...c.memories] : [],
    opinionOfKing: sanitizeOpinionOnHydrate(c.opinionOfKing),
    needHistory7: Array.isArray(c.needHistory7) ? [...c.needHistory7] : [],
    // V5 Prompt 8: wardrobe survives reconcile/hydrate, clamped field by field.
    wardrobe: sanitizeWardrobeOnHydrate(c.wardrobe),
    preferredVenueCubeId:
      typeof c.preferredVenueCubeId === 'number' &&
      Number.isFinite(c.preferredVenueCubeId) &&
      c.preferredVenueCubeId >= 0
        ? Math.trunc(c.preferredVenueCubeId)
        : null,
    parentIds: c.parentIds ? ([c.parentIds[0], c.parentIds[1]] as [number, number]) : null,
  }));
  let nextId = Math.max(
    input.nextCitizenId,
    list.reduce((m, c) => Math.max(m, c.id), 0) + 1
  );
  let nextHouseholdId = getNextHouseholdId(list);
  let nextCitizenWealth = cleanAmount(input.citizenWealth);
  const policeRecords: PoliceRecord[] = [...input.policeRecords];
  let birthsCount = 0;
  let cvsFiledCount = 0;
  let localEmigratedWealth = 0;
  // V5 Prompt 10 (E3): named-cause counters for this call.
  let arrivalsCount = 0;
  // Board repair V1: ids of citizens who ENTER through this call
  // (visa + immigration growth, never births) — stamped with
  // input.currentDay as arrivedDay at the end of the call.
  const newArrivalIds = new Set<number>();
  let emigratedCount = 0;

  const removeCitizensById = (idsToRemove: Set<number>, isExternalVisa = false): number => {
    const leaving = list.filter((c) => idsToRemove.has(c.id));
    for (const remCitizen of leaving) {
      const remWealth = Math.max(0, Math.floor(remCitizen.wealth));
      nextCitizenWealth = Math.max(0, nextCitizenWealth - remWealth);
      if (!isExternalVisa && remWealth > 0) {
        localEmigratedWealth += remWealth;
      }
      if (remCitizen.spouseId !== null && !idsToRemove.has(remCitizen.spouseId)) {
        const spouse = list.find((s) => s.id === remCitizen.spouseId);
        if (spouse) {
          spouse.spouseId = null;
          spouse.marriedMonth = null;
          policeRecords.push(
            createPoliceRecord(
              totalMonths,
              'dissolution',
              `انفصال أسري بعد مغادرة ${remCitizen.name} — تبقى ${spouse.name} في المملكة`,
              [remCitizen.id, spouse.id]
            )
          );
        }
      }
    }
    for (let i = list.length - 1; i >= 0; i--) {
      if (idsToRemove.has(list[i].id)) {
        list.splice(i, 1);
      }
    }
    return leaving.length;
  };

  // Optional online visa departures (untouched in local mode)
  if (input.forcedEmigrateIds && input.forcedEmigrateIds.size > 0) {
    emigratedCount += removeCitizensById(new Set(input.forcedEmigrateIds), true);
  }

  // Optional online visa arrivals (untouched in local mode)
  if (input.visaArrivals && input.visaArrivals.length > 0) {
    const clampVisaAttr = (v: number): number =>
      Math.max(1, Math.min(100, Number.isFinite(v) ? Math.round(v) : 50));
    for (const arrival of input.visaArrivals) {
      if (list.length >= target) break;
      const id = nextId++;
      const hhId = nextHouseholdId++;
      const safeAge = Math.max(
        14,
        Math.min(85, Number.isFinite(arrival.ageMonths) ? Math.trunc(arrival.ageMonths) : 24)
      );
      const arrivalBirthMonth = totalMonths - safeAge;
      list.push({
        id,
        name: arrival.name,
        gender: arrival.gender === 'f' ? 'f' : 'm',
        birthMonth: arrivalBirthMonth,
        householdId: hhId,
        homeCubeId: null,
        spouseId: null,
        parentIds: null,
        jobCubeId: null,
        jobSlot: null,
        jobThemeId: null,
        // Mega-audit Tier 3 (E1): an arrival's carried wealth is capped
        // at the travel plausibility bound — the visa sanitizer caps
        // the snapshot too, but reconcile is the last gate before the
        // gold joins this kingdom's citizenWealth total.
        wealth: Math.min(
          MAX_VISA_CARRIED_WEALTH,
          cleanAmount(arrival.wealth)
        ),
        attrs: {
          physical: clampVisaAttr(arrival.attributes.physical),
          professional: clampVisaAttr(arrival.attributes.professional),
          social: clampVisaAttr(arrival.attributes.social),
          health: clampVisaAttr(arrival.attributes.health),
          intelligence: clampVisaAttr(arrival.attributes.intelligence),
        },
        traits: generateTraits(id, arrivalBirthMonth),
        memories: [],
        opinionOfKing: 0,
        needHistory7: [],
        preferredVenueCubeId: null,
        cvFiled: true,
        cvFiledMonth: totalMonths,
        housingRequestMonth: totalMonths,
        marriedMonth: null,
        lastVisaMonth: Math.min(totalMonths, Math.trunc(arrival.lastVisaMonth)),
      });
      newArrivalIds.add(id);
      cvsFiledCount += 1;
      arrivalsCount += 1;
    }
  }

  // GROWTH: prefer births when an eligible married housed couple exists; else arrivals
  // Tier 3 (E4): the couple index is built once for the whole loop
  // (births update it incrementally) — see buildBirthCoupleIndex.
  const birthIndex = buildBirthCoupleIndex(list, totalMonths);
  while (list.length < target) {
    const rem = target - list.length;
    const birthCouple = pickFromBirthCoupleIndex(birthIndex);

    if (birthCouple) {
      const id = nextId++;
      const gender: 'm' | 'f' = rng() < 0.5 ? 'm' : 'f';
      // S1: a newborn carries his father's family name.
      const name = fullName(
        pickCitizenName(gender, id * 13 + totalMonths * 3),
        familyNameOf(birthCouple.father.name)
      );
      const child: Citizen = {
        id,
        name,
        gender,
        birthMonth: totalMonths,
        householdId: birthCouple.mother.householdId,
        homeCubeId: birthCouple.mother.homeCubeId,
        spouseId: null,
        parentIds: [birthCouple.father.id, birthCouple.mother.id],
        jobCubeId: null,
        jobSlot: null,
        jobThemeId: null,
        wealth: 0,
        attrs: inheritAttrs(birthCouple.father.attrs, birthCouple.mother.attrs, rng),
        // Tier 2-C: a child born in this kingdom is also formed by it —
        // parental inheritance bent, one bounded step at most, by the
        // kingdom's culture pressure (see personality.ts).
        traits: inheritTraitsWithCulture(
          id,
          totalMonths,
          birthCouple.mother,
          birthCouple.father,
          input.culturePressure
        ),
        memories: [],
        opinionOfKing: 0,
        needHistory7: [],
        preferredVenueCubeId: null,
        cvFiled: false,
        cvFiledMonth: null,
        housingRequestMonth: null,
        marriedMonth: null,
      };
      // V5 Prompt 5 Element 2: Both parents record 'child_born' memory
      const birthMemory = {
        month: totalMonths,
        kind: 'child_born' as const,
        cubeId: birthCouple.mother.homeCubeId,
        amount: null,
      };
      const fatherIdx = list.findIndex((c) => c.id === birthCouple.father.id);
      if (fatherIdx >= 0) {
        list[fatherIdx] = addCitizenMemory(list[fatherIdx], birthMemory);
      }
      const motherIdx = list.findIndex((c) => c.id === birthCouple.mother.id);
      if (motherIdx >= 0) {
        list[motherIdx] = addCitizenMemory(list[motherIdx], birthMemory);
      }
      list.push(child);
      noteBirthInIndex(birthIndex, child.householdId);
      birthsCount += 1;
      policeRecords.push(
        createPoliceRecord(
          totalMonths,
          'birth',
          `ولادة ${child.name} لأسرة ${birthCouple.father.name} و${birthCouple.mother.name}`,
          [child.id, birthCouple.father.id, birthCouple.mother.id]
        )
      );
      continue;
    }

    // Arrivals: 60% single adult (18-40), 30% couple, 10% couple + child (1-6)
    const roll = rng();
    const hhId = nextHouseholdId++;

    if (rem >= 3 && roll >= 0.9) {
      // Couple + 1 child (1-6)
      const fId = nextId++;
      const mId = nextId++;
      const cId = nextId++;
      const arrivalFamily = pickFamilyName(hhId * 131 + totalMonths);
      const fAge = 22 + Math.floor(rng() * 17);
      const mAge = 20 + Math.floor(rng() * 17);
      const cAge = 1 + Math.floor(rng() * 6);
      const fAttrs = generateBellAttrs(rng);
      const mAttrs = generateBellAttrs(rng);
      const cGender: 'm' | 'f' = rng() < 0.5 ? 'm' : 'f';

      const fBirth = totalMonths - fAge;
      const mBirth = totalMonths - mAge;
      const cBirth = totalMonths - cAge;
      const fTraits = generateTraits(fId, fBirth);
      const mTraits = generateTraits(mId, mBirth);

      list.push(
        {
          id: fId,
          name: fullName(pickCitizenName('m', fId * 7 + totalMonths), arrivalFamily),
          gender: 'm',
          birthMonth: fBirth,
          householdId: hhId,
          homeCubeId: null,
          spouseId: mId,
          parentIds: null,
          jobCubeId: null,
          jobSlot: null,
          jobThemeId: null,
          wealth: 0,
          attrs: fAttrs,
          traits: fTraits,
          memories: [],
          opinionOfKing: 0,
          needHistory7: [],
          preferredVenueCubeId: null,
          cvFiled: true,
          cvFiledMonth: totalMonths,
          housingRequestMonth: totalMonths,
          marriedMonth: totalMonths - 1,
        },
        {
          id: mId,
          name: fullName(pickCitizenName('f', mId * 7 + totalMonths), arrivalFamily),
          gender: 'f',
          birthMonth: mBirth,
          householdId: hhId,
          homeCubeId: null,
          spouseId: fId,
          parentIds: null,
          jobCubeId: null,
          jobSlot: null,
          jobThemeId: null,
          wealth: 0,
          attrs: mAttrs,
          traits: mTraits,
          memories: [],
          opinionOfKing: 0,
          needHistory7: [],
          preferredVenueCubeId: null,
          cvFiled: true,
          cvFiledMonth: totalMonths,
          housingRequestMonth: null,
          marriedMonth: totalMonths - 1,
        },
        {
          id: cId,
          name: fullName(pickCitizenName(cGender, cId * 7 + totalMonths), arrivalFamily),
          gender: cGender,
          birthMonth: cBirth,
          householdId: hhId,
          homeCubeId: null,
          spouseId: null,
          parentIds: [fId, mId],
          jobCubeId: null,
          jobSlot: null,
          jobThemeId: null,
          wealth: 0,
          attrs: inheritAttrs(fAttrs, mAttrs, rng),
          traits: inheritTraits(cId, cBirth, mTraits, fTraits),
          memories: [],
          opinionOfKing: 0,
          needHistory7: [],
          preferredVenueCubeId: null,
          cvFiled: false,
          cvFiledMonth: null,
          housingRequestMonth: null,
          marriedMonth: null,
        }
      );
      newArrivalIds.add(fId);
      newArrivalIds.add(mId);
      newArrivalIds.add(cId);
      cvsFiledCount += 2;
      arrivalsCount += 3;
    } else if (rem >= 2 && roll >= 0.6) {
      // Couple (18-40)
      const fId = nextId++;
      const mId = nextId++;
      const coupleFamily = pickFamilyName(hhId * 131 + totalMonths);
      const fAge = 18 + Math.floor(rng() * 23);
      const mAge = 18 + Math.floor(rng() * 23);
      const fBirth = totalMonths - fAge;
      const mBirth = totalMonths - mAge;
      list.push(
        {
          id: fId,
          name: fullName(pickCitizenName('m', fId * 11 + totalMonths), coupleFamily),
          gender: 'm',
          birthMonth: fBirth,
          householdId: hhId,
          homeCubeId: null,
          spouseId: mId,
          parentIds: null,
          jobCubeId: null,
          jobSlot: null,
          jobThemeId: null,
          wealth: 0,
          attrs: generateBellAttrs(rng),
          traits: generateTraits(fId, fBirth),
          memories: [],
          opinionOfKing: 0,
          needHistory7: [],
          preferredVenueCubeId: null,
          cvFiled: true,
          cvFiledMonth: totalMonths,
          housingRequestMonth: totalMonths,
          marriedMonth: totalMonths - 1,
        },
        {
          id: mId,
          name: fullName(pickCitizenName('f', mId * 11 + totalMonths), coupleFamily),
          gender: 'f',
          birthMonth: mBirth,
          householdId: hhId,
          homeCubeId: null,
          spouseId: fId,
          parentIds: null,
          jobCubeId: null,
          jobSlot: null,
          jobThemeId: null,
          wealth: 0,
          attrs: generateBellAttrs(rng),
          traits: generateTraits(mId, mBirth),
          memories: [],
          opinionOfKing: 0,
          needHistory7: [],
          preferredVenueCubeId: null,
          cvFiled: true,
          cvFiledMonth: totalMonths,
          housingRequestMonth: null,
          marriedMonth: totalMonths - 1,
        }
      );
      newArrivalIds.add(fId);
      newArrivalIds.add(mId);
      cvsFiledCount += 2;
      arrivalsCount += 2;
    } else {
      // Single adult (18-40)
      const id = nextId++;
      const gender: 'm' | 'f' = rng() < 0.5 ? 'm' : 'f';
      const age = 18 + Math.floor(rng() * 23);
      const birthMonth = totalMonths - age;
      list.push({
        id,
        name: fullName(
          pickCitizenName(gender, id * 17 + totalMonths),
          pickFamilyName(hhId * 131 + id * 7 + totalMonths)
        ),
        gender,
        birthMonth,
        householdId: hhId,
        homeCubeId: null,
        spouseId: null,
        parentIds: null,
        jobCubeId: null,
        jobSlot: null,
        jobThemeId: null,
        wealth: 0,
        attrs: generateBellAttrs(rng),
        traits: generateTraits(id, birthMonth),
        memories: [],
        opinionOfKing: 0,
        needHistory7: [],
        preferredVenueCubeId: null,
        cvFiled: true,
        cvFiledMonth: totalMonths,
        housingRequestMonth: totalMonths,
        marriedMonth: null,
      });
      newArrivalIds.add(id);
      cvsFiledCount += 1;
      arrivalsCount += 1;
    }
  }

  // EMIGRATION: unemployed single adults first, then oldest singles; child < 14 never leaves alone
  while (list.length > target) {
    const rem = list.length - target;

    const hhMembers = new Map<number, Citizen[]>();
    for (const c of list) {
      const arr = hhMembers.get(c.householdId);
      if (arr) arr.push(c);
      else hhMembers.set(c.householdId, [c]);
    }

    const householdHasYoungChild = (hhId: number): boolean =>
      (hhMembers.get(hhId) ?? []).some((m) => ageYears(m, totalMonths) < 14);

    const householdAdultCount = (hhId: number): number =>
      (hhMembers.get(hhId) ?? []).filter((m) => ageYears(m, totalMonths) >= 14).length;

    // Priority 1: Unemployed single adults (14+) whose exit won't strand a child < 14 alone
    const unemployedSingles = list
      .filter(
        (c) =>
          ageYears(c, totalMonths) >= 14 &&
          c.spouseId === null &&
          c.jobCubeId === null &&
          (!householdHasYoungChild(c.householdId) ||
            householdAdultCount(c.householdId) > 1)
      )
      .sort((a, b) => {
        const ageDiff = ageYears(b, totalMonths) - ageYears(a, totalMonths);
        return ageDiff !== 0 ? ageDiff : b.id - a.id;
      });

    if (unemployedSingles.length > 0) {
      emigratedCount += removeCitizensById(new Set([unemployedSingles[0].id]));
      continue;
    }

    // Priority 2: Oldest single adults (14+) whose exit won't strand a child < 14 alone
    const otherSingles = list
      .filter(
        (c) =>
          ageYears(c, totalMonths) >= 14 &&
          c.spouseId === null &&
          (!householdHasYoungChild(c.householdId) ||
            householdAdultCount(c.householdId) > 1)
      )
      .sort((a, b) => {
        const ageDiff = ageYears(b, totalMonths) - ageYears(a, totalMonths);
        return ageDiff !== 0 ? ageDiff : b.id - a.id;
      });

    if (otherSingles.length > 0) {
      emigratedCount += removeCitizensById(new Set([otherSingles[0].id]));
      continue;
    }

    // Priority 3: Whole households that fit within remaining delta (child < 14 leaves WITH household)
    const eligibleHouseholds = Array.from(hhMembers.entries())
      .filter(([, members]) => members.length <= rem)
      .sort((a, b) => {
        // Prefer unemployed households, then smaller households, then lower householdId
        const aEmployed = a[1].filter((m) => m.jobCubeId !== null).length;
        const bEmployed = b[1].filter((m) => m.jobCubeId !== null).length;
        if (aEmployed !== bEmployed) return aEmployed - bEmployed;
        if (a[1].length !== b[1].length) return a[1].length - b[1].length;
        return a[0] - b[0];
      });

    if (eligibleHouseholds.length > 0) {
      const ids = new Set(eligibleHouseholds[0][1].map((m) => m.id));
      emigratedCount += removeCitizensById(ids);
      continue;
    }

    // Priority 4: A married adult from a household with >1 adult (other parent remains with any child < 14)
    const marriedAdultsSafe = list
      .filter(
        (c) =>
          ageYears(c, totalMonths) >= 14 &&
          c.spouseId !== null &&
          (!householdHasYoungChild(c.householdId) ||
            householdAdultCount(c.householdId) > 1)
      )
      .sort((a, b) => {
        const aEmp = a.jobCubeId !== null ? 1 : 0;
        const bEmp = b.jobCubeId !== null ? 1 : 0;
        if (aEmp !== bEmp) return aEmp - bEmp;
        const ageDiff = ageYears(b, totalMonths) - ageYears(a, totalMonths);
        return ageDiff !== 0 ? ageDiff : b.id - a.id;
      });

    if (marriedAdultsSafe.length > 0) {
      emigratedCount += removeCitizensById(new Set([marriedAdultsSafe[0].id]));
      continue;
    }

    // Priority 5 (extreme safety fallback so reconcile can never stall if target < smallest household):
    const fallback = [...list].sort((a, b) => {
      const ageDiff = ageYears(b, totalMonths) - ageYears(a, totalMonths);
      return ageDiff !== 0 ? ageDiff : b.id - a.id;
    })[0];
    emigratedCount += removeCitizensById(new Set([fallback.id]));
  }

  // Keep citizenWealth strictly equal to sum of citizens' wealth after reconciliation
  nextCitizenWealth = sumCitizenWealth(list);

  // Board repair V1: stamp this call's arrivals with the entry day
  // (births are never in the set — a child born here is a resident).
  if (typeof input.currentDay === 'number' && Number.isFinite(input.currentDay)) {
    const stampDay = Math.max(1, Math.floor(input.currentDay));
    for (let i = 0; i < list.length; i++) {
      if (newArrivalIds.has(list[i].id)) {
        list[i] = { ...list[i], arrivedDay: stampDay };
      }
    }
  }

  return {
    citizens: list,
    nextCitizenId: nextId,
    citizenWealth: nextCitizenWealth,
    policeRecords,
    birthsCount,
    cvsFiledCount,
    localEmigratedWealth,
    arrivalsCount,
    emigratedCount,
  };
}

// Hardening 1: Clamp & self-heal any loaded/tampered citizen array on hydrate
export function sanitizeCitizensOnHydrate(
  rawCitizens: Citizen[] | undefined,
  totalMonths: number,
  cubes: Cube[],
  targetPopulation: number,
  savedCitizenWealth: number,
  policeRecords: PoliceRecord[],
  // Mega-audit Tier 6 (F4): the offline restore threads its seeded
  // rng so even the regenerate-from-scratch fallback is reproducible;
  // live hydrate omits it and keeps the Math.random default.
  rng?: () => number
): {
  citizens: Citizen[];
  nextCitizenId: number;
  citizenWealth: number;
  policeRecords: PoliceRecord[];
} {
  const safeTotalMonths = Math.max(0, Math.trunc(totalMonths));
  // Mega-audit Tier 3 (E4/E6): the population target is finite-checked
  // AND capped by the game's real ceiling (housing + listed citizens) —
  // a forged population can no longer hang or flood reconcile — and the
  // declared citizen wealth is cleaned like every other gold account.
  const safeTargetPop = capPopulationForHydrate(
    targetPopulation,
    cubes,
    Array.isArray(rawCitizens) ? rawCitizens.length : 0
  );
  const safeSavedWealth = cleanAmount(savedCitizenWealth);
  const cleanPoliceRecords = sanitizePoliceRecordsOnHydrate(policeRecords);

  if (!Array.isArray(rawCitizens) || rawCitizens.length === 0) {
    const gen = generateInitialCitizens(
      cubes,
      safeTargetPop,
      safeTotalMonths,
      safeSavedWealth,
      rng
    );
    return {
      citizens: gen.citizens,
      nextCitizenId: gen.nextCitizenId,
      citizenWealth: sumCitizenWealth(gen.citizens),
      policeRecords: cleanPoliceRecords,
    };
  }

  // Mega-audit Tier 3 (E4): bound the cleaning input. The board's
  // housing ceiling is 144 cubes x 5 = 720 citizens, so a few thousand
  // records is already beyond any honest save; per-record cleaning of
  // 100k forged records cost seconds in the audit's DoS probe. Only
  // the first MAX_HYDRATE_CITIZEN_RECORDS records are cleaned — the
  // population cap has already decided how many can survive.
  const boundedRawCitizens =
    rawCitizens.length > MAX_HYDRATE_CITIZEN_RECORDS
      ? rawCitizens.slice(0, MAX_HYDRATE_CITIZEN_RECORDS)
      : rawCitizens;

  const ownedHouseCubeIds = new Set(getOwnedHouseUnits(cubes).map((u) => u.cubeId));
  const usedIds = new Set<number>();
  let maxId = 0;

  // First pass: find max valid integer id so regenerated duplicates never collide
  for (const raw of boundedRawCitizens) {
    if (
      raw &&
      typeof raw.id === 'number' &&
      Number.isFinite(raw.id) &&
      raw.id >= 1
    ) {
      maxId = Math.max(maxId, Math.floor(raw.id));
    }
  }

  const clampStat = (v: unknown): number => {
    const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 50;
    return Math.max(0, Math.min(100, n));
  };

  const occupiedJobCounts = new Map<string, number>();
  const sanitized: Citizen[] = [];

  for (let i = 0; i < boundedRawCitizens.length; i++) {
    const raw = boundedRawCitizens[i];
    if (!raw || typeof raw !== 'object') continue;

    // Mega-audit Tier 3 (E6): a record whose id was duplicated or
    // invalid keeps its body but NOT its wealth — the audit cloned one
    // citizen x50 and multiplied the kingdom's citizen wealth x50,
    // because every clone kept the original's full balance. The first
    // (honest-id) copy keeps its wealth; clones start at 0, and the
    // conservation pass after this loop caps the total at the declared
    // figure, so duplicated records can never multiply gold.
    const rawIdValid =
      typeof raw.id === 'number' && Number.isFinite(raw.id) && raw.id >= 1;
    const keepsWealth =
      rawIdValid && !usedIds.has(Math.floor(raw.id as number));
    let id = rawIdValid ? Math.floor(raw.id as number) : ++maxId;
    if (usedIds.has(id)) {
      id = ++maxId;
    }
    usedIds.add(id);
    if (id > maxId) maxId = id;

    const gender: 'm' | 'f' = raw.gender === 'f' ? 'f' : 'm';
    const rawBirth =
      typeof raw.birthMonth === 'number' && Number.isFinite(raw.birthMonth)
        ? Math.trunc(raw.birthMonth)
        : safeTotalMonths - 22;
    const birthMonth = Math.min(safeTotalMonths, rawBirth);
    const householdId =
      typeof raw.householdId === 'number' &&
      Number.isFinite(raw.householdId) &&
      raw.householdId >= 1
        ? Math.floor(raw.householdId)
        : i + 1;

    const homeCubeId =
      typeof raw.homeCubeId === 'number' && ownedHouseCubeIds.has(raw.homeCubeId)
        ? raw.homeCubeId
        : null;

    let jobCubeId: number | null = null;
    let jobSlot: SlotIndex | null = null;
    let jobThemeId: ThemeId | null = null;
    let employerId: number | null = null;
    if (
      typeof raw.jobCubeId === 'number' &&
      typeof raw.jobThemeId === 'string' &&
      raw.jobThemeId in THEMES
    ) {
      const cube = cubes[raw.jobCubeId];
      const tId = raw.jobThemeId as ThemeId;
      if (cube && cube.owner === 'player' && THEMES[tId].workers > 0) {
        const isPrivateCube = typeof cube.privateOwnerId === 'number';
        const candidateSlot: SlotIndex | null = isPrivateCube
          ? cube.themeId === tId
            ? 0
            : null
          : raw.jobSlot === 1 && cube.secondThemeId === tId
            ? 1
            : cube.themeId === tId
              ? 0
              : cube.secondThemeId === tId
                ? 1
                : null;
        if (candidateSlot !== null) {
          const jKey = `${cube.id}:${candidateSlot}`;
          const prevCount = occupiedJobCounts.get(jKey) ?? 0;
          // Mega-audit Tier 2-B: a workplace slot seats a CREW of up to
          // THEMES[tId].workers citizens — crown slots included. (The
          // old crown cap of 1 silently stripped every crew member but
          // the first on every load, re-concentrating each slot's
          // payroll in a single holder.)
          const maxHolders = THEMES[tId].workers;
          const validPrivateHolder =
            !isPrivateCube ||
            (raw.employerId === cube.privateOwnerId && id !== cube.privateOwnerId);
          if (validPrivateHolder && prevCount < maxHolders) {
            occupiedJobCounts.set(jKey, prevCount + 1);
            jobCubeId = cube.id;
            jobSlot = candidateSlot;
            jobThemeId = tId;
            employerId = isPrivateCube ? (cube.privateOwnerId as number) : null;
          }
        }
      }
    }

    // S5: tenure start survives only alongside a surviving job.
    const jobSinceMonth: number | null =
      jobCubeId !== null &&
      typeof raw.jobSinceMonth === 'number' &&
      Number.isFinite(raw.jobSinceMonth) &&
      raw.jobSinceMonth >= 0
        ? Math.min(safeTotalMonths, Math.floor(raw.jobSinceMonth))
        : null;

    // Tier 3 (E6): per-citizen ceiling on top of the clone rule — one
    // forged record can no longer carry 1e308 into the kingdom.
    const wealth = keepsWealth
      ? Math.min(MAX_CITIZEN_WEALTH, cleanAmount(raw.wealth))
      : 0;

    const rawAttrs = raw.attrs ?? ({} as Partial<CitizenAttrs>);
    const attrs: CitizenAttrs = {
      physical: clampStat(rawAttrs.physical),
      professional: clampStat(rawAttrs.professional),
      social: clampStat(rawAttrs.social),
      health: clampStat(rawAttrs.health),
      intelligence: clampStat(rawAttrs.intelligence),
    };

    const age = safeTotalMonths - birthMonth;
    const cvFiled = Boolean(raw.cvFiled) || age >= 14;
    const cvFiledMonth = cvFiled
      ? typeof raw.cvFiledMonth === 'number' && Number.isFinite(raw.cvFiledMonth)
        ? Math.min(safeTotalMonths, Math.trunc(raw.cvFiledMonth))
        : safeTotalMonths
      : null;

    const housingRequestMonth =
      typeof raw.housingRequestMonth === 'number' &&
      Number.isFinite(raw.housingRequestMonth)
        ? Math.min(safeTotalMonths, Math.trunc(raw.housingRequestMonth))
        : null;

    const marriedMonth =
      typeof raw.marriedMonth === 'number' && Number.isFinite(raw.marriedMonth)
        ? Math.min(safeTotalMonths, Math.trunc(raw.marriedMonth))
        : null;

    const parentIds: [number, number] | null =
      Array.isArray(raw.parentIds) &&
      raw.parentIds.length === 2 &&
      typeof raw.parentIds[0] === 'number' &&
      typeof raw.parentIds[1] === 'number'
        ? [Math.floor(raw.parentIds[0]), Math.floor(raw.parentIds[1])]
        : null;

    const deniedLandMonth =
      typeof raw.deniedLandMonth === 'number' &&
      Number.isFinite(raw.deniedLandMonth)
        ? Math.min(safeTotalMonths, Math.trunc(raw.deniedLandMonth))
        : null;

    // Chain Step 3, element 2: a forged theme/reason is dropped, never
    // trusted — a forged denial must not silence a real request.
    const deniedLandTheme =
      typeof raw.deniedLandTheme === 'string' &&
      raw.deniedLandTheme in THEMES
        ? raw.deniedLandTheme
        : null;
    const deniedLandReason = isValidLandRejectionReason(raw.deniedLandReason)
      ? raw.deniedLandReason
      : null;

    const lastVisaMonth =
      typeof raw.lastVisaMonth === 'number' && Number.isFinite(raw.lastVisaMonth)
        ? Math.min(safeTotalMonths, Math.trunc(raw.lastVisaMonth))
        : null;

    const prayerBuffUntil =
      typeof raw.prayerBuffUntil === 'number' &&
      Number.isFinite(raw.prayerBuffUntil)
        ? Math.max(0, Math.floor(raw.prayerBuffUntil))
        : 0;

    sanitized.push({
      id,
      name:
        typeof raw.name === 'string' && raw.name.trim().length > 0
          ? raw.name.trim()
          : fullName(
              pickCitizenName(gender, id * 7),
              pickFamilyName(id * 31 + householdId * 7)
            ),
      gender,
      birthMonth,
      householdId,
      homeCubeId,
      spouseId:
        typeof raw.spouseId === 'number' && Number.isFinite(raw.spouseId)
          ? Math.floor(raw.spouseId)
          : null,
      parentIds,
      jobCubeId,
      jobSlot,
      jobThemeId,
      employerId,
      jobSinceMonth,
      deniedLandMonth,
      deniedLandTheme,
      deniedLandReason,
      lastVisaMonth,
      prayerBuffUntil,
      wealth,
      attrs,
      traits: sanitizeTraitsOnHydrate(raw.traits, id, birthMonth),
      memories: sanitizeMemoriesOnHydrate(raw.memories, safeTotalMonths),
      opinionOfKing: sanitizeOpinionOnHydrate(raw.opinionOfKing),
      needHistory7: sanitizeNeedHistory7OnHydrate(raw.needHistory7),
      preferredVenueCubeId:
        typeof raw.preferredVenueCubeId === 'number' &&
        Number.isFinite(raw.preferredVenueCubeId) &&
        raw.preferredVenueCubeId >= 0
          ? Math.trunc(raw.preferredVenueCubeId)
          : null,
      cvFiled,
      cvFiledMonth,
      housingRequestMonth,
      marriedMonth,
      // V5 Prompt 8: owned clothing survives save/load (field-clamped).
      wardrobe: sanitizeWardrobeOnHydrate(raw.wardrobe),
      // V5 Prompt 9: derived class fields survive save/load (validated;
      // anything invalid is dropped and the class is simply re-derived).
      ...sanitizeClassFieldsOnHydrate(raw),
      // V5 Prompt 10: cached mood survives save/load, clamped to
      // [-100, 100]; the pure function over memories (decisions.ts)
      // remains the truth and refreshes this cache every month.
      mood:
        typeof raw.mood === 'number' && Number.isFinite(raw.mood)
          ? Math.max(-100, Math.min(100, Math.round(raw.mood)))
          : undefined,
      // V5 Prompt 12: an active illness survives save/load ONLY if it
      // validates against the disease table (health.ts) — a forged or
      // impossible disease is dropped and the citizen loads healthy.
      // Old saves have no illness field: nobody gains an invented
      // disease history on load.
      illness: sanitizeIllnessOnHydrate(raw.illness, safeTotalMonths),
      // Mega-audit Tier 6 (F1/F3 + conversation seed): earned skills,
      // peer bonds and the conversation book survive save/load ONLY
      // through their whitelists (skills.ts / personality.ts /
      // conversations.ts) — forged practice, phantom bonds and
      // invented conversations are dropped. Old saves have none of
      // these fields: nobody gains an invented past on load.
      skills: sanitizeSkillsOnHydrate(raw.skills),
      affinities: sanitizeAffinitiesOnHydrate(raw.affinities, id),
      conversationLog: sanitizeConversationLogOnHydrate(
        raw.conversationLog,
        id,
        safeTotalMonths
      ),
      // Chain Step 3 (Step-5 hook 2): learned priors hydrate through
      // the whitelist cleaner — bounded contexts, clamped weights.
      priors: sanitizePriorsOnHydrate(raw.priors),
      // Board repair V1: held silver is a bounded fraction (0-99) —
      // a forged fortune in "silver" collapses to at most 99 coins;
      // the arrival day is a bounded positive day or absent (a
      // lifelong resident). Old saves carry neither field.
      wageSilver:
        typeof raw.wageSilver === 'number' && Number.isFinite(raw.wageSilver)
          ? Math.min(99, Math.max(0, Math.floor(raw.wageSilver)))
          : 0,
      arrivedDay:
        typeof raw.arrivedDay === 'number' &&
        Number.isFinite(raw.arrivedDay) &&
        raw.arrivedDay >= 1
          ? Math.min(
              (safeTotalMonths + 1) * 31,
              Math.floor(raw.arrivedDay)
            )
          : null,
    });
  }

  // Enforce symmetric spouseId (no self-marriage, no dangling or one-way links)
  // and unify householdId/homeCubeId if a tampered save split spouses across households
  const byId = new Map<number, Citizen>();
  for (const c of sanitized) byId.set(c.id, c);
  // Mega-audit Tier 6: peer bonds and conversation records that point
  // at citizens who did not survive sanitization are pruned — a bond
  // with a ghost is not a bond. (Scores themselves were written
  // symmetrically by the engine's one write path; the Tier 3
  // integrity stamp rejects hand-edited saves before this matters.)
  for (const c of sanitized) {
    if (c.affinities && c.affinities.length > 0) {
      c.affinities = c.affinities.filter((p) => byId.has(p.citizenId));
    }
    if (c.conversationLog && c.conversationLog.length > 0) {
      c.conversationLog = c.conversationLog.filter(
        (r) => byId.has(r.participantIds[0]) && byId.has(r.participantIds[1])
      );
    }
  }
  for (const c of sanitized) {
    if (c.spouseId === null) continue;
    const spouse = byId.get(c.spouseId);
    if (!spouse || spouse.id === c.id || spouse.spouseId !== c.id) {
      c.spouseId = null;
      c.marriedMonth = null;
    } else if (c.id < spouse.id) {
      spouse.householdId = c.householdId;
      const sharedHome = c.homeCubeId ?? spouse.homeCubeId;
      c.homeCubeId = sharedHome;
      spouse.homeCubeId = sharedHome;
    }
  }

  // Mega-audit Tier 2 (S1): family-name genesis for pre-S1 saves. A
  // citizen whose stored name is a bare given name gains a family name
  // deterministically: children take their father's (parents are
  // processed oldest-first so a father's name is settled before his
  // children read it), everyone else draws from the family pool by a
  // stable (id, household) seed. Names that already carry a family name
  // are never touched, so the pass is idempotent and new saves pass
  // through unchanged.
  {
    const byIdForNames = new Map<number, Citizen>();
    for (const c of sanitized) byIdForNames.set(c.id, c);
    const oldestFirst = [...sanitized].sort(
      (a, b) => a.birthMonth - b.birthMonth || a.id - b.id
    );
    for (const c of oldestFirst) {
      if (hasFamilyName(c.name)) continue;
      const father =
        c.parentIds !== null ? byIdForNames.get(c.parentIds[0]) : undefined;
      const inherited = father ? familyNameOf(father.name) : '';
      c.name = fullName(
        givenNameOf(c.name),
        inherited || pickFamilyName(c.id * 31 + c.householdId * 7)
      );
    }
  }

  // Reconcile length to match targetPopulation
  const reconciled = reconcileCitizens({
    citizens: sanitized,
    nextCitizenId: maxId + 1,
    population: safeTargetPop,
    totalMonths: safeTotalMonths,
    citizenWealth: sumCitizenWealth(sanitized),
    policeRecords: cleanPoliceRecords,
  });

  // If old wealth existed on save while individual wealths were all 0, distribute it
  if (reconciled.citizenWealth === 0 && safeSavedWealth > 0 && reconciled.citizens.length > 0) {
    distributeWealth(reconciled.citizens, safeSavedWealth);
    reconciled.citizenWealth = sumCitizenWealth(reconciled.citizens);
  } else if (
    safeSavedWealth > 0 &&
    reconciled.citizenWealth > safeSavedWealth
  ) {
    // Mega-audit Tier 3 (E6) conservation pass: reconcile was handed
    // the SUM of the individuals, so a save whose individuals claim
    // more than the save's own declared citizenWealth total kept the
    // excess — the declared total is the ceiling. Scale every balance
    // down proportionally (deterministic largest-remainder in id
    // order) so the post-hydrate total equals the declared figure
    // exactly: forged excess is removed, honest saves (whose declared
    // total IS the sum) are untouched.
    const excessTarget = safeSavedWealth;
    const totalNow = reconciled.citizenWealth;
    const ordered = [...reconciled.citizens].sort((a, b) => a.id - b.id);
    let assigned = 0;
    const remainders: Array<{ c: Citizen; rem: number }> = [];
    for (const c of ordered) {
      const exact = (c.wealth * excessTarget) / totalNow;
      const base = Math.floor(exact);
      c.wealth = base;
      assigned += base;
      remainders.push({ c, rem: exact - base });
    }
    remainders.sort((a, b) => b.rem - a.rem || a.c.id - b.c.id);
    let left = excessTarget - assigned;
    for (const r of remainders) {
      if (left <= 0) break;
      r.c.wealth += 1;
      left -= 1;
    }
    reconciled.citizenWealth = sumCitizenWealth(reconciled.citizens);
  }

  // V5 Prompt 9: class is DERIVED on load, never trusted from the save —
  // old saves (no class fields at all) gain their true class here, and a
  // stored class contradicting real state beyond its hysteresis band is
  // corrected. Runs last on purpose: wealth distribution above is itself
  // a class input.
  const classed = applyDerivedClasses(
    reconciled.citizens,
    cubes,
    safeTotalMonths
  );

  return {
    citizens: classed.citizens,
    nextCitizenId: reconciled.nextCitizenId,
    citizenWealth: reconciled.citizenWealth,
    policeRecords: reconciled.policeRecords,
  };
}
