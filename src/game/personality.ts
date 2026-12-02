import type {
  AmbitionTrait,
  Citizen,
  CitizenMemory,
  CitizenMemoryKind,
  CitizenTraitAxis,
  CitizenTraits,
  Cube,
  GenerosityTrait,
  HonestyTrait,
  PeerAffinity,
  PietyTrait,
  SociabilityTrait,
} from './types';

export type {
  AmbitionTrait,
  CitizenMemory,
  CitizenMemoryKind,
  CitizenTraitAxis,
  CitizenTraits,
  GenerosityTrait,
  HonestyTrait,
  PietyTrait,
  SociabilityTrait,
};

export const TRAIT_AXES: readonly CitizenTraitAxis[] = [
  'generosity',
  'sociability',
  'ambition',
  'honesty',
  'piety',
] as const;

// Mega-audit Tier 2 (S2): the five steps of each axis, ordered from the
// positive pole (+2) through balanced (0) to the negative pole (-2).
const AXIS_STEPS: {
  generosity: readonly GenerosityTrait[];
  sociability: readonly SociabilityTrait[];
  ambition: readonly AmbitionTrait[];
  honesty: readonly HonestyTrait[];
  piety: readonly PietyTrait[];
} = {
  generosity: ['generous', 'giving', 'balanced', 'tight', 'stingy'],
  sociability: ['social', 'friendly', 'balanced', 'reserved', 'loner'],
  ambition: ['ambitious', 'driven', 'balanced', 'easygoing', 'content'],
  honesty: ['honest', 'upright', 'balanced', 'slippery', 'sly'],
  piety: ['devout', 'observant', 'balanced', 'casual', 'lax'],
};

export const TRAIT_LABELS_AR: {
  generosity: Record<GenerosityTrait, string>;
  sociability: Record<SociabilityTrait, string>;
  ambition: Record<AmbitionTrait, string>;
  honesty: Record<HonestyTrait, string>;
  piety: Record<PietyTrait, string>;
} = {
  generosity: {
    generous: 'كريم',
    giving: 'معطاء',
    balanced: 'معتدل الكرم',
    tight: 'مقتصد',
    stingy: 'شحيح',
  },
  sociability: {
    social: 'اجتماعي',
    friendly: 'ودود',
    balanced: 'معتدل المعشر',
    reserved: 'متحفظ',
    loner: 'منعزل',
  },
  ambition: {
    ambitious: 'طموح',
    driven: 'مجدّ',
    balanced: 'معتدل الطموح',
    easygoing: 'قليل الطموح',
    content: 'قنوع',
  },
  honesty: {
    honest: 'صادق',
    upright: 'مستقيم',
    balanced: 'معتدل الأمانة',
    slippery: 'مراوغ',
    sly: 'ماكر',
  },
  piety: {
    devout: 'تقيّ',
    observant: 'ملتزم',
    balanced: 'معتدل التديّن',
    casual: 'متساهل',
    lax: 'مقصّر',
  },
};

/**
 * Deterministic 32-bit unsigned integer avalanche hash (machine-independent).
 */
