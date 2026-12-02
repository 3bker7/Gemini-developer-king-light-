import { ageYears, sumCitizenWealth } from './citizens';
import { THEMES } from './constants';
import {
  transferGold,
  type GoldStateSlice,
} from './goldLedger';
import {
  HEAVY_JOB_THEMES,
  livingFactorForWorkers,
  meanNeedHistory7,
} from './needs';
import { addCitizenMemory } from './personality';
import { derivedClinicFee } from './pricing';
import { makeSlotKey } from './production';
import { skillFactorForWorkers } from './skills';
import type {
  Citizen,
  CitizenIllness,
  Cube,
  DiseaseId,
  HealthState,
  IllnessOrigin,
  LedgerEntry,
  LedgerKind,
  PalaceOfPeople,
  PeoplesBank,
  PriceMap,
  SlotIndex,
  ThemeId,
} from './types';

/**
 * V5 Prompt 12 — Health & Disease (original plan §25).
 *
 * The plan's rules, kept literally:
 * - Diseases NEVER appear or spread randomly without a cause. Every
 *   case begins from a named origin: contagion from a real contact,
 *   deprivation from the citizen's own food history, environment,
 *   work, or an inherited constitution (attrs are inherited from the
 *   parents by citizens.ts inheritAttrs — a weak constitution is a
 *   genuinely hereditary risk factor).
 * - Every disease has named properties (this table): name, symptoms,
 *   category, severity, incubation, contagion + spread chance,
 *   expected duration, productivity effect, treatment (medicine units
 *   + fee), complication chance, death chance.
 * - Contagion follows real links only: household members and
 *   coworkers, bent by the contact's own immunity (his health view).
 * - The clinic is a real building with a real medicine stock: the
 *   treasury IMPORTS medicine at a real price (treasury -> palace,
 *   the world-market sink convention of Prompt 9 upkeep), patients
 *   consume real units, and fees are real transfers (patient first,
 *   then his adult household — plan §25: the family bears treatment
 *   costs; whatever nobody can pay is honestly waived, and the waiver
 *   is counted, never hidden). No gold is minted anywhere in here.
 * - Severe disease kills ONLY by nomination: this pass names the
 *   dying, and the Prompt 4 mortality pipeline executes the death
 *   (eternal record, estate, orphans) with cause 'disease'. There is
 *   no second death path.
 * - Health is a pure, inspectable function of real state
 *   (computeHealthView): same state -> same score, with the deciding
 *   factors listed in Arabic for the CitizenCard.
 */

// ── Disease table (plan §25: named properties for every disease) ───────

export type DiseaseCategory =
  | 'contagious'
  | 'malnutrition'
  | 'environmental'
  | 'injury'
  | 'hereditary';

export interface DiseaseDef {
  id: DiseaseId;
  nameAr: string;
  symptomsAr: string;
  category: DiseaseCategory;
  /** Base severity 1..3. */
  severity: 1 | 2 | 3;
  /** Months between contraction and symptoms (monthly grain). */
  incubationMonths: number;
  contagious: boolean;
  /** Per close contact per month, before immunity/crowding factors. */
  spreadChance: number;
  /** Expected untreated duration range in months. */
  durationMonths: readonly [number, number];
  /** Work pace multiplier while actively sick (0 = bedridden). */
  productivityFactor: number;
  /** Medicine units consumed per treated month (0 = no clinic course). */
  medicineUnits: number;
  /**
   * ANCHOR fee per treated month, in gold — the treatment's production
   * cost at anchor prices. B22 (Chain Step 3, element 1): no system
   * charges this number raw; the live fee is derivedClinicFee(def,
   * prices), the anchor moved by the kingdom's price index inside the
   * level-1 band. At anchor state the derived fee equals this number.
   */
  feeGold: number;
  /** Monthly chance an untreated case worsens (treated: x0.4). */
  complicationChance: number;
  /** Monthly death chance at critical stage (stage 3), untreated. */
  deathChanceMonthly: number;
}

export const DISEASES: readonly DiseaseDef[] = [
  {
    id: 'common_cold',
    nameAr: 'نزلة برد',
    symptomsAr: 'رشح وسعال خفيف وحرارة بسيطة',
    category: 'contagious',
    severity: 1,
    incubationMonths: 0,
    contagious: true,
    spreadChance: 0.3,
    durationMonths: [1, 2],
    productivityFactor: 0.8,
    medicineUnits: 0,
    feeGold: 0,
    complicationChance: 0.03,
    deathChanceMonthly: 0,
  },
  {
    id: 'flu',
    nameAr: 'إنفلونزا',
    symptomsAr: 'حرارة عالية وآلام في الجسد وإرهاق شديد',
    category: 'contagious',
    severity: 2,
    incubationMonths: 1,
    contagious: true,
    spreadChance: 0.35,
    durationMonths: [1, 3],
    productivityFactor: 0.5,
    medicineUnits: 1,
    feeGold: 4,
    complicationChance: 0.1,
    deathChanceMonthly: 0.02,
  },
  {
    id: 'pneumonia',
    nameAr: 'التهاب رئوي',
    symptomsAr: 'ضيق نفس وسعال عميق وحرارة لا تنكسر',
    category: 'contagious',
    severity: 3,
    incubationMonths: 1,
    contagious: true,
    spreadChance: 0.2,
    durationMonths: [2, 4],
    productivityFactor: 0,
    medicineUnits: 2,
    feeGold: 8,
    complicationChance: 0.18,
    deathChanceMonthly: 0.15,
  },
  {
    id: 'malnutrition',
    nameAr: 'سوء تغذية',
    symptomsAr: 'هزال وضعف عام وشحوب',
    category: 'malnutrition',
    severity: 2,
    incubationMonths: 0,
    contagious: false,
    spreadChance: 0,
    durationMonths: [2, 6],
    productivityFactor: 0.6,
    medicineUnits: 1,
    feeGold: 3,
    complicationChance: 0.08,
    deathChanceMonthly: 0.03,
  },
  {
    id: 'heat_fever',
    nameAr: 'حمّى الحرّ',
    symptomsAr: 'دوخة وصداع وحرارة من لهيب الشمس',
    category: 'environmental',
    severity: 2,
    incubationMonths: 0,
    contagious: false,
    spreadChance: 0,
    durationMonths: [1, 2],
    productivityFactor: 0.4,
    medicineUnits: 1,
    feeGold: 4,
    complicationChance: 0.08,
    deathChanceMonthly: 0.02,
  },
  {
    id: 'work_injury',
    nameAr: 'إصابة عمل',
    symptomsAr: 'جرح أو كسر من أدوات العمل يمنعه من الشغل الكامل',
    category: 'injury',
    severity: 2,
    incubationMonths: 0,
    contagious: false,
    spreadChance: 0,
    durationMonths: [1, 3],
    productivityFactor: 0.3,
    medicineUnits: 1,
    feeGold: 5,
    complicationChance: 0.06,
    deathChanceMonthly: 0.01,
  },
  {
    id: 'chronic_asthma',
    nameAr: 'ربو مزمن',
    symptomsAr: 'نوبات ضيق نفس متكررة — بنية ضعيفة موروثة',
    category: 'hereditary',
    severity: 2,
    incubationMonths: 0,
    contagious: false,
    spreadChance: 0,
    durationMonths: [1, 2],
    productivityFactor: 0.6,
    medicineUnits: 1,
    feeGold: 4,
    complicationChance: 0.05,
    deathChanceMonthly: 0.01,
  },
];

