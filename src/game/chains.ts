import { BASE_BUY_PRICES, getStorageHeadroom, GRID_SIZE, THEMES } from './constants';
import { transferGold } from './goldLedger';
import type { GoldStateSlice } from './goldLedger';
import { wholesalePrice } from './pricing';
import { mergePrivateBooks } from './privateBooks';
import {
  combinedPaceFactorForWorkers,
  monthsFromGameMinutes,
} from './health';
import {
  accumulatePrayerBonus,
  computeStaffing,
  findPalaceCube,
  makeSlotKey,
} from './production';
import type {
  BuildingStore,
  ChainResourceKey,
  ChainState,
  ChainTotals,
  Citizen,
  Cube,
  PriceMap,
  PrivateBooks,
  PurchaseOwner,
  ResourceKey,
  ShortageReason,
  SlotIndex,
  ThemeId,
  TradedResourceKey,
  TransportJob,
  TransportOrder,
  Warehouse,
} from './types';

/**
 * V5 Prompt 7 — Production Chains 1 (Food).
 *
 * The bread chain is PHYSICAL end to end:
 *   wheat farm store →(worker-carried leg)→ mill wheat store
 *   mill: 2 wheat → 2 flour (into the mill's own flour store)
 *   mill flour store →(worker-carried leg)→ bakery flour store
 *   bakery: 1 flour + 1 water → 2 bread (into the bakery's bread store)
 *   bakery bread store →(worker-carried leg)→ central warehouse (palace)
 *
 * Provenance discipline (same as Prompt 3's gold audit): no unit of wheat,
 * flour or bread is ever created except by the recipe that produces it,
 * stock exists in exactly one place at any moment (a building store, a
 * transport job, or the central warehouse), and only central-warehouse
 * stock is eaten or traded. Water is drawn from the central warehouse —
 * it is the kingdom's utility good, exactly as every other theme in the
 * engine already consumes it.
 */

export const STORE_CAPACITY_PER_GOOD = 40;
export const CARRY_BATCH = 4;
export const BREAD_DISPATCH_MIN = 2;
/** Delivered Prompt 7 spec: a carried leg costs 6 game-seconds per cell. */
export const TRAVEL_GAME_SECONDS_PER_CELL = 6;
/** 1 tick = 24 game-seconds (GAME_SECONDS_PER_TICK). */
export const GAME_SECONDS_PER_TICK_FOR_TRAVEL = 24;
export const MAX_ACTIVE_JOBS = 120;

export interface ChainRecipe {
  inputResource: ChainResourceKey | null;
  inputAmount: number;
  /**
   * Chain Step 3, chain-plan element 4 (flax): the weaver's SECOND
   * fiber. When present, the cycle consumes inputAmount of EITHER the
   * primary input OR the alternative — never both, never mixed in one
   * cycle. The choice is the cheaper STOCKED kind by live bourse price
   * that day (ties and missing prices fall back to the primary input),
   * and the kind woven is recorded in the chain totals
   * (cotton/flaxConsumedByWeaver). There is no conversion between the
   * two fibers at any ratio — conversion would print value.
   */
  altInputResource?: ChainResourceKey;
  altInputAmount?: number;
  usesWarehouseWater: number;
  outputResource: ChainResourceKey;
  outputAmount: number;
  /**
   * V5 Prompt 8: extra inputs drawn from the CENTRAL WAREHOUSE at cook
   * time (the warehouse is the palace store; its goods already travelled
   * there physically through production and Prompt 7 legs). Used by the
   * cafe/restaurant kitchens whose full input lists live in the warehouse.
   */
  warehouseInputs?: Array<{ resource: ResourceKey; amount: number }>;
  /**
   * Chain Step 3, chain-plan element 0: the recipe also draws ONE unit
   * of red meat, choosing between lamb and beef at cook time —
   * whichever is CHEAPER on the live bourse that day (ties and missing
   * prices fall back to lamb, the cheaper anchor). A single cycle
   * never mixes the two kinds; the kind cooked is recorded in the
   * chain totals (lamb/beefConsumedByRestaurant).
   * Element 7 (B23): the meat comes from the venue's OWN kitchen store
   * (restocked by paid legs from the warehouse) — the free warehouse
   * draw this field used to name is abolished.
   */
  storeMeatChoice?: number;
}

/** Recipes as a data table — the single source of truth for conversion. */
export const CHAIN_RECIPES: Partial<Record<ThemeId, ChainRecipe>> = {
  wheat_farm: {
    inputResource: null,
    inputAmount: 0,
    usesWarehouseWater: 1,
    outputResource: 'wheat',
    outputAmount: 3,
  },
  mill: {
    inputResource: 'wheat',
    inputAmount: 2,
    usesWarehouseWater: 0,
    outputResource: 'flour',
    outputAmount: 2,
  },
  bakery: {
    inputResource: 'flour',
    inputAmount: 1,
    usesWarehouseWater: 1,
    outputResource: 'bread',
    outputAmount: 2,
  },
  // V5 Prompt 8 — clothing chain (physical, same discipline as bread):
  //   cotton farm store ->(carried leg)-> weaver cotton store
  //   weaver: 2 cotton -> 2 cloth (into the weaver's own cloth store)
  //   weaver cloth store ->(carried leg)-> factory cloth store
  //   factory: 2 cloth -> 2 clothes (into the factory's clothes store)
  //   factory clothes store ->(carried leg)-> clothing shop / warehouse
  cotton_farm: {
    inputResource: null,
    inputAmount: 0,
    usesWarehouseWater: 1,
    outputResource: 'cotton',
    outputAmount: 3,
  },
  // Chain Step 3, chain-plan element 4 (flax): the second fiber farm —
  // 1 water -> 3 flax / 75s (THEMES.flax_farm.cycleSeconds). Faster
  // than cotton (90s) at the same output, so the flax anchor (7) is
  // cheaper than cotton (8) by the cycle ratio. The farm is a walkable
  // field and competes with wheat for the same land and water.
  flax_farm: {
    inputResource: null,
    inputAmount: 0,
    usesWarehouseWater: 1,
    outputResource: 'flax',
    outputAmount: 3,
  },
  weaver: {
    inputResource: 'cotton',
    inputAmount: 2,
    // The weaver's second fiber: 2 flax -> 2 cloth / 75s — the SAME
    // weaver, the SAME cloth. Cloth is cloth: one fungible stock, no
    // separate "flax cloth". The choice (cheaper stocked fiber that
    // day) is made per cycle by pickWeaverFiberKind.
    altInputResource: 'flax',
    altInputAmount: 2,
    usesWarehouseWater: 0,
    outputResource: 'cloth',
    outputAmount: 2,
  },
  clothing_factory: {
    inputResource: 'cloth',
    inputAmount: 2,
    usesWarehouseWater: 0,
    outputResource: 'clothes',
    outputAmount: 2,
  },
  // Chain Step 3, chain-plan element 5 (leather → shoes): the hide is
  // the pasture's byproduct — it rides the WAREHOUSE beside the meat,
  // so the tannery draws it as a warehouseInput (like the cafe draws
  // crops), and its leather travels by carried leg to the shoe
  // workshop, whose shoes travel by carried leg to the clothing shop.
  // The tannery is the weaver's rhythm twin (90s, one craftsman,
  // wage 12); the shoe workshop is the clothing factory's twin.
  tannery: {
    inputResource: null,
    inputAmount: 0,
    usesWarehouseWater: 1,
    warehouseInputs: [{ resource: 'hide', amount: 2 }],
    outputResource: 'leather',
    outputAmount: 2,
  },
  shoe_workshop: {
    inputResource: 'leather',
    inputAmount: 2,
    usesWarehouseWater: 0,
    outputResource: 'shoes',
    outputAmount: 2,
  },
  // Chain Step 3, chain-plan element 6 (iron/tools): the two specialist
  // tool channels. Both draw their material from the WAREHOUSE (the
  // iron mine and the forest deliver there physically, like the
  // pasture delivers the hide), and their tools travel by carried leg
  // to the warehouse — the generic `tools` stock stays ONE fungible
  // stock; the 134 detailed tools are recipe data (toolRecipes.ts),
  // not separate inventories. The smith never touches wood, the
  // carpenter never touches iron: each stalls naming its own good.
  blacksmith: {
    inputResource: null,
    inputAmount: 0,
    usesWarehouseWater: 0,
    warehouseInputs: [{ resource: 'iron', amount: 1 }],
    outputResource: 'tools',
    outputAmount: 2,
  },
  carpenter: {
    inputResource: null,
    inputAmount: 0,
    usesWarehouseWater: 0,
    warehouseInputs: [{ resource: 'wood', amount: 2 }],
    outputResource: 'tools',
    outputAmount: 1,
  },
  // V5 Prompt 8 — food service. Chain Step 3, element 7 (B23) rewires
  // the kitchens: inputs are the venue's OWN store stock (crops for
  // the cafe; bread + a meat choice for the restaurant), restocked by
  // PAID carried legs from the central warehouse — the free warehouse
  // draw is abolished, so a venue with an empty kitchen store and an
  // empty warehouse stalls honestly instead of cooking from air.
  // Water stays a warehouse utility draw, like every chain building.
  cafe: {
    inputResource: 'crops',
    inputAmount: 1,
    usesWarehouseWater: 1,
    outputResource: 'drink',
    outputAmount: 2,
  },
  restaurant: {
    inputResource: 'bread',
    inputAmount: 1,
    usesWarehouseWater: 1,
    storeMeatChoice: 1,
    outputResource: 'meal',
    outputAmount: 2,
  },
};

export const CHAIN_THEME_IDS: readonly ThemeId[] = [
  'wheat_farm',
  'mill',
  'bakery',
  'cotton_farm',
  'flax_farm',
  'weaver',
  'clothing_factory',
  'tannery',
  'shoe_workshop',
  'blacksmith',
  'carpenter',
  'cafe',
  'restaurant',
];

export function isChainTheme(themeId: ThemeId | null): themeId is ThemeId {
  return themeId !== null && themeId in CHAIN_RECIPES;
}

/**
 * Themes that hold a per-building chain store but run no recipe: the
 * clothing shop is a retail endpoint (factory -> shop carried legs, then
 * citizens buy from its shelves). Its store must persist and be cleaned
 * up exactly like a producer's.
 */
export const CHAIN_STORE_THEME_IDS: readonly ThemeId[] = [
  ...CHAIN_THEME_IDS,
  'clothing_shop',
  // Chain Step 3, chain-plan element 7 (B23): the food shops hold a real
  // SHELF store — households buy only what physically sits on it.
  'shop',
  'grand_market',
];

export function isChainStoreTheme(themeId: ThemeId | null): themeId is ThemeId {
  return themeId !== null && CHAIN_STORE_THEME_IDS.includes(themeId);
}

/** E5 tools foundation: goods families at data level. */
export const GOODS_FAMILY_BY_RESOURCE: Partial<Record<ResourceKey, string>> = {
  wheat: 'intermediate',
  flour: 'intermediate',
  bread: 'final_food',
  cotton: 'raw_material',
  flax: 'raw_material',
  cloth: 'intermediate',
  clothes: 'final_clothing',
  // Chain Step 3, chain-plan element 5 (leather → shoes): the hide is
  // a raw material, leather an intermediate, shoes a final good.
  hide: 'raw_material',
  leather: 'intermediate',
  shoes: 'final_clothing',
  tools: 'tools',
};

export interface ProfessionToolSlot {
  toolId: string;
  nameAr: string;
  family: 'tools';
  consumable: boolean;
}

/**
 * E5 tools foundation (amendment B3): tool slots exist in data for the
 * chain professions, straight from the job-tools reference (2026-11-27).
 * Workshops will craft these post-20; for now the slots declare what each
 * profession's kit is, so the chain data already knows its tools.
 */
export const PROFESSION_TOOL_SLOTS: Partial<Record<ThemeId, ProfessionToolSlot[]>> = {
  wheat_farm: [
    { toolId: 'hoe', nameAr: 'معول / فأس الأرض', family: 'tools', consumable: false },
    { toolId: 'sickle', nameAr: 'منجل', family: 'tools', consumable: false },
    { toolId: 'harvest_basket', nameAr: 'سلة حصاد', family: 'tools', consumable: false },
  ],
  mill: [
    { toolId: 'millstone', nameAr: 'حجر الرحى', family: 'tools', consumable: false },
    { toolId: 'grain_scoop', nameAr: 'مجراف الحبوب', family: 'tools', consumable: false },
    { toolId: 'sacks', nameAr: 'أكياس حبوب ودقيق', family: 'tools', consumable: true },
  ],
  bakery: [
    { toolId: 'flour_sieve', nameAr: 'منخل دقيق', family: 'tools', consumable: false },
    { toolId: 'bakers_peel', nameAr: 'مجارفة الفرن', family: 'tools', consumable: false },
    { toolId: 'rolling_pin', nameAr: 'شوبك / مرقاق', family: 'tools', consumable: false },
  ],
  // V5 Prompt 8: clothing + food-service kits, from the same reference.
  cotton_farm: [
    { toolId: 'hoe', nameAr: 'معول / فأس الأرض', family: 'tools', consumable: false },
    { toolId: 'picking_basket', nameAr: 'سلة قطاف القطن', family: 'tools', consumable: false },
  ],
  weaver: [
    { toolId: 'loom', nameAr: 'نول النسيج', family: 'tools', consumable: false },
    { toolId: 'shuttle', nameAr: 'مكوك النول', family: 'tools', consumable: false },
    { toolId: 'thread', nameAr: 'خيوط الغزل', family: 'tools', consumable: true },
  ],
  clothing_factory: [
    { toolId: 'tailors_shears', nameAr: 'مقصّ قماش', family: 'tools', consumable: false },
    { toolId: 'needles_thread', nameAr: 'إبر وخيوط', family: 'tools', consumable: true },
    { toolId: 'measuring_tape', nameAr: 'مازورة قياس', family: 'tools', consumable: false },
    { toolId: 'tailors_chalk', nameAr: 'طباشير خيّاط', family: 'tools', consumable: true },
  ],
  clothing_shop: [
    { toolId: 'balance_scale', nameAr: 'ميزان كفّتين وأوزان', family: 'tools', consumable: false },
    { toolId: 'ledger', nameAr: 'قلم ومحبرة ودفتر حسابات', family: 'tools', consumable: true },
    { toolId: 'wrapping_bags', nameAr: 'أكياس ولفائف تغليف', family: 'tools', consumable: true },
  ],
  cafe: [
    { toolId: 'coffee_pot', nameAr: 'ركوة / إبريق تحضير', family: 'tools', consumable: false },
    { toolId: 'cups_tray', nameAr: 'فناجين وصينية تقديم', family: 'tools', consumable: false },
  ],
  restaurant: [
    { toolId: 'chefs_knife', nameAr: 'سكين مطبخ', family: 'tools', consumable: false },
    { toolId: 'cleaver', nameAr: 'ساطور', family: 'tools', consumable: false },
    { toolId: 'ladle', nameAr: 'مغرفة وملاعق خشب', family: 'tools', consumable: false },
    { toolId: 'pots_pan', nameAr: 'قِدر ومقلاة', family: 'tools', consumable: false },
  ],
  // V5 Prompt 12 (B3 tools foundation): the clinic doctor's kit. The
  // job-tools reference (2026-11-27) predates the clinic's clinical
  // role; this kit follows its conventions (signature visible tool,
  // consumables marked) — سماعة الطبيب in his hand, medicine stock
  // depleting with every treated patient.
  clinic: [
    { toolId: 'stethoscope', nameAr: 'سماعة طبيب', family: 'tools', consumable: false },
    { toolId: 'medicine_bag', nameAr: 'حقيبة فحص وأدوات تشخيص', family: 'tools', consumable: false },
    { toolId: 'herbal_pouch', nameAr: 'أكياس أعشاب ومراهم علاجية', family: 'tools', consumable: true },
  ],
  // Chain Step 3, chain-plan element 6 (iron/tools): the two new
  // crafts' kits — ids are TOOL_RECIPES ids (toolRecipes.ts), so the
  // kit a workplace wears is the same data the recipes produce. The
  // smith's own kit is serviced by the OTHER craft where the reference
  // says so (his bellows is the carpenter's and tanner's work) — the
  // monthly tool service (toolService.ts) reads these slots.
  blacksmith: [
    { toolId: 'smith_hammer', nameAr: 'مطرقة حدادة', family: 'tools', consumable: false },
    { toolId: 'anvil', nameAr: 'سندان', family: 'tools', consumable: false },
    { toolId: 'tongs', nameAr: 'ملقط / كماشة نار', family: 'tools', consumable: false },
    { toolId: 'bellows', nameAr: 'منفاخ', family: 'tools', consumable: false },
  ],
  carpenter: [
    { toolId: 'carpenter_saw', nameAr: 'منشار يدوي', family: 'tools', consumable: false },
    { toolId: 'plane', nameAr: 'فارة / مسحاج', family: 'tools', consumable: false },
    { toolId: 'wood_chisels', nameAr: 'أزاميل خشب', family: 'tools', consumable: false },
    { toolId: 'mallet', nameAr: 'مطرقة خشبية', family: 'tools', consumable: false },
  ],
  // The tannery and the shoe workshop wear the tailor's and tanner's
  // kits from the same reference (element 5 shipped their chains; their
  // kits join the service here so every staffed craft workplace draws
  // the same monthly service).
  tannery: [
    { toolId: 'tool_bag', nameAr: 'حقيبة أدوات جلدية', family: 'tools', consumable: false },
  ],
  shoe_workshop: [
    { toolId: 'tailor_shears', nameAr: 'مقص قماش كبير', family: 'tools', consumable: false },
    { toolId: 'needles', nameAr: 'إبر خياطة', family: 'tools', consumable: false },
    { toolId: 'thread', nameAr: 'خيوط خياطة', family: 'tools', consumable: true },
  ],
};