function hashInt32(seed: number): number {
  let h = (seed | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Mega-audit Tier 2 (S2): five-step pick over 20 hash buckets —
 * strong positive 15% (0-2), mild positive 25% (3-7), balanced 20%
 * (8-11), mild negative 25% (12-16), strong negative 15% (17-19).
 * The old 4-bucket pick made 'balanced' a 50% magnet on every axis,
 * which is what collapsed the vector space onto a few identical people.
 */
function pickStep<T extends string>(hashVal: number, steps: readonly T[]): T {
  const bucket = (hashVal >>> 0) % 20;
  if (bucket <= 2) return steps[0];
  if (bucket <= 7) return steps[1];
  if (bucket <= 11) return steps[2];
  if (bucket <= 16) return steps[3];
  return steps[4];
}

/**
 * Fully deterministic hash-based trait generator per axis.
 * Uses (citizenId * 31 + birthMonth * 7 + axisIndex) mixed with a 32-bit
 * integer hash, mapped onto the axis's five steps (see pickStep).
 */
export function generateTraits(
  citizenId: number,
  birthMonth: number
): CitizenTraits {
  const safeId = Number.isFinite(citizenId) ? Math.trunc(citizenId) : 0;
  const safeBirth = Number.isFinite(birthMonth) ? Math.trunc(birthMonth) : 0;
  const base = Math.imul(safeId, 31) + Math.imul(safeBirth, 7);

  return {
    generosity: pickStep(hashInt32(base + 0), AXIS_STEPS.generosity),
    sociability: pickStep(hashInt32(base + 1), AXIS_STEPS.sociability),
    ambition: pickStep(hashInt32(base + 2), AXIS_STEPS.ambition),
    honesty: pickStep(hashInt32(base + 3), AXIS_STEPS.honesty),
    piety: pickStep(hashInt32(base + 4), AXIS_STEPS.piety),
  };
}

type TraitParentInput =
  | Pick<Citizen, 'traits'>
  | CitizenTraits
  | null
  | undefined;

function extractValidTraits(parent: TraitParentInput): CitizenTraits | null {
  if (!parent || typeof parent !== 'object') return null;
  const candidate =
    'traits' in parent && parent.traits && typeof parent.traits === 'object'
      ? (parent.traits as Partial<CitizenTraits>)
      : (parent as Partial<CitizenTraits>);
  if (
    isValidTraitValue('generosity', candidate.generosity) &&
    isValidTraitValue('sociability', candidate.sociability) &&
    isValidTraitValue('ambition', candidate.ambition) &&
    isValidTraitValue('honesty', candidate.honesty) &&
    isValidTraitValue('piety', candidate.piety)
  ) {
    return {
      generosity: candidate.generosity,
      sociability: candidate.sociability,
      ambition: candidate.ambition,
      honesty: candidate.honesty,
      piety: candidate.piety,
    };
  }
  return null;
}

function isValidTraitValue<K extends CitizenTraitAxis>(
  axis: K,
  value: unknown
): value is CitizenTraits[K] {
  if (typeof value !== 'string') return false;
  return (AXIS_STEPS[axis] as readonly string[]).includes(value);
}

/**
 * Deterministic trait inheritance per axis:
 * - Both parents known: hash(childId + axisIndex) coin picks mother's or father's value.
 * - One parent known: takes that parent's value.
 * - Neither parent known: falls back to generateTraits(childId, birthMonth).
 */
export function inheritTraits(
  childId: number,
  birthMonth: number,
  mother: TraitParentInput,
  father: TraitParentInput
): CitizenTraits {
  const mTraits = extractValidTraits(mother);
  const fTraits = extractValidTraits(father);

  if (!mTraits && !fTraits) {
    return generateTraits(childId, birthMonth);
  }
  if (mTraits && !fTraits) {
    return { ...mTraits };
  }
  if (!mTraits && fTraits) {
    return { ...fTraits };
  }

  const m = mTraits!;
  const f = fTraits!;
  const safeId = Number.isFinite(childId) ? Math.trunc(childId) : 0;
  const pickFromMother = (axisIndex: number): boolean =>
    (hashInt32(Math.imul(safeId, 31) + axisIndex) & 1) === 0;

  return {
    generosity: pickFromMother(0) ? m.generosity : f.generosity,
    sociability: pickFromMother(1) ? m.sociability : f.sociability,
    ambition: pickFromMother(2) ? m.ambition : f.ambition,
    honesty: pickFromMother(3) ? m.honesty : f.honesty,
    piety: pickFromMother(4) ? m.piety : f.piety,
  };
}

/**
 * Mega-audit Tier 2-C — generational culture drift (the internal-learning
 * seed): a kingdom's lived conditions bend the NEXT generation's trait
 * distribution, slowly and within hard bounds. Pressure per axis is in
 * [-1, +1]: positive pushes newborns one step toward the axis's positive
 * pole (+2 end of AXIS_STEPS), negative toward the negative pole.
 *
 * Sources — all real, persisted state, nothing invented:
 * - piety      <- mosque density (a mosque per 15 citizens = full presence)
 * - ambition   <- school density (same scale)
 * - sociability<- theater density (same scale)
 * - generosity <- mean opinionOfKing (the kingdom's lived sentiment) x 0.8
 * - honesty    <- mean opinionOfKing x 0.5 (contentment breeds trust;
 *                 misery breeds slyness — at half strength, deliberately)
 * Institutions only push toward their pole: a kingdom WITHOUT mosques
 * exerts no anti-piety pressure — its children simply stay parental.
 */
export interface KingdomCulturePressure {
  generosity: number;
  sociability: number;
  ambition: number;
  honesty: number;
  piety: number;
}

/** Hard cap: culture moves at most 30% of newborns, one step, per axis. */
export const CULTURE_DRIFT_MAX_PROB = 0.3;
/** Spontaneous per-axis mutation: keeps every bloodline from freezing. */
export const TRAIT_MUTATION_PROB = 0.06;
const CULTURE_FULL_DENSITY_PER_CAPITA = 1 / 15;

export function computeKingdomCulturePressure(
  citizens: readonly Citizen[],
  cubes: readonly Cube[]
): KingdomCulturePressure {
  const pop = Math.max(1, citizens.length);
  let mosques = 0;
  let schools = 0;
  let theaters = 0;
  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    const themes = [cube.themeId, cube.secondThemeId];
    for (const t of themes) {
      if (t === 'mosque') mosques += 1;
      else if (t === 'school') schools += 1;
      else if (t === 'theater') theaters += 1;
    }
  }
  const density = (n: number): number =>
    Math.min(1, n / pop / CULTURE_FULL_DENSITY_PER_CAPITA);
  let opinionSum = 0;
  for (const c of citizens) opinionSum += clampOpinion(c.opinionOfKing);
  const sentiment =
    citizens.length > 0 ? opinionSum / citizens.length / 100 : 0;
  const clampUnit = (v: number): number =>
    Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0));
  return {
    generosity: clampUnit(sentiment * 0.8),
    sociability: clampUnit(density(theaters)),
    ambition: clampUnit(density(schools)),
    honesty: clampUnit(sentiment * 0.5),
    piety: clampUnit(density(mosques)),
  };
}

