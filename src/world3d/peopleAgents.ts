import * as THREE from 'three';
import type { CitizenInfo, CitizenRoleId } from '../components/CitizenCard';
import {
  CAMP_CAPACITY,
  CAMP_CITIZEN_CARD_TEXT_AR,
  computeCampToHouseWalk,
} from '../game/arrivalCamp';
import { ageYears } from '../game/citizens';
import { CLOCK_CONSTANTS } from '../game/clock';
import { THEMES } from '../game/constants';
import { computeCitizenMood, moodBandAr } from '../game/decisions';
import {
  getIllnessWorldBehaviour,
  type IllnessWorldMode,
} from '../game/health';
import { FEMALE_NAMES, MALE_NAMES } from '../game/names';
import { generateTraits } from '../game/personality';
import {
  getCitizenRenderWardrobe,
  wardrobeRenderKey,
} from '../game/wardrobe';
import { findPalaceCube, makeSlotKey } from '../game/production';
import {
  getCitizenShift,
  getSchedulePhase,
  type SchedulePhase,
  type ScheduleStateView,
} from '../game/schedules';
import type {
  ActivePrayerSession,
  ArrivalCamp,
  Citizen,
  Cube,
  EstateRecord,
  SlotIndex,
  ThemeId,
} from '../game/types';
import {
  type AnchorPoint,
  type BuildingAnchors,
  getBuildingAnchors,
  isPointInsideAnyBuildingFootprint,
  isPointOverWater,
  WALKABLE_FIELD_THEMES,
} from './anchors';
import {
  buildStreetGrid,
  computeStreetPath,
  isCellWalkable,
  type StreetGrid,
} from './streetPathing';
import {
  cellToWorldCenter,
  getTerrainHeightAt,
  WATER_SURFACE_Y,
  worldToCell,
} from './worldMath';

export type { CitizenInfo, CitizenRoleId };

const MAX_VISIBLE_AGENTS = 36;
const ADULT_MESH_SCALE = 1.6;
const CHILD_RELATIVE_SCALE = 0.6;
const ENTER_DOOR_DURATION = 0.2; // 200ms step-forward shrink into front door

// Amendment 6-B (B2): Closed-interior service buildings where citizens enter through the door
// during timed sessions (staff shifts, school classes, leisure/break visits) instead of standing outside.
// Open-air venues (garden, palace, grand_market, shop storefront) & outdoor/craft workplaces stay visible.
export const INDOOR_SERVICE_THEMES: ReadonlySet<ThemeId> = new Set<ThemeId>([
  'clinic',
  'school',
  'theater',
  'mosque',
  'restaurant',
  'cafe',
  'hotel',
  'trade_office',
]);

type RoutineState =
  | 'AT_HOME'
  | 'ENTERING_HOME'
  | 'ENTERING_BUILDING'
  | 'TO_WORK'
  | 'WORKING'
  | 'TO_BREAK'
  | 'ON_BREAK'
  | 'TO_HOME'
  | 'PLAYING'
  | 'PATROL'
  | 'WAITING'
  | 'TO_PRAYER'
  | 'ENTERING_MOSQUE'
  | 'PRAYING'
  | 'RETURNING_FROM_PRAYER'
  // Mega-audit Tier 1 (V1): a stage-2 patient walking to the clinic,
  // then inside it ('AT_CLINIC' is the indoor session state, entered
  // through the shared door-entry animation like any service building).
  | 'TO_CLINIC'
  | 'AT_CLINIC'
  // Mega-audit Tier 1 (V5): an heir standing at the family home while
  // the estate settlement is staged in the world.
  | 'GATHERING';

interface DoorAnchor {
  cubeId: number;
  themeId: ThemeId;
  doorstep: AnchorPoint;
  faceTarget: AnchorPoint;
}

type BreakThemeId =
  | 'mosque'
  | 'restaurant'
  | 'cafe'
  | 'garden'
  | 'grand_market'
  | 'shop'
  | 'theater'
  | 'palace';

export interface HomeAnchorSpot {
  cubeId: number;
  doorstep: AnchorPoint;
  faceTarget: AnchorPoint;
  approachOffset: { dRow: number; dCol: number };
}

export interface WorkAnchorSpot {
  cubeId: number;
  themeId: ThemeId;
  doorstep: AnchorPoint;
  workSpots: AnchorPoint[];
  faceTarget: AnchorPoint;
  approachOffset: { dRow: number; dCol: number };
}

export interface BreakAnchorSpot {
  cubeId: number;
  themeId: BreakThemeId;
  doorstep: AnchorPoint;
  faceTarget: AnchorPoint;
  approachOffset: { dRow: number; dCol: number };
}

/** Articulated limb pivots of the Round-1 humanoid citizen model. */
export interface AgentLimbs {
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
}

interface LivingAgent {
  id: number;
  citizenId: number | null;
  name: string;
  isFemale: boolean;
  role: CitizenRoleId;
  /** V5 Prompt 8: last rendered wardrobe key — a change rebuilds the mesh. */
  wardrobeKey: string;
  group: THREE.Group;
  bodyPivot: THREE.Group;
  castingPivot: THREE.Group | null;
  limbs: AgentLimbs;
  x: number;
  z: number;
  waypoints: AnchorPoint[];
  waypointIdx: number;
  pathReachable: boolean;
  speed: number;
  state: RoutineState;
  lastSchedulePhase: SchedulePhase;
  stateTimer: number;
  enterDoorTimer: number;
  enterStartX: number;
  enterStartZ: number;
  walkPhase: number;
  workPhase: number;
  workSpotIdx: number;
  workSpotSwitchTimer: number;
  homeSpot: HomeAnchorSpot;
  workSpot: WorkAnchorSpot | null;
  activeBreakSpot: BreakAnchorSpot | null;
  targetThemeId: ThemeId | null;
  activeFaceTarget: AnchorPoint | null;
  // Mega-audit Tier 1 (V4): 'venue' = a child who joined his parents at
  // their evening break venue (activeBreakSpot carries the venue).
  playKind: 'house' | 'school' | 'garden' | 'venue';
  patrolStep: number;
  patrolAtPalace: boolean;
  // V5 Prompt 2 Element 2: Prayer mosque flow state
  prayerSessionId: number | null;
  prayerMosqueSpot: BreakAnchorSpot | null;
  prayerTimer: number;
  prayerReturnTarget: 'work' | 'break' | 'home' | 'school' | null;
  // Amendment 6-B (B2): Shared indoor service-building entry state
  activeDoorAnchor: DoorAnchor | null;
  pendingIndoorState: 'WORKING' | 'ON_BREAK' | 'PLAYING' | 'AT_CLINIC' | null;
  pendingIndoorDuration: number;
  insideBuilding: boolean;
  // Mega-audit Tier 1 (V1/V2): the agent's world-visible truth, refreshed
  // from the bound citizen on every sync — illness mode/stage (health.ts),
  // his OWN mood band (decisions.ts), and the pace/posture they imply.
  illnessMode: IllnessWorldMode;
  illnessStage: 0 | 1 | 2 | 3;
  clinicSpot: DoorAnchor | null;
  clinicVisitDay: number;
  moodBand: 'celebrating' | 'mourning' | 'neutral';
  paceFactor: number;
  stoop: number;
  // Mega-audit Tier 1 (V5): while staged at an inheritance settlement,
  // the truthful destination line for this agent's card.
  gatheringText: string | null;
  // Floating status marker (illness cross / mood jewel) above the head.
  statusMarker: THREE.Group | null;
  statusMarkerKind: string;
}

const CAMP_AGENT_ID_OFFSET = 100000;

// Mega-audit Tier 1 (V7): reserved agent id for the advisor's figure —
// far above any citizen id and distinct from camp agent ids.
const ADVISOR_AGENT_ID = 999999;

interface CampAgent {
  agentId: number;
  citizenId: number;
  name: string;
  role: CitizenRoleId;
  group: THREE.Group;
  bodyPivot: THREE.Group;
  limbs: AgentLimbs;
  x: number;
  z: number;
  mode: 'CAMPING' | 'WALKING_TO_HOUSE' | 'ENTERING_NEW_HOUSE';
  campCubeId: number;
  houseCubeId: number | null;
  waypoints: AnchorPoint[];
  waypointIdx: number;
  faceTarget: AnchorPoint;
  walkPhase: number;
  enterDoorTimer: number;
  enterStartX: number;
  enterStartZ: number;
  speed: number;
}

const ROLE_LABELS_AR: Record<CitizenRoleId, string> = {
  farmer: 'مزارع',
  fisher: 'صياد',
  miner: 'عامل منجم',
  woodcutter: 'حطّاب',
  baker: 'خبّاز',
  miller: 'طحّان',
  shopkeeper: 'تاجر',
  manager: 'إداري',
  man: 'مواطن',
  woman: 'مواطنة',
  child: 'طفل',
  elder: 'شيخ كبير',
  police: 'حارس أمن داخلي',
};

// Element 4.1 & 4.2: Complete per-theme truthful text tables for ALL 29 ThemeIds (zero generic fallback)
export const WAITING_NO_PATH_TEXT = 'ينتظر — لا يوجد طريق سالك الآن';
export const AT_HOME_TEXT = 'في بيته يستريح';
export const SLEEPING_AT_HOME_TEXT = 'نائم في بيته';
export const TO_PRAYER_TEXT = 'في طريقه إلى المسجد للصلاة';
export const PRAYING_IN_MOSQUE_TEXT = 'يصلّي في المسجد';
export const RETURNING_FROM_PRAYER_TEXT = 'عائد من الصلاة';

export const THEME_GOING_TEXT: Record<ThemeId, string> = {
  palace: 'في طريقه إلى ساحة قصر الحاكم',
  wheat_farm: 'في طريقه إلى مزرعة القمح',
  farm: 'في طريقه إلى مزرعته',
  orchard: 'في طريقه إلى بستان الفواكه',
  pasture: 'في طريقه إلى المرعى',
  sea: 'في طريقه إلى شاطئ البحر',
  well: 'في طريقه إلى بئر الماء',
  bakery: 'في طريقه إلى المخبز',
  mill: 'في طريقه إلى الطاحونة',
  restaurant: 'في طريقه إلى المطعم',
  cafe: 'في طريقه إلى المقهى',
  cotton_farm: 'في طريقه إلى مزرعة القطن',
  flax_farm: 'في طريقه إلى مزرعة الكتان',
  weaver: 'في طريقه إلى ورشة النسيج',
  clothing_factory: 'في طريقه إلى مصنع الملابس',
  // Chain Step 3, chain-plan element 5 (leather → shoes): the tanner
  // and the shoemaker walk to their own workshops.
  tannery: 'في طريقه إلى الدباغة',
  shoe_workshop: 'في طريقه إلى ورشة الأحذية',
  blacksmith: 'في طريقه إلى ورشة الحدّاد',
  carpenter: 'في طريقه إلى المنجرة',
  clothing_shop: 'في طريقه إلى محل الملابس',
  forest: 'في طريقه إلى غابة الأخشاب',
  quarry: 'في طريقه إلى محجر الحجر',
  iron_mine: 'في طريقه إلى منجم الحديد',
  copper_mine: 'في طريقه إلى منجم النحاس',
  gold_mine: 'في طريقه إلى منجم الذهب',
  gem_mine: 'في طريقه إلى منجم الأحجار الكريمة',
  oil_well: 'في طريقه إلى بئر البترول',
  house: 'في طريقه إلى بيته',
  warehouse_bldg: 'في طريقه إلى مخزن المدينة',
  workshop: 'في طريقه إلى الورشة',
  jeweler: 'في طريقه إلى صائغ المجوهرات',
  shop: 'في طريقه إلى المحل التجاري',
  grand_market: 'في طريقه إلى سوق المدينة',
  trade_office: 'في طريقه إلى مكتب التجارة',
  hotel: 'في طريقه إلى الفندق',
  mosque: 'في طريقه إلى المسجد',
  theater: 'في طريقه إلى المسرح',
  garden: 'في طريقه إلى الحديقة',
  clinic: 'في طريقه إلى العيادة',
  school: 'في طريقه إلى المدرسة',
  cemetery: 'في طريقه إلى المقبرة لزيارة قبر عزيز',
};

export const THEME_ARRIVED_TEXT: Record<ThemeId, string> = {
  palace: 'في ساحة قصر الحاكم',
  wheat_farm: 'يحصد سنابل القمح في الحقل',
  farm: 'يحرث أرض مزرعته',
  orchard: 'يقطف الثمار في بستان الفواكه',
  pasture: 'يرعى المواشي داخل المرعى',
  sea: 'يصيد على شاطئ البحر',
  well: 'يستقي الماء من بئر الماء',
  bakery: 'يخبز الخبز عند باب المخبز',
  mill: 'يطحن القمح عند حجر الرحى',
  restaurant: 'يجهّز الطعام داخل المطعم',
  cafe: 'يعدّ المشروبات داخل المقهى',
  cotton_farm: 'يقطف لوز القطن في الحقل',
  flax_farm: 'يقطف زهر الكتان في الحقل',
  weaver: 'ينسج القماش على النول',
  clothing_factory: 'يخيط الملابس عند ماكينة الخياطة',
  tannery: 'يدبغ الجلود في أحواض الدباغة',
  shoe_workshop: 'يصنع الأحذية في ورشته',
  blacksmith: 'يطرق الحديد على السندان',
  carpenter: 'ينشر الخشب ويصنع الأدوات',
  clothing_shop: 'يبيع الملابس عند واجهة محل الملابس',
  forest: 'يجمع الأخشاب عند طرف الغابة',
  quarry: 'يقطع الحجارة عند مدخل المحجر',
  iron_mine: 'يستخرج الخام عند مدخل منجم الحديد',
  copper_mine: 'يستخرج الخام عند مدخل منجم النحاس',
  gold_mine: 'يستخرج التبر عند مدخل منجم الذهب',
  gem_mine: 'يفرز الجواهر عند مدخل منجم الأحجار الكريمة',
  oil_well: 'يراقب الضخ عند مدخل بئر البترول',
  house: AT_HOME_TEXT,
  warehouse_bldg: 'ينظّم البضائع عند باب مخزن المدينة',
  workshop: 'يصنع الأدوات عند مدخل الورشة',
  jeweler: 'يعرض الحلي عند باب صائغ المجوهرات',
  shop: 'يبيع البضائع عند واجهة المحل التجاري',
  grand_market: 'يدير التجارة عند بوابة سوق المدينة',
  trade_office: 'يتابع الصفقات داخل مكتب التجارة',
  hotel: 'يستقبل ضيوف الفندق بالداخل',
  mosque: 'يصلّي ويطمئن داخل المسجد',
  theater: 'ينظّم العرض داخل المسرح',
  garden: 'يستريح بين أشجار الحديقة',
  clinic: 'يساعد المرضى داخل العيادة',
  school: 'يعلّم التلاميذ داخل المدرسة',
  cemetery: 'يزور قبر عزيز عليه في المقبرة',
};

/**
 * Mega-audit Tier 5 (E2): a SECOND truthful working line per theme.
 * The audit counted exactly one working line per theme, so every
 * worker at every bakery read identically. formatAgentSpeechVariant
 * now rotates three truthful phrasings per citizen/day: the two
 * authored lines plus a place frame built from THEME_GOING_TEXT
 * (registry-canonical place names — Tier 5 T5).
 */
export const THEME_ARRIVED_TEXT_2: Record<ThemeId, string> = {
  palace: 'يدير شؤون القصر من ساحته',
  wheat_farm: 'يعتني بسنابل القمح في الحقل',
  farm: 'يسقي الخضروات في مزرعته',
  orchard: 'يعتني بأشجار الفواكه في البستان',
  pasture: 'يطعم المواشي داخل المرعى',
  sea: 'يرمي شباكه في البحر',
  well: 'يملأ الدلاء من بئر الماء',
  bakery: 'يراقب أرغفة الخبز في الفرن',
  mill: 'يدير حجر الرحى في الطاحونة',
  restaurant: 'يقدّم الوجبات داخل المطعم',
  cafe: 'يقدّم المشروبات داخل المقهى',
  cotton_farm: 'يجمع القطن في الحقل',
  flax_farm: 'يجمع الكتان في الحقل',
  weaver: 'يغزل الخيوط على النول',
  clothing_factory: 'يراقب ماكينات الخياطة في المصنع',
  tannery: 'ينقع الجلود في أحواض الدباغة',
  shoe_workshop: 'يخيط الأحذية على القالب',
  blacksmith: 'يشحذ الأدوات على حجر الجلخ',
  carpenter: 'يصقل الخشب بالفارة',
  clothing_shop: 'يرتّب الملابس عند واجهة محل الملابس',
  forest: 'يقطع الأخشاب عند طرف الغابة',
  quarry: 'يكسر الحجارة عند مدخل المحجر',
  iron_mine: 'يحمل خام الحديد عند مدخل المنجم',
  copper_mine: 'يحمل خام النحاس عند مدخل المنجم',
  gold_mine: 'يغربل التبر عند مدخل منجم الذهب',
  gem_mine: 'يصقل الجواهر عند مدخل منجم الأحجار الكريمة',
  oil_well: 'يفحص مضخات بئر البترول',
  house: 'يستريح في بيته الآن',
  warehouse_bldg: 'يرتّب البضائع عند باب مخزن المدينة',
  workshop: 'يطرق الحديد عند مدخل الورشة',
  jeweler: 'يصقل الحلي عند باب صائغ المجوهرات',
  shop: 'يرتّب البضائع عند واجهة المحل التجاري',
  grand_market: 'يراقب حركة البيع عند بوابة سوق المدينة',
  trade_office: 'يراجع حسابات الصفقات داخل مكتب التجارة',
  hotel: 'يرتّب غرف الفندق بالداخل',
  mosque: 'يذكر الله داخل المسجد',
  theater: 'يجهّز المسرح للعرض',
  garden: 'يتمشّى بين أشجار الحديقة',
  clinic: 'يعالج المرضى داخل العيادة',
  school: 'يشرح الدرس داخل المدرسة',
  cemetery: 'يقرأ الفاتحة عند قبر عزيز في المقبرة',
};

// V5 Prompt 5 Element 5: Deterministic truthful Arabic speech variety (3 variants per state)
export const WORKING_FALLBACK_VARIANTS: readonly [string, string, string] = [
  'منهمك في عمله',
  'يؤدي عمله الآن',
  'يعمل بنشاط في موقعه',
];

export const GOING_HOME_VARIANTS: readonly [string, string, string] = [
  THEME_GOING_TEXT.house,
  'عائد إلى بيته الآن',
  'متجه إلى منزله للراحة',
];

/**
 * Deterministic 32-bit hash selector for daily speech phrasing:
 * stable for the same (citizenId, gameDay) all day; varies across days and citizens.
 */
export function pickSpeechVariantIndex(
  citizenId: number,
  gameDay: number,
  count = 3
): number {
  const safeCount = Math.max(1, Math.trunc(count));
  const safeId = Number.isFinite(citizenId) ? Math.trunc(citizenId) : 0;
  const safeDay = Number.isFinite(gameDay) ? Math.trunc(gameDay) : 1;
  let h = (Math.imul(safeId, 37) + Math.imul(safeDay, 17)) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) % safeCount;
}

/**
 * Returns the 3 truthful Arabic variants for walking to a specific workplace theme.
 */
export function getGoingToWorkVariants(
  workTheme: ThemeId
): readonly [string, string, string] {
  const base = THEME_GOING_TEXT[workTheme];
  const place =
    workTheme === 'hotel'
      ? 'الفندق'
      : base.replace(/^في طريقه إلى\s+/, '');
  return [
    base,
    `متجه إلى ${place} لبدء عمله`,
    `يغادر نحو ${place} للعمل`,
  ];
}

/**
 * Pure truthful speech formatter for TO_WORK, WORKING (fallback only when no per-theme line exists), and TO_HOME.
 */
export function formatAgentSpeechVariant(
  kind: 'to_work' | 'working' | 'to_home',
  citizenId: number,
  gameDay: number,
  workTheme?: ThemeId | null
): string {
  const idx = pickSpeechVariantIndex(citizenId, gameDay, 3);
  if (kind === 'to_home') {
    return GOING_HOME_VARIANTS[idx];
  }
  if (kind === 'to_work') {
    const theme: ThemeId = workTheme ?? 'palace';
    return getGoingToWorkVariants(theme)[idx];
  }
  // WORKING: three truthful phrasings rotate per citizen/day (Tier 5
  // E2) — the two authored per-theme lines plus a place frame derived
  // from the going text. 'house' is rest, not work, so it keeps its
  // own pair and never takes the work frame.
  if (workTheme && THEME_ARRIVED_TEXT[workTheme]) {
    if (workTheme === 'house') {
      return idx === 0
        ? THEME_ARRIVED_TEXT[workTheme]
        : THEME_ARRIVED_TEXT_2[workTheme];
    }
    const place = THEME_GOING_TEXT[workTheme].replace(/^في طريقه إلى\s+/, '');
    const variants: readonly [string, string, string] = [
      THEME_ARRIVED_TEXT[workTheme],
      THEME_ARRIVED_TEXT_2[workTheme],
      `يمارس عمله عند ${place}`,
    ];
    return variants[idx];
  }
  return WORKING_FALLBACK_VARIANTS[idx];
}

/**
 * Mega-audit Tier 5 (E2): break speech rotates like work speech — the
 * authored venue line plus two place frames from THEME_GOING_TEXT.
 */