/** E7 / amendment B9: advisor intro-card data for the new features. */
export interface AdvisorIntroCard {
  id: string;
  titleAr: string;
  benefitAr: string;
  helpAr: string;
}

export const CHAIN_INTRO_CARDS: readonly AdvisorIntroCard[] = [
  {
    id: 'mill',
    titleAr: 'الطاحونة',
    benefitAr: 'الطاحونة تحوّل قمح مزارعك إلى دقيق، والدقيق هو ما يخبزه المخبز — من دونها لا خبز من قمحك.',
    helpAr: 'يبني العمال القمح من مخازن مزارع القمح إلى مخزن الطاحونة، ويطحنه الطحّان (عامل واحد) 2 قمح ← 2 دقيق في كل دورة، ثم يرحل الدقيق إلى المخابز.',
  },
  {
    id: 'bread_chain',
    titleAr: 'سلسلة الخبز',
    benefitAr: 'خبز شعبك صار له طريق حقيقي: مزرعة قمح ← طاحونة ← مخبز ← مخزن المملكة. أي حلقة تقف، يجوع الشعب فعلاً.',
    helpAr: 'كل مبنى في السلسلة له مخزنه الخاص، والبضاعة تنتقل بين المباني على ظهور العمال في زمن حقيقي حسب المسافة. افتح أي مبنى لترى مخزونه وحالته وسبب وقوفه إن وقف.',
  },
  {
    id: 'clothing_chain',
    titleAr: 'سلسلة الملابس',
    benefitAr: 'ملابس شعبك صار لها طريق حقيقي: مزرعة قطن أو مزرعة كتان ← ورشة نسيج ← مصنع ملابس ← محل ملابس. ما يصل إلى المحل هو وحده ما يستطيع المواطن شراءه ولبسه.',
    helpAr: 'النسّاج (عامل واحد) ينسج 2 قطن أو 2 كتان ← 2 قماش — يختار الأرخص سعرًا في البورصة يومها من المخزّن في مخزنه — والخيّاط (عامل واحد) يخيط 2 قماش ← 2 ملابس، والبضاعة تنتقل بين المباني على ظهور العمال في زمن حقيقي حسب المسافة. القماش قماش واحد مهما كان ليفه.',
  },
  {
    id: 'flax',
    titleAr: 'مزرعة الكتان',
    benefitAr: 'لشعبك الآن ليف ثانٍ غير القطن: الكتان أرخص (7 في البورصة) وأسرع (دورة 75 ثانية بدل 90) — مملكة تتخصص كتانًا تبيع قماشًا أبكر وأرخص، والبورصة تجعل التخصصين يتبادلان الأسعار.',
    helpAr: 'مزرعة الكتان (عاملان، أجر 10): 1 مياه ← 3 كتان كل 75 ثانية، في حقل أزرق الزهر تميّزه عن قطن أبيض وقمح ذهبي من الكاميرا. النسّاج ينسج من الكتان 2 ← 2 قماش، نفس القماش الذي ينسجه من القطن — لا «قماش كتان» منفصل. الحقل قابل للمشي كحقول اليوم، وينافس القمح على الأرض والمياه نفسيهما.',
  },
  {
    id: 'shoe_chain',
    titleAr: 'سلسلة الأحذية',
    benefitAr: 'من المرعى إلى قدم المواطن: كل ذبيحة تترك جلدًا — أغنام +1، أبقار +2 — يدبغه الدبّاغ جلدًا مدبوغًا، فيصنع منه صانع الأحذية حذاءً، فيبيعه محل الملابس على رفّه الثاني. الحذاء يُشترى بسعره الحي في البورصة ويبلى فيعود المواطن ويشتري.',
    helpAr: 'الدباغة (عامل واحد): 2 جلد خام + 1 مياه ← 2 جلد مدبوغ كل 90 ثانية، والجلد الخام من مخزن المملكة (مخزون المراعي). ورشة الأحذية (عامل واحد): 2 جلد مدبوغ ← 2 حذاء كل 90 ثانية، والأحذية ترحل إلى محل الملابس. لا جلد بلا حيوان مات ليُؤكل — السلسلة تحكي قصة الحيوان كاملة: لحم للناس وجلد لأقدامهم. الجلود مقيدة بعدّاد دورات الذبح: حفظ بجلود بلا دورات يُقصّ عند التحميل.',
  },
  {
    id: 'wardrobe',
    titleAr: 'خزانة المواطن',
    benefitAr: 'المواطن يشتري الملابس من محل الملابس بماله هو، ويلبس ما اشتراه فعلاً — الغني يظهر غناه، والفقير لا يلبس ما لم يدفع ثمنه. والملابس تبلى مع الشهور فيعود ويشتري.',
    helpAr: 'افتح بطاقة أي مواطن لترى ملابسه المشتراة ولبسه الحالي ودرجة اهترائها. سعر الزي هو سعر الملابس الحي في البورصة يوم الشراء، من مال المواطن، ويبقي لنفسه احتياطياً لا يمسّه.',
  },
  {
    id: 'cafe_drinks',
    titleAr: 'مشروبات المقهى',
    benefitAr: 'مشروبات المقهى تُحضّر من مخزون مطبخ المقهى نفسه: خضروات يشتريها المقهى من مخزن المملكة بطلب شراء مدفوع، ومياه المملكة. إن نفدت المدخلات وقف المقهى بصدق، ولا يُقدَّم مشروب من الهواء.',
    helpAr: 'كل دورة (45 ثانية) تستهلك 1 خضروات من مخزن المقهى + 1 مياه وتنتج 2 مشروب، والمواطن الذي يدفع في المقهى يشرب واحداً حقيقياً من المخزن. الخضروات تصل إلى مطبخ المقهى على ظهور الحمّالين من مخزن المملكة — والمقهى الخاص يدفع ثمنها بالجملة من ماله هو.',
  },
  {
    id: 'restaurant_meals',
    titleAr: 'وجبات المطعم',
    benefitAr: 'أطباق المطعم تُطبخ من مخزون مطبخه هو: خبز ولحم غنم أو لحم بقر يشتريهما من مخزن المملكة بطلبات شراء مدفوعة. لا خبز أو لا لحم في المطبخ يعني لا وجبات — والمطعم يقف ويقول السبب.',
    helpAr: 'كل دورة (60 ثانية) تستهلك 1 خبز + 1 لحم (غنم أو بقر — الأرخص سعرًا في البورصة يومها) من مخزن المطعم + 1 مياه وتنتج 2 وجبة، والمواطن الذي يدفع في المطعم يأكل وجبة حقيقية من المخزن. الوجبة الواحدة لا تخلط النوعين في دورة واحدة.',
  },
  {
    id: 'food_channel',
    titleAr: 'قناة الغذاء والرفوف',
    benefitAr: 'أكل شعبك صار له طريق حقيقي كامل: المنتج ← مخزن المملكة (بالجملة فقط) ← رفوف المحلات ومخازن المطابخ بطلبات نقل مدفوعة ← يد الأسرة. لا أسرة تشتري من المخزن المركزي مباشرة أبدًا، وما ليس على الرف لا يُباع ولو كان المخزن ممتلئًا.',
    helpAr: 'المخبز يبيع خبزه من مخزنه، والمحل والسوق الكبير يبيعان السمك والخضروات والفاكهة واللحمين من رفوفهما — كلٌّ بسعر البورصة الحي نفسه للغني والفقير. يخرج للشراء ربّ الأسرة أو زوجته (الأقصر طريقًا من البيت)، وإن خرجت الزوجة حوّل لها زوجها نصيبه أولًا بتحويل موثق داخل الأسرة. وكل نقص يُسمّي حلقته المكسورة: رف فارغ؟ نقل؟ مخزن؟ منتج واقف؟ — افتح بطاقة المستشار لترى السبب بجذرِه.',
  },
  {
    id: 'share_trading',
    titleAr: 'سجل الأنصبة وتداولها',
    benefitAr: 'حين يموت مالك أصل لا يُقسَّم (بيت أو مشروع) يرثه الورثة شركاء بأنصبة الفرائض الدقيقة — لا يُباع الأصل قسرًا ولا يُجمَّد: كل شريك يملك كسرًا حقيقيًا مسجلًا يستطيع بيعه لشريكه أو لغيره بسعر يعلنه.',
    helpAr: 'من تبويب «سجل الأنصبة» في دواوين القصر ترى كل أصل مشترك وشركاءه وأنصبتهم ونصيب بيت المال، وتسجّل عروض البيع وتقبلها. قاعدة الشفعة: عرض البيع يُفتح أولًا للشركاء الورثة وحدهم حتى نهاية شهر تسجيله، وبعده لأي بالغ قادر — والعقد فوري عند القبول (تقابض فوري) بالفضة المسجلة. حق السكن المحمي (أرملة وقُصّر) يبقى ملازمًا للنصيب ويمنع الإخلاء والبيع القسري مهما تداولت الأنصبة.',
  },
  {
    id: 'mizan',
    titleAr: 'ميزان المملكة',
    benefitAr: 'في بورصتك تقرأ ميزان مملكتك كاملًا: مؤشر سلة المعيشة واتجاهه، والأجر الحقيقي (ما يشتريه أجر العامل فعلًا لا رقمه)، وتغطية خزينتك بالأشهر، وأيام أكل مملكتك، والمسجل مقابل المتاح في كل جهة. الميزان يزن ويُعلن — والملك يحكم: لا عدّاد هنا يغيّر رقمًا في لعبتك.',
    helpAr: 'تحت العدّادات سطران وصفيان بلا حكم: نسبة التداول الفضي (رقم نرصده ولا نضبطه — سوقك هو من يحرّكه) ومتوسط بقاء القيمة عند المواطن قبل إنفاقها. وكاشفات الفشل الستّ (تضخم، انكماش، تضخم طبقي، تعذّر وصول، بطالة مهنية، وإجهاد الخزينة — تغطية خزينتك حين تهبط دون شهر ونصف من مصروفك) لا تفعل شيئًا إلا أن تُريك المرض بأرقامه — علاجها قراراتك أنت عبر السوق.',
  },
  {
    id: 'living_allowance',
    titleAr: 'معونة المعيشة',
    benefitAr: 'لا سعرين للخبز في مملكتك: الفقير والغني يدفعان سعر الرف الحقيقي نفسه. مساعدة الدولة تحويلٌ نقدي موثق اسمه «معونة معيشة»: أسرة دخلها المقاس دون كلفة سلة أساسياتها تأخذ الفرق بالضبط — وكل ذهب دخلٍ إضافي ينقص المعونة ذهبًا، فالعمل يظل أجدى دائمًا.',
    helpAr: 'الدخل يُقاس لا يُصرَّح: الأجر الفعّال لمهنة العامل الحقيقية كما يُدفع فعلًا (وللعامل الخاص: أجر إعلانه نفسه) + صافي دفاتر مشروعه المختومة. والسلة تُقاس بمؤشر كلفة المعيشة. مجموع المعونات في الشهر لا يتجاوز نسبة معلنة من إيراد خزينتك المسجل في الشهر الماضي — سقفٌ يمنع الثقب الدائم في كفة النقد.',
  },
  {
    id: 'wage_market',
    titleAr: 'أجور تتحرك بالسوق',
    benefitAr: 'أجر كل مهنة في مملكتك صار يستجيب لسوقها الحقيقي: مقاعد شاغرة كثيرة ومنتظرون قلّة فيرتفع أجر المنصب تدريجيًا، وفائض منتظرين فينخفض — بحدود معلنة وخطوة شهرية صغيرة، وفوق أرضيتك الملكية دائمًا: لا سوق ينزل بأجرٍ تحت ما قررته أنت حدًّا أدنى.',
    helpAr: 'كل شهر يقيس مكتب العمل كل مهنة بعدّاداتها الحقيقية: المقاعد القائمة في مبانيك، والشاغلون فعلًا، والمنتظرون المؤهلون في طابوره — نسبة الشغور تُوسَّط على ثلاثة شهور، والمعامل يتحرك نحو هدفه بعُشرٍ واحد كحد أقصى في الشهر، داخل نطاق [0.65 – 1.35] من أجر الجدول. الأجر الجديد يسري من الشهر التالي على المناصب المشغولة والوظائف الخاصة معًا؛ والمتأخرات المستحقة قديمًا تُدفع بسعر زمنها أبدًا — أجر العمل المنجز دينٌ ثابت لا يُعاد تسعيره. افتح مفتش مكتب العمل لترى لكل مهنة أجرها وسبب حركته بعدّاداته.',
  },
  {
    id: 'pasture_meat',
    titleAr: 'لحم الغنم ولحم البقر',
    benefitAr: 'المرعى لم يعد ينتج «لحمًا» بلا اسم: كل مرعى يربي قطيعًا واحدًا — أغنام تذبح لحم غنم، أو أبقار تذبح لحم بقر — والذبح حلال مسمّى، واللحم الذي يأكله شعبك معروف نوعه وسعره.',
    helpAr: 'مرعى الأغنام (كما كان): 1 خضروات ← 2 لحم غنم كل 120 ثانية. مرعى الأبقار: 2 خضروات ← 3 لحم بقر كل 240 ثانية، ولحم البقر أغلى في البورصة لأنه أبطأ إنتاجًا. افتح أي مرعى لترى قطيعه وتحوّله — التحويل يعيد دورة الإنتاج الحالية إلى الصفر لأن القطيع القديم يرحل.',
  },
  {
    id: 'tool_craft',
    titleAr: 'حرفة العدد والأدوات',
    benefitAr: 'لأدوات مملكتك الآن صانعون حقيقيون: الحدّاد يطرق الحديد أدواتٍ معدنية، والنجّار يصنع من الخشب أدواتٍ خشبية، والورشة العامة تجمع الاثنين — وعدّة كل مهنة في اللعبة (134 أداة في جدول وصفات واحد) لها صانع معروف ومدخلات معروفة، فلا أداة تظهر من الهواء.',
    helpAr: 'الحدّاد (عاملان، أجر 16): 1 حديد من مخزن المملكة ← 2 أداة كل 120 ثانية. النجّار (عامل واحد، أجر 12): 2 خشب ← 1 أداة كل 100 ثانية. الأدوات ترحل إلى مخزن المملكة مخزونًا واحدًا. وكل شهر تُصان عدّة أماكن العمل المشغّلة عند الحدّاد والنجّار برسوم قانون الأسعار الحي (عُشر سعر الأداة الحي × مؤشر ضغط الطلب)، وتسحب المواد المستهلكة (خيوط وصابون وحبر ونحوها) من مخزون الأدوات نفسه — مكان عمل بلا صيانة يُسجَّل متعذّرًا بصدق ولا يُخترع له بديل.',
  },
  {
    id: 'wealth_classes',
    titleAr: 'طبقات الشعب',
    benefitAr: 'شعبك صار له طبقات حقيقية مشتقة من حاله: بلا عمل، عاملة، متوسطة، أغنياء، مستثمرون. الطبقة لا تُمنح — تُحسب من ثروة المواطن ودخله وعمله ومشاريعه وملابسه، وترتفع وتنخفض مع حياته فعلاً.',
    helpAr: 'افتح بطاقة أي مواطن لترى طبقته وأسبابها سطرًا بسطر. الكريم يطعم قريبه الفقير من ماله، والجائع اليائس قد يسرق إن لم يكن أمينًا، والمشروع الذي يعجز صاحبه عن أجور عماله يُغلق.',
  },
  {
    id: 'kingdom_upkeep',
    titleAr: 'صيانة المملكة',
    benefitAr: 'مبانٍ أكثر وشعب أكبر وأرض أوسع تعني صيانة أغلى تُدفع شهريًا: مباني الملك وشروط المملكة من الخزينة، والمبنى الخاص يدفع صاحبه صيانته من ماله هو لا من الخزينة. مبنى لم تُدفع صيانته يتدهور ويقف عن العمل بصدق حتى تُدفع.',
    helpAr: 'الصيانة = 2 ذهب لكل وحدة بناء على القطعة (عدا القصر؛ وقطعة بوحدتين تدفع عن الاثنتين) + 1 لكل 10 مواطنين + 1 لكل 8 قطع أرض مملوكة. وفي شهور التأسيس الأولى تُرحَّل تدريجيًا: الشهر الأول بلا صيانة، ثم ربع القيمة فنصفها فثلاثة أرباعها، وكاملة من الشهر الخامس. افتح القصر لترى توزيع الطبقات وصيانة الشهر القادم قبل أن تحين.',
  },
  {
    id: 'price_law',
    titleAr: 'قانون الأسعار',
    benefitAr: 'لا سعر ثابت في المملكة بعد اليوم: رسوم العيادة وتكاليف البناء وسعر الزي والحذاء كلها تتحرك مع أسعار البورصة الحية — ترتفع حين تغلو موادها وتنخفض حين ترخص. لكن النطاقات ليست واحدة: رسوم العيادة وكلف البناء محكومة بنطاق قانون الأسعار حول مرساها (من 80٪ إلى 125٪ من قيمتها المعتادة) دائمًا، أما سعرا الزي والحذاء فيتبعان سعر البورصة الحي كما هو — ونطاق البورصة نفسه يتّسع مع مستوى مملكتك: في المستوى الأول من 80٪ إلى 125٪ من المرساة، وفي المستوى الثاني من 60٪ إلى 160٪، فقد يبلغ الزي والحذاء 160٪ من مرساهما هناك.',
    helpAr: 'رسوم العيادة = رسم المرض × مؤشر أسعار المملكة، وكلفة البناء = كلفة المبنى × مؤشر مواده هو (الخشب يرفع المباني الخشبية ولا يمسّ الحجرية) — والمؤشران مضغوطان داخل نطاق المستوى الأول [0.8، 1.25] مهما تحركت البورصة. سعر الزي = سعر الملابس في البورصة يوم الشراء، وسعر الحذاء = سعر الأحذية في البورصة يوم شرائه. وعند أسعار المرساة تعود كل الأسعار لقيمها المعتادة بالضبط — فلا صدمة يوم تغيّر السوق.',
  },
  {
    id: 'business_requests',
    titleAr: 'طلبات الأعمال',
    benefitAr: 'لا يطلب مواطن أرضًا لمشروع إلا لسبب مسمّى من واقع المملكة: مخبز واقف لنقص الدقيق، أسر بلا طعام، عاطلون بلا عمل، أو بضاعة في المخزن بلا من يستهلكها. اقرأ السبب على البطاقة قبل أن توافق أو ترفض.',
    helpAr: 'كل طلب يحمل ثيمه وسبب الإشارة وخطة التمويل الذاتي (ثروة صاحبه مقابل الكلفة الكلية) والطاقم الذي سيحتاجه. الأهلية: بالغ 18+، ليس في طاقم مكتمل، يملك نصف الكلفة على الأقل، وطموحه فوق المتوسط أو له مهارة في المهنة. الرفض يُسجَّل بسببه، ويمنع طلبات نفس الثيم ثلاثة أشهر.',
  },
  {
    id: 'private_ownership',
    titleAr: 'المشروع الخاص وربحه',
    benefitAr: 'كل بضاعة تنتقل بين مالكين تُباع وتُشترى بسعر الجملة — مخبز خاص يشتري دقيق طاحونة الملك، وطاحونة خاصة تبيع خبزها للخزينة — ولا نقل مجاني بين مالكين. ودفتر أرباح كل مشروع يحسب صافي الشهر: مبيعات − مشتريات − أجور − صيانة.',
    helpAr: 'أجر العامل الخاص لا ينزل أبدًا عن الحد الأدنى الحيّ الذي يقرّره الملك بمرسومه (12 ذهبًا عند تكوين المملكة، ويستطيع الملك رفعه ولا يستطيع خفضه)، وصاحب المشروع يدفع صيانة مبناه من ماله هو لا من الخزينة. مشروع يعجز عن الأجور ثلاثة أشهر يُغلق، ومشروع بلا مبيعات ولا مخزون ثلاثة أشهر يُغلق، والمالك نفسه يستطيع طلب الإغلاق. عند الإغلاق تُباع البضاعة المتبقية بسعر الجملة، وتُسدَّد الأجور المتأخرة أولاً، والباقي للمالك.',
  },
  {
    id: 'complete_family',
    titleAr: 'الأسرة الكاملة',
    benefitAr: 'كل مواطن يعيش داخل أسرة حقيقية: زوج وأبوان وأبناء مرتبطون ببعضهم. طعام البيت يُشترى مرة واحدة للأسرة كلها من مال أربابها، والأطفال يحملهم والداهم حتى يكبروا ويستقلوا.',
    helpAr: 'افتح بطاقة أي مواطن لترى أسرته كاملة واضغط اسم أي فرد لتنتقل إلى بطاقته. مراحل العمر: طفل (حتى 13) ثم شاب (14-17) ثم بالغ (18-59) ثم مُسنّ (60+). وكل تغيّر في عدد السكان له سبب مسمّى: مولود أو وافد أو وفاة أو مغادرة — لا نمو من العدم.',
  },
  {
    id: 'inheritance',
    titleAr: 'الميراث وتوزيع التركات',
    benefitAr: 'حين يموت مواطن لا تتبخر ثروته ولا تُخلق من العدم: تُحسب تركته من ماله الحقيقي وأراضيه ومشاريعه وملابسه، وتُوزّع على ورثته الأحياء بفرائض علم الفرائض الدقيقة — فروض مقدّرة وحجب وعصبة وعول وردّ، بحساب كسور صحيح لا أوزان مخترعة — وما لم يصل إلى وارث يعود إلى بيت المال (قصر الشعب). والأصول التي لا تُقسَّم (بيت أو أرض أو مشروع) لا تُباع قسرًا ولا تُجمَّد: يملكها الورثة شركاء بأنصبة كسرية مسجّلة، ويُدير المشترك منها وكيلٌ من الشركاء، وبيت الأسرة يحمل حقّ سكن محميًّا للأرملة والقُصّر يمنع الإخلاء والبيع القسري.',
    helpAr: 'قبل الفرائض ترتيب ثابت: تجهيز الجنازة، ثم الديون، ثم الوصية في حدود الثلث — وهذه المراحل الثلاث تُسجَّل صفرًا اليوم، فلا رسم جنازة ولا ديون على المواطنين ولا وصايا في المملكة بعد. الكسور تتحوّل إلى فضة بأكبر باقٍ، فتُحفَظ التركة لآخر فضة. نصيب القاصر (دون 18) لا يدخل جيبه: يبقى أمانة فضّة لدى قصر الشعب حتى يبلغ الرشد فيُصرف له كاملًا. ومن مات بلا وارث حيّ تؤول تركته كلّها إلى قصر الشعب وتُسجَّل باسمه. والأنصبة تُتداول بين الشركاء بالشفعة — لهم أولًا حتى نهاية شهر العرض — وبعقد فوري بالفضة. افتح «السجل الأبدي» في قصر الشعب لترى كل تركة ومن أخذ ماذا بالضبط.',
  },
  {
    id: 'cemetery',
    titleAr: 'المقبرة وزيارة القبور',
    benefitAr: 'لكل متوفى قبر باسمه في مقبرة المملكة، مرتبط بسجله الأبدي — الاسم والتواريخ من مصدر واحد فلا يكذب القبر أبدًا. وأهل المتوفى وأحباؤه يزورون قبره بدافع روابطهم الحقيقية به وحزنهم عليه وقرب بيوتهم من المقبرة.',
    helpAr: 'ابنِ المقبرة من قائمة البناء (فئة الرفاهية) — القطعة الواحدة تسع 30 قبرًا. إن امتلأت أو لم توجد مقبرة، يبقى المتوفى بلا قبر ويصلك تنبيه من السجل المدني حتى تبني أو توسّع. افتح المقبرة أو السجل الأبدي لترى القبور والزيارات.',
  },
  {
    id: 'health',
    titleAr: 'صحة المواطن',
    benefitAr: 'صحة كل مواطن محسوبة من حياته الحقيقية: بنيته الموروثة من أهله، غذاؤه في الأيام الأخيرة، سنّه، سكنه، ومرضه إن مرض. لا رقم يُلصق عشوائيًا — افتح بطاقته ترى العوامل التي صنعت صحته سطرًا بسطر.',
    helpAr: 'الأمراض لا تظهر من العدم: الجوع الطويل يجلب سوء التغذية، ومخالطة مريض تنقل العدوى لأهل بيته وزملاء عمله، والعمل الشاق يصيب عامله، والحرّ يضرب من يعمل تحت الشمس. والمرض يبطئ إنتاج صاحبه فعلًا، والشديد منه قد يقتله إن أُهمل.',
  },
  {
    id: 'clinic',
    titleAr: 'العيادة ودواؤها',
    benefitAr: 'العيادة مبنى حقيقي بدواء حقيقي: الخزينة تستورد الدواء بمال حقيقي، وكل مريض يُعالج يستهلك وحدات من مخزون عيادته ويدفع رسمًا من ماله — فإن عجز دفع عنه أهل بيته، فإن عجزوا عولج وسُجّل الإعفاء بصدق. عيادة بلا طبيب أو بلا دواء لا تعالج أحدًا وتقول السبب.',
    helpAr: 'الطبيب (عامل واحد) يعالج حتى 12 مريضًا في الشهر، والأشد مرضًا يُقدَّم أولًا. افتح العيادة لترى مخزون دوائها ومن عالجت ومن انتظر. والمرض الشديد المهمل قد يقتل صاحبه — وسجله الأبدي يكتب اسم مرضه.',
  },
  {
    id: 'citizen_drive',
    titleAr: 'لماذا يفعل ما يفعل؟ — المزاج والدافع',
    benefitAr: 'لكل مواطن مزاج قصير المدى يولد من ذكرياته الحقيقية وحدها: فرحة زواج أو مولود ترفعه، وفقد عزيز يُحزنه، ثم يهدأ مع مرور الشهور. والمزاج يلوّن قراراته بصدق: الحزين يعزف عن الترفيه، والفرحان يقصد مكانه المفضل.',
    helpAr: 'في بطاقة المواطن سطر «لماذا؟» يخبرك بأقوى دافع عنده الآن — طعام أو عمل أو عبادة أو ترفيه أو أسرة أو راحة — محسوبًا من نفس الأرقام التي تحركه فعلًا: رضاه عن الطعام، وظيفته وطموحه، تقواه، مكانه المفضل، أسرته، صحته وسنّه، ومزاجه.',
  },
];