/**
 * Parental inheritance (inheritTraits) PLUS the kingdom's culture:
 * per axis, a bounded one-step culture shift applied with probability
 * |pressure| x CULTURE_DRIFT_MAX_PROB, and an independent small
 * symmetric mutation. Fully deterministic (hash-based, like the rest of
 * this module — no Math.random), so offline and live births agree.
 * A null/zero pressure returns the parental result untouched.
 */
export function inheritTraitsWithCulture(
  childId: number,
  birthMonth: number,
  mother: TraitParentInput,
  father: TraitParentInput,
  pressure: KingdomCulturePressure | null | undefined
): CitizenTraits {
  const base = inheritTraits(childId, birthMonth, mother, father);
  if (!pressure) return base;
  const safeId = Number.isFinite(childId) ? Math.trunc(childId) : 0;
  const safeBirth = Number.isFinite(birthMonth) ? Math.trunc(birthMonth) : 0;
  const out: CitizenTraits = { ...base };
  const writable = out as Record<CitizenTraitAxis, string>;
  for (let axisIndex = 0; axisIndex < TRAIT_AXES.length; axisIndex++) {
    const axis = TRAIT_AXES[axisIndex];
    const steps = AXIS_STEPS[axis] as readonly string[];
    let idx = steps.indexOf(base[axis]);
    if (idx < 0) idx = 2;
    const seedBase =
      Math.imul(safeId, 31) + Math.imul(safeBirth, 7) + axisIndex * 977;
    // Mutation: 6% per axis, one step either way (hash-decided).
    const mutRoll = hashInt32(seedBase + 0x51ab) % 1000;
    if (mutRoll < TRAIT_MUTATION_PROB * 1000) {
      idx += (hashInt32(seedBase + 0x27cd) & 1) === 0 ? -1 : 1;
    }
    // Culture: probability scaled by pressure strength, one step
    // toward the pressure's pole (positive pole = index 0).
    const p = pressure[axis];
    if (typeof p === 'number' && Number.isFinite(p) && p !== 0) {
      const prob = Math.min(
        CULTURE_DRIFT_MAX_PROB,
        Math.abs(p) * CULTURE_DRIFT_MAX_PROB
      );
      const roll = hashInt32(seedBase + 0x39ef) % 1000;
      if (roll < prob * 1000) idx += p > 0 ? -1 : 1;
    }
    idx = Math.max(0, Math.min(steps.length - 1, idx));
    writable[axis] = steps[idx];
  }
  return out;
}

/**
 * Sanitizes saved traits on hydrate: valid axes stay byte-identical; missing/invalid axes
 * are filled deterministically via generateTraits(citizenId, birthMonth).
 */
export function sanitizeTraitsOnHydrate(
  raw: Partial<CitizenTraits> | null | undefined,
  citizenId: number,
  birthMonth: number
): CitizenTraits {
  const fallback = generateTraits(citizenId, birthMonth);
  if (!raw || typeof raw !== 'object') {
    return fallback;
  }
  return {
    generosity: isValidTraitValue('generosity', raw.generosity)
      ? raw.generosity
      : fallback.generosity,
    sociability: isValidTraitValue('sociability', raw.sociability)
      ? raw.sociability
      : fallback.sociability,
    ambition: isValidTraitValue('ambition', raw.ambition)
      ? raw.ambition
      : fallback.ambition,
    honesty: isValidTraitValue('honesty', raw.honesty)
      ? raw.honesty
      : fallback.honesty,
    piety: isValidTraitValue('piety', raw.piety) ? raw.piety : fallback.piety,
  };
}

