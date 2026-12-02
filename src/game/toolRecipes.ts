// Chain Step 3, chain-plan element 6 (iron/tools): TOOL_RECIPES — the
// complete data table of the 134 profession tools from the job-tools
// reference (job-tools-reference-2026-11-27.md, 18 professions). This
// is a STATIC CODE TABLE, never save data: a forged save cannot invent
// a recipe or change its inputs, because nothing here is read from the
// save — the table ships with the code and the tests pin its shape
// (134 rows, 18 professions, every input a real resource).
//
// Each row names its maker by craft (حدّاد / نجّار / دبّاغ / نسّاج /
// the general workshop for the crafts that have no theme yet — potter,
// basket-maker, rope-maker, soap-maker, ink-maker, stationer). A
// recipe's production is ACTIVE only while its maker's theme exists
// in THEMES (toolProductionActive) — after this element all five maker
// themes exist, so all 134 rows are live data; a future removed theme
// would deactivate its rows automatically instead of leaving recipes
// that point at nothing. The detailed tools are RECIPE DATA, not
// separate inventories: the game's fungible stock stays the single
// `tools` resource (per-tool ownership and wear are item 25's work,
// which inherits this table and the repair law unchanged).
//
// Inputs are drawn only from resources that exist today (iron, wood,
// tanned leather, cloth, stone, copper, oil). Where the reference's
// material has no resource of its own, the closest existing resource
// stands in and the row says so in its comment: clay and quarry stone
// -> stone, netting fibre and paper -> cloth, soot ink -> oil. One unit
// of the main material per tool unless the tool is large (plough,
// anvil, millstone, workbench, cooking pot, kiln -> 2).
//
// Life classes follow the reference's own columns: دائمة (permanent —
// lives for generations), تتآكل (wearing — wears and is replaced; the
// reference's «شبه مستهلكة» semi-consumables fold here), مستهلكة
// (consumable — used up in the work: thread, chalk, ink, paper, soap,
// cleaning cloths, pigments). The monthly tool service (toolService.ts)
// reads these classes: wearing/permanent kit tools draw the repair
// service, consumables draw the warehouse stock.
import { THEMES } from './constants';
import type { ResourceKey, ThemeId } from './types';

export type ToolMaker =
  | 'blacksmith'
  | 'carpenter'
  | 'tannery'
  | 'weaver'
  | 'workshop';

export type ToolLifeClass = 'permanent' | 'wearing' | 'consumable';

export interface ToolRecipeInput {
  resource: ResourceKey;
  amount: number;
}

export interface ToolRecipe {
  id: string;
  professionId: string;
  nameAr: string;
  maker: ToolMaker;
  inputs: ReadonlyArray<ToolRecipeInput>;
  life: ToolLifeClass;
  /** The tool the reference shows in the worker's hand (1–2 per profession). */
  visibleInHand: boolean;
}

export const TOOL_MAKER_THEME: Record<ToolMaker, ThemeId> = {
  blacksmith: 'blacksmith',
  carpenter: 'carpenter',
  tannery: 'tannery',
  weaver: 'weaver',
  workshop: 'workshop',
};

/** A recipe produces only where its maker exists — never a recipe
 *  without a possible maker. */
export function toolProductionActive(recipe: ToolRecipe): boolean {
  return Boolean(THEMES[TOOL_MAKER_THEME[recipe.maker]]);
}

export const TOOL_PROFESSIONS: ReadonlyArray<{ id: string; nameAr: string }> = [
  { id: 'farmer', nameAr: 'المزارع' },
  { id: 'fisher', nameAr: 'الصياد' },
  { id: 'herder', nameAr: 'الراعي' },
  { id: 'lumberjack', nameAr: 'الحطّاب' },
  { id: 'well_worker', nameAr: 'عامل البئر' },
  { id: 'miner', nameAr: 'عامل المنجم' },
  { id: 'baker', nameAr: 'الخبّاز' },
  { id: 'blacksmith', nameAr: 'الحدّاد' },
  { id: 'carpenter', nameAr: 'النجّار' },
  { id: 'tailor', nameAr: 'الخيّاط' },
  { id: 'shopkeeper', nameAr: 'صاحب المحل' },
  { id: 'hotel_receptionist', nameAr: 'موظف استقبال الفندق' },
  { id: 'hotel_cleaner', nameAr: 'عامل نظافة الفندق' },
  { id: 'cook', nameAr: 'الطبّاخ' },
  { id: 'builder', nameAr: 'البنّاء' },
  { id: 'stone_mason', nameAr: 'نحّات الحجر / عامل المحجر' },
  { id: 'miller', nameAr: 'الطحّان' },
  { id: 'potter', nameAr: 'الفخراني' },
];

