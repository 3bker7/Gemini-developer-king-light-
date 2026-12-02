// ============================================================================
// V5 Prompt 10 — Decision-Layer FOUNDATION (amendment B12)
//
// The character-intelligence design (2026-11-27) diagnosed the core
// problem: citizens feel like "numbers and code moving" because their
// choices have no readable reason. This module is the foundation layer:
//
//   E5  MOOD — a short-term mood value per citizen derived ONLY from
//       that citizen's real Prompt 5 memories, decaying with memory age.
//       Pure function: same memories + same month => same mood, always.
//       It colours real decisions with SMALL bounded effects:
//         - monthly leisure (spending.ts): deep mourning skips leisure;
//           high celebration guarantees a favourite-venue visit attempt;
//         - monthly opinion drift (monthlyProcessor.ts): a bounded pull
//           of at most ±4 applied AFTER the untouched Prompt 5 drift.
//   E6  THE WHY-LINE — explainCitizenDrive() exposes the actual drive
//       weights (food / work / prayer / leisure / family / rest) computed
//       from the SAME real state the monthly systems consume (the real
//       food score from needs.ts, real employment, real traits, real
//       mood, real family links), and builds one Arabic sentence from
//       the argmax. The harness proves the cited factor IS the argmax —
//       the line can never become a decorative template.
//
// Full depth (life goals, initiative, gossip) stays with Prompts 15/19
// and post-20 per the plan; this is deliberately only the foundation.
// ============================================================================

import { ageYears } from './citizens';
import { getFamilyView } from './family';
import { aggregateDailyFood, resolvePreferredLeisureTheme } from './needs';
import { TRAIT_LABELS_AR } from './personality';
import { STRINGS } from './strings';
import type {
  Citizen,
  CitizenMemoryKind,
  Cube,
  GameState,
} from './types';

/**
 * Prompt 5 traits are categorical poles, not numbers. The drive weights
 * need a numeric reading, so each pole maps to an explicit strength on
 * a 0-100 scale — positive pole 90, balanced 50, negative pole 20. This
 * mapping is the ONLY numeric reading of traits in the decision layer
 * and is exported so the harness can pin it.
 */
// Mega-audit Tier 2 (S2): strength values for all FIVE steps of each
// axis (mild steps interpolate between the pole and balanced values).
export const TRAIT_STRENGTH = {
  ambition: { ambitious: 90, driven: 70, balanced: 50, easygoing: 35, content: 20 },
  piety: { devout: 90, observant: 70, balanced: 50, casual: 35, lax: 20 },
  sociability: { social: 90, friendly: 70, balanced: 50, reserved: 35, loner: 20 },
} as const;

// ---------------------------------------------------------------------------
// E5: Mood
// ---------------------------------------------------------------------------

/**
 * Mood weight per memory kind. Signs follow the event's real meaning in
 * the citizen's life; magnitudes are bounded so one ordinary month can
 * never swing a citizen from ecstasy to despair. Prayer scales with the
 * citizen's own piety trait (a devout citizen is genuinely lifted by
 * attending; a less devout one only mildly).
 */
export const MOOD_MEMORY_WEIGHTS: Record<CitizenMemoryKind, number> = {
  married: 25,
  child_born: 20,
  got_housing: 20,
  job_gained: 15,
  land_bought: 15,
  prayer_attended: 5,
  job_lost: -20,
  land_denied: -12,
  death_in_family: -40,
  // V5 Prompt 12: falling ill weighs on the mood; recovery lifts it.
  fell_ill: -15,
  recovered: 12,
};

/** Mood halves every month of memory age (memories are monthly grain). */
export const MOOD_DECAY_PER_MONTH = 0.5;

export const MOOD_MIN = -100;
export const MOOD_MAX = 100;

/** Below this, a citizen is in mourning and skips monthly leisure. */
export const MOOD_MOURNING_THRESHOLD = -50;
/** At or above this, a citizen celebrates (favourite-venue guarantee). */
export const MOOD_CELEBRATION_THRESHOLD = 60;
/** Max opinion pull mood may apply per month (applied after Prompt 5 drift). */
export const MOOD_OPINION_PULL_MAX = 4;