// ── Construction / hydration ─────────────────────────────────────────────

export function createEmptyChainTotals(): ChainTotals {
  return {
    wheatHarvested: 0,
    wheatConsumedByMill: 0,
    flourProduced: 0,
    flourConsumedByBakery: 0,
    breadProduced: 0,
    breadDeliveredToWarehouse: 0,
    wheatDeliveredToWarehouse: 0,
    flourDeliveredToWarehouse: 0,
    waterConsumed: 0,
    prayerBonusWheat: 0,
    prayerBonusFlour: 0,
    prayerBonusBread: 0,
    cottonHarvested: 0,
    cottonConsumedByWeaver: 0,
    flaxHarvested: 0,
    flaxConsumedByWeaver: 0,
    flaxDeliveredToWarehouse: 0,
    clothProduced: 0,
    clothConsumedByFactory: 0,
    clothesProduced: 0,
    cottonDeliveredToWarehouse: 0,
    clothDeliveredToWarehouse: 0,
    clothesDeliveredToWarehouse: 0,
    clothesSoldToCitizens: 0,
    mealsProduced: 0,
    mealsConsumedByCitizens: 0,
    mealsDiscarded: 0,
    drinksProduced: 0,
    drinksConsumedByCitizens: 0,
    drinksDiscarded: 0,
    cropsConsumedByCafe: 0,
    breadConsumedByRestaurant: 0,
    lambConsumedByRestaurant: 0,
    beefConsumedByRestaurant: 0,
    // Chain Step 3, chain-plan element 5 (leather → shoes): the
    // slaughter-cycle counters are the sole source for creating hide;
    // the rest ledger the tannery and the shoe workshop.
    pastureCyclesSheep: 0,
    pastureCyclesCattle: 0,
    hideConsumedByTannery: 0,
    leatherProduced: 0,
    leatherConsumedByShoemaker: 0,
    shoesProduced: 0,
    shoesSoldToCitizens: 0,
    leatherDeliveredToWarehouse: 0,
    shoesDeliveredToWarehouse: 0,
    prayerBonusLeather: 0,
    prayerBonusShoes: 0,
    ironConsumedByBlacksmith: 0,
    woodConsumedByCarpenter: 0,
    toolsProduced: 0,
    toolsDeliveredToWarehouse: 0,
    prayerBonusTools: 0,
    foodUnitsRestocked: 0,
    prayerBonusCotton: 0,
    prayerBonusFlax: 0,
    prayerBonusCloth: 0,
    prayerBonusClothes: 0,
    prayerBonusMeal: 0,
    prayerBonusDrink: 0,
  };
}

export function createEmptyChainState(): ChainState {
  return {
    stores: {},
    jobs: [],
    progress: {},
    nextJobId: 1,
    tick: 0,
    totals: createEmptyChainTotals(),
    specializationByProvince: {},
  };
}

export const CHAIN_RESOURCE_KEYS: readonly ChainResourceKey[] = [
  'wheat',
  'flour',
  'bread',
  'cotton',
  'flax',
  'cloth',
  'clothes',
  'hide',
  'leather',
  'shoes',
  'tools',
  'meal',
  'drink',
  // Chain Step 3, chain-plan element 7 (B23): the raw foods ride
  // restock legs and sit on shelves — they are chain resources.
  'fish',
  'crops',
  'fruit',
  'lamb',
  'beef',
];