// =============================================================================
// Element 2 — Citizen Memory (capped last 12, derived Arabic text, no free-text)
// =============================================================================

export const MAX_CITIZEN_MEMORIES = 12;

const VALID_MEMORY_KINDS: ReadonlySet<string> = new Set<CitizenMemoryKind>([
  'job_gained',
  'job_lost',
  'married',
  'child_born',
  'got_housing',
  'prayer_attended',
  'death_in_family',
  'land_bought',
  'land_denied',
  // V5 Prompt 12: illness enters the citizen's own memory.
  'fell_ill',
  'recovered',
]);

export function isValidMemoryKind(kind: unknown): kind is CitizenMemoryKind {
  return typeof kind === 'string' && VALID_MEMORY_KINDS.has(kind);
}

function normalizeMemory(memory: CitizenMemory): CitizenMemory {
  return {
    month: Number.isFinite(memory.month) ? Math.max(0, Math.trunc(memory.month)) : 0,
    kind: memory.kind,
    cubeId:
      typeof memory.cubeId === 'number' && Number.isFinite(memory.cubeId)
        ? Math.trunc(memory.cubeId)
        : null,
    amount:
      typeof memory.amount === 'number' && Number.isFinite(memory.amount)
        ? Math.trunc(memory.amount)
        : null,
  };
}

/**
 * Pure helper: appends a personal memory to a citizen and keeps only the LAST 12 (oldest dropped).
 */
export function addCitizenMemory(
  citizen: Citizen,
  memory: CitizenMemory
): Citizen {
  if (!isValidMemoryKind(memory.kind)) {
    return citizen;
  }
  const existing = Array.isArray(citizen.memories) ? citizen.memories : [];
  const next = [...existing, normalizeMemory(memory)];
  const capped =
    next.length > MAX_CITIZEN_MEMORIES
      ? next.slice(next.length - MAX_CITIZEN_MEMORIES)
      : next;
  return {
    ...citizen,
    memories: capped,
  };
}

/**
 * Sanitizes saved memories on hydrate: drops invalid entries and enforces the last-12 cap.
 */
export function sanitizeMemoriesOnHydrate(
  raw: unknown,
  maxMonth?: number
): CitizenMemory[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const clean: CitizenMemory[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (!isValidMemoryKind(obj.kind)) continue;
    const rawMonth =
      typeof obj.month === 'number' && Number.isFinite(obj.month)
        ? Math.max(0, Math.trunc(obj.month))
        : 0;
    const month =
      typeof maxMonth === 'number' && Number.isFinite(maxMonth)
        ? Math.min(Math.max(0, Math.trunc(maxMonth)), rawMonth)
        : rawMonth;
    const cubeId =
      typeof obj.cubeId === 'number' && Number.isFinite(obj.cubeId)
        ? Math.trunc(obj.cubeId)
        : null;
    const amount =
      typeof obj.amount === 'number' && Number.isFinite(obj.amount)
        ? Math.trunc(obj.amount)
        : null;
    clean.push({ month, kind: obj.kind, cubeId, amount });
  }
  return clean.length > MAX_CITIZEN_MEMORIES
    ? clean.slice(clean.length - MAX_CITIZEN_MEMORIES)
    : clean;
}

/**
 * Derives truthful Arabic display text solely from a CitizenMemory's kind + structured fields.
 * No free-text field exists on CitizenMemory.
 */
export function memoryTextAr(memory: CitizenMemory): string {
  switch (memory.kind) {
    case 'job_gained':
      return 'حصل على وظيفة';
    case 'job_lost':
      return 'فقد وظيفته';
    case 'married':
      return 'تزوّج وبنى أسرة';
    case 'child_born':
      return 'رُزق بمولود جديد';
    case 'got_housing':
      return 'حصل على مسكن';
    case 'prayer_attended':
      return 'أدّى الصلاة في المسجد';
    case 'death_in_family':
      return 'فقد قريباً له';
    case 'land_bought':
      return memory.amount !== null && memory.amount > 0
        ? `اشترى أرضاً بـ ${memory.amount} ذهب`
        : 'اشترى أرضاً';
    case 'land_denied':
      return 'رُفض طلبه لشراء أرض';
    case 'fell_ill':
      return 'أصابه المرض';
    case 'recovered':
      return 'تعافى من مرضه';
  }
}

// =============================================================================
// Element 3 — Opinion of the King (-100..+100 integer, memory-driven drift)
// =============================================================================

export const OPINION_MIN = -100;
export const OPINION_MAX = 100;

/**
 * Clamps any numeric opinion value to an integer in [-100, 100].
 */