export function formatBreakSpeechVariant(
  breakTheme: BreakThemeId,
  citizenId: number,
  gameDay: number
): string {
  const idx = pickSpeechVariantIndex(citizenId, gameDay, 3);
  const place = THEME_GOING_TEXT[breakTheme].replace(/^في طريقه إلى\s+/, '');
  const variants: readonly [string, string, string] = [
    BREAK_ARRIVED_TEXT[breakTheme],
    `يقضي وقته الآن في ${place}`,
    `موجود الآن في ${place}`,
  ];
  return variants[idx];
}

/** Mega-audit Tier 5 (E2): prayer was a single kingdom-wide line. */
export const PRAYING_VARIANTS: readonly [string, string, string] = [
  PRAYING_IN_MOSQUE_TEXT,
  'يؤدي الصلاة في المسجد',
  'في صلاته داخل المسجد',
];

const BREAK_ARRIVED_TEXT: Record<BreakThemeId, string> = {
  mosque: 'يصلّي ويطمئن داخل المسجد',
  restaurant: 'يتناول وجبة داخل المطعم',
  cafe: 'يشرب مشروباً داخل المقهى',
  garden: 'يستريح بين أشجار الحديقة',
  grand_market: 'يتسوّق عند بوابة سوق المدينة',
  shop: 'يتسوّق عند واجهة المحل التجاري',
  theater: 'يحضر عرضاً داخل المسرح',
  palace: 'في ساحة قصر الحاكم',
};

export function themeToWorkerRole(themeId: ThemeId): CitizenRoleId | null {
  switch (themeId) {
    case 'farm':
    case 'wheat_farm':
    case 'cotton_farm':
    case 'flax_farm':
    case 'orchard':
    case 'pasture':
      return 'farmer';
    case 'sea':
      return 'fisher';
    case 'quarry':
    case 'iron_mine':
    case 'copper_mine':
    case 'gold_mine':
    case 'gem_mine':
    case 'oil_well':
      return 'miner';
    case 'forest':
      return 'woodcutter';
    case 'bakery':
    case 'restaurant':
    case 'cafe':
      return 'baker';
    case 'mill':
      return 'miller';
    case 'shop':
    case 'grand_market':
    case 'jeweler':
    case 'workshop':
    // V5 Prompt 8: weaver, tailor and clothing-shop keeper read as
    // craftsmen/merchants (cream robe + accent apron) in the world.
    case 'weaver':
    case 'clothing_factory':
    case 'clothing_shop':
    // Chain Step 3, chain-plan element 5 (leather → shoes): the tanner
    // and the shoemaker are craftsmen too — same robe, same apron.
    case 'tannery':
    case 'shoe_workshop':
    // Chain Step 3, chain-plan element 6 (iron/tools): the smith and
    // the carpenter are craftsmen — same robe, same apron.
    case 'blacksmith':
    case 'carpenter':
      return 'shopkeeper';
    case 'trade_office':
    case 'hotel':
    case 'warehouse_bldg':
    case 'clinic':
    case 'school':
    case 'theater':
      return 'manager';
    default:
      return null;
  }
}

function getBaseSpeedForRole(role: CitizenRoleId): number {
  switch (role) {
    case 'elder':
      return 1.1;
    case 'manager':
      return 2.3;
    case 'child':
      return 2.6;
    default:
      return 2.0;
  }
}

function getMoodFromSatisfaction(satisfaction: number): {
  moodAr: string;
  moodTone: 'good' | 'neutral' | 'low';
} {
  if (satisfaction >= 75) {
    return { moodAr: 'سعيد جداً ومطمئن', moodTone: 'good' };
  }
  if (satisfaction >= 55) {
    return { moodAr: 'مرتاح وسعيد', moodTone: 'good' };
  }
  if (satisfaction >= 35) {
    return { moodAr: 'حاله متوسط', moodTone: 'neutral' };
  }
  return { moodAr: 'قلق وغير راضٍ', moodTone: 'low' };
}