export const DISEASE_BY_ID: ReadonlyMap<DiseaseId, DiseaseDef> = new Map(
  DISEASES.map((d) => [d.id, d])
);

const VALID_DISEASE_IDS: ReadonlySet<string> = new Set(DISEASES.map((d) => d.id));
const VALID_ORIGINS: ReadonlySet<string> = new Set<IllnessOrigin>([
  'contagion',
  'deprivation',
  'environment',
  'work',
  'constitution',
]);

export const ILLNESS_ORIGIN_LABELS_AR: Record<IllnessOrigin, string> = {
  contagion: 'عدوى من مخالطة مريض',
  deprivation: 'من سوء التغذية والجوع',
  environment: 'من ظروف البيئة والحرّ',
  work: 'من العمل وأدواته',
  constitution: 'بنية ضعيفة موروثة من الأهل',
};

// ── Clinic constants ────────────────────────────────────────────────────

/** Medicine units a clinic slot can hold. */
export const CLINIC_MEDICINE_CAPACITY = 24;
/** Gold the treasury pays per imported medicine unit (world market). */
export const MEDICINE_IMPORT_PRICE = 2;
/** Patients one staffed clinic slot can treat per month. */
export const CLINIC_PATIENTS_PER_MONTH = 12;
/** Constitution below this = the inherited weak-constitution risk. */
export const WEAK_CONSTITUTION_THRESHOLD = 40;

// ── Construction / hydration ────────────────────────────────────────────

export function createEmptyHealthState(): HealthState {
  return { clinicStock: {}, clinicLastMonth: {} };
}

export function clinicSlotKey(cubeId: number, slot: SlotIndex): string {
  return makeSlotKey(cubeId, slot);
}

/** All clinic building slots (either theme slot) on player-owned cubes. */
export function listClinicSlots(
  cubes: readonly Cube[]
): Array<{ cubeId: number; slot: SlotIndex }> {
  const out: Array<{ cubeId: number; slot: SlotIndex }> = [];
  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    if (cube.themeId === 'clinic') out.push({ cubeId: cube.id, slot: 0 });
    if (cube.secondThemeId === 'clinic') out.push({ cubeId: cube.id, slot: 1 });
  }
  return out;
}

function isClinicSlotKey(key: string, cubes: readonly Cube[]): boolean {
  for (const s of listClinicSlots(cubes)) {
    if (clinicSlotKey(s.cubeId, s.slot) === key) return true;
  }
  return false;
}

/**
 * Hydrate sanitizer for the kingdom health state: stock survives ONLY
 * on slots that still hold a clinic, clamped to capacity; last-month
 * panel truth is kept only for real clinic slots with sane counts.
 * A forged stock on a non-clinic slot is dropped, never honoured.
 */
export function sanitizeHealthStateOnHydrate(
  raw: unknown,
  cubes: readonly Cube[]
): HealthState {
  const out = createEmptyHealthState();
  if (!raw || typeof raw !== 'object') return out;
  const rec = raw as Record<string, unknown>;
  const rawStock =
    rec.clinicStock && typeof rec.clinicStock === 'object'
      ? (rec.clinicStock as Record<string, unknown>)
      : {};
  for (const key of Object.keys(rawStock)) {
    if (!isClinicSlotKey(key, cubes)) continue;
    const v = rawStock[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    out.clinicStock[key] = Math.max(
      0,
      Math.min(CLINIC_MEDICINE_CAPACITY, Math.floor(v))
    );
  }
  const rawLast =
    rec.clinicLastMonth && typeof rec.clinicLastMonth === 'object'
      ? (rec.clinicLastMonth as Record<string, unknown>)
      : {};
  for (const key of Object.keys(rawLast)) {
    if (!isClinicSlotKey(key, cubes)) continue;
    const v = rawLast[key];
    if (!v || typeof v !== 'object') continue;
    const entry = v as Record<string, unknown>;
    const treated =
      typeof entry.treated === 'number' && Number.isFinite(entry.treated)
        ? Math.max(0, Math.floor(entry.treated))
        : 0;
    const waiting =
      typeof entry.waiting === 'number' && Number.isFinite(entry.waiting)
        ? Math.max(0, Math.floor(entry.waiting))
        : 0;
    out.clinicLastMonth[key] = { treated, waiting };
  }
  return out;
}

/**
 * Hydrate sanitizer for one citizen's illness: the disease must exist
 * in the table, months/stage are clamped to sane ranges, and the
 * contraction month can never be in the future. Anything malformed is
 * dropped — the citizen loads healthy rather than with a forged or
 * impossible disease (health is re-derived from real state anyway).
 */
export function sanitizeIllnessOnHydrate(
  raw: unknown,
  totalMonths: number
): CitizenIllness | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.diseaseId !== 'string' || !VALID_DISEASE_IDS.has(rec.diseaseId)) {
    return null;
  }
  const safeMonths = Math.max(0, Math.trunc(totalMonths));
  const contractedMonth =
    typeof rec.contractedMonth === 'number' && Number.isFinite(rec.contractedMonth)
      ? Math.max(0, Math.min(safeMonths, Math.trunc(rec.contractedMonth)))
      : safeMonths;
  const monthsSick =
    typeof rec.monthsSick === 'number' && Number.isFinite(rec.monthsSick)
      ? Math.max(0, Math.min(24, Math.trunc(rec.monthsSick)))
      : 0;
  const stageRaw =
    typeof rec.stage === 'number' && Number.isFinite(rec.stage)
      ? Math.trunc(rec.stage)
      : 1;
  const stage = Math.max(1, Math.min(3, stageRaw)) as 1 | 2 | 3;
  const treatedMonths =
    typeof rec.treatedMonths === 'number' && Number.isFinite(rec.treatedMonths)
      ? Math.max(0, Math.min(monthsSick, Math.trunc(rec.treatedMonths)))
      : 0;
  const origin =
    typeof rec.origin === 'string' && VALID_ORIGINS.has(rec.origin)
      ? (rec.origin as IllnessOrigin)
      : 'environment';
  return {
    diseaseId: rec.diseaseId as DiseaseId,
    contractedMonth,
    monthsSick,
    stage,
    treatedMonths,
    origin,
  };
}