function moodWeightFor(
  citizen: Pick<Citizen, 'traits'>,
  kind: CitizenMemoryKind
): number {
  if (kind === 'prayer_attended') {
    // S2: the lift scales with the citizen's own piety step — the devout
    // are lifted most, the observant somewhat, everyone else the base.
    if (citizen.traits.piety === 'devout') return 10;
    if (citizen.traits.piety === 'observant') return 7;
    return MOOD_MEMORY_WEIGHTS[kind];
  }
  return MOOD_MEMORY_WEIGHTS[kind];
}

/**
 * THE mood function — pure in (citizen.memories, citizen.traits,
 * totalMonths). No randomness, no hidden state, no other citizen's data.
 * With no memories the mood is exactly 0 (neutral), and any single
 * memory's contribution decays toward 0 as months pass.
 */
export function computeCitizenMood(
  citizen: Pick<Citizen, 'memories' | 'traits'>,
  totalMonths: number
): number {
  const month = Math.max(0, Math.trunc(totalMonths));
  let sum = 0;
  for (const memory of citizen.memories) {
    const ageMonths = Math.max(0, month - memory.month);
    const decay = Math.pow(MOOD_DECAY_PER_MONTH, ageMonths);
    sum += moodWeightFor(citizen, memory.kind) * decay;
  }
  const rounded = Math.round(sum);
  return Math.max(MOOD_MIN, Math.min(MOOD_MAX, rounded));
}

export function moodBandAr(mood: number): string {
  if (mood >= 40) return 'سعيد';
  if (mood >= 15) return 'راضٍ';
  if (mood > -15) return 'عادي';
  if (mood > -40) return 'متضايق';
  return 'حزين';
}

/** Bounded opinion pull for a mood value: round(mood / 25), clamped ±4. */
export function moodOpinionPull(mood: number): number {
  const pull = Math.round(mood / 25);
  return Math.max(-MOOD_OPINION_PULL_MAX, Math.min(MOOD_OPINION_PULL_MAX, pull));
}

// ---------------------------------------------------------------------------
// E6: Drive weights + the why-line
// ---------------------------------------------------------------------------

export type CitizenDriveFactor =
  | 'food'
  | 'work'
  | 'prayer'
  | 'leisure'
  | 'family'
  | 'rest';

export const DRIVE_FACTOR_ORDER: CitizenDriveFactor[] = [
  'food',
  'work',
  'prayer',
  'leisure',
  'family',
  'rest',
];

export const DRIVE_FACTOR_LABEL_AR: Record<CitizenDriveFactor, string> = {
  food: 'الطعام',
  work: 'العمل',
  prayer: 'العبادة',
  leisure: 'الترفيه',
  family: 'الأسرة',
  rest: 'الراحة',
};

export interface CitizenDriveExplanation {
  /** The inspectable weights that produced the line — the real numbers. */
  weights: Record<CitizenDriveFactor, number>;
  topFactor: CitizenDriveFactor;
  /** The citizen's real food score (needs.ts) behind the food weight. */
  foodScore: number;
  /** The citizen's mood (pure function of his memories) at this month. */
  mood: number;
  moodBandAr: string;
  /** One Arabic sentence naming the top factor with its real specifics. */
  lineAr: string;
}