function emptyStore(): BuildingStore {
  return {
    wheat: 0,
    flour: 0,
    bread: 0,
    cotton: 0,
    flax: 0,
    cloth: 0,
    clothes: 0,
    hide: 0,
    leather: 0,
    shoes: 0,
    tools: 0,
    meal: 0,
    drink: 0,
    fish: 0,
    crops: 0,
    fruit: 0,
    lamb: 0,
    beef: 0,
  };
}

/**
 * Fill any missing good with 0 — stores written by older builds (or
 * injected by harnesses) may carry only the Prompt 7 fields, and chain
 * arithmetic must never see undefined.
 */
export function normalizeStore(store: Partial<BuildingStore> | undefined): BuildingStore {
  const out = emptyStore();
  if (!store) return out;
  for (const key of CHAIN_RESOURCE_KEYS) {
    const value = store[key];
    out[key] =
      typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  }
  return out;
}

export function slotTheme(cube: Cube, slot: SlotIndex): ThemeId | null {
  return slot === 0 ? cube.themeId : cube.secondThemeId;
}

function chainSlotKeys(cubes: Cube[]): Set<string> {
  const keys = new Set<string>();
  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    for (const slot of [0, 1] as SlotIndex[]) {
      if (isChainStoreTheme(slotTheme(cube, slot))) keys.add(makeSlotKey(cube.id, slot));
    }
  }
  return keys;
}

function sanitizeAmount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(STORE_CAPACITY_PER_GOOD, Math.floor(value)));
}

// Chain Step 3 (element 2 M4/M5): a frozen purchase order is whole
// only when both seats are the treasury or a finite citizen id and
// the price is a finite non-negative number. Anything else is a
// forged or half-written order — dropped, never repaired.
function isValidTransportOrder(value: unknown): value is TransportOrder {
  if (!value || typeof value !== 'object') return false;
  const o = value as Partial<TransportOrder>;
  const seatOk = (s: unknown): boolean =>
    s === 'treasury' ||
    (typeof s === 'number' && Number.isFinite(s) && Math.floor(s) === s);
  return (
    seatOk(o.payer) &&
    seatOk(o.payee) &&
    typeof o.priceGold === 'number' &&
    Number.isFinite(o.priceGold) &&
    o.priceGold >= 0
  );
}

function sanitizeTotal(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

/**
 * Hydrate-safe: an old save (pre-Prompt-7) has no chain state at all and
 * gets a clean empty one; a corrupt/partial one is clamped field by field.
 * Stores/jobs pointing at buildings that no longer exist are dropped —
 * during live play their goods were already returned to the warehouse by
 * the demolition cleanup, so nothing is silently destroyed here.
 */
export function sanitizeChainStateOnHydrate(
  raw: unknown,
  cubes: Cube[]
): ChainState {
  const base = createEmptyChainState();
  if (!raw || typeof raw !== 'object') return base;
  const data = raw as Partial<ChainState>;
  const validKeys = chainSlotKeys(cubes);
  const cubeIds = new Set(cubes.map((c) => c.id));

  if (data.stores && typeof data.stores === 'object') {
    for (const [key, store] of Object.entries(data.stores)) {
      if (!validKeys.has(key) || !store || typeof store !== 'object') continue;
      const s = store as Partial<BuildingStore>;
      base.stores[key] = {
        wheat: sanitizeAmount(s.wheat),
        flour: sanitizeAmount(s.flour),
        bread: sanitizeAmount(s.bread),
        cotton: sanitizeAmount(s.cotton),
        flax: sanitizeAmount(s.flax),
        cloth: sanitizeAmount(s.cloth),
        clothes: sanitizeAmount(s.clothes),
        hide: sanitizeAmount(s.hide),
        leather: sanitizeAmount(s.leather),
        shoes: sanitizeAmount(s.shoes),
        tools: sanitizeAmount(s.tools),
        meal: sanitizeAmount(s.meal),
        drink: sanitizeAmount(s.drink),
        fish: sanitizeAmount(s.fish),
        crops: sanitizeAmount(s.crops),
        fruit: sanitizeAmount(s.fruit),
        lamb: sanitizeAmount(s.lamb),
        beef: sanitizeAmount(s.beef),
      };
    }
  }

  if (Array.isArray(data.jobs)) {
    for (const rawJob of data.jobs) {
      if (!rawJob || typeof rawJob !== 'object') continue;
      const j = rawJob as Partial<TransportJob>;
      const resourceOk =
        typeof j.resource === 'string' &&
        (CHAIN_RESOURCE_KEYS as readonly string[]).includes(j.resource);
      if (!resourceOk) continue;
      if (!cubeIds.has(j.fromCubeId as number) || !cubeIds.has(j.toCubeId as number)) continue;
      const amount = sanitizeAmount(j.amount);
      if (amount <= 0) continue;
      const depart = sanitizeTotal(j.departTick);
      const arrive = sanitizeTotal(j.arriveTick);
      base.jobs.push({
        id: sanitizeTotal(j.id),
        resource: j.resource as ChainResourceKey,
        amount,
        fromKey: typeof j.fromKey === 'string' ? j.fromKey : 'warehouse',
        toKey: typeof j.toKey === 'string' ? j.toKey : 'warehouse',
        fromCubeId: j.fromCubeId as number,
        toCubeId: j.toCubeId as number,
        departTick: depart,
        arriveTick: Math.max(depart, arrive),
        carrierCitizenId:
          typeof j.carrierCitizenId === 'number' && Number.isFinite(j.carrierCitizenId)
            ? Math.floor(j.carrierCitizenId)
            : null,
        pathCells: Math.max(1, sanitizeTotal(j.pathCells)),
        // Chain Step 3 (element 2 M4/M5): a frozen purchase order
        // survives a load only when it is whole — both seats known,
        // a finite non-negative price. A forged or half-written order
        // is dropped, never repaired: the leg then runs free (the
        // legacy behaviour) instead of paying a stranger.
        ...(isValidTransportOrder(j.order) ? { order: j.order } : {}),
      });
    }
  }

  if (data.progress && typeof data.progress === 'object') {
    for (const [key, value] of Object.entries(data.progress)) {
      if (!validKeys.has(key)) continue;
      base.progress[key] = Math.max(0, sanitizeTotal(value));
    }
  }

  const maxJobId = base.jobs.reduce((m, j) => Math.max(m, j.id), 0);
  base.nextJobId = Math.max(sanitizeTotal(data.nextJobId), maxJobId + 1, 1);
  base.tick = sanitizeTotal(data.tick);

  if (data.totals && typeof data.totals === 'object') {
    const t = data.totals as Partial<ChainTotals>;
    base.totals = {
      wheatHarvested: sanitizeTotal(t.wheatHarvested),
      wheatConsumedByMill: sanitizeTotal(t.wheatConsumedByMill),
      flourProduced: sanitizeTotal(t.flourProduced),
      flourConsumedByBakery: sanitizeTotal(t.flourConsumedByBakery),
      breadProduced: sanitizeTotal(t.breadProduced),
      breadDeliveredToWarehouse: sanitizeTotal(t.breadDeliveredToWarehouse),
      wheatDeliveredToWarehouse: sanitizeTotal(t.wheatDeliveredToWarehouse),
      flourDeliveredToWarehouse: sanitizeTotal(t.flourDeliveredToWarehouse),
      waterConsumed: sanitizeTotal(t.waterConsumed),
      prayerBonusWheat: sanitizeTotal(t.prayerBonusWheat),
      prayerBonusFlour: sanitizeTotal(t.prayerBonusFlour),
      prayerBonusBread: sanitizeTotal(t.prayerBonusBread),
      cottonHarvested: sanitizeTotal(t.cottonHarvested),
      cottonConsumedByWeaver: sanitizeTotal(t.cottonConsumedByWeaver),
      flaxHarvested: sanitizeTotal(t.flaxHarvested),
      flaxConsumedByWeaver: sanitizeTotal(t.flaxConsumedByWeaver),
      flaxDeliveredToWarehouse: sanitizeTotal(t.flaxDeliveredToWarehouse),
      clothProduced: sanitizeTotal(t.clothProduced),
      clothConsumedByFactory: sanitizeTotal(t.clothConsumedByFactory),
      clothesProduced: sanitizeTotal(t.clothesProduced),
      cottonDeliveredToWarehouse: sanitizeTotal(t.cottonDeliveredToWarehouse),
      clothDeliveredToWarehouse: sanitizeTotal(t.clothDeliveredToWarehouse),
      clothesDeliveredToWarehouse: sanitizeTotal(t.clothesDeliveredToWarehouse),
      clothesSoldToCitizens: sanitizeTotal(t.clothesSoldToCitizens),
      mealsProduced: sanitizeTotal(t.mealsProduced),
      mealsConsumedByCitizens: sanitizeTotal(t.mealsConsumedByCitizens),
      mealsDiscarded: sanitizeTotal(t.mealsDiscarded),
      drinksProduced: sanitizeTotal(t.drinksProduced),
      drinksConsumedByCitizens: sanitizeTotal(t.drinksConsumedByCitizens),
      drinksDiscarded: sanitizeTotal(t.drinksDiscarded),
      cropsConsumedByCafe: sanitizeTotal(t.cropsConsumedByCafe),
      breadConsumedByRestaurant: sanitizeTotal(t.breadConsumedByRestaurant),
      lambConsumedByRestaurant:
        sanitizeTotal(t.lambConsumedByRestaurant) +
        // Legacy pre-split total: every old pasture was a sheep pasture.
        sanitizeTotal(
          (t as { meatConsumedByRestaurant?: unknown }).meatConsumedByRestaurant
        ),
      beefConsumedByRestaurant: sanitizeTotal(t.beefConsumedByRestaurant),
      // Chain Step 3, chain-plan element 5 (leather → shoes): the
      // slaughter-cycle counters and the leather ledger. A forged save
      // may carry any counter value — the hide STOCK itself is cut to
      // the documented output separately (capHideToDocumentedCycles,
      // applied at hydrate after the warehouse is cleaned).
      pastureCyclesSheep: sanitizeTotal(t.pastureCyclesSheep),
      pastureCyclesCattle: sanitizeTotal(t.pastureCyclesCattle),
      hideConsumedByTannery: sanitizeTotal(t.hideConsumedByTannery),
      leatherProduced: sanitizeTotal(t.leatherProduced),
      leatherConsumedByShoemaker: sanitizeTotal(t.leatherConsumedByShoemaker),
      shoesProduced: sanitizeTotal(t.shoesProduced),
      shoesSoldToCitizens: sanitizeTotal(t.shoesSoldToCitizens),
      leatherDeliveredToWarehouse: sanitizeTotal(t.leatherDeliveredToWarehouse),
      shoesDeliveredToWarehouse: sanitizeTotal(t.shoesDeliveredToWarehouse),
      prayerBonusLeather: sanitizeTotal(t.prayerBonusLeather),
      prayerBonusShoes: sanitizeTotal(t.prayerBonusShoes),
      ironConsumedByBlacksmith: sanitizeTotal(t.ironConsumedByBlacksmith),
      woodConsumedByCarpenter: sanitizeTotal(t.woodConsumedByCarpenter),
      toolsProduced: sanitizeTotal(t.toolsProduced),
      toolsDeliveredToWarehouse: sanitizeTotal(t.toolsDeliveredToWarehouse),
      prayerBonusTools: sanitizeTotal(t.prayerBonusTools),
      foodUnitsRestocked: sanitizeTotal(t.foodUnitsRestocked),
      prayerBonusCotton: sanitizeTotal(t.prayerBonusCotton),
      prayerBonusFlax: sanitizeTotal(t.prayerBonusFlax),
      prayerBonusCloth: sanitizeTotal(t.prayerBonusCloth),
      prayerBonusClothes: sanitizeTotal(t.prayerBonusClothes),
      prayerBonusMeal: sanitizeTotal(t.prayerBonusMeal),
      prayerBonusDrink: sanitizeTotal(t.prayerBonusDrink),
    };
  }

  if (data.specializationByProvince && typeof data.specializationByProvince === 'object') {
    for (const [key, value] of Object.entries(data.specializationByProvince)) {
      const id = Number(key);
      if (Number.isInteger(id) && typeof value === 'string' && value.length <= 40) {
        base.specializationByProvince[id] = value;
      }
    }
  }

  return base;
}

/**
 * Chain Step 3, chain-plan element 5 (leather → shoes) — the hide bound.
 * The slaughter-cycle counters are the SOLE source for creating hide:
 * a save carrying more hide stock than its documented cycles produced
 * (minus what the tannery consumed) was edited by hand. Cut the excess
 * from the WAREHOUSE first (the most liquid stock), then from the
 * in-flight legs, then from the building stores (in slot order) — an
 * honest kingdom never loses a hide it earned, because its total never
 * exceeds its documented output. Returns the cut amount (0 when the
 * save is honest). Pure: the caller passes the hydrated warehouse,
 * stores and jobs and adopts the result.
 */
export function capHideToDocumentedCycles(
  warehouse: Warehouse,
  totals: ChainTotals,
  stores: Record<string, BuildingStore>,
  jobs: TransportJob[]
): {
  warehouse: Warehouse;
  stores: Record<string, BuildingStore>;
  jobs: TransportJob[];
  cut: number;
} {
  const produced = totals.pastureCyclesSheep * 1 + totals.pastureCyclesCattle * 2;
  const allowed = Math.max(0, produced - totals.hideConsumedByTannery);
  let held =
    (warehouse.hide ?? 0) +
    jobs.reduce((a, j) => a + (j.resource === 'hide' ? j.amount : 0), 0) +
    Object.values(stores).reduce((a, s) => a + (s.hide ?? 0), 0);
  let excess = Math.max(0, held - allowed);
  if (excess === 0) return { warehouse, stores, jobs, cut: 0 };
  const cut = excess;
  // 1) The warehouse first.
  const warehouseHide = warehouse.hide ?? 0;
  const warehouseCut = Math.min(excess, warehouseHide);
  excess -= warehouseCut;
  const nextWarehouse = { ...warehouse, hide: warehouseHide - warehouseCut };
  // 2) Then the in-flight legs (the most transient stock).
  let nextJobs = jobs;
  if (excess > 0) {
    nextJobs = jobs.map((j) => {
      if (excess <= 0 || j.resource !== 'hide' || j.amount <= 0) return j;
      const c = Math.min(excess, j.amount);
      excess -= c;
      return { ...j, amount: j.amount - c };
    });
  }
  // 3) Then the building stores, in slot order.
  let nextStores = stores;
  if (excess > 0) {
    nextStores = { ...stores };
    for (const key of Object.keys(nextStores).sort()) {
      if (excess <= 0) break;
      const s = nextStores[key];
      const h = s.hide ?? 0;
      if (h <= 0) continue;
      const c = Math.min(excess, h);
      excess -= c;
      nextStores[key] = { ...s, hide: h - c };
    }
  }
  return { warehouse: nextWarehouse, stores: nextStores, jobs: nextJobs, cut };
}

// ── Street transit paths (truth layer) ───────────────────────────────────
// Mirrors isCellBlockedForTransit in src/world3d/streetPathing.ts exactly:
// a cell is blocked for transit if it is not player-owned, is sea, or holds
// a full-footprint building that is not a walkable field. The chains
// harness cross-checks this mirror against the real function.

const WALKABLE_FIELD_THEMES_MIRROR: ReadonlySet<ThemeId> = new Set<ThemeId>([
  'farm',
  'wheat_farm',
  'cotton_farm',
  // Chain Step 3, chain-plan element 4 (flax): the flax field is a
  // walkable field like the cotton field — mirrored from
  // WALKABLE_FIELD_THEMES (world3d/anchors.ts); the chains harness
  // cross-checks the two lists.
  'flax_farm',
  'orchard',
  'pasture',
  'forest',
]);

export function isCellBlockedForChainTransit(cube: Cube | undefined): boolean {
  if (!cube || cube.owner !== 'player') return true;
  if (cube.themeId === 'sea' || cube.secondThemeId === 'sea') return true;
  if (cube.themeId !== null) {
    const def = THEMES[cube.themeId];
    if (def.footprint === 'full' && !WALKABLE_FIELD_THEMES_MIRROR.has(cube.themeId)) {
      return true;
    }
  }
  return false;
}

/**
 * Shortest street path length (in cells) between two buildings, walking
 * only on transit-legal cells and stepping onto each building's doorstep
 * (a walkable orthogonal neighbour, or the building's own cell when it is
 * a walkable field). Returns null when no legal route exists — goods then
 * honestly wait instead of teleporting.
 */
export interface ChainPathCell {
  row: number;
  col: number;
}

/**
 * The actual street route between two buildings: doorstep → transit-legal
 * cells → doorstep, ending with the destination building's own cell. Every
 * intermediate cell is transit-legal (never water, never through a
 * building). Used both for travel time and for the in-world carrier visual.
 */
export function findChainPathCellList(
  cubes: Cube[],
  fromCube: Cube,
  toCube: Cube
): ChainPathCell[] | null {
  if (fromCube.id === toCube.id) return [{ row: fromCube.row, col: fromCube.col }];
  const byId = new Map(cubes.map((c) => [c.id, c]));
  const key = (row: number, col: number) => row * GRID_SIZE + col;

  const doorsteps = (cube: Cube): ChainPathCell[] => {
    if (!isCellBlockedForChainTransit(cube)) return [{ row: cube.row, col: cube.col }];
    const cells: ChainPathCell[] = [];
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      const nr = cube.row + dr;
      const nc = cube.col + dc;
      if (nr < 0 || nc < 0 || nr >= GRID_SIZE || nc >= GRID_SIZE) continue;
      const n = byId.get(key(nr, nc));
      if (n && !isCellBlockedForChainTransit(n)) cells.push({ row: nr, col: nc });
    }
    return cells;
  };

  const starts = doorsteps(fromCube);
  const goalCells = doorsteps(toCube);
  if (starts.length === 0 || goalCells.length === 0) return null;
  const goals = new Set(goalCells.map((c) => key(c.row, c.col)));

  const cameFrom = new Map<number, number>();
  const dist = new Map<number, number>();
  const queue: ChainPathCell[] = [];
  for (const s of starts) {
    const k = key(s.row, s.col);
    if (!dist.has(k)) {
      dist.set(k, 0);
      queue.push(s);
    }
  }
  let head = 0;
  let foundKey: number | null = null;
  while (head < queue.length) {
    const cur = queue[head++];
    const curKey = key(cur.row, cur.col);
    const d = dist.get(curKey) ?? 0;
    if (goals.has(curKey)) {
      foundKey = curKey;
      break;
    }
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      const nr = cur.row + dr;
      const nc = cur.col + dc;
      if (nr < 0 || nc < 0 || nr >= GRID_SIZE || nc >= GRID_SIZE) continue;
      const nk = key(nr, nc);
      if (dist.has(nk)) continue;
      const cell = byId.get(nk);
      if (!cell || isCellBlockedForChainTransit(cell)) continue;
      dist.set(nk, d + 1);
      cameFrom.set(nk, curKey);
      queue.push({ row: nr, col: nc });
    }
  }
  if (foundKey === null) return null;

  const cells: ChainPathCell[] = [];
  let k: number | undefined = foundKey;
  while (k !== undefined) {
    cells.push({ row: Math.floor(k / GRID_SIZE), col: k % GRID_SIZE });
    k = cameFrom.get(k);
  }
  cells.reverse();
  cells.push({ row: toCube.row, col: toCube.col });
  return cells;
}