export function clampOpinion(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const truncated = Math.trunc(value);
  const clamped = Math.max(OPINION_MIN, Math.min(OPINION_MAX, truncated));
  return clamped === 0 ? 0 : clamped;
}

/**
 * Sanitizes saved opinionOfKing on hydrate (defaults to 0, integer in [-100, 100]).
 */
export function sanitizeOpinionOnHydrate(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return clampOpinion(raw);
}

/**
 * Maps an opinion score (-100..+100) to its Arabic loyalty band label.
 */
export function opinionBandAr(opinion: number): string {
  const val = clampOpinion(opinion);
  if (val >= 40) return 'مُوالٍ';
  if (val >= 10) return 'راضٍ';
  if (val > -10) return 'محايد';
  if (val > -40) return 'ساخط';
  return 'غاضب';
}

function memoryOpinionWeight(
  memory: CitizenMemory,
  traits: CitizenTraits | null | undefined
): number {
  switch (memory.kind) {
    case 'job_gained':
      return 6;
    case 'job_lost':
      return -8;
    case 'married':
      return 4;
    case 'child_born':
      return 3;
    case 'got_housing':
      return 6;
    case 'death_in_family':
      return -6;
    case 'prayer_attended':
      return traits?.piety === 'devout' ? 2 : 1;
    case 'land_bought':
      return 5;
    case 'land_denied':
      return -5;
    // V5 Prompt 12: illness under this king's roof colours his view a
    // little — sickness saddens, recovery under a working clinic lifts.
    case 'fell_ill':
      return -3;
    case 'recovered':
      return 3;
  }
}

/**
 * Pure monthly opinion drift:
 * - If thisMonthMemories is non-empty: adds exact weight sum for those memories and clamps [-100, 100].
 * - If thisMonthMemories is empty: decays 10% toward 0, rounded toward zero, never crossing 0.
 */
export function computeOpinionDrift(
  citizen: Pick<Citizen, 'opinionOfKing' | 'traits'>,
  thisMonthMemories: readonly CitizenMemory[]
): number {
  const current = clampOpinion(citizen.opinionOfKing);
  if (thisMonthMemories.length > 0) {
    let delta = 0;
    for (let i = 0; i < thisMonthMemories.length; i++) {
      delta += memoryOpinionWeight(thisMonthMemories[i], citizen.traits);
    }
    return clampOpinion(current + delta);
  }
  if (current === 0) return 0;
  // Exact integer 10% decay toward 0 (round toward zero; identical to trunc(current * 0.9), never crosses 0)
  const step = Math.floor((Math.abs(current) + 9) / 10);
  return current > 0 ? Math.max(0, current - step) : Math.min(0, current + step);
}

// =============================================================================
// Element 6 — Citizen Card Personality/Memory/Opinion Display Helpers
// =============================================================================

export interface DistinctiveTraitBadge {
  axis: CitizenTraitAxis;
  labelAr: string;
}

export interface CitizenCardPersonalityView {
  distinctiveTraits: DistinctiveTraitBadge[];
  traitsFallbackAr: string;
  lastMemoryAr: string;
  opinionValue: number;
  opinionSignedText: string;
  opinionBandAr: string;
  opinionTone: 'positive' | 'neutral' | 'negative';
}

/**
 * Returns up to 2 non-balanced personality trait badges in deterministic axis order.
 * Returns [] if all 5 axes are 'balanced' (UI shows 'متوازن الطباع').
 */
export function getDistinctiveTraits(
  traits: CitizenTraits | null | undefined,
  maxCount = 2
): DistinctiveTraitBadge[] {
  if (!traits) return [];
  const cap = Math.max(0, Math.trunc(maxCount));
  const out: DistinctiveTraitBadge[] = [];
  for (let i = 0; i < TRAIT_AXES.length && out.length < cap; i++) {
    const axis = TRAIT_AXES[i];
    const value = traits[axis];
    if (value && value !== 'balanced') {
      const labelAr = (TRAIT_LABELS_AR[axis] as Record<string, string>)[value];
      if (labelAr) {
        out.push({ axis, labelAr });
      }
    }
  }
  return out;
}

/**
 * Pure derived view model for the CitizenCard personality, last memory, and opinion block.
 */