const R = (
  id: string,
  professionId: string,
  nameAr: string,
  maker: ToolMaker,
  inputs: ReadonlyArray<ToolRecipeInput>,
  life: ToolLifeClass,
  visibleInHand = false
): ToolRecipe => ({ id, professionId, nameAr, maker, inputs, life, visibleInHand });

const IRON1: ReadonlyArray<ToolRecipeInput> = [{ resource: 'iron', amount: 1 }];
const WOOD1: ReadonlyArray<ToolRecipeInput> = [{ resource: 'wood', amount: 1 }];
const WOOD2: ReadonlyArray<ToolRecipeInput> = [{ resource: 'wood', amount: 2 }];
const CLOTH1: ReadonlyArray<ToolRecipeInput> = [{ resource: 'cloth', amount: 1 }];
const STONE1: ReadonlyArray<ToolRecipeInput> = [{ resource: 'stone', amount: 1 }];
const COPPER1: ReadonlyArray<ToolRecipeInput> = [{ resource: 'copper', amount: 1 }];
const LEATHER1: ReadonlyArray<ToolRecipeInput> = [{ resource: 'leather', amount: 1 }];
const OIL1: ReadonlyArray<ToolRecipeInput> = [{ resource: 'oil', amount: 1 }];

export const TOOL_RECIPES: ReadonlyArray<ToolRecipe> = [
  // ── 1. المزارع (8) — visible: the hand hoe, the seed basket on his arm.
  R('hand_hoe', 'farmer', 'فأس صغير (معول يدوي)', 'blacksmith', IRON1, 'wearing', true),
  R('plough', 'farmer', 'محراث', 'carpenter', [{ resource: 'wood', amount: 2 }, { resource: 'iron', amount: 1 }], 'wearing'),
  R('sickle', 'farmer', 'منجل حصاد', 'blacksmith', IRON1, 'wearing'),
  R('shovel', 'farmer', 'مجرفة / جاروف', 'carpenter', [{ resource: 'wood', amount: 1 }, { resource: 'iron', amount: 1 }], 'wearing'),
  R('watering_can', 'farmer', 'إبريق سقي معدني', 'blacksmith', IRON1, 'wearing'),
  R('seed_basket', 'farmer', 'سلة بذور', 'workshop', WOOD1, 'wearing', true),
  R('pruning_shears', 'farmer', 'مقص تقليم', 'blacksmith', IRON1, 'wearing'),
  R('pitchfork', 'farmer', 'مذراة', 'blacksmith', IRON1, 'wearing'),
  // ── 2. الصياد (7) — visible: the rod in his hand, the net on his shoulder.
  R('fishing_rod', 'fisher', 'صنارة صيد', 'carpenter', WOOD1, 'wearing', true),
  // Netting fibre has no resource of its own; cloth stands in (declared).
  R('fishing_net', 'fisher', 'شبكة صيد', 'workshop', CLOTH1, 'wearing', true),
  R('harpoon', 'fisher', 'حربة صيد / رمح', 'blacksmith', IRON1, 'wearing'),
  R('fish_trap', 'fisher', 'قفص / مصيدة سمك', 'workshop', WOOD1, 'wearing'),
  R('fishing_knife', 'fisher', 'سكين تنظيف سمك', 'blacksmith', IRON1, 'wearing'),
  R('fish_basket', 'fisher', 'سلة سمك', 'workshop', WOOD1, 'wearing'),
  R('boat_oar', 'fisher', 'مجداف قارب', 'carpenter', WOOD1, 'wearing'),
  // ── 3. الراعي (6) — visible: the shepherd's staff, always.
  R('shepherd_staff', 'herder', 'عصا الراعي', 'carpenter', WOOD1, 'wearing', true),
  R('shearing_shears', 'herder', 'مقص جزّ الصوف', 'blacksmith', IRON1, 'wearing'),
  R('milking_bucket', 'herder', 'دلو حلب', 'blacksmith', IRON1, 'wearing'),
  R('rope', 'herder', 'حبل قيادة', 'workshop', CLOTH1, 'wearing'),
  R('herder_bell', 'herder', 'جرس القطيع', 'blacksmith', COPPER1, 'permanent'),
  R('water_trough', 'herder', 'حوض سقي محمول', 'carpenter', WOOD1, 'wearing'),
  // ── 4. الحطّاب (7) — visible: the big felling axe.
  R('felling_axe', 'lumberjack', 'فأس قطع كبير', 'blacksmith', IRON1, 'wearing', true),
  R('hand_saw', 'lumberjack', 'منشار يدوي', 'blacksmith', IRON1, 'wearing'),
  R('splitting_wedge', 'lumberjack', 'إسفين شقّ الخشب', 'blacksmith', IRON1, 'permanent'),
  R('measuring_rope', 'lumberjack', 'حبل قياس', 'workshop', CLOTH1, 'wearing'),
  R('log_hook', 'lumberjack', 'خطاف سحب جذوع', 'blacksmith', IRON1, 'wearing'),
  R('sharpening_stone', 'lumberjack', 'حجر شحذ', 'workshop', STONE1, 'wearing'),
  R('tool_bag', 'lumberjack', 'حقيبة أدوات جلدية', 'tannery', LEATHER1, 'wearing'),
  // ── 5. عامل البئر (6) — visible: the bucket, the rope over his shoulder.
  R('well_bucket', 'well_worker', 'دلو البئر', 'blacksmith', IRON1, 'wearing', true),
  R('well_rope', 'well_worker', 'حبل البئر الطويل', 'workshop', CLOTH1, 'wearing'),
  R('pulley', 'well_worker', 'بكرة رفع', 'carpenter', WOOD1, 'wearing'),
  // Fired clay has no resource of its own; stone stands in (declared).
  R('water_jug', 'well_worker', 'جرة ماء فخارية', 'workshop', STONE1, 'wearing'),
  R('well_brush', 'well_worker', 'فرشاة تنظيف البئر', 'carpenter', WOOD1, 'wearing'),
  R('well_lamp', 'well_worker', 'مصباح زيت', 'blacksmith', IRON1, 'wearing'),
  // ── 6. عامل المنجم (8) — visible: the pickaxe, the lamp on his helmet.
  R('pickaxe', 'miner', 'معول / فأس تعدين', 'blacksmith', IRON1, 'wearing', true),
  R('mining_hammer', 'miner', 'مطرقة صخور', 'blacksmith', IRON1, 'wearing'),
  R('rock_chisel', 'miner', 'إزميل صخري', 'blacksmith', IRON1, 'wearing'),
  R('ore_basket', 'miner', 'سلة خام', 'workshop', WOOD1, 'wearing'),
  R('mine_lamp', 'miner', 'مصباح منجم', 'blacksmith', IRON1, 'wearing', true),
  R('mine_shovel', 'miner', 'مجرفة منجم', 'carpenter', [{ resource: 'wood', amount: 1 }, { resource: 'iron', amount: 1 }], 'wearing'),
  R('support_beams', 'miner', 'عوارض تدعيم خشبية', 'carpenter', WOOD2, 'wearing'),
  R('ore_sieve', 'miner', 'غربال / منخل خام', 'carpenter', WOOD1, 'wearing'),
  // ── 7. الخبّاز (8) — visible: the long oven peel.
  R('oven_peel', 'baker', 'عصا / مجرفة فرن طويلة', 'carpenter', WOOD1, 'wearing', true),
  R('kneading_trough', 'baker', 'معجن خشبي كبير', 'carpenter', WOOD2, 'permanent'),
  R('rolling_pin', 'baker', 'نشّابة / شوبك', 'carpenter', WOOD1, 'permanent'),
  R('dough_knife', 'baker', 'سكين عجين', 'blacksmith', IRON1, 'wearing'),
  R('flour_sieve', 'baker', 'منخل دقيق', 'carpenter', WOOD1, 'wearing'),
  R('bread_basket', 'baker', 'سلة خبز', 'workshop', WOOD1, 'wearing'),
  R('oven_brush', 'baker', 'فرشاة فرن', 'carpenter', WOOD1, 'wearing'),
  R('dough_scales', 'baker', 'ميزان مكونات', 'blacksmith', [{ resource: 'iron', amount: 1 }, { resource: 'copper', amount: 1 }], 'permanent'),
  // ── 8. الحدّاد (9) — visible: the smith's hammer.
  R('smith_hammer', 'blacksmith', 'مطرقة حدادة', 'blacksmith', IRON1, 'wearing', true),
  R('anvil', 'blacksmith', 'سندان', 'blacksmith', [{ resource: 'iron', amount: 2 }], 'permanent'),
  R('tongs', 'blacksmith', 'ملقط / كماشة نار', 'blacksmith', IRON1, 'wearing'),
  R('bellows', 'blacksmith', 'منفاخ', 'carpenter', [{ resource: 'wood', amount: 1 }, { resource: 'leather', amount: 1 }], 'wearing'),
  R('hot_chisel', 'blacksmith', 'إزميل ساخن', 'blacksmith', IRON1, 'wearing'),
  R('file', 'blacksmith', 'مبرد', 'blacksmith', IRON1, 'wearing'),
  R('grindstone', 'blacksmith', 'حجر جلخ / مسنّ دوّار', 'workshop', STONE1, 'permanent'),
  R('quench_bucket', 'blacksmith', 'دلو تبريد', 'blacksmith', IRON1, 'wearing'),
  R('wire_brush', 'blacksmith', 'فرشاة سلكية', 'blacksmith', IRON1, 'wearing'),
  // ── 9. النجّار (8) — visible: the saw or the plane.
  R('carpenter_saw', 'carpenter', 'منشار يدوي', 'blacksmith', IRON1, 'wearing', true),
  R('plane', 'carpenter', 'فارة / مسحاج', 'carpenter', WOOD1, 'wearing', true),
  R('wood_chisels', 'carpenter', 'أزاميل خشب', 'blacksmith', IRON1, 'wearing'),
  R('mallet', 'carpenter', 'مطرقة خشبية', 'carpenter', WOOD1, 'wearing'),
  R('brace_drill', 'carpenter', 'مثقاب يدوي', 'blacksmith', IRON1, 'wearing'),
  R('square_ruler', 'carpenter', 'زاوية ومسطرة قياس', 'carpenter', WOOD1, 'permanent'),
  R('chalk_line', 'carpenter', 'خيط طباشير', 'carpenter', WOOD1, 'wearing'),
  R('workbench', 'carpenter', 'طاولة عمل / منضدة نجارة', 'carpenter', WOOD2, 'permanent'),
  // ── 10. الخيّاط (7) — visible: the shears, the tape around his neck.
  R('tailor_shears', 'tailor', 'مقص قماش كبير', 'blacksmith', IRON1, 'wearing', true),
  R('measuring_tape', 'tailor', 'شريط قياس', 'weaver', CLOTH1, 'wearing', true),
  R('needles', 'tailor', 'إبر خياطة', 'blacksmith', IRON1, 'wearing'),
  R('thread', 'tailor', 'خيوط خياطة', 'weaver', CLOTH1, 'consumable'),
  R('tailor_chalk', 'tailor', 'طباشير خياطة', 'workshop', STONE1, 'consumable'),
  R('thimble', 'tailor', 'كشتبان', 'blacksmith', COPPER1, 'permanent'),
  R('charcoal_iron', 'tailor', 'مكواة فحم', 'blacksmith', IRON1, 'wearing'),
  // ── 11. صاحب المحل (8) — visible: the scales, the ledger.
  R('shop_scales', 'shopkeeper', 'ميزان محل', 'blacksmith', [{ resource: 'iron', amount: 1 }, { resource: 'copper', amount: 1 }], 'permanent', true),
  // Paper has no resource of its own; cloth stands in (declared).
  R('ledger_book', 'shopkeeper', 'دفتر حسابات', 'workshop', CLOTH1, 'wearing', true),
  R('coin_box', 'shopkeeper', 'صندوق نقود', 'carpenter', WOOD1, 'permanent'),
  R('goods_shelves', 'shopkeeper', 'أرفف عرض بضائع', 'carpenter', WOOD2, 'permanent'),
  R('shop_baskets', 'shopkeeper', 'سلال تسوق للزبائن', 'workshop', WOOD1, 'wearing'),
  R('hanging_sign', 'shopkeeper', 'لافتة محل معلّقة', 'carpenter', WOOD1, 'permanent'),
  R('ink_pen', 'shopkeeper', 'قلم ودواة حبر', 'workshop', WOOD1, 'wearing'),
  // Ink is brewed from soot and oil; oil is the declared input.
  R('ink', 'shopkeeper', 'حبر كتابة', 'workshop', OIL1, 'consumable'),
  // ── 12. موظف استقبال الفندق (7) — visible: the guest register, the big key.
  R('guest_register', 'hotel_receptionist', 'سجل ضيوف', 'workshop', CLOTH1, 'wearing', true),
  R('room_key', 'hotel_receptionist', 'مفتاح غرفة كبير', 'blacksmith', IRON1, 'permanent', true),
  R('reception_bell', 'hotel_receptionist', 'جرس استقبال', 'blacksmith', COPPER1, 'permanent'),
  R('desk_writing_set', 'hotel_receptionist', 'قلم ومحبرة مكتبية', 'workshop', WOOD1, 'wearing'),
  R('booking_paper', 'hotel_receptionist', 'أوراق وملفات حجز', 'workshop', CLOTH1, 'consumable'),
  R('wall_clock', 'hotel_receptionist', 'ساعة حائط', 'carpenter', WOOD1, 'permanent'),
  R('key_cabinet', 'hotel_receptionist', 'خزانة مفاتيح', 'carpenter', WOOD1, 'permanent'),
  // ── 13. عامل نظافة الفندق (7) — visible: the broom, the bucket in hand.
  R('broom', 'hotel_cleaner', 'مكنسة', 'carpenter', WOOD1, 'wearing', true),
  R('cleaning_bucket', 'hotel_cleaner', 'دلو وممسحة', 'blacksmith', IRON1, 'wearing', true),
  R('soap', 'hotel_cleaner', 'صابون تنظيف', 'workshop', OIL1, 'consumable'),
  R('cleaning_cloths', 'hotel_cleaner', 'قماش تنظيف', 'weaver', CLOTH1, 'consumable'),
  R('duster', 'hotel_cleaner', 'منفضة غبار', 'carpenter', WOOD1, 'wearing'),
  // The reference counts lamp + its oil as ONE row: the lamp is forged
  // once, its oil is the recurring part of the same kit.
  R('cleaner_lamp', 'hotel_cleaner', 'مصباح وزيت مصباح', 'blacksmith', [{ resource: 'iron', amount: 1 }, { resource: 'oil', amount: 1 }], 'wearing'),
  R('laundry_basket', 'hotel_cleaner', 'سلة غسيل', 'workshop', WOOD1, 'wearing'),
  // ── 14. الطبّاخ (9) — visible: the big knife, the ladle.
  R('chef_knife', 'cook', 'سكين طبخ كبير', 'blacksmith', IRON1, 'wearing', true),
  R('ladle', 'cook', 'مغرفة', 'blacksmith', IRON1, 'wearing', true),
  R('cooking_pot', 'cook', 'قدر طبخ كبير', 'blacksmith', [{ resource: 'iron', amount: 2 }], 'permanent'),
  R('frying_pan', 'cook', 'مقلاة', 'blacksmith', IRON1, 'wearing'),
  R('cutting_board', 'cook', 'لوح تقطيع', 'carpenter', WOOD1, 'wearing'),
  R('oven_spatula', 'cook', 'ملعقة فرن / مجرفة خبز صغيرة', 'carpenter', WOOD1, 'wearing'),
  R('cook_scales', 'cook', 'ميزان مطبخ', 'blacksmith', [{ resource: 'iron', amount: 1 }, { resource: 'copper', amount: 1 }], 'permanent'),
  R('strainer', 'cook', 'مصفاة', 'blacksmith', IRON1, 'wearing'),
  R('storage_jars', 'cook', 'جرار تخزين فخارية', 'workshop', STONE1, 'wearing'),
  // ── 15. البنّاء (9) — visible: the trowel in his hand.
  R('trowel', 'builder', 'مسطرين', 'blacksmith', IRON1, 'wearing', true),
  R('builder_hammer', 'builder', 'مطرقة بناء', 'blacksmith', IRON1, 'wearing'),
  R('plumb_line', 'builder', 'خيط ميزان / شاقول', 'blacksmith', IRON1, 'wearing'),
  R('level', 'builder', 'ميزان استواء', 'carpenter', WOOD1, 'permanent'),
  R('mortar_trough', 'builder', 'حوض ملاط / مونة', 'carpenter', WOOD2, 'wearing'),
  R('brick_tongs', 'builder', 'ملقط طوب', 'blacksmith', IRON1, 'wearing'),
  R('builder_tape', 'builder', 'شريط قياس بناء', 'weaver', CLOTH1, 'wearing'),
  R('scaffold_planks', 'builder', 'سقالات وألواح خشبية', 'carpenter', WOOD2, 'wearing'),
  R('builder_sponge', 'builder', 'إسفنجة بناء', 'workshop', CLOTH1, 'wearing'),
  // ── 16. نحّات الحجر / عامل المحجر (8) — visible: hammer and chisel.
  R('mason_hammer', 'stone_mason', 'مطرقة نحت', 'blacksmith', IRON1, 'wearing', true),
  R('stone_chisels', 'stone_mason', 'أزاميل حجر', 'blacksmith', IRON1, 'wearing', true),
  R('stone_saw', 'stone_mason', 'منشار حجر', 'blacksmith', IRON1, 'wearing'),
  R('stone_wedges', 'stone_mason', 'أسافين حديدية للشقّ', 'blacksmith', IRON1, 'permanent'),
  R('stone_brush', 'stone_mason', 'فرشاة حجر', 'carpenter', WOOD1, 'wearing'),
  R('stone_square', 'stone_mason', 'زاوية نحّات', 'blacksmith', IRON1, 'permanent'),
  R('lifting_rope', 'stone_mason', 'حبل رفع أحجار', 'workshop', CLOTH1, 'wearing'),
  R('dust_mask', 'stone_mason', 'قناع غبار قماشي', 'weaver', CLOTH1, 'wearing'),
  // ── 17. الطحّان (6) — visible: the sample scoop (the flour sack is his load, not a tool).
  R('millstone', 'miller', 'حجر رحى', 'workshop', [{ resource: 'stone', amount: 2 }], 'permanent'),
  R('sample_scoop', 'miller', 'مغرفة عينات / معايرة', 'carpenter', WOOD1, 'wearing', true),
  R('grain_sieve', 'miller', 'غربال حبوب', 'carpenter', WOOD1, 'wearing'),
  R('flour_shovel', 'miller', 'مجرفة دقيق', 'carpenter', WOOD1, 'wearing'),
  R('mill_brush', 'miller', 'فرشاة تنظيف الرحى', 'carpenter', WOOD1, 'wearing'),
  R('mill_scales', 'miller', 'ميزان طاحونة', 'blacksmith', [{ resource: 'iron', amount: 1 }, { resource: 'copper', amount: 1 }], 'permanent'),
  // ── 18. الفخراني (6) — visible: a finished piece in his hand.
  R('potter_wheel', 'potter', 'عجلة فخراني دوّارة', 'carpenter', WOOD2, 'permanent'),
  R('pottery_kiln', 'potter', 'فرن فخار', 'carpenter', [{ resource: 'stone', amount: 2 }, { resource: 'wood', amount: 1 }], 'permanent'),
  R('clay_knife', 'potter', 'سكين طين', 'blacksmith', IRON1, 'wearing'),
  R('shaping_tools', 'potter', 'أدوات تشكيل خشبية', 'carpenter', WOOD1, 'wearing'),
  R('pigments', 'potter', 'أصباغ ودهانات فخارية', 'workshop', OIL1, 'consumable'),
  R('potter_jar', 'potter', 'جرار وأوانٍ فخارية جاهزة', 'workshop', STONE1, 'wearing', true),
];

export function recipesForProfession(professionId: string): ToolRecipe[] {
  return TOOL_RECIPES.filter((r) => r.professionId === professionId);
}

export function recipesByMaker(maker: ToolMaker): ToolRecipe[] {
  return TOOL_RECIPES.filter((r) => r.maker === maker);
}

export function toolRecipeById(id: string): ToolRecipe | undefined {
  return TOOL_RECIPES.find((r) => r.id === id);
}