export function findChainPathCells(
  cubes: Cube[],
  fromCube: Cube,
  toCube: Cube
): number | null {
  const list = findChainPathCellList(cubes, fromCube, toCube);
  return list ? list.length : null;
}

export function travelTicksForPath(pathCells: number): number {
  return Math.max(
    1,
    Math.ceil((pathCells * TRAVEL_GAME_SECONDS_PER_CELL) / GAME_SECONDS_PER_TICK_FOR_TRAVEL)
  );
}

// ── Read helpers (UI + harness) ──────────────────────────────────────────

export function getBuildingStore(
  chains: ChainState,
  cubeId: number,
  slot: SlotIndex
): BuildingStore {
  return normalizeStore(chains.stores[makeSlotKey(cubeId, slot)]);
}

export function getProvinceSpecializationTag(
  chains: ChainState,
  provinceId: number
): string | null {
  return chains.specializationByProvince[provinceId] ?? null;
}

export type ChainBuildingStateKind =
  | 'working'
  | 'no_input'
  | 'no_workers'
  | 'storage_full'
  | 'no_route'
  | 'degraded';

export interface ChainBuildingStatus {
  themeId: ThemeId;
  state: ChainBuildingStateKind;
  /** The blocker sentence — why this building stands idle, or null. */
  blockerAr: string | null;
  store: BuildingStore;
  progressPct: number;
  inbound: BuildingStore;
  outbound: BuildingStore;
}

const BLOCKER_SENTENCES: Record<string, string> = {
  degraded:
    'المبنى متدهور: صيانته الشهرية غير مدفوعة من خزينة المملكة — حين تُدفع الصيانة يعود للعمل من جديد.',
  mill_no_input:
    'الطاحونة واقفة: لا يوجد قمح في مخزنها — ازرع القمح أو ابنِ مزرعة قمح وانتظر الحمّالين.',
  mill_no_workers:
    'الطاحونة واقفة: لا يوجد طحّان يعمل فيها — زِد عدد السكان أو حرّر عاملاً من عمل آخر.',
  mill_storage_full:
    'الطاحونة واقفة: مخزن دقيقها ممتلئ — ابنِ مخبزاً يستهلك الدقيق.',
  bakery_no_input:
    'المخبز واقف: لا يوجد دقيق في مخزنه — ابنِ طاحونة وانتظر وصول الدقيق.',
  bakery_no_water:
    'المخبز واقف: لا توجد مياه كافية في مخزن المملكة — ابنِ بئراً.',
  bakery_no_workers:
    'المخبز واقف: لا يوجد خبّاز يعمل فيه — زِد عدد السكان أو حرّر عاملاً من عمل آخر.',
  bakery_storage_full:
    'المخبز واقف: مخزن خبزه ممتلئ حتى يفرغه الحمّالون إلى مخزن المملكة.',
  farm_no_water:
    'مزرعة القمح واقفة: لا توجد مياه كافية في مخزن المملكة — ابنِ بئراً.',
  farm_storage_full:
    'مزرعة القمح واقفة: مخزن قمحها ممتلئ — ابنِ طاحونة أو انتظر الحمّالين.',
  farm_no_workers:
    'مزرعة القمح واقفة: لا يوجد عمال يعملون فيها.',
  cotton_no_water:
    'مزرعة القطن واقفة: لا توجد مياه كافية في مخزن المملكة — ابنِ بئراً.',
  cotton_storage_full:
    'مزرعة القطن واقفة: مخزن قطنها ممتلئ — ابنِ ورشة نسيج أو انتظر الحمّالين.',
  cotton_no_workers:
    'مزرعة القطن واقفة: لا يوجد عمال يعملون فيها.',
  // Chain Step 3, chain-plan element 4 (flax): the blue-flowered field
  // stalls for the same honest reasons as the cotton field — no water,
  // a full store, or no hands.
  flax_no_water:
    'مزرعة الكتان واقفة: لا توجد مياه كافية في مخزن المملكة — ابنِ بئراً.',
  flax_storage_full:
    'مزرعة الكتان واقفة: مخزن كتانها ممتلئ — ابنِ ورشة نسيج أو انتظر الحمّالين.',
  flax_no_workers:
    'مزرعة الكتان واقفة: لا يوجد عمال يعملون فيها.',
  weaver_no_input:
    'ورشة النسيج واقفة: لا يوجد قطن ولا كتان في مخزنها — ازرع القطن أو الكتان وانتظر الحمّالين.',
  weaver_storage_full:
    'ورشة النسيج واقفة: مخزن قماشها ممتلئ — ابنِ مصنع ملابس يستهلك القماش.',
  weaver_no_workers:
    'ورشة النسيج واقفة: لا يوجد نسّاج يعمل فيها — زِد عدد السكان أو حرّر عاملاً من عمل آخر.',
  factory_no_input:
    'مصنع الملابس واقف: لا يوجد قماش في مخزنه — ابنِ ورشة نسيج وانتظر وصول القماش.',
  factory_storage_full:
    'مصنع الملابس واقف: مخزن ملابسه ممتلئ — ابنِ محل ملابس يبيعها للمواطنين.',
  factory_no_workers:
    'مصنع الملابس واقف: لا يوجد خيّاط يعمل فيه — زِد عدد السكان أو حرّر عاملاً من عمل آخر.',
  // Chain Step 3, chain-plan element 5 (leather → shoes): the tannery
  // and the shoe workshop name their real missing good.
  tannery_no_hide:
    'الدباغة واقفة: لا يوجد جلد خام كافٍ في مخزن المملكة — اذبح من المراعي (أغنام +1، أبقار +2 جلد في كل دورة).',
  tannery_no_water:
    'الدباغة واقفة: لا توجد مياه كافية في مخزن المملكة — ابنِ بئراً.',
  tannery_storage_full:
    'الدباغة واقفة: مخزن جلدها المدبوغ ممتلئ — ابنِ ورشة أحذية تستهلك الجلد.',
  tannery_no_workers:
    'الدباغة واقفة: لا يوجد دبّاغ يعمل فيها — زِد عدد السكان أو حرّر عاملاً من عمل آخر.',
  shoemaker_no_leather:
    'ورشة الأحذية واقفة: لا يوجد جلد مدبوغ في مخزنها — ابنِ دباغة وانتظر وصول الجلد.',
  shoemaker_storage_full:
    'ورشة الأحذية واقفة: مخزن أحذيتها ممتلئ — ابنِ محل ملابس يبيعها للمواطنين.',
  shoemaker_no_workers:
    'ورشة الأحذية واقفة: لا يوجد صانع أحذية يعمل فيها — زِد عدد السكان أو حرّر عاملاً من عمل آخر.',
  // Chain Step 3, chain-plan element 6 (iron/tools): each specialist
  // names its own missing good — the smith starves for iron, never for
  // wood; the carpenter for wood, never for iron.
  smith_no_iron:
    'ورشة الحدّاد واقفة: لا يوجد حديد كافٍ في مخزن المملكة — ابنِ منجم حديد أو اشترِ الحديد من البورصة.',
  smith_storage_full:
    'ورشة الحدّاد واقفة: مخزن أدواتها ممتلئ حتى يفرغه الحمّالون إلى مخزن المملكة.',
  smith_no_workers:
    'ورشة الحدّاد واقفة: لا يوجد حدّادان يعملان فيها — زِد عدد السكان أو حرّر عاملَين من عمل آخر.',
  carpenter_no_wood:
    'المنجرة واقفة: لا يوجد خشب كافٍ في مخزن المملكة — ابنِ غابة أو اشترِ الخشب من البورصة.',
  carpenter_storage_full:
    'المنجرة واقفة: مخزن أدواتها ممتلئ حتى يفرغه الحمّالون إلى مخزن المملكة.',
  carpenter_no_workers:
    'المنجرة واقفة: لا يوجد نجّار يعمل فيها — زِد عدد السكان أو حرّر عاملاً من عمل آخر.',
  cafe_no_crops:
    'المقهى واقف: مخزن مطبخه بلا خضروات — تصل الخضروات من مخزن المملكة بطلب شراء مدفوع، فانظر مخزن المملكة وسلسلة المزارع.',
  cafe_no_water:
    'المقهى واقف: لا توجد مياه كافية في مخزن المملكة — ابنِ بئراً.',
  cafe_storage_full:
    'المقهى واقف: مخزن مشروباته ممتلئ حتى يشربها المواطنون.',
  cafe_no_workers:
    'المقهى واقف: لا يوجد عامل يعمل فيه — زِد عدد السكان أو حرّر عاملاً من عمل آخر.',
  restaurant_no_inputs:
    'المطعم واقف: مطبخه بلا خبز أو بلا لحم — يصل الخبز واللحم من مخزن المملكة بطلبات شراء مدفوعة، فأكمِل سلسلة الخبز والمراعي.',
  restaurant_no_water:
    'المطعم واقف: لا توجد مياه كافية في مخزن المملكة — ابنِ بئراً.',
  restaurant_storage_full:
    'المطعم واقف: مخزن وجباته ممتلئ حتى يأكلها المواطنون.',
  restaurant_no_workers:
    'المطعم واقف: لا يوجد طبّاخ يعمل فيه — زِد عدد السكان أو حرّر عاملاً من عمل آخر.',
  no_route:
    'النقل واقف: لا يوجد طريق سالك بين المباني — وصّل أراضي المملكة ببعضها.',
};

const NO_WORKERS_SENTENCE: Partial<Record<ThemeId, string>> = {
  cotton_farm: BLOCKER_SENTENCES.cotton_no_workers,
  flax_farm: BLOCKER_SENTENCES.flax_no_workers,
  weaver: BLOCKER_SENTENCES.weaver_no_workers,
  clothing_factory: BLOCKER_SENTENCES.factory_no_workers,
  tannery: BLOCKER_SENTENCES.tannery_no_workers,
  shoe_workshop: BLOCKER_SENTENCES.shoemaker_no_workers,
  blacksmith: BLOCKER_SENTENCES.smith_no_workers,
  carpenter: BLOCKER_SENTENCES.carpenter_no_workers,
  cafe: BLOCKER_SENTENCES.cafe_no_workers,
  restaurant: BLOCKER_SENTENCES.restaurant_no_workers,
};