export function formatCitizenCardPersonality(
  citizen: Pick<Citizen, 'traits' | 'memories' | 'opinionOfKing'>
): CitizenCardPersonalityView {
  const distinctiveTraits = getDistinctiveTraits(citizen.traits, 2);
  const memories = Array.isArray(citizen.memories) ? citizen.memories : [];
  const lastMem = memories.length > 0 ? memories[memories.length - 1] : null;
  const opinionValue = clampOpinion(citizen.opinionOfKing);
  const opinionSignedText =
    opinionValue > 0 ? `+${opinionValue}` : `${opinionValue}`;
  const opinionTone: 'positive' | 'neutral' | 'negative' =
    opinionValue >= 10
      ? 'positive'
      : opinionValue <= -10
        ? 'negative'
        : 'neutral';

  return {
    distinctiveTraits,
    traitsFallbackAr: 'متوازن الطباع',
    lastMemoryAr: lastMem ? memoryTextAr(lastMem) : 'لا ذكريات مسجلة بعد',
    opinionValue,
    opinionSignedText,
    opinionBandAr: opinionBandAr(opinionValue),
    opinionTone,
  };
}



// ── Mega-audit Tier 6 (F3): PEER RELATIONSHIPS ──────────────────────────
// The audit (§C.4): "there is no friend, rival, mentor, neighbour-opinion
// or affinity value between two citizens anywhere" — the only bonds in
// the kingdom were blood and marriage. This section gives citizens a
// peer circle, grown ONLY from real contact:
//
// - CREW-MATES (same workplace slot) work shoulder to shoulder: +6/month.
// - Citizens sharing a workplace building (other slot): +3/month.
// - Citizens who chose the same evening leisure venue: +2/month.
// - Trait friction bends every contact: two citizens whose honesty and
//   generosity steps nearly agree gain +2 more; two whose steps clash
//   hard (combined distance >= 6 of 8) LOSE 5 — contact between
//   opposites grinds a rivalry instead of a friendship.
// - Bonds not refreshed by contact decay 1/month toward 0: a
//   friendship the kingdom no longer feeds quietly fades.
//
// Kin are excluded — spouse/parents/children/household already carry
// their own truth on their own fields; this circle is for PEERS.
// Everything is symmetric (a bond lives on both citizens with the same
// score), bounded [-100, 100], capped at MAX_PEER_AFFINITIES entries
// per citizen, and hydrate-whitelisted like every other citizen field.

export const MAX_PEER_AFFINITIES = 8;
export const AFFINITY_SCORE_CAP = 100;
/** Bonds weaker than this are not kept — acquaintance noise, not a bond. */
export const AFFINITY_KEEP_THRESHOLD = 3;
export const AFFINITY_CREW_DELTA = 6;
export const AFFINITY_WORKPLACE_DELTA = 3;
export const AFFINITY_VENUE_DELTA = 2;
export const AFFINITY_COMPAT_BONUS = 2;
export const AFFINITY_FRICTION_PENALTY = -5;
export const AFFINITY_DECAY_PER_MONTH = 1;

function traitStepIndex(
  traits: CitizenTraits,
  axis: CitizenTraitAxis
): number {
  const steps = AXIS_STEPS[axis] as readonly string[];
  const idx = steps.indexOf(traits[axis] as string);
  return idx >= 0 ? idx : 2;
}

/** Public step lookup (0 = positive pole .. 4 = negative pole). */
export function traitStepIndexOf(
  traits: CitizenTraits,
  axis: CitizenTraitAxis
): number {
  return traitStepIndex(traits, axis);
}

/** Combined honesty+generosity step distance between two citizens (0..8). */
export function traitFrictionDistance(a: Citizen, b: Citizen): number {
  return (
    Math.abs(traitStepIndex(a.traits, 'honesty') - traitStepIndex(b.traits, 'honesty')) +
    Math.abs(traitStepIndex(a.traits, 'generosity') - traitStepIndex(b.traits, 'generosity'))
  );
}

/** True when the pair is already bound by blood, marriage or household. */
export function areKin(a: Citizen, b: Citizen): boolean {
  if (a.id === b.id) return true;
  if (a.spouseId === b.id || b.spouseId === a.id) return true;
  if (a.parentIds && (a.parentIds[0] === b.id || a.parentIds[1] === b.id)) return true;
  if (b.parentIds && (b.parentIds[0] === a.id || b.parentIds[1] === a.id)) return true;
  return a.householdId === b.householdId;
}

export function affinityScoreBetween(citizen: Citizen, otherId: number): number {
  if (!citizen.affinities) return 0;
  const found = citizen.affinities.find((p) => p.citizenId === otherId);
  return found ? found.score : 0;
}

export function pairKey(aId: number, bId: number): string {
  return aId < bId ? `${aId}:${bId}` : `${bId}:${aId}`;
}

function clampAffinityScore(score: number): number {
  return Math.max(
    -AFFINITY_SCORE_CAP,
    Math.min(AFFINITY_SCORE_CAP, Math.round(score))
  );
}