function deterministicUnit(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export class PeopleAgentsManager {
  public readonly group = new THREE.Group();

  private readonly agents: LivingAgent[] = [];
  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];

  // Shared geometries (Element 5: x1.25 wider robes/dresses, x1.6 adult scale, larger shadow/ring/hit)
  private readonly robeGeo: THREE.CylinderGeometry;
  private readonly dressConeGeo: THREE.CylinderGeometry;
  private readonly headGeo: THREE.SphereGeometry;
  private readonly turbanGeo: THREE.CylinderGeometry;
  private readonly strawHatBrimGeo: THREE.CylinderGeometry;
  private readonly strawHatTopGeo: THREE.CylinderGeometry;
  private readonly helmetGeo: THREE.SphereGeometry;
  private readonly apronGeo: THREE.BoxGeometry;
  private readonly packGeo: THREE.BoxGeometry;
  private readonly headscarfGeo: THREE.SphereGeometry;
  private readonly caneGeo: THREE.CylinderGeometry;
  private readonly fishingRodGeo: THREE.CylinderGeometry;
  private readonly policeCapGeo: THREE.CylinderGeometry;
  private readonly capVisorGeo: THREE.BoxGeometry;
  private readonly basketGeo: THREE.CylinderGeometry;
  private readonly collarGeo: THREE.CylinderGeometry;
  // Round-1 humanoid articulation (E6): legs, arms, hands, belt, hair + tools
  private readonly legGeo: THREE.CylinderGeometry;
  private readonly shoeGeo: THREE.BoxGeometry;
  private readonly armGeo: THREE.CylinderGeometry;
  private readonly handGeo: THREE.SphereGeometry;
  private readonly beltGeo: THREE.CylinderGeometry;
  private readonly hairGeo: THREE.SphereGeometry;
  private readonly toolHandleGeo: THREE.CylinderGeometry;
  private readonly hoeBladeGeo: THREE.BoxGeometry;
  private readonly pickHeadGeo: THREE.BoxGeometry;
  private readonly trayGeo: THREE.BoxGeometry;
  private readonly breadGeo: THREE.SphereGeometry;
  private readonly bookGeo: THREE.BoxGeometry;
  private readonly scrollGeo: THREE.CylinderGeometry;
  private readonly lanternGeo: THREE.BoxGeometry;
  private readonly logGeo: THREE.CylinderGeometry;
  private readonly shadowGeo: THREE.PlaneGeometry;
  private readonly hitCylinderGeo: THREE.CylinderGeometry;
  private readonly selectRingGeo: THREE.RingGeometry;

  // Shared materials
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly skinMats: THREE.MeshStandardMaterial[];
  private readonly hairMats: THREE.MeshStandardMaterial[];
  private readonly legMats: THREE.MeshStandardMaterial[];
  private readonly breadMat: THREE.MeshStandardMaterial;
  private readonly lanternGlowMat: THREE.MeshStandardMaterial;
  private readonly farmerMat: THREE.MeshStandardMaterial;
  private readonly strawMat: THREE.MeshStandardMaterial;
  private readonly fisherMat: THREE.MeshStandardMaterial;
  private readonly minerMat: THREE.MeshStandardMaterial;
  private readonly helmetMat: THREE.MeshStandardMaterial;
  private readonly woodcutterMat: THREE.MeshStandardMaterial;
  private readonly leatherMat: THREE.MeshStandardMaterial;
  private readonly bakerMat: THREE.MeshStandardMaterial;
  private readonly apronWhiteMat: THREE.MeshStandardMaterial;
  private readonly shopkeeperMat: THREE.MeshStandardMaterial;
  private readonly apronAccentMat: THREE.MeshStandardMaterial;
  private readonly managerMat: THREE.MeshStandardMaterial;
  private readonly goldTrimMat: THREE.MeshStandardMaterial;
  private readonly manMats: THREE.MeshStandardMaterial[];
  private readonly womanMats: THREE.MeshStandardMaterial[];
  private readonly scarfMats: THREE.MeshStandardMaterial[];
  private readonly childMats: THREE.MeshStandardMaterial[];
  private readonly elderMat: THREE.MeshStandardMaterial;
  private readonly policeMat: THREE.MeshStandardMaterial;
  private readonly policeCapMat: THREE.MeshStandardMaterial;
  private readonly caneMat: THREE.MeshStandardMaterial;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly hitMat: THREE.MeshBasicMaterial;
  private readonly selectRingMat: THREE.MeshBasicMaterial;

  private readonly selectedRingMesh: THREE.Mesh;
  private selectedAgentId: number | null = null;
  private nextAgentId = 1;

  // World data rebuilt from Element 1 building anchors + Element 2 street grid
  private houseSpots: HomeAnchorSpot[] = [];
  private breakSpots: BreakAnchorSpot[] = [];
  private schoolSpots: BreakAnchorSpot[] = [];
  private gardenSpots: BreakAnchorSpot[] = [];
  private freeStreetCenters: AnchorPoint[] = [];
  private palaceSpot: BreakAnchorSpot = {
    cubeId: 130,
    themeId: 'palace',
    doorstep: { x: 45, z: 49.5 },
    faceTarget: { x: 45, z: 45 },
    approachOffset: { dRow: 1, dCol: 0 },
  };
  private seaCoords: AnchorPoint[] = [];
  private streetGrid: StreetGrid | null = null;
  private lastCubes: Cube[] = [];
  private lastSatisfaction = 60;
  private lastRoleSignature = '';
  private campAgents = new Map<number, CampAgent>();
  private prevCampResidentIds = new Set<number>();
  private prevCampCubeId: number | null = null;
  private initialCampSyncDone = false;
  // V5 Prompt 1 Element S1: Living Clock + Registry Citizen schedule wiring
  private clockSecondsOfDay: number = CLOCK_CONSTANTS.DEFAULT_START_SECONDS_OF_DAY;
  private totalMonths = 0;
  private gameDay = 1;
  private lastPopulation = 0;
  private lastStaffedSlots: Set<string> = new Set();
  // Graphics Round 2 (E5): Pharaonic outfit palette state. The engine feeds
  // this from a PURE function of the theme-package selection (complete
  // package only); here it only recolours shared garment materials in place
  // and toggles the gold collar band — no agent is rebuilt, nothing leaks.
  private pharaonicOutfits = false;
  private paletteBackup: Map<THREE.Material, number> | null = null;
  private lastCitizens: Citizen[] = [];
  private citizenById = new Map<number, Citizen>();
  // Mega-audit Tier 1 (V1): clinic door anchors (patients route here).
  private clinicSpots: DoorAnchor[] = [];
  // Mega-audit Tier 1 (V5): estates already staged in the world, keyed
  // `${deceasedCitizenId}:${settledMonth}` — a settlement moment is
  // staged at most once.
  private stagedEstateKeys = new Set<string>();
  // Mega-audit Tier 1 (V7): the advisor's figure at the palace — a
  // presentation-only courtier (never a citizen, never counted).
  private advisorAgent: LivingAgent | null = null;
  private advisorCubeId: number | null = null;
  // Status-marker shared geometry/materials (illness cross / mood jewel).
  private readonly markerCrossMatA = new THREE.MeshBasicMaterial({
    color: 0xc0392b,
  });
  private readonly markerCrossMatB = new THREE.MeshBasicMaterial({
    color: 0xd9a441,
  });
  private readonly markerMoodGoodMat = new THREE.MeshBasicMaterial({
    color: 0xe8c547,
  });
  private readonly markerMoodLowMat = new THREE.MeshBasicMaterial({
    color: 0x5d6d7e,
  });
  private readonly markerCrossBarGeoH = new THREE.BoxGeometry(0.34, 0.1, 0.04);
  private readonly markerCrossBarGeoV = new THREE.BoxGeometry(0.1, 0.34, 0.04);
  private readonly markerJewelGeo = new THREE.OctahedronGeometry(0.11);
  // V5 Prompt 2 Element 2: Mosque anchors, prayer completion callback & off-screen attendee timers
  private mosqueSpots = new Map<number, BreakAnchorSpot>();
  private onPrayerCompleted?: (sessionId: number, citizenId: number) => void;
  private offscreenPrayerTimers = new Map<
    number,
    { sessionId: number; mosqueCubeId: number; remaining: number }
  >();
  private offscreenPrayerDispatchedKey: string | null = null;

  constructor(blobShadowTexture: THREE.CanvasTexture | null) {
    // Round-1 (E6): the robe is now a torso tunic (0.52..1.18) over separate
    // articulated legs — the old floor-length cone is what read as a "blob".
    this.robeGeo = new THREE.CylinderGeometry(0.21, 0.31, 0.66, 8);
    this.robeGeo.translate(0, 0.85, 0);

    this.dressConeGeo = new THREE.CylinderGeometry(0.19, 0.46, 1.04, 9);
    this.dressConeGeo.translate(0, 0.6, 0);

    this.headGeo = new THREE.SphereGeometry(0.21, 9, 7);
    this.headGeo.translate(0, 1.12, 0);

    this.turbanGeo = new THREE.CylinderGeometry(0.235, 0.225, 0.14, 8);
    this.turbanGeo.translate(0, 1.26, 0);

    this.strawHatBrimGeo = new THREE.CylinderGeometry(0.39, 0.39, 0.045, 10);
    this.strawHatBrimGeo.translate(0, 1.24, 0);

    this.strawHatTopGeo = new THREE.CylinderGeometry(0.17, 0.23, 0.14, 8);
    this.strawHatTopGeo.translate(0, 1.32, 0);

    this.helmetGeo = new THREE.SphereGeometry(
      0.245,
      9,
      6,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.58
    );
    this.helmetGeo.translate(0, 1.15, 0);

    // Accessories offset slightly outward to clear the torso cleanly
    this.apronGeo = new THREE.BoxGeometry(0.31, 0.52, 0.06);
    this.apronGeo.translate(0, 0.44, 0.3);

    this.packGeo = new THREE.BoxGeometry(0.28, 0.38, 0.17);
    this.packGeo.translate(0, 0.64, -0.33);

    this.headscarfGeo = new THREE.SphereGeometry(
      0.245,
      9,
      6,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.72
    );
    this.headscarfGeo.translate(0, 1.13, -0.02);

    this.caneGeo = new THREE.CylinderGeometry(0.032, 0.026, 0.86, 6);
    this.caneGeo.translate(0.33, 0.43, 0.18);

    // Non-weapon bamboo fishing pole held by the fisher for casting-arm bob animation (Element 3.3)
    this.fishingRodGeo = new THREE.CylinderGeometry(0.014, 0.026, 1.25, 6);
    this.fishingRodGeo.rotateX(Math.PI * 0.38);
    this.fishingRodGeo.translate(0, 0.18, 0.56);

    this.policeCapGeo = new THREE.CylinderGeometry(0.22, 0.23, 0.12, 8);
    this.policeCapGeo.translate(0, 1.28, 0);

    this.capVisorGeo = new THREE.BoxGeometry(0.24, 0.035, 0.15);
    this.capVisorGeo.translate(0, 1.23, 0.19);

    this.basketGeo = new THREE.CylinderGeometry(0.17, 0.13, 0.25, 8);
    this.basketGeo.translate(-0.33, 0.48, 0.06);

    this.collarGeo = new THREE.CylinderGeometry(0.245, 0.27, 0.1, 8);
    this.collarGeo.translate(0, 0.9, 0);

    // Round-1 (E6) articulated humanoid parts. Legs/arms hang from hip/shoulder
    // pivots created per agent; geometries are authored hanging DOWN from the
    // pivot origin so a rotation.x on the pivot swings them naturally.
    this.legGeo = new THREE.CylinderGeometry(0.062, 0.052, 0.56, 6);
    this.legGeo.translate(0, -0.28, 0);
    this.shoeGeo = new THREE.BoxGeometry(0.11, 0.06, 0.19);
    this.shoeGeo.translate(0, -0.55, 0.03);
    this.armGeo = new THREE.CylinderGeometry(0.056, 0.048, 0.54, 6);
    this.armGeo.translate(0, -0.27, 0);
    this.handGeo = new THREE.SphereGeometry(0.062, 6, 5);
    this.handGeo.translate(0, -0.57, 0);
    this.beltGeo = new THREE.CylinderGeometry(0.3, 0.315, 0.09, 8);
    this.beltGeo.translate(0, 0.57, 0);
    this.hairGeo = new THREE.SphereGeometry(
      0.218,
      9,
      6,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.55
    );
    this.hairGeo.translate(0, 1.145, -0.012);
    // Profession tools (work tools only — strictly zero weapons)
    this.toolHandleGeo = new THREE.CylinderGeometry(0.02, 0.024, 0.62, 6);
    this.hoeBladeGeo = new THREE.BoxGeometry(0.17, 0.035, 0.06);
    this.pickHeadGeo = new THREE.BoxGeometry(0.34, 0.045, 0.05);
    this.trayGeo = new THREE.BoxGeometry(0.36, 0.04, 0.26);
    this.breadGeo = new THREE.SphereGeometry(0.075, 7, 5);
    this.breadGeo.scale(1.25, 0.72, 0.9);
    this.bookGeo = new THREE.BoxGeometry(0.2, 0.27, 0.055);
    this.scrollGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.36, 7);
    this.lanternGeo = new THREE.BoxGeometry(0.12, 0.17, 0.12);
    this.logGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.52, 7);
    this.logGeo.rotateZ(Math.PI / 2);

    // Element 5.1: Blob shadow grows 1.1 -> 1.7 plane
    this.shadowGeo = new THREE.PlaneGeometry(1.7, 1.7);
    this.shadowGeo.rotateX(-Math.PI / 2);

    // Element 5.3: Raycast hit cylinder grows to radius 0.95, height 2.9
    this.hitCylinderGeo = new THREE.CylinderGeometry(0.95, 0.95, 2.9, 8);
    this.hitCylinderGeo.translate(0, 1.45, 0);

    // Element 5.1: Selection ring grows 0.9 -> 1.4 outer radius
    this.selectRingGeo = new THREE.RingGeometry(1.0, 1.4, 28);
    this.selectRingGeo.rotateX(-Math.PI / 2);

    this.sharedGeos.push(
      this.robeGeo,
      this.dressConeGeo,
      this.headGeo,
      this.turbanGeo,
      this.strawHatBrimGeo,
      this.strawHatTopGeo,
      this.helmetGeo,
      this.apronGeo,
      this.packGeo,
      this.headscarfGeo,
      this.caneGeo,
      this.fishingRodGeo,
      this.policeCapGeo,
      this.capVisorGeo,
      this.basketGeo,
      this.collarGeo,
      this.legGeo,
      this.shoeGeo,
      this.armGeo,
      this.handGeo,
      this.beltGeo,
      this.hairGeo,
      this.toolHandleGeo,
      this.hoeBladeGeo,
      this.pickHeadGeo,
      this.trayGeo,
      this.breadGeo,
      this.bookGeo,
      this.scrollGeo,
      this.lanternGeo,
      this.logGeo,
      this.shadowGeo,
      this.hitCylinderGeo,
      this.selectRingGeo
    );

    // Distinct role clothing materials (zero weapons)
    this.skinMat = new THREE.MeshStandardMaterial({ color: 0xd2a47c, roughness: 0.85 });
    this.farmerMat = new THREE.MeshStandardMaterial({ color: 0x5c7a44, roughness: 0.88 });
    this.strawMat = new THREE.MeshStandardMaterial({ color: 0xd9b866, roughness: 0.9 });
    this.fisherMat = new THREE.MeshStandardMaterial({ color: 0x2f6d94, roughness: 0.85 });
    this.minerMat = new THREE.MeshStandardMaterial({ color: 0x6b635a, roughness: 0.9 });
    this.helmetMat = new THREE.MeshStandardMaterial({
      color: 0x9b948a,
      roughness: 0.55,
      metalness: 0.3,
    });
    this.woodcutterMat = new THREE.MeshStandardMaterial({ color: 0x7b502c, roughness: 0.9 });
    this.leatherMat = new THREE.MeshStandardMaterial({ color: 0x4b2f19, roughness: 0.86 });
    this.bakerMat = new THREE.MeshStandardMaterial({ color: 0xeee2c4, roughness: 0.88 });
    this.apronWhiteMat = new THREE.MeshStandardMaterial({ color: 0xfbf7ee, roughness: 0.85 });
    this.shopkeeperMat = new THREE.MeshStandardMaterial({ color: 0xe3cca0, roughness: 0.86 });
    this.apronAccentMat = new THREE.MeshStandardMaterial({ color: 0x9c4636, roughness: 0.84 });
    this.managerMat = new THREE.MeshStandardMaterial({ color: 0x243b55, roughness: 0.78 });
    this.goldTrimMat = new THREE.MeshStandardMaterial({
      color: 0xd8ab3d,
      roughness: 0.4,
      metalness: 0.35,
    });

    this.manMats = [
      new THREE.MeshStandardMaterial({ color: 0x9b7e58, roughness: 0.88 }),
      new THREE.MeshStandardMaterial({ color: 0x8a6244, roughness: 0.88 }),
      new THREE.MeshStandardMaterial({ color: 0x6e7855, roughness: 0.88 }),
    ];

    this.womanMats = [
      new THREE.MeshStandardMaterial({ color: 0x9e4c5b, roughness: 0.86 }),
      new THREE.MeshStandardMaterial({ color: 0x4f747b, roughness: 0.86 }),
      new THREE.MeshStandardMaterial({ color: 0xb56d49, roughness: 0.86 }),
      new THREE.MeshStandardMaterial({ color: 0x775a78, roughness: 0.86 }),
    ];

    this.scarfMats = [
      new THREE.MeshStandardMaterial({ color: 0xf2e8d2, roughness: 0.86 }),
      new THREE.MeshStandardMaterial({ color: 0xd9bc84, roughness: 0.86 }),
    ];

    this.childMats = [
      new THREE.MeshStandardMaterial({ color: 0xe8ab3d, roughness: 0.84 }),
      new THREE.MeshStandardMaterial({ color: 0x52a674, roughness: 0.84 }),
      new THREE.MeshStandardMaterial({ color: 0xd96b52, roughness: 0.84 }),
      new THREE.MeshStandardMaterial({ color: 0x4b93ba, roughness: 0.84 }),
    ];

    this.elderMat = new THREE.MeshStandardMaterial({ color: 0xd5d0c4, roughness: 0.9 });
    this.policeMat = new THREE.MeshStandardMaterial({ color: 0x1d3557, roughness: 0.78 });
    this.policeCapMat = new THREE.MeshStandardMaterial({ color: 0x142640, roughness: 0.65 });
    this.caneMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2d, roughness: 0.9 });

    // Round-1 (E6): varied skin tones, hair colours and trouser shades, chosen
    // deterministically per citizen variant so a crowd reads as individuals.
    this.skinMats = [
      this.skinMat,
      new THREE.MeshStandardMaterial({ color: 0xbd8c5f, roughness: 0.85 }),
      new THREE.MeshStandardMaterial({ color: 0x8a5f3d, roughness: 0.85 }),
    ];
    this.hairMats = [
      new THREE.MeshStandardMaterial({ color: 0x2b2019, roughness: 0.92 }),
      new THREE.MeshStandardMaterial({ color: 0x5a3d24, roughness: 0.92 }),
      new THREE.MeshStandardMaterial({ color: 0x9a938a, roughness: 0.92 }),
    ];
    this.legMats = [
      new THREE.MeshStandardMaterial({ color: 0x4f4237, roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ color: 0x37414d, roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ color: 0x6b5a43, roughness: 0.9 }),
    ];
    this.breadMat = new THREE.MeshStandardMaterial({ color: 0xd9a860, roughness: 0.82 });
    this.lanternGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffdf9e,
      emissive: 0xe8a430,
      emissiveIntensity: 0.9,
      roughness: 0.4,
    });

    // Element 6.3: Blob shadows larger (1.7 plane) with opacity 0.55
    this.shadowMat = new THREE.MeshBasicMaterial({
      ...(blobShadowTexture ? { map: blobShadowTexture } : {}),
      color: blobShadowTexture ? 0xffffff : 0x221b12,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    this.selectRingMat = new THREE.MeshBasicMaterial({
      color: 0xf2c95e,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    this.selectedRingMesh = new THREE.Mesh(this.selectRingGeo, this.selectRingMat);
    this.selectedRingMesh.visible = false;
    this.selectedRingMesh.renderOrder = 22;
    this.group.add(this.selectedRingMesh);

    this.sharedMats.push(
      this.skinMat,
      this.farmerMat,
      this.strawMat,
      this.fisherMat,
      this.minerMat,
      this.helmetMat,
      this.woodcutterMat,
      this.leatherMat,
      this.bakerMat,
      this.apronWhiteMat,
      this.shopkeeperMat,
      this.apronAccentMat,
      this.managerMat,
      this.goldTrimMat,
      ...this.manMats,
      ...this.womanMats,
      ...this.scarfMats,
      ...this.childMats,
      this.elderMat,
      this.policeMat,
      this.policeCapMat,
      this.caneMat,
      ...this.skinMats.slice(1),
      ...this.hairMats,
      ...this.legMats,
      this.breadMat,
      this.lanternGlowMat,
      this.shadowMat,
      this.hitMat,
      this.selectRingMat
    );
  }

  // V5 Prompt 8: lazily cached materials for truthful wardrobe colours.
  private wardrobeMats = new Map<number, THREE.MeshStandardMaterial>();

  private wardrobeMaterial(color: number): THREE.Material {
    let mat = this.wardrobeMats.get(color);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness: 0.87 });
      this.wardrobeMats.set(color, mat);
    }
    return mat;
  }

  // Chain Step 3, chain-plan element 5 (leather → shoes): lazily cached
  // materials for the bought pair's leather colour, by band. Same
  // pattern as the wardrobe colours — one material per colour, kept for
  // the agent system's lifetime.
  private shoeLeatherMats = new Map<number, THREE.MeshStandardMaterial>();

  private shoeLeatherMaterial(color: number): THREE.Material {
    let mat = this.shoeLeatherMats.get(color);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness: 0.86 });
      this.shoeLeatherMats.set(color, mat);
    }
    return mat;
  }

  /**
   * V5 Prompt 8 (E5): the robe material a citizen's body should wear.
   * Work uniforms stay while working (a farmer in the field wears field
   * clothes; a policeman wears his uniform) — the wardrobe shows on
   * civilian bodies: residents, elders, shopkeepers and managers. The
   * colour itself comes from the pure wardrobe mapping, so the body
   * never claims wealth or clothes the citizen does not have.
   */
  private wardrobeRobeMaterial(
    citizen: Citizen | undefined,
    role: CitizenRoleId
  ): THREE.Material | null {
    if (!citizen) return null;
    if (
      role === 'police' ||
      role === 'child' ||
      role === 'farmer' ||
      role === 'fisher' ||
      role === 'miner' ||
      role === 'woodcutter' ||
      role === 'miller' ||
      role === 'baker'
    ) {
      return null;
    }
    const render = getCitizenRenderWardrobe(citizen);
    return this.wardrobeMaterial(render.robeColor);
  }

  private createAgentMesh(
    agentId: number,
    role: CitizenRoleId,
    variantIdx: number,
    robeOverride: THREE.Material | null = null,
    // Chain Step 3, chain-plan element 5 (leather → shoes): the colour
    // of the pair the citizen bought (a number), null = barefoot (the
    // feet render in his skin tone), undefined = the legacy leather
    // (agents with no citizen: the advisor, the camp crowd).
    shoeColor?: number | null
  ): {
    root: THREE.Group;
    bodyPivot: THREE.Group;
    castingPivot: THREE.Group | null;
    limbs: AgentLimbs;
  } {
    const root = new THREE.Group();
    root.userData.agentId = agentId;

    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.position.y = 0.05;
    if (role === 'child') {
      shadow.scale.setScalar(0.68);
    }
    shadow.userData.agentId = agentId;
    root.add(shadow);

    // Element 5.3: Generous invisible raycast hit cylinder (r=0.95, h=2.9)
    const hitMesh = new THREE.Mesh(this.hitCylinderGeo, this.hitMat);
    hitMesh.userData.agentId = agentId;
    root.add(hitMesh);

    const bodyPivot = new THREE.Group();
    bodyPivot.userData.agentId = agentId;
    // Element 5.1: Scale every agent mesh x1.6 (child keeps 0.6 relative scale on top)
    bodyPivot.scale.setScalar(
      role === 'child' ? ADULT_MESH_SCALE * CHILD_RELATIVE_SCALE : ADULT_MESH_SCALE
    );
    root.add(bodyPivot);

    let castingPivot: THREE.Group | null = null;

    const addPart = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      parent: THREE.Object3D = bodyPivot,
      cast = true
    ) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = cast;
      m.userData.agentId = agentId;
      parent.add(m);
      return m;
    };

    // Round-1 (E6): per-citizen skin tone — head and hands always share it
    const skinMat = this.skinMats[variantIdx % this.skinMats.length];
    const legMat = this.legMats[variantIdx % this.legMats.length];
    const hairMat = this.hairMats[variantIdx % this.hairMats.length];

    // Garment (torso clothing mass) per role; headgear/accessories per role.
    // The torso itself is added after the switch so arms can reuse its cloth.
    let garmentGeo: THREE.BufferGeometry = this.robeGeo;
    let garmentMat: THREE.Material =
      this.manMats[variantIdx % this.manMats.length];

    // MERGE COMPOSITION (logic line × graphics line): two wardrobe layers.
    // (1) V5 Prompt 8 per-citizen wardrobe: robeOverride is the truthful
    // colour of the clothes this citizen actually owns (civilian roles
    // only — see wardrobeRobeMaterial). (2) Graphics Round 2 theme-package
    // palette: while the COMPLETE Pharaonic package is applied, the
    // package scheme is the base for EVERY citizen — the shared garment
    // materials are recoloured in place by setPharaonicOutfits, so the
    // per-citizen override is suppressed and the body wears the shared
    // (linen) material. When no complete package is active, the override
    // differentiates citizens exactly as Prompt 8 built it.
    const effectiveRobeOverride = this.pharaonicOutfits ? null : robeOverride;

    switch (role) {
      case 'farmer':
        garmentMat = this.farmerMat;
        addPart(this.headGeo, skinMat);
        addPart(this.strawHatBrimGeo, this.strawMat);
        addPart(this.strawHatTopGeo, this.strawMat);
        break;
      case 'fisher': {
        garmentMat = this.fisherMat;
        addPart(this.headGeo, skinMat);
        addPart(this.turbanGeo, this.strawMat);
        addPart(this.basketGeo, this.strawMat);
        castingPivot = new THREE.Group();
        castingPivot.position.set(0.28, 0.72, 0.14);
        castingPivot.userData.agentId = agentId;
        bodyPivot.add(castingPivot);
        addPart(this.fishingRodGeo, this.caneMat, castingPivot);
        break;
      }
      case 'miner':
        garmentMat = this.minerMat;
        addPart(this.headGeo, skinMat);
        addPart(this.helmetGeo, this.helmetMat);
        break;
      case 'woodcutter':
        garmentMat = this.woodcutterMat;
        addPart(this.headGeo, skinMat);
        addPart(this.packGeo, this.leatherMat);
        break;
      case 'baker':
        garmentMat = this.bakerMat;
        addPart(this.headGeo, skinMat);
        addPart(this.apronGeo, this.apronWhiteMat);
        addPart(this.turbanGeo, this.apronWhiteMat);
        break;
      case 'miller':
        // Flour-dusted apron + grain basket: the miller's visible kit.
        addPart(this.robeGeo, this.manMats[variantIdx % this.manMats.length]);
        addPart(this.headGeo, this.skinMat);
        addPart(this.apronGeo, this.apronWhiteMat);
        addPart(this.basketGeo, this.strawMat);
        break;
      case 'shopkeeper':
        garmentMat = effectiveRobeOverride ?? this.shopkeeperMat;
        addPart(this.headGeo, skinMat);
        addPart(this.apronGeo, this.apronAccentMat);
        addPart(this.turbanGeo, this.bakerMat);
        break;
      case 'manager':
        garmentMat = effectiveRobeOverride ?? this.managerMat;
        addPart(this.headGeo, skinMat);
        addPart(this.collarGeo, this.goldTrimMat);
        addPart(this.turbanGeo, this.bakerMat);
        break;
      case 'woman':
        garmentGeo = this.dressConeGeo;
        garmentMat =
          effectiveRobeOverride ?? this.womanMats[variantIdx % this.womanMats.length];
        addPart(this.headGeo, skinMat);
        addPart(this.headscarfGeo, this.scarfMats[variantIdx % this.scarfMats.length]);
        addPart(this.basketGeo, this.strawMat);
        break;
      case 'child':
        garmentMat = this.childMats[variantIdx % this.childMats.length];
        addPart(this.headGeo, skinMat);
        addPart(this.hairGeo, hairMat);
        break;
      case 'elder':
        garmentMat = effectiveRobeOverride ?? this.elderMat;
        addPart(this.headGeo, skinMat);
        addPart(this.turbanGeo, this.apronWhiteMat);
        addPart(this.caneGeo, this.caneMat);
        bodyPivot.rotation.x = 0.14;
        break;
      case 'police':
        garmentMat = this.policeMat;
        addPart(this.headGeo, skinMat);
        addPart(this.policeCapGeo, this.policeCapMat);
        addPart(this.capVisorGeo, this.policeCapMat);
        addPart(this.collarGeo, this.goldTrimMat);
        break;
      case 'man':
      default:
        garmentMat =
          effectiveRobeOverride ?? this.manMats[variantIdx % this.manMats.length];
        addPart(this.headGeo, skinMat);
        addPart(this.turbanGeo, this.bakerMat);
        break;
    }

    // Torso clothing mass + waist belt (robe wearers; not dresses/children)
    addPart(garmentGeo, garmentMat);
    if (garmentGeo === this.robeGeo && role !== 'child') {
      addPart(this.beltGeo, this.leatherMat);
    }

    // Graphics Round 2 (E5): gold collar band of the Pharaonic linen outfit.
    // Built for every robe/dress wearer but VISIBLE only while the complete
    // Pharaonic package is applied (manager/police already wear a gold
    // collar as part of their base uniform, so they are not doubled).
    if (
      role !== 'child' &&
      role !== 'manager' &&
      role !== 'police' &&
      (garmentGeo === this.robeGeo || garmentGeo === this.dressConeGeo)
    ) {
      const collar = addPart(this.collarGeo, this.goldTrimMat);
      collar.name = 'pharaonicCollar';
      collar.visible = this.pharaonicOutfits;
    }

    // Articulated legs: hip pivots at y=0.58, geometry hangs down from them
    // Chain Step 3, chain-plan element 5 (leather → shoes): the feet
    // wear the bought pair's leather — or bare skin when the citizen
    // owns no shoes. The shoe geometry is unchanged; only its material
    // tells the truth.
    const shoeMat =
      shoeColor === null
        ? skinMat
        : shoeColor === undefined
          ? this.leatherMat
          : this.shoeLeatherMaterial(shoeColor);
    const makeLeg = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.11, 0.58, 0);
      pivot.userData.agentId = agentId;
      bodyPivot.add(pivot);
      addPart(this.legGeo, legMat, pivot);
      addPart(this.shoeGeo, shoeMat, pivot);
      return pivot;
    };
    // Articulated arms: shoulder pivots, sleeves in the garment's own cloth,
    // hands in the citizen's skin tone
    const makeArm = (side: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.27, 1.1, 0);
      pivot.userData.agentId = agentId;
      bodyPivot.add(pivot);
      addPart(this.armGeo, garmentMat, pivot);
      addPart(this.handGeo, skinMat, pivot);
      return pivot;
    };
    const legL = makeLeg(-1);
    const legR = makeLeg(1);
    const armL = makeArm(-1);
    const armR = makeArm(1);
    const limbs: AgentLimbs = { armL, armR, legL, legR };

    // Profession tools in hand (work tools only — strictly zero weapons).
    // Tools parent into the arm pivot, so they swing with the arm for free.
    const addTool = (
      parent: THREE.Group,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      rx = 0
    ) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.userData.agentId = agentId;
      m.position.set(x, y, z);
      m.rotation.x = rx;
      parent.add(m);
      return m;
    };
    switch (role) {
      case 'farmer':
        // Hoe: handle angled forward from the right hand + iron blade
        addTool(armR, this.toolHandleGeo, this.caneMat, 0, -0.62, 0.1, 0.5);
        addTool(armR, this.hoeBladeGeo, this.helmetMat, 0, -0.89, 0.25, 0.5);
        break;
      case 'miner':
        // Pickaxe: handle + cross head (the miner's work tool)
        addTool(armR, this.toolHandleGeo, this.caneMat, 0, -0.6, 0.06, 0.35);
        addTool(armR, this.pickHeadGeo, this.helmetMat, 0, -0.85, 0.16, 0.35);
        break;
      case 'baker':
        // Serving tray with two loaves in the left hand
        addTool(armL, this.trayGeo, this.caneMat, 0, -0.6, 0.1);
        addTool(armL, this.breadGeo, this.breadMat, -0.08, -0.54, 0.1);
        addTool(armL, this.breadGeo, this.breadMat, 0.09, -0.54, 0.12);
        break;
      case 'shopkeeper':
        // Ledger book in the left hand
        addTool(armL, this.bookGeo, this.leatherMat, 0, -0.62, 0.08, -0.25);
        break;
      case 'manager':
        // Paper scroll in the right hand
        addTool(armR, this.scrollGeo, this.apronWhiteMat, 0, -0.6, 0.05);
        break;
      case 'police':
        // Patrol lantern in the left hand (glows warm)
        addTool(armL, this.lanternGeo, this.lanternGlowMat, 0, -0.66, 0.05);
        break;
      case 'woodcutter':
        // Cut log carried in the left hand
        addTool(armL, this.logGeo, this.woodcutterMat, 0, -0.58, 0.05);
        break;
      case 'fisher':
        // Right arm raised toward the casting rod (swing skips this arm)
        armR.rotation.x = -0.55;
        break;
      case 'elder':
        // Right arm bent onto the cane (swing skips this arm)
        armR.rotation.x = -0.3;
        break;
      default:
        break;
    }

    return { root, bodyPivot, castingPivot, limbs };
  }


  // Round-1 (E6): walk-cycle limb swing in counterphase. The fisher's rod arm
  // and the elder's cane arm keep their built pose; all other arms swing.
  private swingLimbs(
    limbs: AgentLimbs,
    role: CitizenRoleId,
    phase: number,
    legAmp = 0.55,
    armAmp = 0.38
  ): void {
    const s = Math.sin(phase);
    limbs.legL.rotation.x = s * legAmp;
    limbs.legR.rotation.x = -s * legAmp;
    limbs.armL.rotation.x = -s * armAmp;
    if (role !== 'fisher' && role !== 'elder') {
      limbs.armR.rotation.x = s * armAmp;
    }
  }

  private resetLimbs(limbs: AgentLimbs, role: CitizenRoleId): void {
    limbs.legL.rotation.x = 0;
    limbs.legR.rotation.x = 0;
    limbs.armL.rotation.x = 0;
    limbs.armR.rotation.x =
      role === 'fisher' ? -0.55 : role === 'elder' ? -0.3 : 0;
  }

  private getLandHeight(x: number, z: number): number {
    // Element 2.4: Land height everywhere on valid walkable paths (never dip into seabed)
    return Math.max(WATER_SURFACE_Y + 0.08, getTerrainHeightAt(x, z, this.seaCoords));
  }

  private pickNearestBreakSpot(
    fromX: number,
    fromZ: number,
    preferCalm = false
  ): BreakAnchorSpot {
    const pool = preferCalm
      ? this.breakSpots.filter(
          (b) =>
            b.themeId === 'mosque' ||
            b.themeId === 'garden' ||
            b.themeId === 'palace'
        )
      : this.breakSpots;
    const list = pool.length > 0 ? pool : this.breakSpots;
    if (list.length === 0) {
      return this.palaceSpot;
    }

    let best = list[0];
    let bestDist = Infinity;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const d = Math.hypot(b.doorstep.x - fromX, b.doorstep.z - fromZ);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  }

  private routeAgentTo(
    agent: LivingAgent,
    destAnchor: AnchorPoint,
    targetThemeId: ThemeId | null,
    faceTarget: AnchorPoint | null,
    destCubeId?: number,
    destApproachOffset?: { dRow: number; dCol: number }
  ): void {
    agent.targetThemeId = targetThemeId;
    agent.activeFaceTarget = faceTarget;
    agent.waypointIdx = 0;

    if (!this.streetGrid) {
      agent.waypoints = [];
      agent.pathReachable = false;
      agent.state = 'WAITING';
      agent.stateTimer = 4.0;
      return;
    }

    const result = computeStreetPath(
      this.streetGrid,
      agent.x,
      agent.z,
      destAnchor,
      {
        destCubeId,
        destThemeId: targetThemeId,
        destApproachOffset,
      }
    );

    agent.waypoints = result.waypoints;
    agent.pathReachable = result.reachable;

    if (!result.reachable && result.waypoints.length === 0) {
      agent.state = 'WAITING';
      agent.stateTimer = 4.0 + Math.random() * 2.5;
    }
  }

  private exitIndoorAtDoorstep(agent: LivingAgent): void {
    const needsExit =
      !agent.group.visible ||
      agent.insideBuilding ||
      agent.state === 'ENTERING_BUILDING' ||
      agent.state === 'ENTERING_HOME';
    if (needsExit) {
      const exitDoorstep =
        agent.activeDoorAnchor?.doorstep ??
        ((agent.state === 'PRAYING' || agent.state === 'ENTERING_MOSQUE') &&
        agent.prayerMosqueSpot
          ? agent.prayerMosqueSpot.doorstep
          : agent.role === 'police'
            ? this.palaceSpot.doorstep
            : agent.homeSpot.doorstep);
      agent.x = exitDoorstep.x;
      agent.z = exitDoorstep.z;
      const y = this.getLandHeight(agent.x, agent.z);
      agent.group.position.set(agent.x, y, agent.z);
      agent.group.scale.setScalar(1);
      agent.group.visible = true;
    }
    agent.insideBuilding = false;
    agent.activeDoorAnchor = null;
    agent.pendingIndoorState = null;
    agent.pendingIndoorDuration = 0;
    agent.enterDoorTimer = 0;
  }

  private beginEnteringBuilding(
    agent: LivingAgent,
    anchor: DoorAnchor,
    targetState: 'WORKING' | 'ON_BREAK' | 'PLAYING' | 'AT_CLINIC',
    durationSec: number
  ): void {
    agent.state = 'ENTERING_BUILDING';
    agent.enterDoorTimer = ENTER_DOOR_DURATION;
    agent.enterStartX = agent.x;
    agent.enterStartZ = agent.z;
    agent.activeDoorAnchor = anchor;
    agent.pendingIndoorState = targetState;
    agent.pendingIndoorDuration = durationSec;
    agent.insideBuilding = false;
    agent.waypoints = [];
    agent.waypointIdx = 0;
  }

  /**
   * Shared 200ms step-forward shrink animation used by houses, mosques, and all indoor service buildings.
   * Returns true once the citizen has stepped cleanly through the doorway and is now invisible inside.
   * Mega-audit Tier 1 (V8): house doors are now ≥94% of an adult's
   * height, so entering a house needs only a slight duck (minScale
   * 0.85) — the old shrink-to-5% cartoon trick survives only where
   * door geometry was not part of the V8 pass.
   */
  private stepDoorEntryAnimation(
    agent: LivingAgent,
    doorAnchor: { doorstep: AnchorPoint; faceTarget: AnchorPoint },
    dt: number,
    minScale = 0.05
  ): boolean {
    agent.enterDoorTimer -= dt;
    const progress = THREE.MathUtils.clamp(
      1 - agent.enterDoorTimer / ENTER_DOOR_DURATION,
      0,
      1
    );
    const fx = doorAnchor.faceTarget.x - agent.enterStartX;
    const fz = doorAnchor.faceTarget.z - agent.enterStartZ;
    const flen = Math.hypot(fx, fz) || 1;
    const stepIn = 0.55 * progress;
    const curX = agent.enterStartX + (fx / flen) * stepIn;
    const curZ = agent.enterStartZ + (fz / flen) * stepIn;
    const groundY = this.getLandHeight(agent.enterStartX, agent.enterStartZ);
    agent.group.position.set(curX, groundY, curZ);
    agent.group.rotation.y = Math.atan2(fx, fz);
    agent.group.scale.setScalar(
      Math.max(minScale, 1 - progress * (1 - minScale))
    );

    if (agent.enterDoorTimer <= 0) {
      agent.x = doorAnchor.doorstep.x;
      agent.z = doorAnchor.doorstep.z;
      agent.group.position.set(agent.x, groundY, agent.z);
      agent.group.scale.setScalar(1);
      agent.group.visible = false;
      return true;
    }
    return false;
  }

  private buildScheduleStateView(): ScheduleStateView {
    return {
      clock: {
        secondsOfDay: this.clockSecondsOfDay,
        totalGameSeconds: 0,
      },
      cubes: this.lastCubes,
      totalMonths: this.totalMonths,
      population: this.lastPopulation,
      citizens: this.lastCitizens,
    };
  }

  private resolveAgentSchedule(agent: LivingAgent): {
    phase: SchedulePhase;
    isStudent: boolean;
    hasRealShift: boolean;
  } {
    const view = this.buildScheduleStateView();
    let citizen =
      agent.citizenId !== null
        ? this.citizenById.get(agent.citizenId) ?? null
        : null;

    if (!citizen) {
      // Visual-only fallback for palace guards (no police_post slot in build) or shoreline fishers
      const synthAge =
        agent.role === 'child' ? 9 : agent.role === 'elder' ? 62 : 28;
      const synthBirthMonth = this.totalMonths - synthAge;
      citizen = {
        id: agent.id,
        name: agent.name,
        gender: agent.isFemale ? 'f' : 'm',
        birthMonth: synthBirthMonth,
        householdId: 0,
        homeCubeId: agent.homeSpot.cubeId,
        spouseId: null,
        parentIds: null,
        jobCubeId:
          agent.role === 'police' || agent.role === 'child'
            ? null
            : agent.workSpot?.cubeId ?? null,
        jobThemeId:
          agent.role === 'police' || agent.role === 'child'
            ? null
            : agent.workSpot?.themeId ?? null,
        wealth: 0,
        attrs: {
          physical: 50,
          professional: 50,
          social: 50,
          health: 50,
          intelligence: 50,
        },
        traits: generateTraits(agent.id, synthBirthMonth),
        memories: [],
        opinionOfKing: 0,
        needHistory7: [],
        preferredVenueCubeId: null,
        cvFiled: false,
        housingRequestMonth: null,
      };
    }

    const shift = getCitizenShift(citizen, view, this.lastStaffedSlots);
    const phase = getSchedulePhase(citizen, view, this.lastStaffedSlots);
    return {
      phase,
      isStudent: shift?.template === 'SCHOOL',
      hasRealShift: shift !== null,
    };
  }

  private tuckAgentIndoors(agent: LivingAgent): void {
    const anchor =
      agent.role === 'police' ? this.palaceSpot : agent.homeSpot;
    agent.x = anchor.doorstep.x;
    agent.z = anchor.doorstep.z;
    const y = this.getLandHeight(agent.x, agent.z);
    agent.group.position.set(agent.x, y, agent.z);
    agent.group.scale.setScalar(1);
    agent.group.visible = false;
    agent.state = 'AT_HOME';
    agent.stateTimer = 3.0;
    agent.waypoints = [];
    agent.waypointIdx = 0;
    agent.activeBreakSpot = null;
    agent.targetThemeId = 'house';
    agent.activeFaceTarget = anchor.faceTarget;
    agent.insideBuilding = false;
    agent.activeDoorAnchor = null;
    agent.pendingIndoorState = null;
    agent.pendingIndoorDuration = 0;
  }

  private routeAgentHome(agent: LivingAgent): void {
    if (agent.state === 'AT_HOME' && !agent.group.visible) {
      agent.stateTimer = 3.0;
      return;
    }
    if (agent.state === 'ENTERING_HOME' || agent.state === 'TO_HOME') {
      return;
    }
    this.exitIndoorAtDoorstep(agent);
    const anchor =
      agent.role === 'police' ? this.palaceSpot : agent.homeSpot;
    agent.activeBreakSpot = null;
    agent.state = 'TO_HOME';
    agent.stateTimer = 0;
    this.routeAgentTo(
      agent,
      anchor.doorstep,
      agent.role === 'police' ? 'palace' : 'house',
      anchor.faceTarget,
      anchor.cubeId,
      anchor.approachOffset
    );
  }

  public setOnPrayerCompleted(
    cb?: (sessionId: number, citizenId: number) => void
  ): void {
    this.onPrayerCompleted = cb;
  }

  private isInPrayerFlow(state: RoutineState): boolean {
    return (
      state === 'TO_PRAYER' ||
      state === 'ENTERING_MOSQUE' ||
      state === 'PRAYING' ||
      state === 'RETURNING_FROM_PRAYER'
    );
  }

  private routeReturnFromPrayer(agent: LivingAgent): void {
    const { phase, isStudent, hasRealShift } = this.resolveAgentSchedule(agent);
    agent.lastSchedulePhase = phase;
    agent.activeBreakSpot = null;
    agent.state = 'RETURNING_FROM_PRAYER';
    agent.stateTimer = 0;

    if (
      (phase === 'commute' || phase === 'working') &&
      hasRealShift &&
      agent.workSpot &&
      !isStudent
    ) {
      agent.prayerReturnTarget = 'work';
      agent.workSpotIdx = agent.id % agent.workSpot.workSpots.length;
      const targetPt =
        agent.workSpot.workSpots[agent.workSpotIdx] ?? agent.workSpot.doorstep;
      this.routeAgentTo(
        agent,
        targetPt,
        agent.workSpot.themeId,
        agent.workSpot.faceTarget,
        agent.workSpot.cubeId,
        agent.workSpot.approachOffset
      );
      return;
    }

    if (
      (phase === 'school' || (phase === 'commute' && isStudent)) &&
      this.schoolSpots.length > 0
    ) {
      agent.prayerReturnTarget = 'school';
      const s = this.schoolSpots[agent.id % this.schoolSpots.length];
      agent.playKind = 'school';
      this.routeAgentTo(
        agent,
        s.doorstep,
        'school',
        s.faceTarget,
        s.cubeId,
        s.approachOffset
      );
      return;
    }

    if (phase === 'evening') {
      agent.prayerReturnTarget = 'break';
      const b = this.pickNearestBreakSpot(
        agent.x,
        agent.z,
        agent.role === 'elder'
      );
      agent.activeBreakSpot = b;
      this.routeAgentTo(
        agent,
        b.doorstep,
        b.themeId,
        b.faceTarget,
        b.cubeId,
        b.approachOffset
      );
      return;
    }

    // sleep or home_morning -> walk home cleanly
    agent.prayerReturnTarget = 'home';
    const anchor = agent.role === 'police' ? this.palaceSpot : agent.homeSpot;
    this.routeAgentTo(
      agent,
      anchor.doorstep,
      agent.role === 'police' ? 'palace' : 'house',
      anchor.faceTarget,
      anchor.cubeId,
      anchor.approachOffset
    );
  }

  private syncActivePrayer(session: ActivePrayerSession | null): void {
    if (!session || session.logged) {
      this.offscreenPrayerTimers.clear();
      this.offscreenPrayerDispatchedKey = null;
      for (let i = 0; i < this.agents.length; i++) {
        const a = this.agents[i];
        if (a.state === 'TO_PRAYER') {
          a.prayerMosqueSpot = null;
          a.prayerReturnTarget = null;
          this.assignNextRoutine(a);
        }
      }
      return;
    }

    const attendeeMosque = new Map<number, number>();
    for (let i = 0; i < session.attendees.length; i++) {
      const att = session.attendees[i];
      attendeeMosque.set(att.citizenId, att.mosqueCubeId);
    }
    const completedSet = new Set<number>(session.completedCitizenIds);
    const visibleCitizenIds = new Set<number>();

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (a.citizenId === null) continue;
      visibleCitizenIds.add(a.citizenId);

      const mosqueCubeId = attendeeMosque.get(a.citizenId);
      if (mosqueCubeId === undefined || completedSet.has(a.citizenId)) continue;
      if (a.prayerSessionId === session.id) continue;

      const mosqueSpot = this.mosqueSpots.get(mosqueCubeId);
      if (!mosqueSpot) continue;

      this.exitIndoorAtDoorstep(a);
      a.prayerSessionId = session.id;
      a.prayerMosqueSpot = mosqueSpot;
      a.prayerTimer = 0;
      a.prayerReturnTarget = null;
      a.activeBreakSpot = null;
      a.state = 'TO_PRAYER';
      a.stateTimer = 0;
      a.bodyPivot.rotation.x = a.role === 'elder' ? 0.14 : 0;
      a.bodyPivot.rotation.z = 0;
      if (a.castingPivot) {
        a.castingPivot.rotation.x = 0;
      }

      this.routeAgentTo(
        a,
        mosqueSpot.doorstep,
        'mosque',
        mosqueSpot.faceTarget,
        mosqueSpot.cubeId,
        mosqueSpot.approachOffset
      );
    }

    // Prune any offscreen prayer timers for citizens no longer alive in the registry
    if (this.lastCitizens.length > 0 || this.citizenById.size === 0) {
      for (const cid of this.offscreenPrayerTimers.keys()) {
        if (!this.citizenById.has(cid)) {
          this.offscreenPrayerTimers.delete(cid);
        }
      }
    }

    // For kingdoms with > MAX_VISIBLE_AGENTS citizens (or visual police offset), track off-screen selected attendees
    // using real street-grid reachability + realistic walk time + 1 game-minute prayer duration (never teleporting)
    const dispatchKey = `${session.id}`;
    if (this.offscreenPrayerDispatchedKey !== dispatchKey) {
      this.offscreenPrayerTimers.clear();
      this.offscreenPrayerDispatchedKey = dispatchKey;

      for (let i = 0; i < session.attendees.length; i++) {
        const att = session.attendees[i];
        if (
          completedSet.has(att.citizenId) ||
          visibleCitizenIds.has(att.citizenId)
        ) {
          continue;
        }
        const mosqueSpot = this.mosqueSpots.get(att.mosqueCubeId);
        if (!mosqueSpot || !this.streetGrid) continue;
        const cit = this.citizenById.get(att.citizenId);
        if (!cit) continue;
        const startCubeId = cit.jobCubeId ?? cit.homeCubeId ?? this.palaceSpot.cubeId;
        const startCube = this.lastCubes[startCubeId];
        const startPt = startCube
          ? cellToWorldCenter(startCube.row, startCube.col)
          : this.palaceSpot.doorstep;
        const path = computeStreetPath(
          this.streetGrid,
          startPt.x,
          startPt.z,
          mosqueSpot.doorstep,
          {
            destCubeId: mosqueSpot.cubeId,
            destThemeId: 'mosque',
            destApproachOffset: mosqueSpot.approachOffset,
          }
        );
        if (!path.reachable) continue;
        let pathLen = 0;
        let px = startPt.x;
        let pz = startPt.z;
        for (let w = 0; w < path.waypoints.length; w++) {
          pathLen += Math.hypot(path.waypoints[w].x - px, path.waypoints[w].z - pz);
          px = path.waypoints[w].x;
          pz = path.waypoints[w].z;
        }
        const walkSeconds = pathLen / 2.0;
        this.offscreenPrayerTimers.set(att.citizenId, {
          sessionId: session.id,
          mosqueCubeId: att.mosqueCubeId,
          remaining: walkSeconds + CLOCK_CONSTANTS.REAL_SECONDS_PER_GAME_MINUTE,
        });
      }
    }
  }

  private enforceScheduleTransition(agent: LivingAgent): void {
    if (this.isInPrayerFlow(agent.state)) {
      return;
    }
    const { phase, isStudent, hasRealShift } = this.resolveAgentSchedule(agent);
    agent.lastSchedulePhase = phase;

    // Mega-audit Tier 1 (V1): illness outranks the schedule — a stage-2
    // patient leaves for the clinic, a stage-3 patient goes home, at
    // the first phase change after the illness lands.
    if (phase !== 'sleep' && this.applyIllnessBehaviour(agent)) {
      return;
    }

    if (phase === 'sleep') {
      if (agent.state === 'AT_HOME') {
        this.tuckAgentIndoors(agent);
      } else {
        this.routeAgentHome(agent);
      }
      return;
    }

    if (phase === 'commute' || phase === 'working') {
      if (isStudent && this.schoolSpots.length > 0) {
        const alreadyInSchoolFlow =
          (agent.state === 'PLAYING' && agent.playKind === 'school') ||
          (agent.state === 'ENTERING_BUILDING' &&
            agent.pendingIndoorState === 'PLAYING' &&
            agent.playKind === 'school');
        if (!alreadyInSchoolFlow) {
          this.exitIndoorAtDoorstep(agent);
          const s = this.schoolSpots[agent.id % this.schoolSpots.length];
          agent.state = 'PLAYING';
          agent.stateTimer = 0;
          agent.playKind = 'school';
          this.routeAgentTo(
            agent,
            s.doorstep,
            'school',
            s.faceTarget,
            s.cubeId,
            s.approachOffset
          );
        }
        return;
      }
      if (hasRealShift && agent.workSpot) {
        const alreadyInWorkFlow =
          agent.state === 'TO_WORK' ||
          agent.state === 'WORKING' ||
          (agent.state === 'ENTERING_BUILDING' &&
            agent.pendingIndoorState === 'WORKING');
        if (!alreadyInWorkFlow) {
          this.exitIndoorAtDoorstep(agent);
          agent.activeBreakSpot = null;
          agent.state = 'TO_WORK';
          agent.stateTimer = 0;
          agent.workSpotIdx = agent.id % agent.workSpot.workSpots.length;
          const targetPt =
            agent.workSpot.workSpots[agent.workSpotIdx] ??
            agent.workSpot.doorstep;
          this.routeAgentTo(
            agent,
            targetPt,
            agent.workSpot.themeId,
            agent.workSpot.faceTarget,
            agent.workSpot.cubeId,
            agent.workSpot.approachOffset
          );
        }
        return;
      }
    }

    if (phase === 'school' && this.schoolSpots.length > 0) {
      const alreadyInSchoolFlow =
        (agent.state === 'PLAYING' && agent.playKind === 'school') ||
        (agent.state === 'ENTERING_BUILDING' &&
          agent.pendingIndoorState === 'PLAYING' &&
          agent.playKind === 'school');
      if (!alreadyInSchoolFlow) {
        this.exitIndoorAtDoorstep(agent);
        const s = this.schoolSpots[agent.id % this.schoolSpots.length];
        agent.state = 'PLAYING';
        agent.stateTimer = 0;
        agent.playKind = 'school';
        this.routeAgentTo(
          agent,
          s.doorstep,
          'school',
          s.faceTarget,
          s.cubeId,
          s.approachOffset
        );
      }
      return;
    }

    if (phase === 'home_morning' && hasRealShift) {
      if (agent.state === 'AT_HOME') {
        agent.stateTimer = 3.0;
      } else {
        this.routeAgentHome(agent);
      }
      return;
    }

    if (
      phase === 'evening' &&
      (agent.state === 'WORKING' ||
        agent.state === 'TO_WORK' ||
        (agent.state === 'PLAYING' && agent.playKind === 'school') ||
        (agent.state === 'ENTERING_BUILDING' &&
          (agent.pendingIndoorState === 'WORKING' ||
            agent.pendingIndoorState === 'PLAYING')))
    ) {
      agent.stateTimer = 0;
      this.assignNextRoutine(agent);
    }
  }

  public setClockSeconds(secondsOfDay: number): void {
    const prevMinute = Math.floor(this.clockSecondsOfDay / 60);
    this.clockSecondsOfDay = secondsOfDay;
    const nextMinute = Math.floor(this.clockSecondsOfDay / 60);
    if (prevMinute === nextMinute) return;

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (this.isInPrayerFlow(a.state)) continue;
      const { phase } = this.resolveAgentSchedule(a);
      if (phase !== a.lastSchedulePhase) {
        this.enforceScheduleTransition(a);
      }
    }
  }

  private assignNextRoutine(agent: LivingAgent): void {
    const { phase, isStudent, hasRealShift } = this.resolveAgentSchedule(agent);
    agent.lastSchedulePhase = phase;

    // Sleep (22:00–05:00 for all non-NIGHT citizens): remain indoors invisible, or walk straight home
    if (phase === 'sleep') {
      if (agent.state === 'AT_HOME') {
        this.tuckAgentIndoors(agent);
      } else {
        this.routeAgentHome(agent);
      }
      return;
    }

    // Mega-audit Tier 1 (V1): any new routine decision re-checks the
    // illness takeover first (this is also the exit from a finished
    // clinic session: visited today -> home to rest). A fresh routine
    // likewise ends any staged inheritance gathering.
    agent.gatheringText = null;
    if (this.applyIllnessBehaviour(agent)) {
      return;
    }

    // Morning before shift for scheduled workers/students: remain resting at home until commute window
    if (phase === 'home_morning' && hasRealShift) {
      if (agent.state === 'AT_HOME') {
        this.tuckAgentIndoors(agent);
      } else {
        this.routeAgentHome(agent);
      }
      return;
    }

    // Commute or active work shift for citizens with real registry jobs
    if ((phase === 'commute' || phase === 'working') && hasRealShift && agent.workSpot && !isStudent) {
      if (agent.state === 'WORKING') {
        if (INDOOR_SERVICE_THEMES.has(agent.workSpot.themeId) && !agent.insideBuilding) {
          this.beginEnteringBuilding(
            agent,
            {
              cubeId: agent.workSpot.cubeId,
              themeId: agent.workSpot.themeId,
              doorstep: agent.workSpot.doorstep,
              faceTarget: agent.workSpot.faceTarget,
            },
            'WORKING',
            5.2 + Math.random() * 3.5
          );
          return;
        }
        agent.stateTimer = 5.2 + Math.random() * 3.5;
        return;
      }
      this.exitIndoorAtDoorstep(agent);
      agent.activeBreakSpot = null;
      agent.state = 'TO_WORK';
      agent.stateTimer = 0;
      agent.workSpotIdx = agent.id % agent.workSpot.workSpots.length;
      const targetPt = agent.workSpot.workSpots[agent.workSpotIdx] ?? agent.workSpot.doorstep;
      this.routeAgentTo(
        agent,
        targetPt,
        agent.workSpot.themeId,
        agent.workSpot.faceTarget,
        agent.workSpot.cubeId,
        agent.workSpot.approachOffset
      );
      return;
    }

    // Student commute / active school hours when a staffed school exists
    if ((phase === 'school' || (phase === 'commute' && isStudent)) && this.schoolSpots.length > 0) {
      if (agent.state === 'PLAYING' && agent.playKind === 'school' && agent.insideBuilding) {
        agent.stateTimer = 4.0 + Math.random() * 2.5;
        return;
      }
      this.exitIndoorAtDoorstep(agent);
      agent.activeBreakSpot = null;
      const s = this.schoolSpots[agent.id % this.schoolSpots.length];
      agent.state = 'PLAYING';
      agent.stateTimer = 0;
      agent.playKind = 'school';
      this.routeAgentTo(
        agent,
        s.doorstep,
        'school',
        s.faceTarget,
        s.cubeId,
        s.approachOffset
      );
      return;
    }

    this.exitIndoorAtDoorstep(agent);
    agent.activeBreakSpot = null;

    if (agent.role === 'police') {
      agent.state = 'PATROL';
      agent.patrolStep += 1;
      if (agent.patrolStep % 2 === 0 || this.freeStreetCenters.length === 0) {
        agent.patrolAtPalace = true;
        this.routeAgentTo(
          agent,
          this.palaceSpot.doorstep,
          'palace',
          this.palaceSpot.faceTarget,
          this.palaceSpot.cubeId,
          this.palaceSpot.approachOffset
        );
      } else {
        agent.patrolAtPalace = false;
        const streetPt =
          this.freeStreetCenters[
            (agent.patrolStep * 3 + agent.id) % this.freeStreetCenters.length
          ];
        this.routeAgentTo(agent, streetPt, null, null);
      }
      return;
    }

    if (agent.role === 'child') {
      agent.state = 'PLAYING';
      // Mega-audit Tier 1 (V4): in the evening a child joins his
      // parents at their break venue when a parent is visibly there —
      // the family spends the evening together in the world, not as a
      // name list in a card.
      if (phase === 'evening') {
        const childCitizen =
          agent.citizenId !== null
            ? (this.citizenById.get(agent.citizenId) ?? null)
            : null;
        const parentIds = childCitizen?.parentIds ?? null;
        if (parentIds) {
          for (const p of this.agents) {
            if (
              p.citizenId !== null &&
              (parentIds[0] === p.citizenId || parentIds[1] === p.citizenId) &&
              (p.state === 'TO_BREAK' || p.state === 'ON_BREAK') &&
              p.activeBreakSpot
            ) {
              agent.playKind = 'venue';
              agent.activeBreakSpot = p.activeBreakSpot;
              this.routeAgentTo(
                agent,
                p.activeBreakSpot.doorstep,
                p.activeBreakSpot.themeId,
                p.activeBreakSpot.faceTarget,
                p.activeBreakSpot.cubeId,
                p.activeBreakSpot.approachOffset
              );
              return;
            }
          }
        }
      }
      const roll = Math.random();
      if (this.gardenSpots.length > 0 && roll < 0.55) {
        const g = this.gardenSpots[agent.id % this.gardenSpots.length];
        agent.playKind = 'garden';
        this.routeAgentTo(
          agent,
          g.doorstep,
          'garden',
          g.faceTarget,
          g.cubeId,
          g.approachOffset
        );
      } else {
        // Mega-audit Tier 1 (V4): a child plays at HIS OWN family's
        // doorstep — never at a stranger's randomly chosen house.
        agent.playKind = 'house';
        const h = agent.homeSpot;
        this.routeAgentTo(
          agent,
          h.doorstep,
          'house',
          h.faceTarget,
          h.cubeId,
          h.approachOffset
        );
      }
      return;
    }

    if (agent.role === 'elder') {
      if (agent.state === 'AT_HOME' || agent.state === 'WAITING') {
        const b = this.pickNearestBreakSpot(agent.x, agent.z, true);
        agent.activeBreakSpot = b;
        agent.state = 'TO_BREAK';
        this.routeAgentTo(
          agent,
          b.doorstep,
          b.themeId,
          b.faceTarget,
          b.cubeId,
          b.approachOffset
        );
      } else {
        agent.state = 'TO_HOME';
        this.routeAgentTo(
          agent,
          agent.homeSpot.doorstep,
          'house',
          agent.homeSpot.faceTarget,
          agent.homeSpot.cubeId,
          agent.homeSpot.approachOffset
        );
      }
      return;
    }

    // Evening / post-work routine for workers (shift ended, before 22:00 sleep)
    if (agent.workSpot && hasRealShift) {
      if (agent.state === 'WORKING' || agent.state === 'AT_HOME' || agent.state === 'WAITING') {
        const b = this.pickNearestBreakSpot(agent.x, agent.z, false);
        agent.activeBreakSpot = b;
        agent.state = 'TO_BREAK';
        this.routeAgentTo(
          agent,
          b.doorstep,
          b.themeId,
          b.faceTarget,
          b.cubeId,
          b.approachOffset
        );
        return;
      }
      agent.state = 'TO_HOME';
      this.routeAgentTo(
        agent,
        agent.homeSpot.doorstep,
        'house',
        agent.homeSpot.faceTarget,
        agent.homeSpot.cubeId,
        agent.homeSpot.approachOffset
      );
      return;
    }

    // General townsfolk (unemployed adults without assigned workplace — never routed to a workplace)
    if (agent.state === 'AT_HOME' || agent.state === 'WAITING') {
      const b = this.pickNearestBreakSpot(agent.x, agent.z, false);
      agent.activeBreakSpot = b;
      agent.state = 'TO_BREAK';
      this.routeAgentTo(
        agent,
        b.doorstep,
        b.themeId,
        b.faceTarget,
        b.cubeId,
        b.approachOffset
      );
    } else {
      agent.state = 'TO_HOME';
      this.routeAgentTo(
        agent,
        agent.homeSpot.doorstep,
        'house',
        agent.homeSpot.faceTarget,
        agent.homeSpot.cubeId,
        agent.homeSpot.approachOffset
      );
    }
  }

  /**
   * Graphics Round 2 (E5): switch the citizen outfit palette. Pharaonic
   * mode = white/cream linen garments, one lapis accent dress, turquoise
   * apron accent, dark kohl hair, gold collar bands on. Base mode restores
   * the exact captured colours. Shared materials are recoloured in place,
   * so the switch is instant, allocation-free and leak-free.
   */
  public setPharaonicOutfits(active: boolean): void {
    if (active === this.pharaonicOutfits) return;
    this.pharaonicOutfits = active;

    const garmentMats: THREE.MeshStandardMaterial[] = [
      this.farmerMat,
      this.fisherMat,
      this.minerMat,
      this.woodcutterMat,
      this.bakerMat,
      this.shopkeeperMat,
      this.managerMat,
      this.elderMat,
      this.policeMat,
      this.apronAccentMat,
      ...this.manMats,
      ...this.womanMats,
      ...this.childMats,
      ...this.scarfMats,
      ...this.hairMats,
      ...this.legMats,
    ];

    if (!this.paletteBackup) {
      this.paletteBackup = new Map();
      for (const m of garmentMats) {
        this.paletteBackup.set(m, m.color.getHex());
      }
    }

    if (!active) {
      for (const m of garmentMats) {
        const hex = this.paletteBackup.get(m);
        if (hex !== undefined) m.color.setHex(hex);
      }
    } else {
      const setAll = (mats: THREE.MeshStandardMaterial[], hexes: number[]) => {
        mats.forEach((m, i) => m.color.setHex(hexes[i % hexes.length]));
      };
      // White/cream linen for every working garment, role told by trim only
      this.farmerMat.color.setHex(0xe6d7b4);
      this.fisherMat.color.setHex(0xdccfae);
      this.minerMat.color.setHex(0xd8c9a4);
      this.woodcutterMat.color.setHex(0xe2d2ac);
      this.bakerMat.color.setHex(0xf7efdd);
      this.shopkeeperMat.color.setHex(0xefe0bc);
      this.managerMat.color.setHex(0xf2e6c8);
      this.elderMat.color.setHex(0xf5eedd);
      this.policeMat.color.setHex(0x2c56a8); // lapis uniform
      this.apronAccentMat.color.setHex(0x2fa3a0); // turquoise accent
      setAll(this.manMats, [0xf2e8d5, 0xe9dcc0, 0xdfcfa8]);
      setAll(this.womanMats, [0xf5eedd, 0x2c56a8, 0xe8d9b8, 0xf0e2c4]);
      setAll(this.childMats, [0xf7efdd, 0xefe3c2, 0xe9d9ae, 0xf3e8ce]);
      setAll(this.scarfMats, [0xf5eedd, 0xe9bc55]); // linen + gold
      setAll(this.hairMats, [0x17110c, 0x1f150d, 0x120d09]); // dark kohl
      setAll(this.legMats, [0xe8dcc0, 0xdfcfa8, 0xefe3c2]);
    }

    for (const agent of this.agents) {
      const collar = agent.group.getObjectByName('pharaonicCollar');
      if (collar) collar.visible = active;
      // MERGE COMPOSITION: agents whose robe uses a per-citizen wardrobe
      // material (Prompt 8) are NOT recoloured by the shared-material pass
      // above. Invalidate their wardrobe key so the next sync rebuilds the
      // body through the existing Prompt 8 rebuild path, where
      // createAgentMesh applies the composition rule (package palette
      // suppresses the override while active; the override returns when
      // the package is switched off). '#palette#' can never equal a real
      // wardrobeRenderKey (`tier:color:accent:variant:flag`).
      agent.wardrobeKey = '#palette#';
    }
  }

  public sync(
    cubes: Cube[],
    population: number,
    satisfaction: number,
    staffedSlots: Set<string>,
    seaCoords: AnchorPoint[],
    camp?: ArrivalCamp,
    citizens?: Citizen[],
    clockSecondsOfDay?: number,
    totalMonths?: number,
    activePrayer?: ActivePrayerSession | null,
    gameDay?: number,
    // Mega-audit Tier 1 (V5): settled estates, for staging the
    // inheritance moment in the world during its settlement month.
    estates?: EstateRecord[]
  ): void {
    this.lastCubes = cubes;
    this.lastPopulation = population;
    this.lastSatisfaction = satisfaction;
    this.lastStaffedSlots = staffedSlots;
    this.seaCoords = seaCoords;
    if (typeof clockSecondsOfDay === 'number' && Number.isFinite(clockSecondsOfDay)) {
      this.clockSecondsOfDay = clockSecondsOfDay;
    }
    if (typeof totalMonths === 'number' && Number.isFinite(totalMonths)) {
      this.totalMonths = totalMonths;
    }
    if (typeof gameDay === 'number' && Number.isFinite(gameDay)) {
      this.gameDay = Math.max(1, Math.trunc(gameDay));
    }
    this.lastCitizens = citizens ?? [];
    this.citizenById.clear();
    if (citizens) {
      for (let i = 0; i < citizens.length; i++) {
        this.citizenById.set(citizens[i].id, citizens[i]);
      }
      // Immediately drop any offscreen prayer timer for a citizen no longer in the living registry
      for (const cid of this.offscreenPrayerTimers.keys()) {
        if (!this.citizenById.has(cid)) {
          this.offscreenPrayerTimers.delete(cid);
        }
      }
    }
    this.houseSpots = [];
    this.breakSpots = [];
    this.schoolSpots = [];
    this.gardenSpots = [];
    this.freeStreetCenters = [];
    this.mosqueSpots.clear();
    this.clinicSpots = [];

    // Element 2.1: Rebuild 12x12 walkability street grid from current cubes
    this.streetGrid = buildStreetGrid(cubes, seaCoords);

    const staffedWorkSlots: Array<{
      role: CitizenRoleId;
      spot: WorkAnchorSpot;
      count: number;
    }> = [];
    const workSpotByCubeTheme = new Map<string, WorkAnchorSpot>();

    // Rebuild Palace courtyard anchor first
    const palaceCube = findPalaceCube(cubes);
    if (palaceCube) {
      const palaceCellPos = cellToWorldCenter(palaceCube.row, palaceCube.col);
      const palaceAnchors = getBuildingAnchors(
        'palace',
        'full',
        0,
        palaceCellPos,
        { cubes, seaCoords, row: palaceCube.row, col: palaceCube.col }
      );
      this.palaceSpot = {
        cubeId: palaceCube.id,
        themeId: 'palace',
        doorstep: palaceAnchors.doorstep,
        faceTarget: palaceAnchors.faceTarget,
        approachOffset: palaceAnchors.approachOffset,
      };
    }

    // Element 1.2: Rebuild houseSpots, breakSpots, schoolSpots, gardenSpots, and workSpots from building anchors
    for (let i = 0; i < cubes.length; i++) {
      const c = cubes[i];
      if (c.owner !== 'player') continue;
      const cellCenter = cellToWorldCenter(c.row, c.col);

      if (isCellWalkable(this.streetGrid, c.row, c.col)) {
        this.freeStreetCenters.push(cellCenter);
      }

      const slotEntries: Array<{ slot: SlotIndex; themeId: ThemeId | null }> = [
        { slot: 0, themeId: c.themeId },
        { slot: 1, themeId: c.secondThemeId },
      ];

      for (let s = 0; s < slotEntries.length; s++) {
        const entry = slotEntries[s];
        if (!entry.themeId) continue;

        const def = THEMES[entry.themeId];
        const anchors: BuildingAnchors = getBuildingAnchors(
          entry.themeId,
          def.footprint,
          entry.slot,
          cellCenter,
          { cubes, seaCoords, row: c.row, col: c.col }
        );

        if (entry.themeId === 'house') {
          this.houseSpots.push({
            cubeId: c.id,
            doorstep: anchors.doorstep,
            faceTarget: anchors.faceTarget,
            approachOffset: anchors.approachOffset,
          });
        } else if (entry.themeId === 'clinic') {
          // Mega-audit Tier 1 (V1): patients route to the clinic door —
          // collected for EVERY clinic, staffed or not (an unstaffed
          // clinic still exists as a place; the health data decides
          // who is sent, this list only says where the door is).
          this.clinicSpots.push({
            cubeId: c.id,
            themeId: 'clinic',
            doorstep: anchors.doorstep,
            faceTarget: anchors.faceTarget,
          });
        } else if (entry.themeId === 'school') {
          const spot: BreakAnchorSpot = {
            cubeId: c.id,
            themeId: 'palace', // placeholder unused; schoolSpots used for children
            doorstep: anchors.doorstep,
            faceTarget: anchors.faceTarget,
            approachOffset: anchors.approachOffset,
          };
          this.schoolSpots.push(spot);
        } else if (entry.themeId === 'garden') {
          const spot: BreakAnchorSpot = {
            cubeId: c.id,
            themeId: 'garden',
            doorstep: anchors.doorstep,
            faceTarget: anchors.faceTarget,
            approachOffset: anchors.approachOffset,
          };
          this.gardenSpots.push(spot);
          this.breakSpots.push(spot);
        } else if (
          entry.themeId === 'mosque' ||
          entry.themeId === 'restaurant' ||
          entry.themeId === 'cafe' ||
          entry.themeId === 'grand_market' ||
          entry.themeId === 'shop' ||
          entry.themeId === 'theater'
        ) {
          const spot: BreakAnchorSpot = {
            cubeId: c.id,
            themeId: entry.themeId,
            doorstep: anchors.doorstep,
            faceTarget: anchors.faceTarget,
            approachOffset: anchors.approachOffset,
          };
          this.breakSpots.push(spot);
          if (entry.themeId === 'mosque') {
            this.mosqueSpots.set(c.id, spot);
          }
        }

        // Staffed workplace assignment (sea spawns a visible shoreline fisher even though workers === 0)
        const role = themeToWorkerRole(entry.themeId);
        const slotKey = makeSlotKey(c.id, entry.slot);
        if (role && (entry.themeId === 'sea' || staffedSlots.has(slotKey))) {
          const desired = entry.themeId === 'sea' ? 1 : Math.min(2, Math.max(1, def.workers));
          const workSpot: WorkAnchorSpot = {
            cubeId: c.id,
            themeId: entry.themeId,
            doorstep: anchors.doorstep,
            workSpots: anchors.workSpots,
            faceTarget: anchors.faceTarget,
            approachOffset: anchors.approachOffset,
          };
          workSpotByCubeTheme.set(`${c.id}:${entry.themeId}`, workSpot);
          staffedWorkSlots.push({
            role,
            spot: workSpot,
            count: desired,
          });
        }
      }
    }

    // Palace courtyard is always a valid open-air break destination
    this.breakSpots.push(this.palaceSpot);

    // Fallback home spot if the player demolished all houses
    const fallbackHome: HomeAnchorSpot =
      this.houseSpots.length > 0
        ? this.houseSpots[0]
        : {
            cubeId: this.palaceSpot.cubeId,
            doorstep: this.palaceSpot.doorstep,
            faceTarget: this.palaceSpot.faceTarget,
            approachOffset: this.palaceSpot.approachOffset,
          };

    // Visible agents capped at min(living population, 36); never exceed living registry count
    const effectivePopulation =
      citizens !== undefined ? Math.min(population, citizens.length) : population;
    const targetCount = Math.min(
      MAX_VISIBLE_AGENTS,
      Math.max(0, Math.floor(effectivePopulation))
    );
    const campSet = new Set<number>(camp?.residentIds ?? []);
    const availableCitizens = (citizens ?? []).filter((c) => !campSet.has(c.id));
    const claimedCitizenIds = new Set<number>();

    const claimCitizen = (predicate: (c: Citizen) => boolean): Citizen | null => {
      for (let k = 0; k < availableCitizens.length; k++) {
        const c = availableCitizens[k];
        if (claimedCitizenIds.has(c.id)) continue;
        if (predicate(c)) {
          claimedCitizenIds.add(c.id);
          return c;
        }
      }
      return null;
    };

    const desiredSpecs: Array<{
      role: CitizenRoleId;
      workSpot: WorkAnchorSpot | null;
      citizen: Citizen | null;
    }> = [];

    // Internal security police officers (1-2 depending on population)
    if (targetCount >= 6) {
      desiredSpecs.push({ role: 'police', workSpot: null, citizen: null });
    }
    if (targetCount >= 22) {
      desiredSpecs.push({ role: 'police', workSpot: null, citizen: null });
    }

    // Staffed workers — bound to real registry citizens employed at each exact cube + theme
    for (let i = 0; i < staffedWorkSlots.length; i++) {
      const ws = staffedWorkSlots[i];
      for (let k = 0; k < ws.count; k++) {
        if (desiredSpecs.length >= targetCount) break;
        const bound = claimCitizen(
          (c) =>
            c.jobCubeId === ws.spot.cubeId &&
            c.jobThemeId === ws.spot.themeId &&
            ageYears(c, this.totalMonths) >= 14
        );
        desiredSpecs.push({ role: ws.role, workSpot: ws.spot, citizen: bound });
      }
      if (desiredSpecs.length >= targetCount) break;
    }

    // Fill remaining visible citizens with real registry townsfolk (children, elders, unemployed adults)
    const familyCycle: CitizenRoleId[] = ['woman', 'child', 'man', 'woman', 'elder', 'child'];
    let cycleIdx = 0;
    while (desiredSpecs.length < targetCount) {
      const preferredRole = familyCycle[cycleIdx % familyCycle.length];
      let bound: Citizen | null = null;
      let resolvedRole: CitizenRoleId = preferredRole;

      if (preferredRole === 'child') {
        bound = claimCitizen((c) => ageYears(c, this.totalMonths) < 14);
      } else if (preferredRole === 'elder') {
        bound = claimCitizen(
          (c) => ageYears(c, this.totalMonths) >= 55 && c.jobCubeId === null
        );
      } else if (preferredRole === 'woman') {
        bound = claimCitizen(
          (c) =>
            ageYears(c, this.totalMonths) >= 14 &&
            c.gender === 'f' &&
            c.jobCubeId === null
        );
      } else {
        bound = claimCitizen(
          (c) =>
            ageYears(c, this.totalMonths) >= 14 &&
            c.gender === 'm' &&
            c.jobCubeId === null
        );
      }

      let resolvedWorkSpot: WorkAnchorSpot | null = null;
      if (!bound) {
        bound = claimCitizen((c) => c.jobCubeId === null);
        if (bound) {
          const age = ageYears(bound, this.totalMonths);
          resolvedRole =
            age < 14
              ? 'child'
              : age >= 55
                ? 'elder'
                : bound.gender === 'f'
                  ? 'woman'
                  : 'man';
        }
      }

      if (!bound) {
        bound = claimCitizen(() => true);
        if (bound) {
          const age = ageYears(bound, this.totalMonths);
          const jobRole = bound.jobThemeId
            ? themeToWorkerRole(bound.jobThemeId)
            : null;
          resolvedRole =
            jobRole ??
            (age < 14
              ? 'child'
              : age >= 55
                ? 'elder'
                : bound.gender === 'f'
                  ? 'woman'
                  : 'man');
          if (bound.jobCubeId !== null && bound.jobThemeId !== null) {
            resolvedWorkSpot =
              workSpotByCubeTheme.get(`${bound.jobCubeId}:${bound.jobThemeId}`) ??
              null;
          }
        }
      }

      desiredSpecs.push({
        role: resolvedRole,
        workSpot: resolvedWorkSpot,
        citizen: bound,
      });
      cycleIdx += 1;
    }

    const roleSig = desiredSpecs
      .map(
        (s) =>
          // Mega-audit Tier 1 (V3): the wardrobe render key is part of
          // the signature — a class change (which re-dresses the body)
          // or a wardrobe change alone must re-run the stable matching
          // pass so the body is rebuilt, even when nothing else moved.
          `${s.role}:${s.citizen ? s.citizen.id : '-'}:${s.workSpot ? `${s.workSpot.cubeId}:${s.workSpot.doorstep.x.toFixed(1)},${s.workSpot.doorstep.z.toFixed(1)}` : '-'}:${s.citizen ? wardrobeRenderKey(s.citizen) : ''}`
      )
      .join('|');
    const gridSig = `${seaCoords.length}:${this.houseSpots.length}:${this.freeStreetCenters.length}`;
    const fullSig = `${roleSig}#${gridSig}`;

    // Drop any agent whose bound citizen is no longer in the living registry (death / emigration)
    let droppedDeceased = false;
    if (citizens !== undefined) {
      for (let i = this.agents.length - 1; i >= 0; i--) {
        const a = this.agents[i];
        if (a.citizenId !== null && !this.citizenById.has(a.citizenId)) {
          this.group.remove(a.group);
          if (this.selectedAgentId === a.id) {
            this.selectedAgentId = null;
            this.selectedRingMesh.visible = false;
          }
          this.agents.splice(i, 1);
          droppedDeceased = true;
        }
      }
    }

    if (
      droppedDeceased ||
      fullSig !== this.lastRoleSignature ||
      this.agents.length !== targetCount
    ) {
      this.lastRoleSignature = fullSig;

      // Match existing agents stably by citizenId so a death removes ONLY the dead citizen's agent
      // (preventing surviving agents from swapping IDs or hijacking an open CitizenCard)
      const existingByCitizenId = new Map<number, LivingAgent>();
      const existingUnbound: LivingAgent[] = [];
      for (let i = 0; i < this.agents.length; i++) {
        const a = this.agents[i];
        if (a.citizenId !== null) {
          existingByCitizenId.set(a.citizenId, a);
        } else {
          existingUnbound.push(a);
        }
      }
      const nextAgents: LivingAgent[] = [];
      const consumedAgentIds = new Set<number>();

      for (let i = 0; i < targetCount; i++) {
        const spec = desiredSpecs[i];
        const homeByCube =
          spec.citizen && spec.citizen.homeCubeId !== null
            ? this.houseSpots.find((h) => h.cubeId === spec.citizen!.homeCubeId) ?? null
            : null;
        const home =
          homeByCube ??
          (this.houseSpots.length > 0
            ? this.houseSpots[i % this.houseSpots.length]
            : fallbackHome);

        let existing: LivingAgent | undefined;
        if (spec.citizen) {
          existing = existingByCitizenId.get(spec.citizen.id);
          if (existing) {
            existingByCitizenId.delete(spec.citizen.id);
          }
        } else {
          const idx = existingUnbound.findIndex((a) => a.role === spec.role);
          if (idx >= 0) {
            existing = existingUnbound.splice(idx, 1)[0];
          } else if (existingUnbound.length > 0) {
            existing = existingUnbound.shift();
          }
        }
        if (existing) {
          consumedAgentIds.add(existing.id);
          existing.homeSpot = home;
          existing.citizenId = spec.citizen?.id ?? null;
          if (spec.citizen) {
            existing.name = spec.citizen.name;
            existing.isFemale = spec.citizen.gender === 'f';
          }
          const workChanged =
            existing.workSpot?.cubeId !== spec.workSpot?.cubeId ||
            existing.workSpot?.themeId !== spec.workSpot?.themeId;
          existing.workSpot = spec.workSpot;

          // If a new building or sea was built under an agent, nudge cleanly to doorstep
          const strandedOnWater = isPointOverWater(existing.x, existing.z, seaCoords);
          const allowedFieldId =
            existing.state === 'WORKING' &&
            existing.workSpot &&
            WALKABLE_FIELD_THEMES.has(existing.workSpot.themeId)
              ? existing.workSpot.cubeId
              : undefined;
          const strandedInWall = isPointInsideAnyBuildingFootprint(
            existing.x,
            existing.z,
            cubes,
            allowedFieldId
          );
          if (strandedOnWater || strandedInWall) {
            existing.x = home.doorstep.x;
            existing.z = home.doorstep.z;
            const y = this.getLandHeight(existing.x, existing.z);
            existing.group.position.set(existing.x, y, existing.z);
            existing.group.visible = true;
            existing.group.scale.setScalar(1);
            existing.insideBuilding = false;
            existing.activeDoorAnchor = null;
            existing.pendingIndoorState = null;
            existing.pendingIndoorDuration = 0;
            existing.state = 'AT_HOME';
            existing.stateTimer = 0.25;
            existing.waypoints = [];
          }

          if (existing.role !== spec.role) {
            this.group.remove(existing.group);
            existing.role = spec.role;
            existing.isFemale = spec.citizen
              ? spec.citizen.gender === 'f'
              : spec.role === 'woman' || (spec.role === 'child' && existing.id % 2 === 1);
            existing.name = spec.citizen
              ? spec.citizen.name
              : existing.isFemale
                ? FEMALE_NAMES[existing.id % FEMALE_NAMES.length]
                : MALE_NAMES[existing.id % MALE_NAMES.length];
            const baseSpeed = getBaseSpeedForRole(spec.role);
            const speedVar = 0.85 + deterministicUnit(existing.id * 7 + 3) * 0.3;
            existing.speed = baseSpeed * speedVar;

            existing.wardrobeKey = spec.citizen
              ? wardrobeRenderKey(spec.citizen)
              : '';
            const built = this.createAgentMesh(
              existing.id,
              spec.role,
              existing.id,
              this.wardrobeRobeMaterial(spec.citizen ?? undefined, spec.role),
              // Chain-plan element 5: the citizen's shoes colour (or
              // barefoot) rides the same rebuild as his robe.
              spec.citizen ? getCitizenRenderWardrobe(spec.citizen).shoesColor : undefined
            );
            const y = this.getLandHeight(existing.x, existing.z);
            built.root.position.set(existing.x, y, existing.z);
            this.group.add(built.root);
            existing.group = built.root;
            existing.bodyPivot = built.bodyPivot;
            existing.castingPivot = built.castingPivot;
            existing.limbs = built.limbs;
            existing.insideBuilding = false;
            existing.activeDoorAnchor = null;
            existing.pendingIndoorState = null;
            existing.pendingIndoorDuration = 0;
            existing.state = 'AT_HOME';
            existing.stateTimer = 0.2;
            this.assignNextRoutine(existing);
          } else if (
            spec.citizen &&
            existing.wardrobeKey !== wardrobeRenderKey(spec.citizen)
          ) {
            // V5 Prompt 8: wardrobe changed (bought clothes, outfit wore
            // out, wealth tier moved) — swap the body only; the citizen
            // keeps walking his current routine uninterrupted.
            existing.wardrobeKey = wardrobeRenderKey(spec.citizen);
            const built = this.createAgentMesh(
              existing.id,
              existing.role,
              existing.id,
              this.wardrobeRobeMaterial(spec.citizen, existing.role),
              spec.citizen ? getCitizenRenderWardrobe(spec.citizen).shoesColor : undefined
            );
            const y = this.getLandHeight(existing.x, existing.z);
            built.root.position.set(existing.x, y, existing.z);
            built.root.rotation.y = existing.group.rotation.y;
            built.root.visible = existing.group.visible;
            built.root.scale.copy(existing.group.scale);
            this.group.remove(existing.group);
            this.group.add(built.root);
            existing.group = built.root;
            existing.bodyPivot = built.bodyPivot;
            existing.castingPivot = built.castingPivot;
            // MERGE FIX: the rebuilt body has NEW limb pivots — without
            // this the walk cycle kept animating the removed body's limbs
            // (the role-change rebuild above already copies limbs).
            existing.limbs = built.limbs;
          } else if (
            workChanged &&
            (existing.workSpot ||
              existing.insideBuilding ||
              existing.state === 'WORKING' ||
              existing.state === 'TO_WORK' ||
              existing.state === 'ENTERING_BUILDING')
          ) {
            this.exitIndoorAtDoorstep(existing);
            existing.state = 'AT_HOME';
            existing.stateTimer = 0.1;
            this.assignNextRoutine(existing);
          } else if (
            existing.state !== 'AT_HOME' &&
            existing.state !== 'ENTERING_HOME' &&
            existing.state !== 'ENTERING_BUILDING' &&
            existing.state !== 'ENTERING_MOSQUE' &&
            existing.state !== 'PRAYING' &&
            !existing.insideBuilding &&
            existing.stateTimer <= 0
          ) {
            // Re-validate active path against updated street grid (e.g. player just built a sea or building)
            const lastWp = existing.waypoints[existing.waypoints.length - 1];
            if (lastWp) {
              const destCubeId =
                existing.state === 'TO_PRAYER'
                  ? existing.prayerMosqueSpot?.cubeId
                  : existing.workSpot?.cubeId;
              this.routeAgentTo(
                existing,
                lastWp,
                existing.targetThemeId,
                existing.activeFaceTarget,
                destCubeId
              );
            }
          }
          nextAgents.push(existing);
        } else {
          const id = this.nextAgentId++;
          const isFemale = spec.citizen
            ? spec.citizen.gender === 'f'
            : spec.role === 'woman' || (spec.role === 'child' && id % 2 === 1);
          const name = spec.citizen
            ? spec.citizen.name
            : isFemale
              ? FEMALE_NAMES[id % FEMALE_NAMES.length]
              : MALE_NAMES[id % MALE_NAMES.length];
          const baseSpeed = getBaseSpeedForRole(spec.role);
          const speedVar = 0.85 + deterministicUnit(id * 7 + 3) * 0.3; // +-15%

          // Spawn cleanly on valid doorstep / palace courtyard anchor (never inside walls or water)
          const startAnchor =
            spec.role === 'police' ? this.palaceSpot.doorstep : home.doorstep;
          const built = this.createAgentMesh(
            id,
            spec.role,
            id,
            this.wardrobeRobeMaterial(spec.citizen ?? undefined, spec.role),
            spec.citizen ? getCitizenRenderWardrobe(spec.citizen).shoesColor : undefined
          );
          const startY = this.getLandHeight(startAnchor.x, startAnchor.z);
          built.root.position.set(startAnchor.x, startY, startAnchor.z);
          this.group.add(built.root);

          const agent: LivingAgent = {
            id,
            citizenId: spec.citizen?.id ?? null,
            name,
            isFemale,
            role: spec.role,
            wardrobeKey: spec.citizen ? wardrobeRenderKey(spec.citizen) : '',
            group: built.root,
            bodyPivot: built.bodyPivot,
            castingPivot: built.castingPivot,
            limbs: built.limbs,
            x: startAnchor.x,
            z: startAnchor.z,
            waypoints: [],
            waypointIdx: 0,
            pathReachable: true,
            speed: baseSpeed * speedVar,
            state: 'AT_HOME',
            lastSchedulePhase: 'home_morning',
            stateTimer: deterministicUnit(id * 11) * 1.2,
            enterDoorTimer: 0,
            enterStartX: startAnchor.x,
            enterStartZ: startAnchor.z,
            walkPhase: id * 1.1,
            workPhase: id * 0.7,
            workSpotIdx: 0,
            workSpotSwitchTimer: 0,
            homeSpot: home,
            workSpot: spec.workSpot,
            activeBreakSpot: null,
            targetThemeId: 'house',
            activeFaceTarget: home.faceTarget,
            playKind: 'house',
            patrolStep: id,
            patrolAtPalace: true,
            prayerSessionId: null,
            prayerMosqueSpot: null,
            prayerTimer: 0,
            prayerReturnTarget: null,
            activeDoorAnchor: null,
            pendingIndoorState: null,
            pendingIndoorDuration: 0,
            insideBuilding: false,
            illnessMode: 'none',
            illnessStage: 0,
            clinicSpot: null,
            clinicVisitDay: -1,
            moodBand: 'neutral',
            paceFactor: 1,
            stoop: 0,
            gatheringText: null,
            statusMarker: null,
            statusMarkerKind: '',
          };
          this.assignNextRoutine(agent);
          nextAgents.push(agent);
        }
      }

      // Remove any remaining old agents that were not reused
      for (let i = 0; i < this.agents.length; i++) {
        const old = this.agents[i];
        if (!consumedAgentIds.has(old.id)) {
          this.group.remove(old.group);
          if (this.selectedAgentId === old.id) {
            this.selectedAgentId = null;
            this.selectedRingMesh.visible = false;
          }
        }
      }
      this.agents.length = 0;
      for (let i = 0; i < nextAgents.length; i++) {
        this.agents.push(nextAgents[i]);
      }
    } else {
      // Even when roster signature is unchanged, ensure schedule phases stay aligned with latest clock
      for (let i = 0; i < this.agents.length; i++) {
        const a = this.agents[i];
        if (this.isInPrayerFlow(a.state)) continue;
        const { phase } = this.resolveAgentSchedule(a);
        if (phase !== a.lastSchedulePhase) {
          this.enforceScheduleTransition(a);
        }
      }
    }

    // Safety guard: if a mosque or indoor service building was demolished while an agent was entering / inside it, release cleanly
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (
        (a.state === 'TO_PRAYER' ||
          a.state === 'ENTERING_MOSQUE' ||
          a.state === 'PRAYING') &&
        a.prayerMosqueSpot &&
        !this.mosqueSpots.has(a.prayerMosqueSpot.cubeId)
      ) {
        a.group.visible = true;
        a.group.scale.setScalar(1);
        a.prayerMosqueSpot = null;
        a.prayerReturnTarget = null;
        a.prayerTimer = 0;
        this.assignNextRoutine(a);
      } else if (
        (a.insideBuilding || a.state === 'ENTERING_BUILDING') &&
        a.activeDoorAnchor
      ) {
        const hostCube = cubes[a.activeDoorAnchor.cubeId];
        const stillExists =
          Boolean(hostCube) &&
          hostCube.owner === 'player' &&
          (hostCube.themeId === a.activeDoorAnchor.themeId ||
            hostCube.secondThemeId === a.activeDoorAnchor.themeId);
        if (!stillExists) {
          this.exitIndoorAtDoorstep(a);
          a.state = 'AT_HOME';
          a.stateTimer = 0;
          this.assignNextRoutine(a);
        }
      }
    }

    // Mega-audit Tier 1: refresh every agent's world-visible truth
    // (illness mode, his OWN mood band, pace, posture) from the bound
    // citizens, stage this month's inheritance settlements in the
    // world, and keep the advisor's figure standing at the palace.
    for (let i = 0; i < this.agents.length; i++) {
      this.refreshAgentWorldStatus(this.agents[i]);
    }
    if (estates) {
      this.stageInheritanceGatherings(estates);
    }
    this.ensureAdvisorFigure();

    this.syncActivePrayer(activePrayer ?? null);
    this.syncCampAgents(cubes, seaCoords, camp, citizens);
  }

  /**
   * Mega-audit Tier 1 (V1/V2): refresh one agent's world-visible truth
   * from his bound citizen — illness mode/stage from the pure health
   * function, his OWN mood band from his own memories, and the walk
   * pace + posture those two imply. Synthetic agents (guards, the
   * advisor) have no citizen: they stay neutral, full pace, upright.
   */
  private refreshAgentWorldStatus(agent: LivingAgent): void {
    const citizen =
      agent.citizenId !== null
        ? (this.citizenById.get(agent.citizenId) ?? null)
        : null;
    if (!citizen) {
      agent.illnessMode = 'none';
      agent.illnessStage = 0;
      agent.moodBand = 'neutral';
      agent.paceFactor = 1;
      agent.stoop = 0;
      return;
    }
    const behaviour = getIllnessWorldBehaviour(citizen, this.totalMonths);
    agent.illnessMode = behaviour.mode;
    agent.illnessStage = behaviour.stage;
    const mood = computeCitizenMood(citizen, this.totalMonths);
    agent.moodBand =
      mood >= 40 ? 'celebrating' : mood <= -40 ? 'mourning' : 'neutral';
    let pace = behaviour.walkPace;
    if (agent.moodBand === 'mourning') pace *= 0.85;
    if (agent.moodBand === 'celebrating') pace *= 1.1;
    agent.paceFactor = Math.max(0.45, Math.min(1.15, pace));
    agent.stoop =
      behaviour.stage >= 2 ? 0.17 : agent.moodBand === 'mourning' ? 0.1 : 0;
  }

  private isInClinicFlow(agent: LivingAgent): boolean {
    return (
      agent.state === 'TO_CLINIC' ||
      agent.state === 'AT_CLINIC' ||
      (agent.state === 'ENTERING_BUILDING' &&
        agent.pendingIndoorState === 'AT_CLINIC')
    );
  }

  /**
   * Mega-audit Tier 1 (V1): the illness takeover of an agent's routine.
   * Returns true when illness owns the agent now:
   * - 'rest' (stage 3): he goes home and stays there — no work, no
   *   venues; his body finally agrees with his health record.
   * - 'clinic' (stage 2): once per game day he walks to the nearest
   *   clinic, enters through its door for a treatment session, then
   *   goes home to rest; with no clinic in the kingdom he rests at
   *   home (the honest fallback — there is nowhere to be treated).
   * Prayer is never interrupted mid-flow, and sleep routing already
   * sends everyone home, so neither is overridden here.
   */
  private applyIllnessBehaviour(agent: LivingAgent): boolean {
    if (agent.illnessMode !== 'clinic' && agent.illnessMode !== 'rest') {
      return false;
    }
    if (this.isInPrayerFlow(agent.state)) return false;
    // A clinic trip in progress (walking there, or stepping through
    // the door) is never interrupted. State 'AT_CLINIC' deliberately
    // falls through: it reaches this function only after its session
    // timer expired, when the post-visit rest logic below takes over.
    if (
      agent.state === 'TO_CLINIC' ||
      (agent.state === 'ENTERING_BUILDING' &&
        agent.pendingIndoorState === 'AT_CLINIC')
    ) {
      return true;
    }
    if (agent.state === 'ENTERING_HOME') return true;
    const { phase } = this.resolveAgentSchedule(agent);
    if (phase === 'sleep') return false;

    if (
      agent.illnessMode === 'clinic' &&
      agent.clinicVisitDay !== this.gameDay &&
      this.clinicSpots.length > 0
    ) {
      let best = this.clinicSpots[0];
      let bestD = Infinity;
      for (let i = 0; i < this.clinicSpots.length; i++) {
        const s = this.clinicSpots[i];
        const d = Math.hypot(s.doorstep.x - agent.x, s.doorstep.z - agent.z);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      agent.clinicSpot = best;
      agent.clinicVisitDay = this.gameDay;
      agent.gatheringText = null;
      this.exitIndoorAtDoorstep(agent);
      agent.activeBreakSpot = null;
      agent.state = 'TO_CLINIC';
      agent.stateTimer = 0;
      this.routeAgentTo(
        agent,
        best.doorstep,
        'clinic',
        best.faceTarget,
        best.cubeId
      );
      return true;
    }

    // Rest at home: stage 3 always; stage 2 after today's clinic visit
    // or when the kingdom has no clinic at all.
    if (agent.state === 'AT_HOME') {
      agent.stateTimer = Math.max(agent.stateTimer, 2.0);
      return true;
    }
    if (agent.state === 'TO_HOME') return true;
    agent.gatheringText = null;
    this.routeAgentHome(agent);
    return true;
  }

  /**
   * Mega-audit Tier 1 (V5): stage the inheritance moment in the world.
   * For each estate settled THIS month, its living heirs who are
   * visible agents walk to the deceased's family home and stand at its
   * doorstep together — the transfer the panels record becomes a
   * moment the player can watch. (Plot transfers already re-draw the
   * private pennant automatically: WorldEngine's pennant signature
   * includes the cube's privateOwnerId.) Staged at most once per
   * estate; heirs who are asleep, praying, ill, or indoors are not
   * dragged out — the moment simply passes without them.
   */
  private stageInheritanceGatherings(estates: EstateRecord[]): void {
    const offsets = [
      { x: 0.55, z: 0.35 },
      { x: -0.55, z: 0.35 },
      { x: 0.35, z: -0.55 },
      { x: -0.35, z: -0.55 },
    ];
    for (const estate of estates) {
      if (estate.settledMonth !== this.totalMonths) continue;
      const key = `${estate.citizenId}:${estate.settledMonth}`;
      if (this.stagedEstateKeys.has(key)) continue;
      this.stagedEstateKeys.add(key);
      const home =
        estate.homeCubeId !== null
          ? (this.houseSpots.find((h) => h.cubeId === estate.homeCubeId) ??
            null)
          : null;
      if (!home) continue;
      let staged = 0;
      for (const share of estate.shares) {
        if (staged >= offsets.length) break;
        const heir = this.agents.find((a) => a.citizenId === share.heirId);
        if (!heir) continue;
        if (
          heir.insideBuilding ||
          this.isInPrayerFlow(heir.state) ||
          this.isInClinicFlow(heir) ||
          heir.illnessMode === 'clinic' ||
          heir.illnessMode === 'rest'
        ) {
          continue;
        }
        const { phase } = this.resolveAgentSchedule(heir);
        if (phase === 'sleep') continue;
        const off = offsets[staged];
        heir.gatheringText = `يحضر تسوية تركة ${estate.name}`;
        heir.state = 'GATHERING';
        heir.stateTimer = 0;
        heir.activeBreakSpot = null;
        this.routeAgentTo(
          heir,
          { x: home.doorstep.x + off.x, z: home.doorstep.z + off.z },
          'house',
          home.faceTarget,
          home.cubeId,
          home.approachOffset
        );
        staged++;
      }
    }
  }

  /**
   * Mega-audit Tier 1 (V7): the advisor exists in the world — a
   * courtier figure standing in the palace courtyard, in the palace's
   * own teal with the manager's scroll. Presentation only: he is not a
   * citizen, holds no state, and his counsel remains the palace's
   * advisor panel; the figure simply makes the office visible where
   * the natural-building rule says it lives.
   */
  private ensureAdvisorFigure(): void {
    const palaceCube = findPalaceCube(this.lastCubes);
    if (!palaceCube) {
      if (this.advisorAgent) {
        this.group.remove(this.advisorAgent.group);
        this.advisorAgent = null;
        this.advisorCubeId = null;
      }
      return;
    }
    if (this.advisorAgent && this.advisorCubeId === palaceCube.id) return;
    if (this.advisorAgent) {
      this.group.remove(this.advisorAgent.group);
      this.advisorAgent = null;
    }
    const spot = this.palaceSpot;
    const dx = spot.faceTarget.x - spot.doorstep.x;
    const dz = spot.faceTarget.z - spot.doorstep.z;
    const len = Math.hypot(dx, dz) || 1;
    const px = spot.doorstep.x + (dx / len) * 1.1 + (dz / len) * 0.9;
    const pz = spot.doorstep.z + (dz / len) * 1.1 - (dx / len) * 0.9;
    const built = this.createAgentMesh(
      ADVISOR_AGENT_ID,
      'manager',
      ADVISOR_AGENT_ID,
      this.wardrobeMaterial(0x14524a)
    );
    const y = this.getLandHeight(px, pz);
    built.root.position.set(px, y, pz);
    built.root.rotation.y = Math.atan2(
      spot.doorstep.x - px,
      spot.doorstep.z - pz
    );
    this.group.add(built.root);
    this.advisorCubeId = palaceCube.id;
    this.advisorAgent = {
      id: ADVISOR_AGENT_ID,
      citizenId: null,
      name: 'المستشار',
      isFemale: false,
      role: 'manager',
      wardrobeKey: '',
      group: built.root,
      bodyPivot: built.bodyPivot,
      castingPivot: built.castingPivot,
      limbs: built.limbs,
      x: px,
      z: pz,
      waypoints: [],
      waypointIdx: 0,
      pathReachable: true,
      speed: 0,
      state: 'WAITING',
      lastSchedulePhase: 'home_morning',
      stateTimer: 0,
      enterDoorTimer: 0,
      enterStartX: px,
      enterStartZ: pz,
      walkPhase: 0,
      workPhase: 0,
      workSpotIdx: 0,
      workSpotSwitchTimer: 0,
      homeSpot: spot,
      workSpot: null,
      activeBreakSpot: null,
      targetThemeId: 'palace',
      activeFaceTarget: spot.faceTarget,
      playKind: 'house',
      patrolStep: 0,
      patrolAtPalace: true,
      prayerSessionId: null,
      prayerMosqueSpot: null,
      prayerTimer: 0,
      prayerReturnTarget: null,
      activeDoorAnchor: null,
      pendingIndoorState: null,
      pendingIndoorDuration: 0,
      insideBuilding: false,
      illnessMode: 'none',
      illnessStage: 0,
      clinicSpot: null,
      clinicVisitDay: -1,
      moodBand: 'neutral',
      paceFactor: 1,
      stoop: 0,
      gatheringText: null,
      statusMarker: null,
      statusMarkerKind: '',
    };
  }

  /**
   * Mega-audit Tier 1 (V1/V2): the floating status marker above an
   * agent's head — a red cross for a worsening patient, an amber cross
   * for a mild illness, a gold jewel for a celebrating citizen, a slate
   * jewel for a mourning one. It is a pure display of the agent's
   * refreshed truth (illness first, mood second); neutral, healthy
   * citizens carry nothing.
   */
  private syncStatusMarker(a: LivingAgent): void {
    const kind =
      a.illnessStage >= 2
        ? 'ill2'
        : a.illnessStage === 1
          ? 'ill1'
          : a.moodBand === 'celebrating'
            ? 'moodGood'
            : a.moodBand === 'mourning'
              ? 'moodLow'
              : 'none';
    if (kind === 'none') {
      if (a.statusMarker) a.statusMarker.visible = false;
      a.statusMarkerKind = 'none';
      return;
    }
    if (
      !a.statusMarker ||
      a.statusMarkerKind !== kind ||
      a.statusMarker.parent !== a.group
    ) {
      if (a.statusMarker && a.statusMarker.parent) {
        a.statusMarker.parent.remove(a.statusMarker);
      }
      const marker = new THREE.Group();
      marker.userData.agentId = a.id;
      if (kind === 'ill2' || kind === 'ill1') {
        const mat =
          kind === 'ill2' ? this.markerCrossMatA : this.markerCrossMatB;
        const h = new THREE.Mesh(this.markerCrossBarGeoH, mat);
        const v = new THREE.Mesh(this.markerCrossBarGeoV, mat);
        h.userData.agentId = a.id;
        v.userData.agentId = a.id;
        marker.add(h);
        marker.add(v);
      } else {
        const jewel = new THREE.Mesh(
          this.markerJewelGeo,
          kind === 'moodGood' ? this.markerMoodGoodMat : this.markerMoodLowMat
        );
        jewel.userData.agentId = a.id;
        marker.add(jewel);
      }
      a.group.add(marker);
      a.statusMarker = marker;
      a.statusMarkerKind = kind;
    }
    a.statusMarker.visible = true;
    const baseY = a.role === 'child' ? 1.62 : 2.48;
    a.statusMarker.position.y =
      baseY + Math.sin(a.walkPhase * 0.5 + a.id) * 0.04;
    a.statusMarker.rotation.y = a.walkPhase * 0.3;
  }

  /**
   * Mega-audit Tier 1 (V2): a citizen's mood is HIS OWN — computed from
   * his own memories — never the kingdom's satisfaction wearing a
   * personal label. Only synthetic figures (guards, the advisor), who
   * have no memories to read, fall back to the kingdom mood.
   */
  private moodForCitizen(citizenId: number | null): {
    moodAr: string;
    moodTone: 'good' | 'neutral' | 'low';
  } {
    const citizen =
      citizenId !== null ? (this.citizenById.get(citizenId) ?? null) : null;
    if (!citizen) return getMoodFromSatisfaction(this.lastSatisfaction);
    const mood = computeCitizenMood(citizen, this.totalMonths);
    return {
      moodAr: moodBandAr(mood),
      moodTone: mood >= 15 ? 'good' : mood <= -15 ? 'low' : 'neutral',
    };
  }

  private syncCampAgents(
    cubes: Cube[],
    seaCoords: AnchorPoint[],
    camp: ArrivalCamp | undefined,
    citizens: Citizen[] | undefined
  ): void {
    const campCubeId = camp?.cubeId ?? null;
    const residentIds = (camp?.residentIds ?? []).slice(0, CAMP_CAPACITY);
    const residentSet = new Set<number>(residentIds);
    const citizenById = new Map<number, Citizen>();
    if (citizens) {
      for (let i = 0; i < citizens.length; i++) {
        citizenById.set(citizens[i].id, citizens[i]);
      }
    }

    // 1. Check previously camping citizens who left the camp: if deceased/removed drop immediately; if granted a house live, walk them via street A*
    for (const [citId, agent] of this.campAgents.entries()) {
      const stillAlive = citizens === undefined || citizenById.has(citId);
      if (!stillAlive) {
        this.group.remove(agent.group);
        if (this.selectedAgentId === agent.agentId) {
          this.selectedAgentId = null;
          this.selectedRingMesh.visible = false;
        }
        this.campAgents.delete(citId);
        continue;
      }
      if (residentSet.has(citId)) continue;
      if (agent.mode === 'WALKING_TO_HOUSE' || agent.mode === 'ENTERING_NEW_HOUSE') {
        continue;
      }

      const cit = citizenById.get(citId);
      if (
        this.initialCampSyncDone &&
        cit &&
        cit.homeCubeId !== null &&
        cubes[cit.homeCubeId]?.owner === 'player'
      ) {
        const walk = computeCampToHouseWalk(
          cubes,
          seaCoords,
          agent.campCubeId,
          cit.homeCubeId
        );
        const houseCube = cubes[cit.homeCubeId];
        const houseCenter = cellToWorldCenter(houseCube.row, houseCube.col);
        if (walk.reachable && walk.waypoints.length > 0) {
          agent.mode = 'WALKING_TO_HOUSE';
          agent.houseCubeId = cit.homeCubeId;
          agent.waypoints = walk.waypoints;
          agent.waypointIdx = 0;
          agent.faceTarget = houseCenter;
          continue;
        }
      }

      // Otherwise remove cleanly
      this.group.remove(agent.group);
      if (this.selectedAgentId === agent.agentId) {
        this.selectedAgentId = null;
        this.selectedRingMesh.visible = false;
      }
      this.campAgents.delete(citId);
    }

    // 2. Spawn or reposition current camp residents around tents & campfire on camp.cubeId
    if (campCubeId !== null && residentIds.length > 0) {
      const campCube = cubes[campCubeId];
      if (campCube && campCube.owner === 'player') {
        const center = cellToWorldCenter(campCube.row, campCube.col);
        const firePos: AnchorPoint = { x: center.x, z: center.z + 1.15 };
        // Six clean spots around campfire & tent entrances, strictly inside the land cube
        const spotOffsets: ReadonlyArray<{ dx: number; dz: number }> = [
          { dx: -1.45, dz: 0.45 },
          { dx: 1.45, dz: 0.55 },
          { dx: -1.1, dz: 2.25 },
          { dx: 1.15, dz: 2.25 },
          { dx: -2.4, dz: -0.2 },
          { dx: 2.4, dz: -0.1 },
        ];

        for (let idx = 0; idx < residentIds.length; idx++) {
          const citId = residentIds[idx];
          const cit = citizenById.get(citId);
          if (citizens !== undefined && !cit) continue;
          const spot = spotOffsets[idx % spotOffsets.length];
          const wx = center.x + spot.dx;
          const wz = center.z + spot.dz;
          const wy = this.getLandHeight(wx, wz);

          const existing = this.campAgents.get(citId);
          if (existing) {
            if (existing.mode === 'CAMPING') {
              existing.campCubeId = campCubeId;
              existing.x = wx;
              existing.z = wz;
              existing.faceTarget = firePos;
              existing.group.position.set(wx, wy, wz);
              existing.group.rotation.y = Math.atan2(
                firePos.x - wx,
                firePos.z - wz
              );
            }
          } else {
            const agentId = CAMP_AGENT_ID_OFFSET + citId;
            const role: CitizenRoleId = cit
              ? cit.gender === 'f'
                ? 'woman'
                : 'man'
              : idx % 2 === 0
                ? 'man'
                : 'woman';
            const name =
              cit?.name ??
              (role === 'woman'
                ? FEMALE_NAMES[citId % FEMALE_NAMES.length]
                : MALE_NAMES[citId % MALE_NAMES.length]);

            const built = this.createAgentMesh(
              agentId,
              role,
              citId,
              this.wardrobeRobeMaterial(cit, role),
              cit ? getCitizenRenderWardrobe(cit).shoesColor : undefined
            );
            built.root.position.set(wx, wy, wz);
            built.root.rotation.y = Math.atan2(firePos.x - wx, firePos.z - wz);
            this.group.add(built.root);

            this.campAgents.set(citId, {
              agentId,
              citizenId: citId,
              name,
              role,
              group: built.root,
              bodyPivot: built.bodyPivot,
              limbs: built.limbs,
              x: wx,
              z: wz,
              mode: 'CAMPING',
              campCubeId,
              houseCubeId: null,
              waypoints: [],
              waypointIdx: 0,
              faceTarget: firePos,
              walkPhase: citId * 0.9,
              enterDoorTimer: 0,
              enterStartX: wx,
              enterStartZ: wz,
              speed: 2.25,
            });
          }
        }
      }
    }

    this.prevCampResidentIds = residentSet;
    this.prevCampCubeId = campCubeId;
    this.initialCampSyncDone = true;
  }

  public setSelectedAgent(agentId: number | null): void {
    this.selectedAgentId = agentId;
    if (agentId === null) {
      this.selectedRingMesh.visible = false;
    }
  }

  public getAgentPosition(agentId: number, out: THREE.Vector3): boolean {
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (a.id === agentId) {
        out.set(a.x, a.group.position.y, a.z);
        return true;
      }
    }
    for (const c of this.campAgents.values()) {
      if (c.agentId === agentId) {
        out.set(c.x, c.group.position.y, c.z);
        return true;
      }
    }
    return false;
  }

  /**
   * Read-only snapshot for Element 8 geometric verification tests.
   */
  public getDebugAnchors(): {
    houseSpots: HomeAnchorSpot[];
    breakSpots: BreakAnchorSpot[];
    schoolSpots: BreakAnchorSpot[];
    gardenSpots: BreakAnchorSpot[];
    palaceSpot: BreakAnchorSpot;
    workSpots: WorkAnchorSpot[];
    streetGrid: StreetGrid | null;
  } {
    const workSpots: WorkAnchorSpot[] = [];
    for (let i = 0; i < this.agents.length; i++) {
      const ws = this.agents[i].workSpot;
      if (ws) workSpots.push(ws);
    }
    return {
      houseSpots: this.houseSpots,
      breakSpots: this.breakSpots,
      schoolSpots: this.schoolSpots,
      gardenSpots: this.gardenSpots,
      palaceSpot: this.palaceSpot,
      workSpots,
      streetGrid: this.streetGrid,
    };
  }

  public getAgentSnapshots(): Array<{
    id: number;
    citizenId: number | null;
    role: CitizenRoleId;
    state: RoutineState;
    visible: boolean;
    insideBuilding: boolean;
    activeDoorThemeId: ThemeId | null;
    phase: SchedulePhase;
    workThemeId: ThemeId | null;
    destinationAr: string;
  }> {
    return this.agents.map((a) => {
      const info = this.getAgentInfo(a.id);
      return {
        id: a.id,
        citizenId: a.citizenId,
        role: a.role,
        state: a.state,
        visible: a.group.visible,
        insideBuilding: a.insideBuilding,
        activeDoorThemeId: a.activeDoorAnchor?.themeId ?? null,
        phase: this.resolveAgentSchedule(a).phase,
        workThemeId: a.workSpot?.themeId ?? null,
        destinationAr: info?.destinationAr ?? '',
      };
    });
  }

  /**
   * Element 4.1: Truthful Arabic card text derived strictly from the agent's actual current leg,
   * target anchor theme, and current visibility/waiting state. Zero generic fallback.
   */
  /**
   * V5 Prompt 10 (E7): resolve a living-registry citizen id to his live
   * agent id, so the CitizenCard family list can navigate to a relative.
   * Returns null when the citizen has no live agent (not rendered).
   */
  public getAgentIdForCitizen(citizenId: number): number | null {
    for (let i = 0; i < this.agents.length; i++) {
      if (this.agents[i].citizenId === citizenId) return this.agents[i].id;
    }
    return null;
  }

  public getAgentInfo(agentId: number): CitizenInfo | null {
    // Mega-audit Tier 1 (V7): the advisor's figure has its own card —
    // he is court staff, not a citizen (citizenId stays null).
    if (agentId === ADVISOR_AGENT_ID && this.advisorAgent) {
      const mood = getMoodFromSatisfaction(this.lastSatisfaction);
      return {
        id: ADVISOR_AGENT_ID,
        citizenId: null,
        name: 'المستشار',
        role: 'manager',
        roleLabelAr: 'مستشار الملك',
        destinationAr:
          'يقف في ساحة القصر، يدبّر شؤون المملكة ويعرضها على الملك',
        moodAr: mood.moodAr,
        moodTone: mood.moodTone,
        workThemeId: 'palace',
        prayerStatus: null,
        x: this.advisorAgent.x,
        z: this.advisorAgent.z,
      };
    }
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (a.id !== agentId) continue;

      const { phase } = this.resolveAgentSchedule(a);
      let destinationAr: string;
      switch (a.state) {
        case 'WAITING':
          destinationAr = WAITING_NO_PATH_TEXT;
          break;
        case 'AT_HOME':
          // Mega-audit Tier 1 (V1): a sick citizen at home is RESTING
          // because he is ill — the card says so, never a generic line.
          destinationAr =
            phase === 'sleep'
              ? SLEEPING_AT_HOME_TEXT
              : a.illnessMode === 'rest' ||
                  (a.illnessMode === 'clinic' &&
                    a.clinicVisitDay === this.gameDay)
                ? 'مريض — يستريح في بيته'
                : AT_HOME_TEXT;
          break;
        case 'ENTERING_HOME':
        case 'TO_HOME':
          destinationAr =
            a.role === 'police'
              ? THEME_GOING_TEXT.palace
              : a.illnessMode === 'clinic' || a.illnessMode === 'rest'
                ? 'في طريقه إلى بيته للراحة — مريض'
                : formatAgentSpeechVariant(
                    'to_home',
                    a.citizenId ?? a.id,
                    this.gameDay
                  );
          break;
        case 'TO_CLINIC':
          destinationAr = 'في طريقه إلى العيادة للعلاج';
          break;
        case 'AT_CLINIC':
          destinationAr = 'يتلقى العلاج داخل العيادة';
          break;
        case 'GATHERING':
          destinationAr = a.gatheringText ?? 'يحضر تسوية تركة قريب';
          break;
        case 'ENTERING_BUILDING': {
          // Mega-audit Tier 1 (V1): a patient stepping into the clinic
          // is going for treatment — not "to the clinic" as staff.
          if (a.pendingIndoorState === 'AT_CLINIC') {
            destinationAr = 'في طريقه إلى العيادة للعلاج';
            break;
          }
          const doorTheme: ThemeId =
            a.activeDoorAnchor?.themeId ?? a.targetThemeId ?? 'palace';
          destinationAr = THEME_GOING_TEXT[doorTheme];
          break;
        }
        case 'TO_WORK': {
          const workTheme: ThemeId = a.targetThemeId ?? a.workSpot?.themeId ?? 'palace';
          destinationAr = formatAgentSpeechVariant(
            'to_work',
            a.citizenId ?? a.id,
            this.gameDay,
            workTheme
          );
          break;
        }
        case 'WORKING': {
          const workTheme: ThemeId = a.targetThemeId ?? a.workSpot?.themeId ?? 'palace';
          destinationAr = formatAgentSpeechVariant(
            'working',
            a.citizenId ?? a.id,
            this.gameDay,
            workTheme
          );
          break;
        }
        case 'TO_BREAK': {
          const breakTheme: BreakThemeId = a.activeBreakSpot?.themeId ?? 'palace';
          destinationAr = THEME_GOING_TEXT[breakTheme];
          break;
        }
        case 'ON_BREAK': {
          const breakTheme: BreakThemeId = a.activeBreakSpot?.themeId ?? 'palace';
          destinationAr = formatBreakSpeechVariant(
            breakTheme,
            a.citizenId ?? a.id,
            this.gameDay
          );
          break;
        }
        case 'PLAYING': {
          // Mega-audit Tier 1 (V4): a child who joined his parents at
          // their evening venue plays beside them — the text names the
          // family, and while travelling names the venue itself.
          if (a.playKind === 'venue') {
            destinationAr =
              a.stateTimer > 0
                ? 'يلعب قرب أهله'
                : a.activeBreakSpot
                  ? THEME_GOING_TEXT[a.activeBreakSpot.themeId]
                  : 'يلعب قرب أهله';
            break;
          }
          if (a.stateTimer > 0) {
            destinationAr =
              a.playKind === 'school'
                ? a.insideBuilding
                  ? 'يتعلّم داخل المدرسة'
                  : phase === 'school'
                    ? 'يتعلّم في المدرسة'
                    : 'يلعب عند مدخل المدرسة'
                : a.playKind === 'garden'
                  ? 'يلعب بين أشجار الحديقة'
                  : 'يلعب قرب باب البيت';
          } else {
            const playTheme: ThemeId =
              a.playKind === 'school'
                ? 'school'
                : a.playKind === 'garden'
                  ? 'garden'
                  : 'house';
            destinationAr = THEME_GOING_TEXT[playTheme];
          }
          break;
        }
        case 'PATROL': {
          if (a.patrolAtPalace) {
            destinationAr =
              a.stateTimer > 0
                ? 'يحرس ساحة قصر الحاكم'
                : THEME_GOING_TEXT.palace;
          } else {
            const curCell = worldToCell(a.x, a.z);
            const curCube = curCell ? this.lastCubes[curCell.id] : undefined;
            destinationAr =
              curCube?.themeId && curCube.themeId !== 'sea'
                ? `يتفقد الأمن قرب ${THEME_GOING_TEXT[curCube.themeId].replace('في طريقه إلى ', '')}`
                : 'في جولة أمنية بشوارع المملكة';
          }
          break;
        }
        case 'TO_PRAYER':
        case 'ENTERING_MOSQUE':
          destinationAr = TO_PRAYER_TEXT;
          break;
        case 'PRAYING':
          destinationAr =
            PRAYING_VARIANTS[
              pickSpeechVariantIndex(a.citizenId ?? a.id, this.gameDay, 3)
            ];
          break;
        case 'RETURNING_FROM_PRAYER':
          destinationAr = RETURNING_FROM_PRAYER_TEXT;
          break;
      }

      const prayerStatus: CitizenInfo['prayerStatus'] =
        a.state === 'TO_PRAYER' || a.state === 'ENTERING_MOSQUE'
          ? 'to_prayer'
          : a.state === 'PRAYING'
            ? 'praying'
            : a.state === 'RETURNING_FROM_PRAYER'
              ? 'returning'
              : null;

      // Mega-audit Tier 1 (V2): the card's mood is the citizen's OWN
      // mood (his memories), not the kingdom's satisfaction.
      const mood = this.moodForCitizen(a.citizenId);
      return {
        id: a.id,
        citizenId: a.citizenId,
        name: a.name,
        role: a.role,
        roleLabelAr: ROLE_LABELS_AR[a.role],
        destinationAr,
        moodAr: mood.moodAr,
        moodTone: mood.moodTone,
        workThemeId: a.workSpot?.themeId ?? null,
        prayerStatus,
        x: a.x,
        z: a.z,
      };
    }

    // Element 3.2: Truthful Arabic card text for Arrival Camp residents
    for (const c of this.campAgents.values()) {
      if (c.agentId !== agentId) continue;
      const mood = this.moodForCitizen(c.citizenId);
      return {
        id: c.agentId,
        citizenId: c.citizenId,
        name: c.name,
        role: c.role,
        roleLabelAr: ROLE_LABELS_AR[c.role],
        destinationAr:
          c.mode === 'CAMPING'
            ? CAMP_CITIZEN_CARD_TEXT_AR
            : THEME_GOING_TEXT.house,
        moodAr: mood.moodAr,
        moodTone: mood.moodTone,
        workThemeId: null,
        x: c.x,
        z: c.z,
      };
    }
    return null;
  }

  private facePoint(agent: LivingAgent, target: AnchorPoint | null): void {
    if (!target) return;
    const dx = target.x - agent.x;
    const dz = target.z - agent.z;
    if (dx * dx + dz * dz > 0.0001) {
      agent.group.rotation.y = Math.atan2(dx, dz);
    }
  }

  public update(dt: number): void {
    let selectedFound = false;

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];

      // Shared 200ms step-forward shrink into front door (houses, mosques, and indoor service buildings)
      if (a.state === 'ENTERING_HOME') {
        const doorAnchor =
          a.role === 'police' ? this.palaceSpot : a.homeSpot;
        // V8: house (and palace) doors fit an adult — a slight duck only.
        if (this.stepDoorEntryAnimation(a, doorAnchor, dt, 0.85)) {
          a.state = 'AT_HOME';
          a.stateTimer = 2.4 + Math.random() * 2.0;
        }
      } else if (a.state === 'ENTERING_MOSQUE') {
        // V5 Prompt 2 Element 2: 200ms step-forward shrink into mosque front door -> invisible inside during prayer
        const mosqueAnchor = a.prayerMosqueSpot ?? this.palaceSpot;
        if (this.stepDoorEntryAnimation(a, mosqueAnchor, dt)) {
          a.state = 'PRAYING';
          a.prayerTimer = CLOCK_CONSTANTS.REAL_SECONDS_PER_GAME_MINUTE;
        }
      } else if (a.state === 'ENTERING_BUILDING') {
        // Amendment 6-B (B2): 200ms step-forward shrink into service building front door -> invisible during session
        const doorAnchor = a.activeDoorAnchor ?? {
          cubeId: this.palaceSpot.cubeId,
          themeId: 'palace' as ThemeId,
          doorstep: this.palaceSpot.doorstep,
          faceTarget: this.palaceSpot.faceTarget,
        };
        if (this.stepDoorEntryAnimation(a, doorAnchor, dt)) {
          const targetState = a.pendingIndoorState ?? 'ON_BREAK';
          const duration =
            a.pendingIndoorDuration > 0 ? a.pendingIndoorDuration : 3.0;
          a.insideBuilding = true;
          a.pendingIndoorState = null;
          a.pendingIndoorDuration = 0;
          a.state = targetState;
          a.stateTimer = duration;
        }
      } else if (a.state === 'PRAYING') {
        // V5 Prompt 2 Element 2: Inside mosque for exactly 1 game-minute (2.5 real seconds)
        a.prayerTimer -= dt;
        a.group.visible = false;
        if (a.prayerTimer <= 0) {
          const mosqueAnchor = a.prayerMosqueSpot ?? this.palaceSpot;
          a.x = mosqueAnchor.doorstep.x;
          a.z = mosqueAnchor.doorstep.z;
          const groundY = this.getLandHeight(a.x, a.z);
          a.group.position.set(a.x, groundY, a.z);
          a.group.scale.setScalar(1);
          a.group.visible = true;
          if (a.prayerSessionId !== null && a.citizenId !== null) {
            this.onPrayerCompleted?.(a.prayerSessionId, a.citizenId);
          }
          this.routeReturnFromPrayer(a);
        }
      } else if (a.stateTimer > 0) {
        // Stationary timed states (AT_HOME, WORKING, ON_BREAK, PLAYING pause, PATROL pause, WAITING)
        a.stateTimer -= dt;

        if (a.insideBuilding) {
          // Citizen is inside a closed-interior service building — remain hidden until session ends
          a.group.visible = false;
        } else if (a.state === 'WORKING') {
          // Element 3.3: Field themes rotate slowly among their workSpots during the shift
          if (
            a.workSpot &&
            WALKABLE_FIELD_THEMES.has(a.workSpot.themeId) &&
            a.workSpot.workSpots.length > 1
          ) {
            a.workSpotSwitchTimer -= dt;
            const currentSpot = a.workSpot.workSpots[a.workSpotIdx] ?? a.workSpot.doorstep;
            const dSpotX = currentSpot.x - a.x;
            const dSpotZ = currentSpot.z - a.z;
            const dSpot = Math.hypot(dSpotX, dSpotZ);

            if (dSpot > 0.25) {
              const step = Math.min(dSpot, a.speed * 0.65 * a.paceFactor * dt);
              a.x += (dSpotX / dSpot) * step;
              a.z += (dSpotZ / dSpot) * step;
              a.walkPhase += dt * 7.2;
              const groundY = this.getLandHeight(a.x, a.z);
              const bob = Math.abs(Math.sin(a.walkPhase)) * 0.14;
              a.group.position.set(a.x, groundY + bob, a.z);
              a.group.rotation.y = Math.atan2(dSpotX, dSpotZ);
              this.swingLimbs(a.limbs, a.role, a.walkPhase);
            } else {
              a.workPhase += dt * 5.0;
              a.bodyPivot.rotation.x = 0.22 + Math.sin(a.workPhase) * 0.18;
              if (a.workSpotSwitchTimer <= 0) {
                a.workSpotIdx = (a.workSpotIdx + 1) % a.workSpot.workSpots.length;
                a.workSpotSwitchTimer = 2.6 + Math.random() * 1.4;
              }
            }
          } else {
            // Doorstep themes face the building; fisher faces the water with casting-arm bob
            this.facePoint(a, a.activeFaceTarget);
            a.workPhase += dt * 5.0;
            if (
              a.role === 'farmer' ||
              a.role === 'miner' ||
              a.role === 'woodcutter'
            ) {
              // Tool arm works the ground in rhythm (hoe / pick / saw)
              a.limbs.armR.rotation.x =
                -0.55 + Math.sin(a.workPhase * 1.35) * 0.45;
            }
            if (a.role === 'fisher' && a.castingPivot) {
              // Casting-arm bob animation on the beach facing water
              a.castingPivot.rotation.x = -0.22 + Math.sin(a.workPhase * 0.85) * 0.36;
              a.bodyPivot.rotation.x = Math.sin(a.workPhase * 0.85) * 0.08;
            } else if (a.role === 'farmer') {
              a.bodyPivot.rotation.x = 0.22 + Math.sin(a.workPhase) * 0.18;
            } else if (a.role === 'miner' || a.role === 'woodcutter') {
              a.bodyPivot.rotation.x = Math.sin(a.workPhase * 1.35) * 0.26;
            } else {
              a.bodyPivot.rotation.z = Math.sin(a.workPhase * 0.9) * 0.07;
            }
          }
        } else {
          if (a.state === 'ON_BREAK') {
            this.facePoint(a, a.activeFaceTarget);
          }
          a.bodyPivot.rotation.x =
            (a.role === 'elder' ? 0.14 : 0) + a.stoop;
          a.bodyPivot.rotation.z = 0;
          if (a.castingPivot) {
            a.castingPivot.rotation.x = 0;
          }
          this.resetLimbs(a.limbs, a.role);
        }

        if (a.stateTimer <= 0) {
          a.bodyPivot.rotation.x =
            (a.role === 'elder' ? 0.14 : 0) + a.stoop;
          a.bodyPivot.rotation.z = 0;
          if (a.castingPivot) {
            a.castingPivot.rotation.x = 0;
          }
          this.resetLimbs(a.limbs, a.role);
          this.assignNextRoutine(a);
        }
      } else {
        // Walking along Element 2 A* street waypoints
        const wp = a.waypoints[a.waypointIdx];
        if (!wp) {
          if (!a.pathReachable) {
            a.state = 'WAITING';
            a.stateTimer = 4.0 + Math.random() * 2.5;
          } else {
            this.assignNextRoutine(a);
          }
        } else {
          const dx = wp.x - a.x;
          const dz = wp.z - a.z;
          const dist = Math.hypot(dx, dz);

          if (dist < 0.35) {
            a.x = wp.x;
            a.z = wp.z;
            const groundY = this.getLandHeight(a.x, a.z);
            a.group.position.set(a.x, groundY, a.z);
            a.waypointIdx += 1;

            if (a.waypointIdx >= a.waypoints.length) {
              if (!a.pathReachable) {
                // Element 2.5: Reached nearest free cell to isolated target -> wait cleanly
                a.state = 'WAITING';
                a.stateTimer = 4.0 + Math.random() * 2.5;
              } else if (a.state === 'TO_WORK') {
                if (a.workSpot && INDOOR_SERVICE_THEMES.has(a.workSpot.themeId)) {
                  this.beginEnteringBuilding(
                    a,
                    {
                      cubeId: a.workSpot.cubeId,
                      themeId: a.workSpot.themeId,
                      doorstep: a.workSpot.doorstep,
                      faceTarget: a.workSpot.faceTarget,
                    },
                    'WORKING',
                    5.2 + Math.random() * 3.5
                  );
                } else {
                  a.state = 'WORKING';
                  a.stateTimer = 5.2 + Math.random() * 3.5;
                  a.workSpotSwitchTimer = 2.4 + Math.random() * 1.2;
                  this.facePoint(a, a.activeFaceTarget);
                }
              } else if (a.state === 'TO_BREAK') {
                if (
                  a.activeBreakSpot &&
                  INDOOR_SERVICE_THEMES.has(a.activeBreakSpot.themeId)
                ) {
                  this.beginEnteringBuilding(
                    a,
                    {
                      cubeId: a.activeBreakSpot.cubeId,
                      themeId: a.activeBreakSpot.themeId,
                      doorstep: a.activeBreakSpot.doorstep,
                      faceTarget: a.activeBreakSpot.faceTarget,
                    },
                    'ON_BREAK',
                    2.8 + Math.random() * 2.4
                  );
                } else {
                  a.state = 'ON_BREAK';
                  a.stateTimer = 2.8 + Math.random() * 2.4;
                  this.facePoint(a, a.activeFaceTarget);
                }
              } else if (a.state === 'TO_PRAYER') {
                // V5 Prompt 2 Element 2: Arrived at mosque doorstep -> step into mosque door
                a.state = 'ENTERING_MOSQUE';
                a.enterDoorTimer = ENTER_DOOR_DURATION;
                a.enterStartX = a.x;
                a.enterStartZ = a.z;
              } else if (a.state === 'RETURNING_FROM_PRAYER') {
                const returnTarget = a.prayerReturnTarget;
                a.prayerMosqueSpot = null;
                a.prayerReturnTarget = null;
                if (returnTarget === 'work') {
                  if (a.workSpot && INDOOR_SERVICE_THEMES.has(a.workSpot.themeId)) {
                    this.beginEnteringBuilding(
                      a,
                      {
                        cubeId: a.workSpot.cubeId,
                        themeId: a.workSpot.themeId,
                        doorstep: a.workSpot.doorstep,
                        faceTarget: a.workSpot.faceTarget,
                      },
                      'WORKING',
                      5.2 + Math.random() * 3.5
                    );
                  } else {
                    a.state = 'WORKING';
                    a.stateTimer = 5.2 + Math.random() * 3.5;
                    a.workSpotSwitchTimer = 2.4 + Math.random() * 1.2;
                    this.facePoint(a, a.activeFaceTarget);
                  }
                } else if (returnTarget === 'break') {
                  if (
                    a.activeBreakSpot &&
                    INDOOR_SERVICE_THEMES.has(a.activeBreakSpot.themeId)
                  ) {
                    this.beginEnteringBuilding(
                      a,
                      {
                        cubeId: a.activeBreakSpot.cubeId,
                        themeId: a.activeBreakSpot.themeId,
                        doorstep: a.activeBreakSpot.doorstep,
                        faceTarget: a.activeBreakSpot.faceTarget,
                      },
                      'ON_BREAK',
                      2.8 + Math.random() * 2.4
                    );
                  } else {
                    a.state = 'ON_BREAK';
                    a.stateTimer = 2.8 + Math.random() * 2.4;
                    this.facePoint(a, a.activeFaceTarget);
                  }
                } else if (returnTarget === 'school') {
                  a.playKind = 'school';
                  if (this.schoolSpots.length > 0) {
                    const s = this.schoolSpots[a.id % this.schoolSpots.length];
                    this.beginEnteringBuilding(
                      a,
                      {
                        cubeId: s.cubeId,
                        themeId: 'school',
                        doorstep: s.doorstep,
                        faceTarget: s.faceTarget,
                      },
                      'PLAYING',
                      3.0 + Math.random() * 2.0
                    );
                  } else {
                    a.state = 'PLAYING';
                    a.stateTimer = 3.0 + Math.random() * 2.0;
                    this.facePoint(a, a.activeFaceTarget);
                  }
                } else {
                  a.state = 'ENTERING_HOME';
                  a.enterDoorTimer = ENTER_DOOR_DURATION;
                  a.enterStartX = a.x;
                  a.enterStartZ = a.z;
                }
              } else if (a.state === 'TO_HOME') {
                // Element 3.1: Arrived at house doorstep -> 200ms step-forward shrink -> invisible inside
                a.state = 'ENTERING_HOME';
                a.enterDoorTimer = ENTER_DOOR_DURATION;
                a.enterStartX = a.x;
                a.enterStartZ = a.z;
              } else if (a.state === 'PLAYING') {
                if (a.playKind === 'school' && this.schoolSpots.length > 0) {
                  const s = this.schoolSpots[a.id % this.schoolSpots.length];
                  this.beginEnteringBuilding(
                    a,
                    {
                      cubeId: s.cubeId,
                      themeId: 'school',
                      doorstep: s.doorstep,
                      faceTarget: s.faceTarget,
                    },
                    'PLAYING',
                    4.0 + Math.random() * 2.5
                  );
                } else if (
                  // Mega-audit Tier 1 (V4): a child who joined his
                  // parents at an indoor venue goes IN with them —
                  // children do not wait outside service buildings.
                  a.playKind === 'venue' &&
                  a.activeBreakSpot &&
                  INDOOR_SERVICE_THEMES.has(a.activeBreakSpot.themeId)
                ) {
                  this.beginEnteringBuilding(
                    a,
                    {
                      cubeId: a.activeBreakSpot.cubeId,
                      themeId: a.activeBreakSpot.themeId,
                      doorstep: a.activeBreakSpot.doorstep,
                      faceTarget: a.activeBreakSpot.faceTarget,
                    },
                    'PLAYING',
                    3.0 + Math.random() * 2.0
                  );
                } else {
                  a.stateTimer = 1.2 + Math.random() * 1.5;
                  this.facePoint(a, a.activeFaceTarget);
                }
              } else if (a.state === 'PATROL') {
                a.stateTimer = 1.4 + Math.random() * 1.5;
                if (a.patrolAtPalace) {
                  this.facePoint(a, this.palaceSpot.faceTarget);
                }
              } else if (a.state === 'TO_CLINIC') {
                // Mega-audit Tier 1 (V1): arrived at the clinic door ->
                // step inside for a treatment session (shared door
                // entry; he is invisible inside like any patient).
                const spot = a.clinicSpot ?? this.clinicSpots[0] ?? null;
                if (spot) {
                  this.beginEnteringBuilding(
                    a,
                    spot,
                    'AT_CLINIC',
                    6 + Math.random() * 4
                  );
                } else {
                  this.assignNextRoutine(a);
                }
              } else if (a.state === 'GATHERING') {
                // Mega-audit Tier 1 (V5): stand with the family at the
                // doorstep while the settlement moment plays out.
                a.stateTimer = 16 + Math.random() * 6;
                this.facePoint(a, a.activeFaceTarget);
              } else {
                this.assignNextRoutine(a);
              }
            }
          } else {
            // Mega-audit Tier 1 (V1/V2): illness and mood bend the walk
            // itself — a stage-2 patient hurries nowhere, a mourning
            // citizen drags, a celebrating one strides.
            const step = Math.min(dist, a.speed * a.paceFactor * dt);
            a.x += (dx / dist) * step;
            a.z += (dz / dist) * step;
            a.bodyPivot.rotation.x =
              (a.role === 'elder' ? 0.14 : 0) + a.stoop;

            // Element 5.2: Scaled walk bob & stride matching x1.6 body size (speeds unchanged)
            const strideFreq =
              a.role === 'child' ? 10.2 : a.role === 'elder' ? 5.2 : 7.4;
            a.walkPhase += dt * strideFreq;
            const groundY = this.getLandHeight(a.x, a.z);
            const bobAmp =
              a.role === 'elder' ? 0.08 : a.role === 'child' ? 0.12 : 0.17;
            const bob = Math.abs(Math.sin(a.walkPhase)) * bobAmp;
            a.group.position.set(a.x, groundY + bob, a.z);
            a.group.rotation.y = Math.atan2(dx, dz);
            this.swingLimbs(a.limbs, a.role, a.walkPhase);
          }
        }
      }

      // Mega-audit Tier 1 (V1/V2): keep the floating status marker
      // (illness cross / mood jewel) in step with the agent's truth.
      this.syncStatusMarker(a);

      if (this.selectedAgentId !== null && a.id === this.selectedAgentId) {
        selectedFound = true;
        const groundY = this.getLandHeight(a.x, a.z);
        this.selectedRingMesh.position.set(a.x, groundY + 0.12, a.z);
        // Hide selection ring while citizen is visibly indoors (card remains open with "في بيته يستريح")
        this.selectedRingMesh.visible = a.group.visible;
      }
    }

    // Mega-audit Tier 1 (V7): the advisor idles in the palace courtyard
    // — a slow, dignified sway; he never walks a routine.
    if (this.advisorAgent) {
      const adv = this.advisorAgent;
      adv.workPhase += dt * 1.4;
      adv.bodyPivot.rotation.z = Math.sin(adv.workPhase) * 0.03;
    }

    // Element 3.2: Update Arrival Camp residents (campfire idle + walk via street A* to granted house)
    const finishedCampIds: number[] = [];
    for (const [citId, c] of this.campAgents.entries()) {
      if (c.mode === 'CAMPING') {
        c.walkPhase += dt * 1.8;
        c.bodyPivot.rotation.z = Math.sin(c.walkPhase) * 0.035;
      } else if (c.mode === 'WALKING_TO_HOUSE') {
        const wp = c.waypoints[c.waypointIdx];
        if (!wp) {
          c.mode = 'ENTERING_NEW_HOUSE';
          c.enterDoorTimer = ENTER_DOOR_DURATION;
          c.enterStartX = c.x;
          c.enterStartZ = c.z;
        } else {
          const dx = wp.x - c.x;
          const dz = wp.z - c.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.35) {
            c.x = wp.x;
            c.z = wp.z;
            const gy = this.getLandHeight(c.x, c.z);
            c.group.position.set(c.x, gy, c.z);
            c.waypointIdx += 1;
            if (c.waypointIdx >= c.waypoints.length) {
              c.mode = 'ENTERING_NEW_HOUSE';
              c.enterDoorTimer = ENTER_DOOR_DURATION;
              c.enterStartX = c.x;
              c.enterStartZ = c.z;
            }
          } else {
            const step = Math.min(dist, c.speed * dt);
            c.x += (dx / dist) * step;
            c.z += (dz / dist) * step;
            c.walkPhase += dt * 7.4;
            const gy = this.getLandHeight(c.x, c.z);
            const bob = Math.abs(Math.sin(c.walkPhase)) * 0.16;
            c.group.position.set(c.x, gy + bob, c.z);
            c.group.rotation.y = Math.atan2(dx, dz);
            this.swingLimbs(c.limbs, c.role, c.walkPhase);
          }
        }
      } else if (c.mode === 'ENTERING_NEW_HOUSE') {
        c.enterDoorTimer -= dt;
        const progress = THREE.MathUtils.clamp(
          1 - c.enterDoorTimer / ENTER_DOOR_DURATION,
          0,
          1
        );
        const fx = c.faceTarget.x - c.enterStartX;
        const fz = c.faceTarget.z - c.enterStartZ;
        const flen = Math.hypot(fx, fz) || 1;
        const stepIn = 0.55 * progress;
        const curX = c.enterStartX + (fx / flen) * stepIn;
        const curZ = c.enterStartZ + (fz / flen) * stepIn;
        const gy = this.getLandHeight(c.enterStartX, c.enterStartZ);
        c.group.position.set(curX, gy, curZ);
        c.group.rotation.y = Math.atan2(fx, fz);
        // V8: entering his new HOUSE — tall door, slight duck only.
        c.group.scale.setScalar(Math.max(0.85, 1 - progress * 0.15));
        if (c.enterDoorTimer <= 0) {
          finishedCampIds.push(citId);
        }
      }

      if (this.selectedAgentId !== null && c.agentId === this.selectedAgentId) {
        selectedFound = true;
        const gy = this.getLandHeight(c.x, c.z);
        this.selectedRingMesh.position.set(c.x, gy + 0.12, c.z);
        this.selectedRingMesh.visible = c.group.visible;
      }
    }

    for (let i = 0; i < finishedCampIds.length; i++) {
      const citId = finishedCampIds[i];
      const c = this.campAgents.get(citId);
      if (c) {
        this.group.remove(c.group);
        this.campAgents.delete(citId);
      }
    }

    // Advance off-screen reachable prayer attendees (only active when kingdom pop > visible agent cap)
    if (this.offscreenPrayerTimers.size > 0) {
      const doneOffscreen: Array<{ sessionId: number; citizenId: number }> = [];
      for (const [citId, entry] of this.offscreenPrayerTimers.entries()) {
        if (!this.mosqueSpots.has(entry.mosqueCubeId)) {
          this.offscreenPrayerTimers.delete(citId);
          continue;
        }
        entry.remaining -= dt;
        if (entry.remaining <= 0) {
          doneOffscreen.push({ sessionId: entry.sessionId, citizenId: citId });
          this.offscreenPrayerTimers.delete(citId);
        }
      }
      for (let i = 0; i < doneOffscreen.length; i++) {
        this.onPrayerCompleted?.(
          doneOffscreen[i].sessionId,
          doneOffscreen[i].citizenId
        );
      }
    }

    if (this.selectedAgentId !== null && !selectedFound) {
      this.selectedAgentId = null;
      this.selectedRingMesh.visible = false;
    }
  }

  public dispose(): void {
    for (const a of this.agents) {
      this.group.remove(a.group);
    }
    this.agents.length = 0;
    if (this.advisorAgent) {
      this.group.remove(this.advisorAgent.group);
      this.advisorAgent = null;
    }
    this.markerCrossBarGeoH.dispose();
    this.markerCrossBarGeoV.dispose();
    this.markerJewelGeo.dispose();
    this.markerCrossMatA.dispose();
    this.markerCrossMatB.dispose();
    this.markerMoodGoodMat.dispose();
    this.markerMoodLowMat.dispose();
    for (const c of this.campAgents.values()) {
      this.group.remove(c.group);
    }
    this.campAgents.clear();
    this.group.remove(this.selectedRingMesh);
    this.sharedGeos.forEach((g) => g.dispose());
    this.sharedMats.forEach((m) => m.dispose());
    this.wardrobeMats.forEach((m) => m.dispose());
    this.wardrobeMats.clear();
  }
}