// ── E1: the health view — a pure function of real state ────────────────

export interface HealthView {
  /** 0..100, higher = healthier. Pure: same state -> same score. */
  score: number;
  band: 'excellent' | 'good' | 'frail' | 'poor' | 'critical';
  bandAr: string;
  /** The deciding factors, in Arabic, strongest first. */
  factorsAr: string[];
  illness: CitizenIllness | null;
  disease: DiseaseDef | null;
  incubating: boolean;
}

export function isIncubating(
  illness: CitizenIllness,
  totalMonths: number
): boolean {
  const def = DISEASE_BY_ID.get(illness.diseaseId);
  if (!def) return false;
  return totalMonths - illness.contractedMonth <= def.incubationMonths;
}

/**
 * The citizen's health, derived ONLY from his real state:
 * constitution (attrs.health, inherited), his own recent food history,
 * his age stage, his housing, and his active illness. Nothing here is
 * stored or rolled — it is computed, so it can never disagree with
 * the state it describes.
 */
export function computeHealthView(
  citizen: Citizen,
  totalMonths: number
): HealthView {
  const safeMonths = Math.max(0, Math.trunc(totalMonths));
  const age = Math.max(0, ageYears(citizen, safeMonths));
  const constitution =
    typeof citizen.attrs?.health === 'number' &&
    Number.isFinite(citizen.attrs.health)
      ? Math.max(0, Math.min(100, citizen.attrs.health))
      : 50;

  const factors: Array<{ mag: number; text: string }> = [];
  let score = constitution;
  factors.push({
    mag: 0,
    text: `بنيته الأساسية ${constitution} من 100 (موروثة من أهله)`,
  });

  const meanNeed = meanNeedHistory7(citizen.needHistory7);
  if (meanNeed !== null && meanNeed < 60) {
    const drag = Math.round((60 - meanNeed) * 0.5);
    score -= drag;
    factors.push({
      mag: drag,
      text: `غذاؤه الأخير ضعيف (متوسط ${meanNeed}) يخصم ${drag}`,
    });
  }

  if (age >= 60) {
    const drag = Math.min(20, age - 60 + 5);
    score -= drag;
    factors.push({ mag: drag, text: `تقدّم سنّه (${age} عامًا) يخصم ${drag}` });
  } else if (age < 6) {
    score -= 5;
    factors.push({ mag: 5, text: `صغر سنّه (${age} أعوام) يخصم 5` });
  }

  if (citizen.homeCubeId === null) {
    score -= 8;
    factors.push({ mag: 8, text: 'بلا بيت يسكنه — يخصم 8' });
  }

  const illness = citizen.illness ?? null;
  const disease = illness ? (DISEASE_BY_ID.get(illness.diseaseId) ?? null) : null;
  const incubating = illness ? isIncubating(illness, safeMonths) : false;
  if (illness && disease) {
    if (incubating) {
      score -= 3;
      factors.push({
        mag: 3,
        text: `يحمل ${disease.nameAr} في فترة الحضانة — لم تظهر أعراضه بعد`,
      });
    } else {
      const drag = disease.severity * 10 + (illness.stage - 1) * 8;
      score -= drag;
      factors.push({
        mag: drag,
        text: `مريض بـ${disease.nameAr}${
          illness.stage >= 3
            ? ' — حالته حرجة'
            : illness.stage === 2
              ? ' — حالته تتفاقم'
              : ''
        } يخصم ${drag}`,
      });
    }
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const band: HealthView['band'] =
    score >= 80
      ? 'excellent'
      : score >= 60
        ? 'good'
        : score >= 40
          ? 'frail'
          : score >= 20
            ? 'poor'
            : 'critical';
  const bandAr =
    band === 'excellent'
      ? 'ممتازة'
      : band === 'good'
        ? 'جيدة'
        : band === 'frail'
          ? 'واهنة'
          : band === 'poor'
            ? 'ضعيفة'
            : 'حرجة';

  const sorted = [...factors].sort((a, b) => b.mag - a.mag);
  return {
    score,
    band,
    bandAr,
    factorsAr: sorted.map((f) => f.text),
    illness,
    disease,
    incubating,
  };
}

/** Month index derived from absolute game minutes (1440/day, 30 days/month). */
export function monthsFromGameMinutes(nowTotalGameMinutes: number): number {
  if (!Number.isFinite(nowTotalGameMinutes) || nowTotalGameMinutes <= 0) return 0;
  return Math.floor(nowTotalGameMinutes / (1440 * 30));
}

/** Work pace multiplier from illness alone (1 = fully able). */
export function sickWorkFactor(citizen: Citizen, totalMonths: number): number {
  const illness = citizen.illness ?? null;
  if (!illness) return 1;
  const def = DISEASE_BY_ID.get(illness.diseaseId);
  if (!def) return 1;
  if (isIncubating(illness, totalMonths)) return 0.9;
  if (illness.stage >= 3) return Math.min(def.productivityFactor, 0.2);
  if (illness.stage === 2) {
    return Math.max(0, Math.min(1, def.productivityFactor - 0.1));
  }
  return def.productivityFactor;
}

/**
 * Mega-audit Tier 1 (V1): how a citizen's illness must show on his BODY
 * in the living world — the world layer (peopleAgents) obeys this pure
 * function, so the body can never contradict the health data:
 * - no illness, or an illness still incubating (no symptoms yet — the
 *   body honestly shows nothing): 'none'.
 * - stage 1 (mild): he keeps his routine but walks slower — 'mild'.
 * - stage 2 (worsening): he leaves work for the clinic, then rests at
 *   home — 'clinic'.
 * - stage 3 (critical): he is bedridden at home — 'rest'.
 * walkPace derives from the disease's own sickWorkFactor, floored at
 * 0.5 so a critical patient's one trip home still completes.
 */
export type IllnessWorldMode = 'none' | 'mild' | 'clinic' | 'rest';

export interface IllnessWorldBehaviour {
  mode: IllnessWorldMode;
  /** 0 when healthy/incubating, else the illness stage 1..3. */
  stage: 0 | 1 | 2 | 3;
  diseaseNameAr: string | null;
  walkPace: number;
}

export function getIllnessWorldBehaviour(
  citizen: Citizen,
  totalMonths: number
): IllnessWorldBehaviour {
  const illness = citizen.illness ?? null;
  if (!illness) {
    return { mode: 'none', stage: 0, diseaseNameAr: null, walkPace: 1 };
  }
  const def = DISEASE_BY_ID.get(illness.diseaseId);
  if (!def || isIncubating(illness, totalMonths)) {
    return { mode: 'none', stage: 0, diseaseNameAr: null, walkPace: 1 };
  }
  const walkPace = Math.max(
    0.5,
    Math.min(1, sickWorkFactor(citizen, totalMonths))
  );
  if (illness.stage >= 3) {
    return { mode: 'rest', stage: 3, diseaseNameAr: def.nameAr, walkPace };
  }
  if (illness.stage === 2) {
    return { mode: 'clinic', stage: 2, diseaseNameAr: def.nameAr, walkPace };
  }
  return { mode: 'mild', stage: 1, diseaseNameAr: def.nameAr, walkPace };
}

/** Mean illness factor over a slot's workers (healthy workers count 1). */
export function healthFactorForWorkers(
  workers: readonly Citizen[],
  totalMonths: number
): number {
  if (workers.length === 0) return 1;
  let sum = 0;
  for (const w of workers) sum += sickWorkFactor(w, totalMonths);
  return sum / workers.length;
}

/**
 * E2 integration: the ONE pace factor both production engines use —
 * Prompt 9's living-standard factor (needs.ts) multiplied by the
 * illness factor. A healthy crew is bit-for-bit the Prompt 9 pace
 * (illness factor exactly 1); a sick worker's disease bends his
 * slot's pace by his disease's own productivityFactor.
 *
 * Mega-audit Tier 6 (F1): when the caller names the slot's theme, the
 * crew's EARNED skill in that profession multiplies in as well
 * (skills.ts — the skill half of the tools reference's
 * skill × tool-quality rule). A crew with no practice in the theme
 * contributes exactly 1, so unskilled production is unchanged.
 */
export function combinedPaceFactorForWorkers(
  workers: readonly Citizen[],
  totalMonths: number,
  themeId?: ThemeId | null
): number {
  if (workers.length === 0) return 1;
  return (
    livingFactorForWorkers(workers) *
    healthFactorForWorkers(workers, totalMonths) *
    skillFactorForWorkers(workers, themeId)
  );
}

// ── Clinic panel view (Inspector) ───────────────────────────────────────

export interface ClinicPanelView {
  hasClinic: boolean;
  staffed: boolean;
  degraded: boolean;
  stock: number;
  capacity: number;
  treatedLastMonth: number;
  waitingLastMonth: number;
  kingdomSick: number;
  blockerAr: string | null;
}

export function getClinicPanelView(input: {
  cubes: readonly Cube[];
  citizens: readonly Citizen[];
  health: HealthState;
  staffedSlots: ReadonlySet<string>;
  cubeId: number;
  slot: SlotIndex;
  totalMonths: number;
}): ClinicPanelView {
  const cube = input.cubes[input.cubeId];
  const key = clinicSlotKey(input.cubeId, input.slot);
  const themeId = cube
    ? input.slot === 0
      ? cube.themeId
      : cube.secondThemeId
    : null;
  const hasClinic = Boolean(cube) && cube?.owner === 'player' && themeId === 'clinic';
  const staffed = hasClinic && input.staffedSlots.has(key);
  const degraded = hasClinic && Boolean(cube?.degraded);
  const stock = hasClinic
    ? Math.max(0, Math.floor(input.health.clinicStock[key] ?? 0))
    : 0;
  const last = input.health.clinicLastMonth[key] ?? { treated: 0, waiting: 0 };
  const kingdomSick = input.citizens.filter(
    (c) => c.illness && !isIncubating(c.illness, input.totalMonths)
  ).length;

  let blockerAr: string | null = null;
  if (hasClinic) {
    if (degraded) {
      blockerAr = 'العيادة متدهورة لعجز الصيانة — لا تعالج حتى تُدفع صيانتها.';
    } else if (!staffed) {
      blockerAr = 'لا طبيب في العيادة — الدواء موجود لكن لا أحد يصفه للمرضى.';
    } else if (stock <= 0 && kingdomSick > 0) {
      blockerAr = 'نفد الدواء من العيادة — يُستورد شهريًا من مال الخزينة إن توفر.';
    }
  }

  return {
    hasClinic,
    staffed,
    degraded,
    stock,
    capacity: CLINIC_MEDICINE_CAPACITY,
    treatedLastMonth: last.treated,
    waitingLastMonth: last.waiting,
    kingdomSick,
    blockerAr,
  };
}

// ── CitizenCard health view ─────────────────────────────────────────────

export interface CitizenCardHealthView {
  score: number;
  bandAr: string;
  factorsAr: string[];
  illnessLineAr: string | null;
  treatmentLineAr: string | null;
}

export function formatCitizenCardHealth(
  citizen: Citizen,
  totalMonths: number,
  // B22: the treatment line quotes the LIVE fee, not the anchor.
  // Legacy callers without prices see the anchor fee (price index 1).
  prices?: PriceMap
): CitizenCardHealthView {
  const view = computeHealthView(citizen, totalMonths);
  let illnessLineAr: string | null = null;
  let treatmentLineAr: string | null = null;
  if (view.illness && view.disease) {
    const d = view.disease;
    if (view.incubating) {
      illnessLineAr = `يحمل عدوى ${d.nameAr} — في فترة الحضانة، لا أعراض بعد`;
    } else {
      illnessLineAr =
        `مريض بـ${d.nameAr} منذ ${view.illness.monthsSick} ` +
        `${view.illness.monthsSick === 1 ? 'شهر' : 'أشهر'} — ${d.symptomsAr} ` +
        `(${ILLNESS_ORIGIN_LABELS_AR[view.illness.origin]})`;
      treatmentLineAr =
        d.medicineUnits > 0
          ? view.illness.treatedMonths > 0
            ? `تلقّى العلاج في العيادة ${view.illness.treatedMonths} ${
                view.illness.treatedMonths === 1 ? 'مرة' : 'مرات'
              } — دواؤه ${d.medicineUnits} وحدة وكلفته ${derivedClinicFee(d, prices)} ذهب للشهر`
            : `يحتاج علاجًا في العيادة: ${d.medicineUnits} وحدة دواء و${derivedClinicFee(d, prices)} ذهبًا للشهر — لم يتلقَّ علاجًا بعد`
          : 'مرض خفيف يشفى بالراحة والوقت — لا يحتاج دواء العيادة';
    }
  }
  return {
    score: view.score,
    bandAr: view.bandAr,
    factorsAr: view.factorsAr,
    illnessLineAr,
    treatmentLineAr,
  };
}

// ── E2–E5: the monthly health pass ──────────────────────────────────────

export interface HealthPassSlice {
  citizens: Citizen[];
  cubes: Cube[];
  population: number;
  gold: number;
  citizenWealth: number;
  palaceOfPeople: PalaceOfPeople;
  peoplesBank: PeoplesBank;
  ledger: LedgerEntry[];
  day: number;
  health: HealthState;
  /**
   * B22: live bourse prices for the clinic fee. Absent -> anchor fees
   * (price index 1), so legacy callers keep bit-for-bit behaviour.
   */
  prices?: PriceMap;
}

export interface HealthMonthStats {
  newCases: number;
  contagionCases: number;
  recovered: number;
  treated: number;
  waiting: number;
  feesCollected: number;
  feesWaived: number;
  medicineUsed: number;
  medicineRestocked: number;
  restockCost: number;
  sickAtEnd: number;
  deathsNominated: number;
}

export interface HealthPassResult<S extends HealthPassSlice> {
  state: S;
  /** Citizens the disease kills this month — mortality executes them. */
  deathsNominated: Map<number, DiseaseId>;
  stats: HealthMonthStats;
  ledgerItems: Array<{ kind: LedgerKind; amount: number; labelAr: string }>;
}

const TREATED_RECOVERY: Record<number, number> = { 1: 0.95, 2: 0.6, 3: 0.35 };
const NATURAL_RECOVERY: Record<number, number> = { 1: 0.85, 2: 0.3, 3: 0.08 };

function constitutionFactor(attrsHealth: number): number {
  if (attrsHealth < 30) return 1.6;
  if (attrsHealth < 50) return 1.2;
  if (attrsHealth >= 70) return 0.7;
  return 1;
}

function roll(rng: () => number): number {
  const v = rng();
  return Number.isFinite(v) ? Math.max(0, Math.min(0.999999, v)) : 0.999999;
}

export function runHealthPass<S extends HealthPassSlice>(
  input: S,
  totalMonths: number,
  staffedSlots: ReadonlySet<string>,
  rng: () => number = Math.random
): HealthPassResult<S> {
  const T = Math.max(0, Math.trunc(totalMonths));
  const stats: HealthMonthStats = {
    newCases: 0,
    contagionCases: 0,
    recovered: 0,
    treated: 0,
    waiting: 0,
    feesCollected: 0,
    feesWaived: 0,
    medicineUsed: 0,
    medicineRestocked: 0,
    restockCost: 0,
    sickAtEnd: 0,
    deathsNominated: 0,
  };
  const ledgerItems: HealthPassResult<S>['ledgerItems'] = [];
  const deathsNominated = new Map<number, DiseaseId>();

  // ARCHITECTURE NOTE (hardening): illness truth lives in illnessById
  // for the whole pass — transferGold REPLACES citizen objects when it
  // moves wealth, so mutating illness on a citizen reference would
  // silently write to a stale object. Illness and memories are applied
  // onto the final citizen objects in one fold at the end.
  const illnessById = new Map<number, CitizenIllness>();
  for (const c of input.citizens) {
    if (c.illness) illnessById.set(c.id, { ...c.illness });
  }
  const illAtStart = new Map<number, CitizenIllness>();
  for (const [id, ill] of illnessById) illAtStart.set(id, ill);
  const memoryEvents: Array<{ citizenId: number; kind: 'fell_ill' | 'recovered' }> = [];

  let goldSlice: GoldStateSlice = {
    gold: Math.max(0, Math.floor(input.gold)),
    citizens: input.citizens.map((c) => ({
      ...c,
      attrs: { ...c.attrs },
      parentIds: c.parentIds
        ? ([c.parentIds[0], c.parentIds[1]] as [number, number])
        : null,
    })),
    citizenWealth: sumCitizenWealth(input.citizens),
    palaceOfPeople: {
      ...input.palaceOfPeople,
      gold: Math.max(0, Math.floor(input.palaceOfPeople.gold)),
      heldEstates: Math.max(
        0,
        Math.floor(input.palaceOfPeople.heldEstates ?? 0)
      ),
    },
    peoplesBank: input.peoplesBank,
    ledger: input.ledger,
    day: input.day,
  };
  const currentCitizens = (): Citizen[] => goldSlice.citizens ?? [];
  const citizenNow = (id: number): Citizen | undefined =>
    currentCitizens().find((c) => c.id === id);

  // Health state enters sanitized against the real map — forged stock
  // on non-clinic slots is dropped before it can do anything.
  const health = sanitizeHealthStateOnHydrate(input.health, input.cubes);
  const clinicSlots = listClinicSlots(input.cubes);
  const cubeById = new Map<number, Cube>();
  for (const cube of input.cubes) cubeById.set(cube.id, cube);

  // ── Step 1: restock medicine (treasury -> palace import sink) ──────
  for (const s of clinicSlots) {
    const key = clinicSlotKey(s.cubeId, s.slot);
    const current = health.clinicStock[key] ?? 0;
    const missing = CLINIC_MEDICINE_CAPACITY - current;
    if (missing <= 0) {
      health.clinicStock[key] = current;
      continue;
    }
    const affordable = Math.min(
      missing,
      Math.floor(goldSlice.gold / MEDICINE_IMPORT_PRICE)
    );
    if (affordable > 0) {
      const cost = affordable * MEDICINE_IMPORT_PRICE;
      const tx = transferGold(goldSlice, {
        from: 'treasury',
        to: 'palace',
        amount: cost,
        kind: 'materials',
        labelAr: 'استيراد أدوية للعيادات',
        exact: true,
        day: input.day,
      });
      if (tx.ok && tx.moved === cost) {
        goldSlice = tx.state;
        health.clinicStock[key] = current + affordable;
        stats.medicineRestocked += affordable;
        stats.restockCost += cost;
      } else {
        health.clinicStock[key] = current;
      }
    } else {
      health.clinicStock[key] = current;
    }
  }
  if (stats.restockCost > 0) {
    ledgerItems.push({
      kind: 'materials',
      amount: -stats.restockCost,
      labelAr: `استيراد أدوية للعيادات: ${stats.medicineRestocked} وحدة`,
    });
  }

  // ── Step 2: snapshot contagion sources (ill at pass start) ─────────
  const contagiousSources: Array<{ citizenId: number; illness: CitizenIllness }> = [];
  for (const [id, ill] of illAtStart) {
    const def = DISEASE_BY_ID.get(ill.diseaseId);
    if (def?.contagious) contagiousSources.push({ citizenId: id, illness: ill });
  }

  // ── Step 3: progression bookkeeping for the actively sick ──────────
  interface ActiveCase {
    citizenId: number;
    illness: CitizenIllness;
    def: DiseaseDef;
  }
  const activeCases: ActiveCase[] = [];
  for (const [id, ill] of illnessById) {
    const def = DISEASE_BY_ID.get(ill.diseaseId);
    if (!def) {
      illnessById.delete(id);
      continue;
    }
    if (isIncubating(ill, T)) continue; // still incubating: no progression
    ill.monthsSick += 1;
    activeCases.push({ citizenId: id, illness: ill, def });
  }

  // ── Step 4: treatment assignment (triage: sickest first) ───────────
  const clinicRuntime = clinicSlots.map((s) => {
    const key = clinicSlotKey(s.cubeId, s.slot);
    const cube = cubeById.get(s.cubeId);
    return {
      key,
      staffed: staffedSlots.has(key),
      degraded: Boolean(cube?.degraded),
      capacityLeft: CLINIC_PATIENTS_PER_MONTH,
      stock: health.clinicStock[key] ?? 0,
    };
  });
  const treatedIds = new Set<number>();
  const seekers = activeCases
    .filter((a) => a.def.medicineUnits > 0)
    .sort((a, b) => {
      const sevA = a.def.severity * 10 + a.illness.stage;
      const sevB = b.def.severity * 10 + b.illness.stage;
      if (sevB !== sevA) return sevB - sevA;
      if (b.illness.monthsSick !== a.illness.monthsSick) {
        return b.illness.monthsSick - a.illness.monthsSick;
      }
      return a.citizenId - b.citizenId;
    });

  const clinicLastMonth: HealthState['clinicLastMonth'] = {};
  for (const rt of clinicRuntime) {
    clinicLastMonth[rt.key] = { treated: 0, waiting: 0 };
  }

  for (const seeker of seekers) {
    const clinic = clinicRuntime.find(
      (rt) =>
        rt.staffed &&
        !rt.degraded &&
        rt.capacityLeft > 0 &&
        rt.stock >= seeker.def.medicineUnits
    );
    if (!clinic) {
      stats.waiting += 1;
      const firstStaffed = clinicRuntime.find((rt) => rt.staffed && !rt.degraded);
      if (firstStaffed) clinicLastMonth[firstStaffed.key].waiting += 1;
      continue;
    }
    clinic.stock -= seeker.def.medicineUnits;
    clinic.capacityLeft -= 1;
    health.clinicStock[clinic.key] = clinic.stock;
    clinicLastMonth[clinic.key].treated += 1;
    seeker.illness.treatedMonths += 1;
    treatedIds.add(seeker.citizenId);
    stats.treated += 1;
    stats.medicineUsed += seeker.def.medicineUnits;

    // Fee: patient first, then his adult household (spouse first) —
    // plan §25: treatment costs fall on the family. Whatever nobody
    // can pay is waived and COUNTED, never silently dropped.
    // B22: the fee is the live derived fee, not the anchor table.
    const fee = derivedClinicFee(seeker.def, input.prices);
    if (fee > 0) {
      const patient = citizenNow(seeker.citizenId);
      if (patient) {
        const shares: Array<{ citizenId: number; amount: number }> = [];
        let remaining = fee;
        const patientPay = Math.min(
          Math.max(0, Math.floor(patient.wealth)),
          remaining
        );
        if (patientPay > 0) {
          shares.push({ citizenId: patient.id, amount: patientPay });
          remaining -= patientPay;
        }
        if (remaining > 0) {
          const helpers = currentCitizens()
            .filter(
              (h) =>
                h.id !== patient.id &&
                h.householdId === patient.householdId &&
                ageYears(h, T) >= 18
            )
            .sort((a, b) => {
              const aSpouse = a.id === patient.spouseId ? 0 : 1;
              const bSpouse = b.id === patient.spouseId ? 0 : 1;
              if (aSpouse !== bSpouse) return aSpouse - bSpouse;
              return a.id - b.id;
            });
          for (const h of helpers) {
            if (remaining <= 0) break;
            const pay = Math.min(Math.max(0, Math.floor(h.wealth)), remaining);
            if (pay > 0) {
              shares.push({ citizenId: h.id, amount: pay });
              remaining -= pay;
            }
          }
        }
        const collected = fee - remaining;
        if (collected > 0 && shares.length > 0) {
          const tx = transferGold(goldSlice, {
            from: 'citizens',
            to: 'treasury',
            amount: collected,
            citizenShares: shares,
            kind: 'shop',
            labelAr: `رسوم علاج — ${patient.name}`,
            exact: true,
            day: input.day,
          });
          if (tx.ok && tx.moved === collected) {
            goldSlice = tx.state;
            stats.feesCollected += collected;
          } else {
            // Defensive: shares were computed from live wealth, so a
            // failure means the slice diverged — count the collected
            // part as waived rather than pretend it was collected.
            stats.feesWaived += collected;
          }
        }
        if (remaining > 0) stats.feesWaived += remaining;
      }
    }
  }
  health.clinicLastMonth = clinicLastMonth;
  if (stats.feesCollected > 0) {
    ledgerItems.push({
      kind: 'shop',
      amount: stats.feesCollected,
      labelAr: `رسوم علاج العيادات (${stats.treated} مريض)`,
    });
  }

  // ── Step 5: outcomes — recovery, complication, death nomination ────
  for (const kase of activeCases) {
    const illness = illnessById.get(kase.citizenId);
    const citizen = citizenNow(kase.citizenId);
    if (!illness || !citizen) continue;
    const def = kase.def;
    const treated = treatedIds.has(kase.citizenId);
    const constitution = Number.isFinite(citizen.attrs?.health)
      ? citizen.attrs.health
      : 50;
    const constitutionAdj =
      constitution >= 70 ? 0.1 : constitution < 30 ? -0.1 : 0;

    // Recovery
    let recoveryP: number;
    if (treated) {
      recoveryP = (TREATED_RECOVERY[def.severity] ?? 0.5) + constitutionAdj;
    } else if (def.id === 'malnutrition') {
      // Untreated malnutrition recovers only if the citizen actually
      // eats now — his real recent food history decides, not a dice
      // divorced from his life.
      const mean = meanNeedHistory7(citizen.needHistory7);
      recoveryP = mean !== null && mean >= 60 ? 0.5 : 0.05;
    } else {
      recoveryP = (NATURAL_RECOVERY[def.severity] ?? 0.3) + constitutionAdj;
    }
    if (illness.monthsSick > def.durationMonths[1]) {
      recoveryP += treated ? 0.3 : 0.05;
    }
    recoveryP = Math.max(0, Math.min(0.98, recoveryP));

    if (roll(rng) < recoveryP) {
      illnessById.delete(kase.citizenId);
      memoryEvents.push({ citizenId: kase.citizenId, kind: 'recovered' });
      stats.recovered += 1;
      continue;
    }

    // Complication (worsening) — treated cases worsen far less.
    const complicationP = def.complicationChance * (treated ? 0.4 : 1);
    if (roll(rng) < complicationP) {
      if (def.id === 'common_cold') {
        // A neglected cold descends into flu — named conversion.
        illness.diseaseId = 'flu';
        illness.stage = 1;
      } else if (def.id === 'flu' && illness.stage >= 2) {
        // Flu at its worst becomes pneumonia — named conversion.
        illness.diseaseId = 'pneumonia';
        illness.stage = 2;
      } else if (illness.stage < 3) {
        illness.stage = (illness.stage + 1) as 1 | 2 | 3;
      }
    }

    // Death nomination — only at critical stage, only through the
    // mortality pipeline (the caller executes it with cause 'disease').
    const currentDef = DISEASE_BY_ID.get(illness.diseaseId) ?? def;
    if (illness.stage >= 3 && currentDef.deathChanceMonthly > 0) {
      const age = ageYears(citizen, T);
      let p = currentDef.deathChanceMonthly;
      if (age >= 60) p *= 1.6;
      else if (age < 6) p *= 1.3;
      p *= constitutionFactor(constitution);
      if (treated) p *= 0.25;
      p = Math.max(0, Math.min(0.9, p));
      if (roll(rng) < p) {
        deathsNominated.set(kase.citizenId, illness.diseaseId);
      }
    }
  }

  // ── Step 6: onset from real causes (healthy citizens only) ─────────
  const citizensNow = currentCitizens();
  const householdSizes = new Map<number, number>();
  for (const c of citizensNow) {
    householdSizes.set(
      c.householdId,
      (householdSizes.get(c.householdId) ?? 0) + 1
    );
  }
  const newlyIll = new Set<number>();

  const contract = (
    citizenId: number,
    diseaseId: DiseaseId,
    origin: IllnessOrigin
  ) => {
    illnessById.set(citizenId, {
      diseaseId,
      contractedMonth: T,
      monthsSick: 0,
      stage: 1,
      treatedMonths: 0,
      origin,
    });
    memoryEvents.push({ citizenId, kind: 'fell_ill' });
    newlyIll.add(citizenId);
    stats.newCases += 1;
  };

  for (const c of citizensNow) {
    if (illnessById.has(c.id) || illAtStart.has(c.id) || deathsNominated.has(c.id)) continue;
    const age = ageYears(c, T);
    const constitution = Number.isFinite(c.attrs?.health) ? c.attrs.health : 50;
    const susc = constitutionFactor(constitution);
    const householdSize = householdSizes.get(c.householdId) ?? 1;
    const crowding = householdSize >= 5 ? 1.5 : c.homeCubeId === null ? 1.3 : 1;
    const meanNeed = meanNeedHistory7(c.needHistory7);

    // (a) Malnutrition — from his own recorded hunger, never a dice
    // divorced from his life: no deprivation history, no case.
    if (meanNeed !== null && meanNeed < 45) {
      const p = ((45 - meanNeed) / 45) * 0.5;
      if (roll(rng) < p) {
        contract(c.id, 'malnutrition', 'deprivation');
        continue;
      }
    }
    // (b) Work injury — heavy labour first, any work rarely.
    if (c.jobThemeId !== null) {
      const p = HEAVY_JOB_THEMES.has(c.jobThemeId) ? 0.02 : 0.002;
      if (roll(rng) < p) {
        contract(c.id, 'work_injury', 'work');
        continue;
      }
    }
    // (c) Hereditary asthma episode — only on an inherited weak
    // constitution (attrs descend from the parents, citizens.ts).
    if (constitution < WEAK_CONSTITUTION_THRESHOLD) {
      if (roll(rng) < 0.05) {
        contract(c.id, 'chronic_asthma', 'constitution');
        continue;
      }
    }
    // (d) Heat fever — the desert itself; outdoor heavy work doubles it.
    {
      let p = 0.008;
      if (c.jobThemeId !== null && HEAVY_JOB_THEMES.has(c.jobThemeId)) p *= 2.5;
      if (roll(rng) < p * susc) {
        contract(c.id, 'heat_fever', 'environment');
        continue;
      }
    }
    // (e) Flu — age-bent environmental exposure (household spread is
    // the contagion step below; this is the outside spark).
    {
      let p = 0.012 * susc * crowding;
      if (age >= 60 || age < 6) p *= 1.5;
      if (roll(rng) < p) {
        contract(c.id, 'flu', 'environment');
        continue;
      }
    }
    // (f) Common cold — the mildest spark.
    {
      const p = 0.03 * susc * crowding;
      if (roll(rng) < p) {
        contract(c.id, 'common_cold', 'environment');
        continue;
      }
    }
    // (g) Pneumonia as a direct spark — rare, elder/child-bent.
    {
      let p = 0.002 * susc;
      if (age >= 60 || age < 6) p *= 2;
      if (roll(rng) < p) {
        contract(c.id, 'pneumonia', 'environment');
        continue;
      }
    }
  }

  // ── Step 7: contagion along real links (household + workplace) ─────
  if (contagiousSources.length > 0) {
    const householdMembers = new Map<number, Citizen[]>();
    const coworkers = new Map<number, Citizen[]>();
    for (const c of citizensNow) {
      const hh = householdMembers.get(c.householdId) ?? [];
      hh.push(c);
      householdMembers.set(c.householdId, hh);
      if (c.jobCubeId !== null) {
        const cw = coworkers.get(c.jobCubeId) ?? [];
        cw.push(c);
        coworkers.set(c.jobCubeId, cw);
      }
    }
    for (const source of contagiousSources) {
      const def = DISEASE_BY_ID.get(source.illness.diseaseId);
      const sourceCitizen = citizenNow(source.citizenId);
      if (!def || !sourceCitizen) continue;
      const incubatingSource = isIncubating(source.illness, T);
      const contacts = new Map<number, { citizen: Citizen; household: boolean }>();
      for (const m of householdMembers.get(sourceCitizen.householdId) ?? []) {
        if (m.id !== source.citizenId) {
          contacts.set(m.id, { citizen: m, household: true });
        }
      }
      if (sourceCitizen.jobCubeId !== null) {
        for (const m of coworkers.get(sourceCitizen.jobCubeId) ?? []) {
          if (m.id !== source.citizenId && !contacts.has(m.id)) {
            contacts.set(m.id, { citizen: m, household: false });
          }
        }
      }
      for (const { citizen: contact, household } of contacts.values()) {
        if (
          illnessById.has(contact.id) ||
          illAtStart.has(contact.id) ||
          newlyIll.has(contact.id) ||
          deathsNominated.has(contact.id)
        ) {
          continue;
        }
        // Immunity from the contact's own derived health at pass start
        // (he carries no illness yet, so the view is his resistance).
        const view = computeHealthView(
          { ...contact, illness: illAtStart.get(contact.id) ?? null },
          T
        );
        let p = def.spreadChance * (incubatingSource ? 0.5 : 1);
        if (view.score >= 70) p *= 0.5;
        else if (view.score < 30) p *= 1.5;
        if (household) p *= 1.2;
        if (roll(rng) < Math.min(0.95, p)) {
          contract(contact.id, def.id, 'contagion');
          stats.contagionCases += 1;
        }
      }
    }
  }

  // ── Final fold: illness + memories onto the final citizens ─────────
  let finalCitizens: Citizen[] = currentCitizens().map((c): Citizen => {
    const ill = illnessById.get(c.id);
    return { ...c, illness: ill ? { ...ill } : null };
  });
  if (memoryEvents.length > 0) {
    const eventsByCitizen = new Map<number, Array<'fell_ill' | 'recovered'>>();
    for (const ev of memoryEvents) {
      const arr = eventsByCitizen.get(ev.citizenId) ?? [];
      arr.push(ev.kind);
      eventsByCitizen.set(ev.citizenId, arr);
    }
    finalCitizens = finalCitizens.map((c) => {
      const events = eventsByCitizen.get(c.id);
      if (!events) return c;
      let out = c;
      for (const kind of events) {
        out = addCitizenMemory(out, {
          month: T,
          kind,
          cubeId: null,
          amount: null,
        });
      }
      return out;
    });
  }

  stats.sickAtEnd = finalCitizens.filter(
    (c) => c.illness && !deathsNominated.has(c.id)
  ).length;
  stats.deathsNominated = deathsNominated.size;

  const nextState: S = {
    ...input,
    citizens: finalCitizens,
    gold: goldSlice.gold,
    citizenWealth: sumCitizenWealth(finalCitizens),
    palaceOfPeople: goldSlice.palaceOfPeople,
    health,
  };

  return { state: nextState, deathsNominated, stats, ledgerItems };
}