export function getChainBuildingStatus(
  cubes: Cube[],
  chains: ChainState,
  warehouse: Warehouse,
  cubeId: number,
  slot: SlotIndex,
  staffedSlots: Set<string>
): ChainBuildingStatus | null {
  const cube = cubes.find((c) => c.id === cubeId);
  if (!cube) return null;
  const themeId = slotTheme(cube, slot);
  if (!isChainTheme(themeId)) return null;
  const recipe = CHAIN_RECIPES[themeId];
  if (!recipe) return null;
  const key = makeSlotKey(cubeId, slot);
  const store = getBuildingStore(chains, cubeId, slot);
  const cycle = THEMES[themeId].cycleSeconds ?? 1;
  const progressPct = Math.max(
    0,
    Math.min(100, Math.round(((chains.progress[key] ?? 0) / cycle) * 100))
  );

  const inbound = emptyStore();
  const outbound = emptyStore();
  for (const job of chains.jobs) {
    if (job.toKey === key) inbound[job.resource] += job.amount;
    if (job.fromKey === key) outbound[job.resource] += job.amount;
  }

  let state: ChainBuildingStateKind = 'working';
  let blockerAr: string | null = null;

  if (cube.degraded) {
    // V5 Prompt 9 (A2): unpaid upkeep — the building is honestly down.
    state = 'degraded';
    blockerAr = BLOCKER_SENTENCES.degraded;
  } else if (!staffedSlots.has(key)) {
    state = 'no_workers';
    blockerAr =
      themeId === 'mill'
        ? BLOCKER_SENTENCES.mill_no_workers
        : themeId === 'bakery'
          ? BLOCKER_SENTENCES.bakery_no_workers
          : (NO_WORKERS_SENTENCE[themeId] ?? BLOCKER_SENTENCES.farm_no_workers);
  } else if (themeId === 'mill') {
    if (store.flour + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
      state = 'storage_full';
      blockerAr = BLOCKER_SENTENCES.mill_storage_full;
    } else if (store.wheat < recipe.inputAmount) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.mill_no_input;
    }
  } else if (themeId === 'bakery') {
    if (store.bread + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
      state = 'storage_full';
      blockerAr = BLOCKER_SENTENCES.bakery_storage_full;
    } else if (store.flour < recipe.inputAmount) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.bakery_no_input;
    } else if ((warehouse.water ?? 0) < recipe.usesWarehouseWater) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.bakery_no_water;
    }
  } else if (themeId === 'wheat_farm') {
    if (store.wheat + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
      state = 'storage_full';
      blockerAr = BLOCKER_SENTENCES.farm_storage_full;
    } else if ((warehouse.water ?? 0) < recipe.usesWarehouseWater) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.farm_no_water;
    }
  } else if (themeId === 'cotton_farm') {
    if (store.cotton + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
      state = 'storage_full';
      blockerAr = BLOCKER_SENTENCES.cotton_storage_full;
    } else if ((warehouse.water ?? 0) < recipe.usesWarehouseWater) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.cotton_no_water;
    }
  } else if (themeId === 'flax_farm') {
    // Chain-plan element 4: the same honest stalls as the cotton farm.
    if (store.flax + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
      state = 'storage_full';
      blockerAr = BLOCKER_SENTENCES.flax_storage_full;
    } else if ((warehouse.water ?? 0) < recipe.usesWarehouseWater) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.flax_no_water;
    }
  } else if (themeId === 'weaver') {
    if (store.cloth + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
      state = 'storage_full';
      blockerAr = BLOCKER_SENTENCES.weaver_storage_full;
    } else if (
      // Chain-plan element 4: the weaver is starved of fiber only when
      // BOTH fibers are short — one stocked fiber keeps it working.
      store.cotton < recipe.inputAmount &&
      store.flax < (recipe.altInputAmount ?? recipe.inputAmount)
    ) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.weaver_no_input;
    }
  } else if (themeId === 'clothing_factory') {
    if (store.clothes + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
      state = 'storage_full';
      blockerAr = BLOCKER_SENTENCES.factory_storage_full;
    } else if (store.cloth < recipe.inputAmount) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.factory_no_input;
    }
  } else if (themeId === 'tannery') {
    // Chain-plan element 5: the tannery draws its hide from the
    // WAREHOUSE (the pasture's byproduct stock), like the cafe draws
    // crops — its store holds only its leather output.
    if (store.leather + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
      state = 'storage_full';
      blockerAr = BLOCKER_SENTENCES.tannery_storage_full;
    } else if ((warehouse.hide ?? 0) < 2) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.tannery_no_hide;
    } else if ((warehouse.water ?? 0) < recipe.usesWarehouseWater) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.tannery_no_water;
    }
  } else if (themeId === 'shoe_workshop') {
    if (store.shoes + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
      state = 'storage_full';
      blockerAr = BLOCKER_SENTENCES.shoemaker_storage_full;
    } else if (store.leather < recipe.inputAmount) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.shoemaker_no_leather;
    }
  } else if (themeId === 'blacksmith') {
    // Chain-plan element 6: the smith draws iron from the WAREHOUSE
    // (the mine delivers there), like the tannery draws hide.
    if (store.tools + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
      state = 'storage_full';
      blockerAr = BLOCKER_SENTENCES.smith_storage_full;
    } else if ((warehouse.iron ?? 0) < 1) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.smith_no_iron;
    }
  } else if (themeId === 'carpenter') {
    if (store.tools + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
      state = 'storage_full';
      blockerAr = BLOCKER_SENTENCES.carpenter_storage_full;
    } else if ((warehouse.wood ?? 0) < 2) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.carpenter_no_wood;
    }
  } else if (themeId === 'cafe') {
    if (store.drink + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
      state = 'storage_full';
      blockerAr = BLOCKER_SENTENCES.cafe_storage_full;
    } else if (store.crops < 1) {
      // Element 7 (B23): the kitchen store is the truth now — the
      // warehouse only restocks it (for pay), it no longer feeds it.
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.cafe_no_crops;
    } else if ((warehouse.water ?? 0) < recipe.usesWarehouseWater) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.cafe_no_water;
    }
  } else if (themeId === 'restaurant') {
    if (store.meal + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
      state = 'storage_full';
      blockerAr = BLOCKER_SENTENCES.restaurant_storage_full;
    } else if (store.bread < 1 || store.lamb + store.beef < 1) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.restaurant_no_inputs;
    } else if ((warehouse.water ?? 0) < recipe.usesWarehouseWater) {
      state = 'no_input';
      blockerAr = BLOCKER_SENTENCES.restaurant_no_water;
    }
  }

  return { themeId, state, blockerAr, store, progressPct, inbound, outbound };
}

export interface ClothingShopStatus {
  store: BuildingStore;
  inbound: BuildingStore;
  /** Kingdom-wide outfits sold to citizens so far (chain totals). */
  soldToCitizens: number;
  /** Chain Step 3, chain-plan element 5 (leather → shoes): the second
   * shelf — kingdom-wide shoes sold to citizens so far. */
  shoesSoldToCitizens: number;
  hasStock: boolean;
  hasShoesStock: boolean;
}

/** E7: the clothing shop's own truthful panel data (retail endpoint). */
export function getClothingShopStatus(
  chains: ChainState,
  cubeId: number,
  slot: SlotIndex
): ClothingShopStatus | null {
  const key = makeSlotKey(cubeId, slot);
  const store = getBuildingStore(chains, cubeId, slot);
  const inbound = emptyStore();
  let exists = false;
  for (const job of chains.jobs) {
    if (job.toKey === key) {
      inbound[job.resource] += job.amount;
      exists = true;
    }
  }
  if (!exists && !chains.stores[key] && store.clothes <= 0) {
    // Still a valid (empty) shop panel: the caller only asks for real shops.
  }
  return {
    store,
    inbound,
    soldToCitizens: chains.totals.clothesSoldToCitizens,
    shoesSoldToCitizens: chains.totals.shoesSoldToCitizens,
    hasStock: store.clothes > 0,
    hasShoesStock: store.shoes > 0,
  };
}

// ── The chain tick ───────────────────────────────────────────────────────

export interface ChainTickInput {
  cubes: Cube[];
  warehouse: Warehouse;
  chains: ChainState;
  population: number;
  citizens?: Citizen[];
  /** Prompt 2 prayer-bonus plumbing (same pool as the production tick). */
  prayerBonusPool?: Record<number, number>;
  nowTotalGameMinutes?: number;
  /** V5 Prompt 12: current month for illness pace (defaults to the
   * month derived from nowTotalGameMinutes). */
  totalMonths?: number;
  /** Chain Step 3, element 0: live bourse prices, used ONLY to choose
   * which red meat the restaurant cooks (the cheaper kind that day).
   * Optional — absent prices fall back to the anchors (lamb 9 < beef
   * 12), so legacy callers keep a deterministic choice. */
  prices?: PriceMap;
  /** Chain Step 3, element 2 (M4/M5): the gold slice purchase-order
   * settlements move through (treasury + citizens + ledger + day).
   * Optional — a caller without gold (a bare test harness) settles
   * nothing and deliveries run free, the legacy behaviour; the live
   * game (TICK reducer + offline loop) ALWAYS threads it, so in play
   * no cross-owner leg is ever free. */
  gold?: GoldStateSlice;
}

/**
 * Chain element 0: which red meat a restaurant cycle cooks — the
 * cheaper of lamb/beef among the kinds actually in stock (a meal never
 * mixes kinds in one cycle). Returns null when neither is stocked.
 */
export function pickRestaurantMeatKind(
  stock: { lamb?: number; beef?: number },
  prices?: PriceMap
): 'lamb' | 'beef' | null {
  const lamb = stock.lamb ?? 0;
  const beef = stock.beef ?? 0;
  if (lamb <= 0 && beef <= 0) return null;
  if (lamb <= 0) return 'beef';
  if (beef <= 0) return 'lamb';
  const lambPrice = prices?.lamb ?? BASE_BUY_PRICES.lamb;
  const beefPrice = prices?.beef ?? BASE_BUY_PRICES.beef;
  return beefPrice < lambPrice ? 'beef' : 'lamb';
}

/**
 * Chain-plan element 4 (flax): which fiber a weaver cycle weaves — the
 * cheaper of cotton/flax among the kinds actually in the weaver's
 * store with at least their own required amount (a cycle never mixes
 * kinds). The weaver does not idle while one fiber sits in its store:
 * if only one kind is stocked, it weaves that one even when it is the
 * dearer. Ties and missing prices fall back to cotton (the legacy
 * fiber). Returns null when neither fiber reaches its need.
 */
export function pickWeaverFiberKind(
  store: BuildingStore,
  needCotton: number,
  needFlax: number,
  prices?: PriceMap
): 'cotton' | 'flax' | null {
  const cotton = store.cotton ?? 0;
  const flax = store.flax ?? 0;
  if (cotton < needCotton && flax < needFlax) return null;
  if (cotton < needCotton) return 'flax';
  if (flax < needFlax) return 'cotton';
  const cottonPrice = prices?.cotton ?? BASE_BUY_PRICES.cotton;
  const flaxPrice = prices?.flax ?? BASE_BUY_PRICES.flax;
  return flaxPrice < cottonPrice ? 'flax' : 'cotton';
}

export interface ChainTickResult {
  cubes: Cube[];
  warehouse: Warehouse;
  chains: ChainState;
  prayerBonusPool: Record<number, number>;
  /** The gold slice after purchase-order settlements (present exactly
   * when the input carried one; the caller adopts it wholesale). */
  gold?: GoldStateSlice;
}