function clampWeight(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

function hasMosque(cubes: Cube[]): boolean {
  return cubes.some(
    (c) =>
      c.owner === 'player' &&
      (c.themeId === 'mosque' || c.secondThemeId === 'mosque')
  );
}

/**
 * Compute the drive weights from real state and explain the top one.
 *
 * Weight sources (all real, all inspectable; trait strengths come from
 * TRAIT_STRENGTH above):
 *   food    = 100 - the citizen's actual daily food score (needs.ts
 *             aggregate over the live warehouse/population). Hunger is
 *             the loudest drive exactly when food is actually scarce.
 *   work    = employed: 20 + ambitionStrength*0.4 (his real job occupies
 *             him); jobless adult/youth (14+): 70 (the search dominates);
 *             child: 0 (children do not work — schedules enforce it).
 *   prayer  = pietyStrength * 0.8, but only when a mosque actually
 *             exists to go to; without one the drive cannot be acted on
 *             and reads 0.
 *   leisure = sociabilityStrength*0.5 + 25 when he has a real preferred
 *             venue (Prompt 6) + mood/5 (bounded ±20 — mood colours,
 *             never decides alone).
 *   family  = 30 for a living spouse + 8 per living child (cap 24) +
 *             20 when a family memory (marriage/birth) is within the
 *             last 2 months — his family is on his mind because his
 *             life actually just changed.
 *   rest    = elder 45; health < 30 -> 50; child 20; otherwise 10.
 *
 * The returned line cites the argmax factor with that factor's real
 * specifics (job theme name, venue name, spouse's name, health value).
 * Ties break by DRIVE_FACTOR_ORDER so the explanation is deterministic.
 */
export function explainCitizenDrive(
  citizen: Citizen,
  state: Pick<
    GameState,
    'citizens' | 'cubes' | 'warehouse' | 'population' | 'totalMonths' | 'eternalRecord'
  >
): CitizenDriveExplanation {
  const totalMonths = state.totalMonths;
  const age = ageYears(citizen, totalMonths);
  const mood = computeCitizenMood(citizen, totalMonths);

  const foodAgg = aggregateDailyFood({
    warehouse: state.warehouse,
    population: state.population,
    citizens: state.citizens,
    totalMonths,
  });
  const foodScore = foodAgg.scores.get(citizen.id) ?? 100;

  const employed = citizen.jobCubeId !== null && citizen.jobThemeId !== null;
  const workWeight =
    age < 14
      ? 0
      : employed
        ? 20 + TRAIT_STRENGTH.ambition[citizen.traits.ambition] * 0.4
        : 70;

  const mosqueExists = hasMosque(state.cubes);
  const prayerWeight = mosqueExists
    ? TRAIT_STRENGTH.piety[citizen.traits.piety] * 0.8
    : 0;

  const preferredTheme = resolvePreferredLeisureTheme(citizen, state.cubes);
  const leisureWeight =
    TRAIT_STRENGTH.sociability[citizen.traits.sociability] * 0.5 +
    (preferredTheme !== null ? 25 : 0) +
    mood / 5;

  const family = getFamilyView(
    citizen,
    state.citizens,
    state.eternalRecord,
    totalMonths
  );
  const livingChildren = family.children.filter((ch) => ch.alive).length;
  const recentFamilyMemory = citizen.memories.some(
    (m) =>
      (m.kind === 'married' || m.kind === 'child_born') &&
      totalMonths - m.month <= 2
  );
  const familyWeight =
    (family.spouse ? 30 : 0) +
    Math.min(24, livingChildren * 8) +
    (recentFamilyMemory ? 20 : 0);

  const restWeight =
    age >= 60 ? 45 : citizen.attrs.health < 30 ? 50 : age < 14 ? 20 : 10;

  const weights: Record<CitizenDriveFactor, number> = {
    food: clampWeight(100 - foodScore),
    work: clampWeight(workWeight),
    prayer: clampWeight(prayerWeight),
    leisure: clampWeight(leisureWeight),
    family: clampWeight(familyWeight),
    rest: clampWeight(restWeight),
  };

  let topFactor: CitizenDriveFactor = DRIVE_FACTOR_ORDER[0];
  for (const factor of DRIVE_FACTOR_ORDER) {
    if (weights[factor] > weights[topFactor]) topFactor = factor;
  }

  // Mega-audit Tier 5 (E1): each drive line carries a second phrasing
  // chosen by the band of a REAL value already computed above (food
  // score, job tenure, personal wealth, age, health) — two citizens
  // with the same top drive but different lives no longer read
  // byte-identical, and the wording changes only when their state does.
  let lineAr: string;
  switch (topFactor) {
    case 'food':
      lineAr =
        foodScore < 40
          ? `أكثر ما يشغله الآن: تأمين طعامه — رضاه عن الطعام ${Math.round(foodScore)} من 100، وكلما قلّ الطعام المتاح ازداد انشغاله به`
          : `أكثر ما يشغله الآن: طعامه — رضاه عن الطعام ${Math.round(foodScore)} من 100، ويشغله أن يتحسّن ما يأكله`;
      break;
    case 'work': {
      const monthsInJob =
        employed && typeof citizen.jobSinceMonth === 'number'
          ? Math.max(0, totalMonths - citizen.jobSinceMonth)
          : 0;
      lineAr = employed
        ? monthsInJob >= 6
          ? `أكثر ما يشغله الآن: عمله في ${citizen.jobThemeId ? STRINGS.themes[citizen.jobThemeId].name : 'عمله'} — صار من أهل المكان بعد ${monthsInJob} شهراً فيه`
          : `أكثر ما يشغله الآن: عمله في ${citizen.jobThemeId ? STRINGS.themes[citizen.jobThemeId].name : 'عمله'} — هو ${TRAIT_LABELS_AR.ambition[citizen.traits.ambition]} ويركّز على كسبه وتقدّمه`
        : citizen.wealth < 20
          ? 'أكثر ما يشغله الآن: البحث عن عمل — لا وظيفة له حاليًا وماله شحيح، والعمل أول ما يفكر فيه'
          : 'أكثر ما يشغله الآن: البحث عن عمل — لا وظيفة له حاليًا، والعمل أول ما يفكر فيه';
      break;
    }
    case 'prayer':
      lineAr =
        age >= 60
          ? `أكثر ما يشغله الآن: العبادة — هو ${TRAIT_LABELS_AR.piety[citizen.traits.piety]} وفي عمره صارت صلاة المسجد راحته الأولى`
          : `أكثر ما يشغله الآن: العبادة — هو ${TRAIT_LABELS_AR.piety[citizen.traits.piety]} ويحرص على الذهاب إلى المسجد`;
      break;
    case 'leisure':
      lineAr = preferredTheme
        ? `أكثر ما يشغله الآن: قضاء وقت طيب في ${STRINGS.themes[preferredTheme].name} — مكانه المفضل الذي يرتاده فعلًا`
        : `أكثر ما يشغله الآن: الخروج والاختلاط بالناس — هو ${TRAIT_LABELS_AR.sociability[citizen.traits.sociability]} ويحب أجواء المملكة`;
      break;
    case 'family': {
      const bits: string[] = [];
      if (family.spouse) bits.push(`${family.spouse.relationAr} ${family.spouse.name}`);
      if (livingChildren > 0) bits.push(`${livingChildren} من الأبناء`);
      lineAr = `أكثر ما يشغله الآن: أسرته — ${bits.length > 0 ? bits.join(' و') : 'أهل بيته'}${recentFamilyMemory ? '، وحدث عائلي قريب ما زال في باله' : ''}`;
      break;
    }
    case 'rest':
      lineAr =
        age >= 75
          ? 'أكثر ما يشغله الآن: الراحة — بلغ من العمر مبلغاً، والهدوء صار حاجته الأولى'
          : age >= 60
            ? 'أكثر ما يشغله الآن: الراحة — تقدّم في السنّ ويحتاج إلى الهدوء أكثر من أي شيء'
            : citizen.attrs.health < 15
              ? `أكثر ما يشغله الآن: الراحة — صحته ضعيفة جداً (${citizen.attrs.health}) وتستنزفه الأيام`
              : `أكثر ما يشغله الآن: الراحة — صحته ضعيفة (${citizen.attrs.health}) وتستنزفه الأيام`;
      break;
  }

  if (mood <= MOOD_MOURNING_THRESHOLD) {
    lineAr += ' — وهو حزين هذه الأيام، فتغلبه الهموم على كل شيء';
  } else if (mood >= MOOD_CELEBRATION_THRESHOLD) {
    lineAr += ' — وهو في أحسن أحواله هذه الأيام';
  }

  return {
    weights,
    topFactor,
    foodScore,
    mood,
    moodBandAr: moodBandAr(mood),
    lineAr,
  };
}