function pruneAffinities(list: PeerAffinity[]): PeerAffinity[] {
  return list
    .filter((p) => Math.abs(p.score) >= AFFINITY_KEEP_THRESHOLD)
    .sort((x, y) => Math.abs(y.score) - Math.abs(x.score) || x.citizenId - y.citizenId)
    .slice(0, MAX_PEER_AFFINITIES);
}

/**
 * Apply symmetric pair deltas (key: pairKey) to both citizens of each
 * pair. Pure: only citizens whose bonds move are cloned. This is the
 * ONE write path for affinities — monthly contacts (below) and the
 * conversation seed both move bonds through here, so a bond can never
 * exist on one side only.
 */
export function applyAffinityDeltas(
  citizens: Citizen[],
  deltas: ReadonlyMap<string, number>
): Citizen[] {
  if (deltas.size === 0) return citizens;
  const byId = new Map<number, Citizen>();
  for (const c of citizens) byId.set(c.id, c);
  const pending = new Map<number, Map<number, number>>();
  const addPending = (selfId: number, otherId: number, delta: number) => {
    let inner = pending.get(selfId);
    if (!inner) {
      inner = new Map<number, number>();
      pending.set(selfId, inner);
    }
    inner.set(otherId, (inner.get(otherId) ?? 0) + delta);
  };
  for (const [key, delta] of deltas) {
    if (delta === 0) continue;
    const [aId, bId] = key.split(':').map((s) => Number(s));
    if (!byId.has(aId) || !byId.has(bId) || aId === bId) continue;
    addPending(aId, bId, delta);
    addPending(bId, aId, delta);
  }
  if (pending.size === 0) return citizens;
  return citizens.map((c) => {
    const inner = pending.get(c.id);
    if (!inner) return c;
    const next = new Map<number, number>();
    for (const p of c.affinities ?? []) next.set(p.citizenId, p.score);
    for (const [otherId, delta] of inner) {
      next.set(otherId, clampAffinityScore((next.get(otherId) ?? 0) + delta));
    }
    const list: PeerAffinity[] = [];
    for (const [citizenId, score] of next) list.push({ citizenId, score });
    return { ...c, affinities: pruneAffinities(list) };
  });
}

/** Bonds the month did not feed fade one step toward zero. */
export function decayAffinities(citizens: Citizen[]): Citizen[] {
  return citizens.map((c) => {
    if (!c.affinities || c.affinities.length === 0) return c;
    const list = c.affinities.map((p) => ({
      citizenId: p.citizenId,
      score:
        p.score > 0
          ? p.score - AFFINITY_DECAY_PER_MONTH
          : p.score < 0
            ? p.score + AFFINITY_DECAY_PER_MONTH
            : 0,
    }));
    const pruned = pruneAffinities(list);
    return pruned.length === c.affinities.length &&
      pruned.every(
        (p, i) =>
          p.citizenId === c.affinities![i].citizenId && p.score === c.affinities![i].score
      )
      ? c
      : { ...c, affinities: pruned };
  });
}

/**
 * This month's real contacts, as pair deltas. Grouping is by the
 * citizens' own recorded facts (job cube/slot, chosen venue) — a pair
 * appears here only if the state itself places them together.
 */