export function advanceChainTick(input: ChainTickInput): ChainTickResult {
  const { cubes, population, citizens } = input;
  const warehouse: Warehouse = { ...input.warehouse };
  const tick = input.chains.tick + 1;

  const stores: Record<string, BuildingStore> = {};
  for (const [k, v] of Object.entries(input.chains.stores)) stores[k] = normalizeStore(v);
  const progress: Record<string, number> = { ...input.chains.progress };
  const totals: ChainTotals = { ...input.chains.totals };
  let jobs: TransportJob[] = input.chains.jobs.map((j) => ({ ...j }));
  let nextJobId = input.chains.nextJobId;
  let prayerBonusPool: Record<number, number> = input.prayerBonusPool
    ? { ...input.prayerBonusPool }
    : {};

  // Prompt 2 parity: a completed chain cycle earns the same +28% prayer
  // efficiency bonus as any other production, computed by the shared
  // helper and ledgered per resource in totals (never silent creation).
  // Blessed surplus may exceed the store capacity — capacity gates
  // recipes and deliveries, not blessings.
  const applyChainPrayerBonus = (
    cubeId: number,
    slot: SlotIndex,
    resource: ChainResourceKey,
    baseAmount: number,
    store: BuildingStore
  ): void => {
    const res = accumulatePrayerBonus(
      prayerBonusPool,
      cubeId,
      slot,
      citizens,
      baseAmount,
      input.nowTotalGameMinutes
    );
    prayerBonusPool = res.pool;
    if (res.extraUnits <= 0) return;
    store[resource] += res.extraUnits;
    if (resource === 'wheat') totals.prayerBonusWheat += res.extraUnits;
    if (resource === 'flour') totals.prayerBonusFlour += res.extraUnits;
    if (resource === 'bread') totals.prayerBonusBread += res.extraUnits;
    if (resource === 'cotton') totals.prayerBonusCotton += res.extraUnits;
    if (resource === 'flax') totals.prayerBonusFlax += res.extraUnits;
    if (resource === 'cloth') totals.prayerBonusCloth += res.extraUnits;
    if (resource === 'clothes') totals.prayerBonusClothes += res.extraUnits;
    if (resource === 'leather') totals.prayerBonusLeather += res.extraUnits;
    if (resource === 'shoes') totals.prayerBonusShoes += res.extraUnits;
    if (resource === 'tools') totals.prayerBonusTools += res.extraUnits;
    if (resource === 'meal') totals.prayerBonusMeal += res.extraUnits;
    if (resource === 'drink') totals.prayerBonusDrink += res.extraUnits;
  };

  // Warehouse delivery ledger: the six durable chain goods land in the
  // central warehouse; prepared perishables (meal/drink) never do — if a
  // leg carrying them loses its endpoint they spoil, and the loss is
  // ledgered in totals, never silent.
  const ledgerWarehouseDelivery = (resource: ChainResourceKey, amount: number): void => {
    if (resource === 'meal') {
      totals.mealsDiscarded += amount;
      return;
    }
    if (resource === 'drink') {
      totals.drinksDiscarded += amount;
      return;
    }
    warehouse[resource] += amount;
    if (resource === 'bread') totals.breadDeliveredToWarehouse += amount;
    if (resource === 'wheat') totals.wheatDeliveredToWarehouse += amount;
    if (resource === 'flour') totals.flourDeliveredToWarehouse += amount;
    if (resource === 'cotton') totals.cottonDeliveredToWarehouse += amount;
    if (resource === 'flax') totals.flaxDeliveredToWarehouse += amount;
    if (resource === 'cloth') totals.clothDeliveredToWarehouse += amount;
    if (resource === 'clothes') totals.clothesDeliveredToWarehouse += amount;
    if (resource === 'leather') totals.leatherDeliveredToWarehouse += amount;
    if (resource === 'shoes') totals.shoesDeliveredToWarehouse += amount;
    if (resource === 'tools') totals.toolsDeliveredToWarehouse += amount;
  };

  const storeOf = (key: string): BuildingStore => {
    if (!stores[key]) stores[key] = emptyStore();
    return stores[key];
  };

  const cubeById = new Map(cubes.map((c) => [c.id, c]));
  const validKeys = chainSlotKeys(cubes);

  // Chain Step 3 (element 2 M4/M5): purchase-order settlement.
  //
  // Every leg between two different owners is a SALE at the wholesale
  // price frozen at dispatch: the receiver pays, the sender is paid,
  // and the treasury clears citizen-to-citizen trades (two audited
  // transferGold calls — the buyer pays the treasury as
  // 'private_purchase', the treasury pays the seller as 'private_sale'
  // — because the audited transfer moves one citizen endpoint per
  // call). A leg inside one owner is an internal move and is free.
  // Settlement is exact: a payer who cannot cover the frozen price
  // does not receive the goods — they return to the sender's store
  // when it has room, and the carrier waits a tick when it does not.
  // No transfer ever runs without its ledger entry: transferGold logs
  // every treasury-involving move, and every leg here involves the
  // treasury on at least one side (the clearing house).
  const ORDER_RESOURCE_AR: Record<ChainResourceKey, string> = {
    wheat: 'قمح',
    flour: 'دقيق',
    bread: 'خبز',
    cotton: 'قطن',
    flax: 'كتان',
    cloth: 'قماش',
    clothes: 'ملابس',
    hide: 'جلد خام',
    leather: 'جلد مدبوغ',
    shoes: 'حذاء',
    tools: 'أدوات',
    meal: 'وجبة',
    drink: 'مشروب',
    fish: 'سمك',
    crops: 'خضروات',
    fruit: 'فاكهة',
    lamb: 'لحم ضأن',
    beef: 'لحم بقر',
  };
  let goldSlice: GoldStateSlice | undefined = input.gold;
  // The books' sales/purchases lines for this tick, keyed by business
  // cube. Recorded at settlement time, applied to the tick's output
  // cubes once production maps them (below). Only PRIVATE cubes keep
  // books — a crown building has no owner to profit.
  const bookDeltas = new Map<number, Partial<PrivateBooks>>();
  const recordBookSale = (cubeId: number, price: number): void => {
    const cube = cubeById.get(cubeId);
    if (!cube || typeof cube.privateOwnerId !== 'number') return;
    const prev = bookDeltas.get(cubeId) ?? {};
    bookDeltas.set(cubeId, { ...prev, sales: (prev.sales ?? 0) + price });
  };
  const recordBookPurchase = (cubeId: number, price: number): void => {
    const cube = cubeById.get(cubeId);
    if (!cube || typeof cube.privateOwnerId !== 'number') return;
    const prev = bookDeltas.get(cubeId) ?? {};
    bookDeltas.set(cubeId, {
      ...prev,
      purchases: (prev.purchases ?? 0) + price,
    });
  };
  const ownerOfCube = (cube: Cube | null | undefined): PurchaseOwner =>
    typeof cube?.privateOwnerId === 'number'
      ? cube.privateOwnerId
      : 'treasury';
  // The owner SEAT is resolved live at delivery: the frozen order keeps
  // the price and the direction, but an inheritance hands the operator
  // seat to the heir, so the citizen id frozen at dispatch may already
  // be a dead owner. The frozen id is the fallback when the cube itself
  // is gone (the salvage path).
  const liveOrderParty = (
    cubeId: number,
    frozen: PurchaseOwner
  ): PurchaseOwner => {
    const live = cubeById.get(cubeId);
    return live ? ownerOfCube(live) : frozen;
  };
  const orderLabel = (job: TransportJob, verb: 'شراء' | 'بيع'): string =>
    `${verb} ${job.amount} ${ORDER_RESOURCE_AR[job.resource] ?? job.resource} بسعر الجملة (${job.order?.priceGold ?? 0} ذهب)`;
  const settleOrder = (job: TransportJob): boolean => {
    const order = job.order;
    if (!order) return true;
    if (!goldSlice) return true;
    const payer: PurchaseOwner =
      job.toKey === 'warehouse'
        ? 'treasury'
        : liveOrderParty(job.toCubeId, order.payer);
    const payee: PurchaseOwner = liveOrderParty(job.fromCubeId, order.payee);
    if (payer === payee) return true;
    const price = Math.max(0, Math.floor(order.priceGold));
    if (price <= 0) return true;
    if (payer === 'treasury') {
      // The crown buys: treasury → the selling citizen.
      const tx = transferGold(goldSlice, {
        from: 'treasury',
        to: 'citizens',
        amount: price,
        kind: 'private_sale',
        labelAr: orderLabel(job, 'بيع'),
        citizenId: payee as number,
        exact: true,
      });
      if (!tx.ok) return false;
      recordBookSale(job.fromCubeId, price);
      goldSlice = tx.state;
      return true;
    }
    if (payee === 'treasury') {
      // A citizen buys from the crown: the citizen → treasury.
      const tx = transferGold(goldSlice, {
        from: 'citizens',
        to: 'treasury',
        amount: price,
        kind: 'private_purchase',
        labelAr: orderLabel(job, 'شراء'),
        citizenId: payer as number,
        exact: true,
      });
      if (!tx.ok) return false;
      recordBookPurchase(job.toCubeId, price);
      goldSlice = tx.state;
      return true;
    }
    // Citizen to citizen: clear through the treasury. The second call
    // cannot fail — the first just put the price into the treasury.
    const txIn = transferGold(goldSlice, {
      from: 'citizens',
      to: 'treasury',
      amount: price,
      kind: 'private_purchase',
      labelAr: orderLabel(job, 'شراء'),
      citizenId: payer as number,
      exact: true,
    });
    if (!txIn.ok) return false;
    const txOut = transferGold(txIn.state, {
      from: 'treasury',
      to: 'citizens',
      amount: price,
      kind: 'private_sale',
      labelAr: orderLabel(job, 'بيع'),
      citizenId: payee as number,
      exact: true,
    });
    if (!txOut.ok) return false;
    recordBookSale(job.fromCubeId, price);
    recordBookPurchase(job.toCubeId, price);
    goldSlice = txOut.state;
    return true;
  };
  // A delivery the payer cannot cover returns the cargo to the
  // sender's store (the sender keeps his goods); when the store has
  // no room the carrier holds the cargo and retries next tick.
  const returnCargoToSender = (job: TransportJob): boolean => {
    if (job.fromKey === 'warehouse') return false;
    const src = storeOf(job.fromKey);
    if (src[job.resource] + job.amount > STORE_CAPACITY_PER_GOOD) return false;
    src[job.resource] += job.amount;
    return true;
  };

  // 0) Demolition cleanup: a chain slot that no longer holds a chain
  //    building returns its stock to the central warehouse — goods are
  //    never silently destroyed. The seizure iterates the COMPLETE
  //    resource key list (DEF-02, auditor 2026-12-01): the earlier
  //    hand-written six-good list silently deleted ten real goods
  //    (flax/hide/leather/shoes/tools and the five shelf foods) with
  //    the store. Every CHAIN_RESOURCE_KEYS good returns; only the
  //    prepared perishables (meal/drink — not warehouse goods) spoil,
  //    as a ledgered loss in the totals.
  for (const key of Object.keys(stores)) {
    if (validKeys.has(key)) continue;
    const store = stores[key];
    for (const resource of CHAIN_RESOURCE_KEYS) {
      // meal/drink are prepared perishables, not warehouse goods —
      // they spoil below as a ledgered loss, never returned.
      if (resource === 'meal' || resource === 'drink') continue;
      const amount = Math.max(0, Math.floor(store[resource] ?? 0));
      if (amount > 0) warehouse[resource] += amount;
    }
    // Prepared perishables in a demolished venue spoil — ledgered loss.
    totals.mealsDiscarded += store.meal;
    totals.drinksDiscarded += store.drink;
    delete stores[key];
    delete progress[key];
  }
  // Jobs whose endpoints vanished mid-flight: cargo returns to warehouse.
  jobs = jobs.filter((job) => {
    const fromOk = job.fromKey === 'warehouse' || validKeys.has(job.fromKey);
    const toOk = job.toKey === 'warehouse' || validKeys.has(job.toKey);
    if (fromOk && toOk) return true;
    // Salvage: a LIVING sender is paid for his orphaned cargo (the
    // crown buys the salvage at the frozen wholesale price); a sender
    // whose building is gone has no business left to pay — the
    // demolition seizure rule governs his whole stock, cargo included.
    // The goods salvage in either case: they never vanish. The payment
    // is best-effort: a broke treasury still takes the cargo in.
    if (fromOk && job.order && goldSlice) {
      const payee = liveOrderParty(job.fromCubeId, job.order.payee);
      if (payee !== 'treasury') {
        const tx = transferGold(goldSlice, {
          from: 'treasury',
          to: 'citizens',
          amount: Math.max(0, Math.floor(job.order.priceGold)),
          kind: 'private_sale',
          labelAr: orderLabel(job, 'بيع'),
          citizenId: payee,
          exact: true,
        });
        if (tx.ok) {
          goldSlice = tx.state;
          recordBookSale(job.fromCubeId, Math.max(0, Math.floor(job.order.priceGold)));
        }
      }
    }
    ledgerWarehouseDelivery(job.resource, job.amount);
    return false;
  });

  // 1) Deliveries: goods enter the destination only at arriveTick.
  const stillFlying: TransportJob[] = [];
  for (const job of jobs) {
    if (job.arriveTick > tick) {
      stillFlying.push(job);
      continue;
    }
    if (job.toKey === 'warehouse') {
      // Tier 4 (D3): the central warehouse has a capacity too — a
      // delivery that does not fit WAITS (the same lossless pattern
      // as full building stores below), it never overflows the cap
      // and never vanishes. Perishables keep their spoil-on-delivery
      // rule inside ledgerWarehouseDelivery.
      if (
        job.resource !== 'meal' &&
        job.resource !== 'drink' &&
        getStorageHeadroom(cubes, warehouse, job.resource) < job.amount
      ) {
        job.arriveTick = tick + 1;
        stillFlying.push(job);
        continue;
      }
      // Purchase order: the payer settles first; an unpaid delivery
      // returns to the sender (or waits when the sender is full).
      if (!settleOrder(job)) {
        if (returnCargoToSender(job)) continue;
        job.arriveTick = tick + 1;
        stillFlying.push(job);
        continue;
      }
      ledgerWarehouseDelivery(job.resource, job.amount);
      continue;
    }
    const dest = storeOf(job.toKey);
    if (dest[job.resource] + job.amount > STORE_CAPACITY_PER_GOOD) {
      // Lossless safety: wait one more tick rather than overflow/vanish.
      job.arriveTick = tick + 1;
      stillFlying.push(job);
      continue;
    }
    if (!settleOrder(job)) {
      if (returnCargoToSender(job)) continue;
      job.arriveTick = tick + 1;
      stillFlying.push(job);
      continue;
    }
    dest[job.resource] += job.amount;
  }
  jobs = stillFlying;

  // 2) Production.
  const staffing = computeStaffing(cubes, population, citizens);
  const nextCubes = cubes.map((cube) => ({ ...cube }));
  const nextCubeById = new Map(nextCubes.map((c) => [c.id, c]));

  // Chain Step 3 (element 2 M4/M5): the settlements this tick made
  // land on the businesses' books. In place on the mapped cubes —
  // the production loop below mutates through the same map, so the
  // books must ride the same objects, not replacements.
  for (const [cubeId, delta] of bookDeltas) {
    const target = nextCubeById.get(cubeId);
    if (!target) continue;
    target.privateBooks = mergePrivateBooks(target.privateBooks, delta);
  }

  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    for (const slot of [0, 1] as SlotIndex[]) {
      const themeId = slotTheme(cube, slot);
      if (!isChainTheme(themeId)) continue;
      const recipe = CHAIN_RECIPES[themeId];
      if (!recipe) continue;
      const key = makeSlotKey(cube.id, slot);
      const cycle = THEMES[themeId].cycleSeconds ?? 0;
      if (cycle <= 0) continue;
      const nextCube = nextCubeById.get(cube.id);
      const setShortage = (value: ShortageReason) => {
        if (!nextCube) return;
        if (slot === 0) nextCube.shortage = value;
        else nextCube.secondShortage = value;
      };
      // Mirror progress onto the cube so the world's ground progress ring
      // (which reads cube.progress) shows the chain cycle truthfully.
      const setProgressMirror = (value: number) => {
        if (!nextCube) return;
        if (slot === 0) nextCube.progress = value;
        else nextCube.secondProgress = value;
      };

      if (!staffing.staffedSlots.has(key)) continue; // no workers: honestly idle
      // V5 Prompt 9 (A2): a degraded building's cycle is frozen solid.
      if (cube.degraded) continue;
      const store = storeOf(key);
      // V5 Prompt 9 (plan §3): the crew's recent living standard bends
      // the pace — exactly +1 when no worker has a recorded history.
      // V5 Prompt 12: the same combined factor also carries the crew's
      // illness (healthy crew = Prompt 9 pace bit-for-bit).
      let pace = 1;
      if (citizens && citizens.length > 0) {
        const workers = citizens.filter(
          (c) => c.jobCubeId === cube.id && (c.jobSlot ?? 0) === slot
        );
        if (workers.length > 0) {
          const paceMonths =
            typeof input.totalMonths === 'number' &&
            Number.isFinite(input.totalMonths)
              ? Math.max(0, Math.trunc(input.totalMonths))
              : monthsFromGameMinutes(input.nowTotalGameMinutes ?? 0);
          pace = combinedPaceFactorForWorkers(workers, paceMonths, themeId);
        }
      }
      const current = (progress[key] ?? 0) + pace;
      progress[key] = current;
      setProgressMirror(current);
      if (current < cycle) continue;

      // Cycle complete — attempt the recipe. On any shortage the cycle
      // HOLDS at completion and retries next tick; nothing is consumed
      // partially and nothing is produced from nothing.
      if (themeId === 'wheat_farm') {
        if (store.wheat + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
          continue; // storage full
        }
        if ((warehouse.water ?? 0) < recipe.usesWarehouseWater) {
          setShortage('no_water');
          continue;
        }
        warehouse.water -= recipe.usesWarehouseWater;
        totals.waterConsumed += recipe.usesWarehouseWater;
        store.wheat += recipe.outputAmount;
        totals.wheatHarvested += recipe.outputAmount;
        applyChainPrayerBonus(cube.id, slot, 'wheat', recipe.outputAmount, store);
        progress[key] = 0;
        setProgressMirror(0);
        setShortage(null);
      } else if (themeId === 'mill') {
        if (store.wheat < recipe.inputAmount) {
          setShortage('no_wheat');
          continue;
        }
        if (store.flour + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
          continue; // flour store full
        }
        store.wheat -= recipe.inputAmount;
        totals.wheatConsumedByMill += recipe.inputAmount;
        store.flour += recipe.outputAmount;
        totals.flourProduced += recipe.outputAmount;
        applyChainPrayerBonus(cube.id, slot, 'flour', recipe.outputAmount, store);
        progress[key] = 0;
        setProgressMirror(0);
        setShortage(null);
      } else if (themeId === 'bakery') {
        if (store.flour < recipe.inputAmount) {
          setShortage('no_flour');
          continue;
        }
        if ((warehouse.water ?? 0) < recipe.usesWarehouseWater) {
          setShortage('no_water');
          continue;
        }
        if (store.bread + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
          continue; // bread store full
        }
        store.flour -= recipe.inputAmount;
        totals.flourConsumedByBakery += recipe.inputAmount;
        warehouse.water -= recipe.usesWarehouseWater;
        totals.waterConsumed += recipe.usesWarehouseWater;
        store.bread += recipe.outputAmount;
        totals.breadProduced += recipe.outputAmount;
        applyChainPrayerBonus(cube.id, slot, 'bread', recipe.outputAmount, store);
        progress[key] = 0;
        setProgressMirror(0);
        setShortage(null);
      } else {
        // V5 Prompt 8 generic recipe path: cotton_farm, weaver,
        // clothing_factory, cafe, restaurant. Same discipline as the
        // bread chain above: the cycle HOLDS at completion on any
        // shortage; inputs are consumed only when ALL of them exist;
        // output is created only by the completed recipe.
        const out = recipe.outputResource;
        if (store[out] + recipe.outputAmount > STORE_CAPACITY_PER_GOOD) {
          continue; // output store full
        }
        // Chain-plan element 4: the weaver's fiber is chosen per cycle —
        // the cheaper STOCKED kind (cotton or flax) by live bourse price.
        // A cycle never mixes kinds; the kind woven is ledgered below.
        // Any other theme keeps its single recipe input.
        let chosenInput: ChainResourceKey | null = recipe.inputResource;
        let chosenAmount = recipe.inputAmount;
        if (themeId === 'weaver' && recipe.altInputResource) {
          const kind = pickWeaverFiberKind(
            store,
            recipe.inputAmount,
            recipe.altInputAmount ?? recipe.inputAmount,
            input.prices
          );
          if (!kind) {
            setShortage('no_cotton');
            continue;
          }
          chosenInput = kind;
          chosenAmount =
            kind === 'flax'
              ? (recipe.altInputAmount ?? recipe.inputAmount)
              : recipe.inputAmount;
        }
        if (chosenInput && store[chosenInput] < chosenAmount) {
          setShortage(
            themeId === 'weaver'
              ? 'no_cotton'
              : themeId === 'clothing_factory'
                ? 'no_cloth'
                : themeId === 'cafe'
                  ? 'no_crops'
                  : themeId === 'restaurant'
                    ? 'no_bread_protein'
                    : null
          );
          continue;
        }
        const whInputs = recipe.warehouseInputs ?? [];
        let whShortage: ShortageReason = null;
        for (const inp of whInputs) {
          if ((warehouse[inp.resource] ?? 0) < inp.amount) {
            // Chain-plan element 5: a tannery short of hide stalls for
            // lack of HIDE, not crops — the blocker sentence must name
            // the real missing good.
            whShortage =
              themeId === 'restaurant'
                ? 'no_bread_protein'
                : themeId === 'tannery'
                  ? 'no_hide'
                  : themeId === 'blacksmith'
                    ? 'no_iron'
                    : themeId === 'carpenter'
                      ? 'no_wood'
                      : 'no_crops';
            break;
          }
        }
        // Chain element 0 + element 7: the meat choice is part of the
        // same all-or-nothing input check — no lamb AND no beef IN THE
        // KITCHEN STORE, no cycle (the warehouse no longer feeds the
        // kitchen directly; the restock legs do, for pay).
        let meatKind: 'lamb' | 'beef' | null = null;
        if (!whShortage && recipe.storeMeatChoice) {
          meatKind = pickRestaurantMeatKind(store, input.prices);
          if (!meatKind) whShortage = 'no_bread_protein';
        }
        if (whShortage) {
          setShortage(whShortage);
          continue;
        }
        if ((warehouse.water ?? 0) < recipe.usesWarehouseWater) {
          setShortage('no_water');
          continue;
        }
        if (chosenInput) {
          store[chosenInput] -= chosenAmount;
          if (themeId === 'weaver') {
            if (chosenInput === 'flax') {
              totals.flaxConsumedByWeaver += chosenAmount;
            } else {
              totals.cottonConsumedByWeaver += chosenAmount;
            }
          }
          if (themeId === 'clothing_factory') {
            totals.clothConsumedByFactory += chosenAmount;
          }
          if (themeId === 'shoe_workshop') {
            totals.leatherConsumedByShoemaker += chosenAmount;
          }
          if (themeId === 'cafe' && chosenInput === 'crops') {
            totals.cropsConsumedByCafe += chosenAmount;
          }
          if (themeId === 'restaurant' && chosenInput === 'bread') {
            totals.breadConsumedByRestaurant += chosenAmount;
          }
        }
        for (const inp of whInputs) {
          warehouse[inp.resource] = (warehouse[inp.resource] ?? 0) - inp.amount;
          if (themeId === 'cafe' && inp.resource === 'crops') {
            totals.cropsConsumedByCafe += inp.amount;
          }
          if (themeId === 'restaurant' && inp.resource === 'bread') {
            totals.breadConsumedByRestaurant += inp.amount;
          }
          if (themeId === 'tannery' && inp.resource === 'hide') {
            totals.hideConsumedByTannery += inp.amount;
          }
          if (themeId === 'blacksmith' && inp.resource === 'iron') {
            totals.ironConsumedByBlacksmith += inp.amount;
          }
          if (themeId === 'carpenter' && inp.resource === 'wood') {
            totals.woodConsumedByCarpenter += inp.amount;
          }
        }
        if (meatKind && recipe.storeMeatChoice) {
          store[meatKind] -= recipe.storeMeatChoice;
          if (meatKind === 'lamb') {
            totals.lambConsumedByRestaurant += recipe.storeMeatChoice;
          } else {
            totals.beefConsumedByRestaurant += recipe.storeMeatChoice;
          }
        }
        if (recipe.usesWarehouseWater > 0) {
          warehouse.water -= recipe.usesWarehouseWater;
          totals.waterConsumed += recipe.usesWarehouseWater;
        }
        store[out] += recipe.outputAmount;
        if (themeId === 'cotton_farm') totals.cottonHarvested += recipe.outputAmount;
        if (themeId === 'flax_farm') totals.flaxHarvested += recipe.outputAmount;
        if (themeId === 'weaver') totals.clothProduced += recipe.outputAmount;
        if (themeId === 'clothing_factory') totals.clothesProduced += recipe.outputAmount;
        if (themeId === 'tannery') totals.leatherProduced += recipe.outputAmount;
        if (themeId === 'shoe_workshop') totals.shoesProduced += recipe.outputAmount;
        if (themeId === 'blacksmith' || themeId === 'carpenter') {
          totals.toolsProduced += recipe.outputAmount;
        }
        if (themeId === 'cafe') totals.drinksProduced += recipe.outputAmount;
        if (themeId === 'restaurant') totals.mealsProduced += recipe.outputAmount;
        applyChainPrayerBonus(cube.id, slot, out, recipe.outputAmount, store);
        progress[key] = 0;
        setProgressMirror(0);
        setShortage(null);
      }
    }
  }

  // 3) Dispatch: move stock between buildings on real carried legs.
  const palace = findPalaceCube(cubes);
  const palaceCubeId = palace ? palace.id : -1;

  const inboundReserved = (toKey: string, resource: ChainResourceKey): number => {
    let sum = 0;
    for (const job of jobs) if (job.toKey === toKey && job.resource === resource) sum += job.amount;
    return sum;
  };

  const findCarrier = (fromCubeId: number, toCubeId: number): number | null => {
    if (!citizens) return null;
    const atDest = citizens.find((c) => c.jobCubeId === toCubeId);
    if (atDest) return atDest.id;
    const atSrc = citizens.find((c) => c.jobCubeId === fromCubeId);
    return atSrc ? atSrc.id : null;
  };

  const dispatch = (
    fromKey: string,
    fromCube: Cube,
    resource: ChainResourceKey,
    amount: number,
    destKey: string,
    destCube: Cube
  ): boolean => {
    if (amount <= 0 || jobs.length >= MAX_ACTIVE_JOBS) return false;
    const pathCells = findChainPathCells(cubes, fromCube, destCube);
    if (pathCells === null) return false; // no legal street route: goods wait
    const source = storeOf(fromKey);
    if (source[resource] < amount) return false;
    source[resource] -= amount;
    // Chain Step 3 (element 2 M4/M5): a leg between two different
    // owners is a purchase order — the receiver buys at the wholesale
    // price of this moment, frozen for the flight. Same owner =
    // internal move, free. Meal/drink never ride a leg (no bourse
    // price), so they never carry an order. No gold plumbing (a bare
    // test harness) = no order frozen, delivery runs free.
    let order: TransportOrder | undefined;
    if (goldSlice) {
      const payee = ownerOfCube(fromCube);
      const payer = ownerOfCube(destCube);
      if (
        payee !== payer &&
        resource !== 'meal' &&
        resource !== 'drink'
      ) {
        order = {
          payer,
          payee,
          priceGold: Math.max(
            1,
            Math.round(amount * wholesalePrice(resource, input.prices))
          ),
        };
      }
    }
    jobs.push({
      id: nextJobId++,
      resource,
      amount,
      fromKey,
      toKey: destKey,
      fromCubeId: fromCube.id,
      toCubeId: destCube.id,
      departTick: tick,
      arriveTick: tick + travelTicksForPath(pathCells),
      carrierCitizenId: findCarrier(fromCube.id, destCube.id),
      pathCells,
      ...(order ? { order } : {}),
    });
    return true;
  };

  const chainSlots: Array<{ cube: Cube; slot: SlotIndex; themeId: ThemeId }> = [];
  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    for (const slot of [0, 1] as SlotIndex[]) {
      const themeId = slotTheme(cube, slot);
      if (isChainTheme(themeId)) chainSlots.push({ cube, slot, themeId });
    }
  }

  const byDistance = (from: Cube) =>
    (a: { cube: Cube }, b: { cube: Cube }) =>
      Math.abs(a.cube.row - from.row) + Math.abs(a.cube.col - from.col) -
      (Math.abs(b.cube.row - from.row) + Math.abs(b.cube.col - from.col));

  // Farms: wheat → nearest mill with room, overflow → central warehouse.
  for (const entry of chainSlots) {
    if (entry.themeId !== 'wheat_farm') continue;
    const key = makeSlotKey(entry.cube.id, entry.slot);
    const store = storeOf(key);
    if (store.wheat <= 0) continue;
    let remaining = Math.min(CARRY_BATCH, store.wheat);
    const mills = chainSlots
      .filter((e) => e.themeId === 'mill')
      .sort(byDistance(entry.cube));
    for (const mill of mills) {
      if (remaining <= 0) break;
      const millKey = makeSlotKey(mill.cube.id, mill.slot);
      const free =
        STORE_CAPACITY_PER_GOOD -
        storeOf(millKey).wheat -
        inboundReserved(millKey, 'wheat');
      if (free <= 0) continue;
      const amount = Math.min(remaining, free);
      if (dispatch(key, entry.cube, 'wheat', amount, millKey, mill.cube)) {
        remaining -= amount;
      }
    }
    if (remaining > 0 && palace && palaceCubeId >= 0) {
      dispatch(key, entry.cube, 'wheat', remaining, 'warehouse', palace);
    }
  }

  // Mills: flour → nearest bakery with room, overflow → central warehouse.
  for (const entry of chainSlots) {
    if (entry.themeId !== 'mill') continue;
    const key = makeSlotKey(entry.cube.id, entry.slot);
    const store = storeOf(key);
    if (store.flour <= 0) continue;
    let remaining = Math.min(CARRY_BATCH, store.flour);
    const bakeries = chainSlots
      .filter((e) => e.themeId === 'bakery')
      .sort(byDistance(entry.cube));
    for (const bakery of bakeries) {
      if (remaining <= 0) break;
      const bakeryKey = makeSlotKey(bakery.cube.id, bakery.slot);
      const free =
        STORE_CAPACITY_PER_GOOD -
        storeOf(bakeryKey).flour -
        inboundReserved(bakeryKey, 'flour');
      if (free <= 0) continue;
      const amount = Math.min(remaining, free);
      if (dispatch(key, entry.cube, 'flour', amount, bakeryKey, bakery.cube)) {
        remaining -= amount;
      }
    }
    if (remaining > 0 && palace && palaceCubeId >= 0) {
      dispatch(key, entry.cube, 'flour', remaining, 'warehouse', palace);
    }
  }

  // Bakeries: bread → central warehouse (the only place it is eaten/traded).
  for (const entry of chainSlots) {
    if (entry.themeId !== 'bakery') continue;
    const key = makeSlotKey(entry.cube.id, entry.slot);
    const store = storeOf(key);
    if (store.bread < BREAD_DISPATCH_MIN || !palace || palaceCubeId < 0) continue;
    const amount = Math.min(CARRY_BATCH, store.bread);
    dispatch(key, entry.cube, 'bread', amount, 'warehouse', palace);
  }

  // V5 Prompt 8: clothing flows — identical carried-leg discipline:
  // nearest consumer with room first, durable overflow to the warehouse.
  const storeSlots: Array<{ cube: Cube; slot: SlotIndex; themeId: ThemeId }> = [];
  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    for (const slot of [0, 1] as SlotIndex[]) {
      const themeId = slotTheme(cube, slot);
      if (isChainStoreTheme(themeId)) storeSlots.push({ cube, slot, themeId });
    }
  }

  const dispatchFlow = (
    fromTheme: ThemeId,
    resource: ChainResourceKey,
    targetThemes: readonly ThemeId[],
    overflowToWarehouse: boolean
  ): void => {
    for (const entry of storeSlots) {
      if (entry.themeId !== fromTheme) continue;
      const key = makeSlotKey(entry.cube.id, entry.slot);
      const store = storeOf(key);
      if (store[resource] <= 0) continue;
      let remaining = Math.min(CARRY_BATCH, store[resource]);
      const targets = storeSlots
        .filter((e) => targetThemes.includes(e.themeId))
        .sort(byDistance(entry.cube));
      for (const target of targets) {
        if (remaining <= 0) break;
        const targetKey = makeSlotKey(target.cube.id, target.slot);
        const free =
          STORE_CAPACITY_PER_GOOD -
          storeOf(targetKey)[resource] -
          inboundReserved(targetKey, resource);
        if (free <= 0) continue;
        const amount = Math.min(remaining, free);
        if (dispatch(key, entry.cube, resource, amount, targetKey, target.cube)) {
          remaining -= amount;
        }
      }
      if (remaining > 0 && overflowToWarehouse && palace && palaceCubeId >= 0) {
        dispatch(key, entry.cube, resource, remaining, 'warehouse', palace);
      }
    }
  };

  dispatchFlow('cotton_farm', 'cotton', ['weaver'], true);
  // Chain-plan element 4 (flax): the blue field's fiber rides the same
  // carried-leg discipline to the weaver, with warehouse overflow.
  dispatchFlow('flax_farm', 'flax', ['weaver'], true);
  dispatchFlow('weaver', 'cloth', ['clothing_factory'], true);
  dispatchFlow('clothing_factory', 'clothes', ['clothing_shop'], true);
  // Chain-plan element 5 (leather → shoes): the tannery's leather rides
  // a carried leg to the shoe workshop, whose shoes ride a carried leg
  // to the clothing shop's second shelf — both with warehouse overflow,
  // and both carrying a frozen purchase order when the two ends have
  // different owners (the element-3 machinery, automatic here).
  dispatchFlow('tannery', 'leather', ['shoe_workshop'], true);
  dispatchFlow('shoe_workshop', 'shoes', ['clothing_shop'], true);
  // Chain-plan element 6: forged tools ride the carried leg to the
  // central warehouse — the one fungible tools stock lives there.
  dispatchFlow('blacksmith', 'tools', [], true);
  dispatchFlow('carpenter', 'tools', [], true);

  // 3b) Restock (chain-plan element 7, B23): the central warehouse is
  // WHOLESALE ONLY — raw food reaches a shop's shelf or a venue's
  // kitchen store on a real carried leg out of the palace, and a
  // PRIVATE receiver BUYS it: the leg freezes a purchase order at the
  // wholesale price (payer = the receiving owner, payee = the
  // treasury), settled at delivery by the same machinery as every
  // other order. A crown receiver moves its own stock for free. No
  // path, no leg — the shelf stays empty and the shortage cause chain
  // (foodChannel.ts) says exactly that.
  if (palace && palaceCubeId >= 0) {
    type RestockKey = 'fish' | 'crops' | 'fruit' | 'lamb' | 'beef' | 'bread';
    const RESTOCK_GOODS: Partial<Record<ThemeId, readonly RestockKey[]>> = {
      shop: ['fish', 'crops', 'fruit', 'lamb', 'beef'],
      grand_market: ['fish', 'crops', 'fruit', 'lamb', 'beef'],
      restaurant: ['bread', 'lamb', 'beef'],
      cafe: ['crops'],
    };
    for (const entry of storeSlots) {
      const goods = RESTOCK_GOODS[entry.themeId];
      if (!goods) continue;
      const destKey = makeSlotKey(entry.cube.id, entry.slot);
      const store = storeOf(destKey);
      const threshold = entry.themeId === 'restaurant' || entry.themeId === 'cafe' ? 6 : 12;
      for (const good of goods) {
        if (jobs.length >= MAX_ACTIVE_JOBS) break;
        const have = store[good] + inboundReserved(destKey, good);
        if (have >= threshold) continue;
        if ((warehouse[good] ?? 0) <= 0) continue;
        const amount = Math.min(
          CARRY_BATCH,
          warehouse[good] ?? 0,
          STORE_CAPACITY_PER_GOOD - have
        );
        if (amount <= 0) continue;
        const pathCells = findChainPathCells(cubes, palace, entry.cube);
        if (pathCells === null) continue; // no street route: goods wait
        warehouse[good] = (warehouse[good] ?? 0) - amount;
        let order: TransportOrder | undefined;
        if (goldSlice) {
          const payer = ownerOfCube(entry.cube);
          if (payer !== 'treasury') {
            order = {
              payer,
              payee: 'treasury',
              priceGold: Math.max(
                1,
                Math.round(amount * wholesalePrice(good, input.prices))
              ),
            };
          }
        }
        jobs.push({
          id: nextJobId++,
          resource: good as ChainResourceKey,
          amount,
          fromKey: 'warehouse',
          toKey: destKey,
          fromCubeId: palace.id,
          toCubeId: entry.cube.id,
          departTick: tick,
          arriveTick: tick + travelTicksForPath(pathCells),
          carrierCitizenId: findCarrier(palace.id, entry.cube.id),
          pathCells,
          ...(order ? { order } : {}),
        });
        totals.foodUnitsRestocked += amount;
      }
    }
  }

  // Drop empty store records to keep saves lean.
  for (const key of Object.keys(stores)) {
    const s = stores[key];
    if (CHAIN_RESOURCE_KEYS.every((k) => s[k] === 0)) delete stores[key];
  }

  return {
    cubes: nextCubes,
    warehouse,
    chains: {
      stores,
      jobs,
      progress,
      nextJobId,
      tick,
      totals,
      specializationByProvince: { ...input.chains.specializationByProvince },
    },
    prayerBonusPool,
    gold: goldSlice,
  };
}