export function computeMonthlyContactDeltas(
  citizens: readonly Citizen[]
): Map<string, number> {
  const deltas = new Map<string, number>();
  const byId = new Map<number, Citizen>();
  for (const c of citizens) byId.set(c.id, c);
  const addPair = (a: Citizen, b: Citizen, base: number) => {
    if (a.id === b.id || areKin(a, b)) return;
    const friction = traitFrictionDistance(a, b);
    let delta = base;
    if (friction <= 2) delta += AFFINITY_COMPAT_BONUS;
    else if (friction >= 6) delta += AFFINITY_FRICTION_PENALTY;
    const key = pairKey(a.id, b.id);
    deltas.set(key, (deltas.get(key) ?? 0) + delta);
  };
  const addGroup = (members: Citizen[], base: number, ring = false) => {
    if (members.length < 2) return;
    if (!ring) {
      for (let i = 0; i < members.length; i++) {
        for (let j = i + 1; j < members.length; j++) {
          addPair(members[i], members[j], base);
        }
      }
      return;
    }
    // Large groups (a popular venue): each citizen actually bumps
    // into his nearest neighbours in the crowd, not all hundred.
    const sorted = [...members].sort((a, b) => a.id - b.id);
    for (let i = 0; i < sorted.length; i++) {
      addPair(sorted[i], sorted[(i + 1) % sorted.length], base);
      addPair(sorted[i], sorted[(i + 2) % sorted.length], base);
    }
  };

  const crewGroups = new Map<string, Citizen[]>();
  const cubeGroups = new Map<number, Citizen[]>();
  const venueGroups = new Map<number, Citizen[]>();
  for (const c of citizens) {
    if (c.jobCubeId !== null && c.jobThemeId !== null) {
      const crewKey = `${c.jobCubeId}:${c.jobSlot ?? 0}`;
      const crew = crewGroups.get(crewKey) ?? [];
      crew.push(c);
      crewGroups.set(crewKey, crew);
      const cubeGroup = cubeGroups.get(c.jobCubeId) ?? [];
      cubeGroup.push(c);
      cubeGroups.set(c.jobCubeId, cubeGroup);
    }
    if (c.preferredVenueCubeId !== null && c.preferredVenueCubeId !== undefined) {
      const venue = venueGroups.get(c.preferredVenueCubeId) ?? [];
      venue.push(c);
      venueGroups.set(c.preferredVenueCubeId, venue);
    }
  }
  for (const crew of crewGroups.values()) addGroup(crew, AFFINITY_CREW_DELTA);
  for (const [cubeId, members] of cubeGroups) {
    // Workplace (other-slot) contact: pairs NOT already counted as crew.
    const bySlot = new Map<number, Citizen[]>();
    for (const m of members) {
      const slot = m.jobSlot ?? 0;
      const arr = bySlot.get(slot) ?? [];
      arr.push(m);
      bySlot.set(slot, arr);
    }
    const slots = [...bySlot.values()];
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        for (const a of slots[i]) {
          for (const b of slots[j]) {
            addPair(a, b, AFFINITY_WORKPLACE_DELTA);
          }
        }
      }
    }
    void cubeId;
  }
  for (const venue of venueGroups.values()) {
    addGroup(venue, AFFINITY_VENUE_DELTA, venue.length > 8);
  }
  return deltas;
}

/** The monthly peer pass: decay the unfed bonds, then apply real contact. */
export function runPeerContactsPass(citizens: Citizen[]): Citizen[] {
  const decayed = decayAffinities(citizens);
  return applyAffinityDeltas(decayed, computeMonthlyContactDeltas(decayed));
}

/**
 * Hydrate whitelist for Citizen.affinities: real integer ids only,
 * never self, scores clamped to the cap, duplicates merged by the
 * strongest bond, pruned and capped like the live write path.
 */
export function sanitizeAffinitiesOnHydrate(
  raw: unknown,
  selfId: number
): PeerAffinity[] {
  if (!Array.isArray(raw)) return [];
  const byOther = new Map<number, number>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as { citizenId?: unknown; score?: unknown };
    if (
      typeof e.citizenId !== 'number' ||
      !Number.isFinite(e.citizenId) ||
      typeof e.score !== 'number' ||
      !Number.isFinite(e.score)
    ) {
      continue;
    }
    const otherId = Math.floor(e.citizenId);
    if (otherId === selfId || otherId < 1) continue;
    const score = clampAffinityScore(e.score);
    const prev = byOther.get(otherId);
    if (prev === undefined || Math.abs(score) > Math.abs(prev)) {
      byOther.set(otherId, score);
    }
  }
  const list: PeerAffinity[] = [];
  for (const [citizenId, score] of byOther) list.push({ citizenId, score });
  return pruneAffinities(list);
}

export function affinityBandAr(score: number): string {
  if (score >= 40) return 'صديق مقرّب';
  if (score >= 15) return 'صديق';
  if (score >= AFFINITY_KEEP_THRESHOLD) return 'زميل';
  if (score <= -25) return 'منافس';
  if (score <= -8) return 'علاقة متوترة';
  return 'معرفة سطحية';
}

export interface RelationshipCircleLine {
  citizenId: number;
  name: string;
  score: number;
  bandAr: string;
}

/** CitizenCard relationship circle: the citizen's peer bonds, best first. */
export function formatRelationshipCircle(
  citizen: Citizen,
  citizens: readonly Citizen[]
): RelationshipCircleLine[] {
  if (!citizen.affinities || citizen.affinities.length === 0) return [];
  const byId = new Map<number, Citizen>();
  for (const c of citizens) byId.set(c.id, c);
  const lines: RelationshipCircleLine[] = [];
  for (const p of citizen.affinities) {
    const other = byId.get(p.citizenId);
    if (!other) continue;
    lines.push({
      citizenId: other.id,
      name: other.name,
      score: p.score,
      bandAr: affinityBandAr(p.score),
    });
  }
  lines.sort((a, b) => b.score - a.score || a.citizenId - b.citizenId);
  return lines;
}
