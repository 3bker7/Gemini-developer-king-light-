import type {
  ResourceKey,
  ShortageReason,
  ThemeCategory,
  ThemeId,
  TradedResourceKey,
} from './types';

export const STRINGS = {
  appName: 'نور الشعب',
  dayLabel: (day: number) => `اليوم ${day}`,
  goldLabel: 'الذهب',
  foodTotalLabel: 'إجمالي الطعام',
  populationLabel: 'السكان',
  satisfactionLabel: 'الرضا',
  reputationLabel: 'السمعة',
  bourseButton: 'البورصة',
  settingsButton: 'الإعدادات',
  level2ReadyBanner: 'ترقية للمستوى 2',
  level3ReadyBanner: 'إنجاز المستوى 2',
  levelTitles: {
    1: 'المستوى 1: البداية',
    2: 'المستوى 2: أول مدينة',
  } as Record<1 | 2, string>,

  categories: {
    food: 'الغذاء والزراعة',
    mines: 'المناجم والموارد',
    industry: 'البناء والصناعة',
    trade: 'الاستثمار والتجارة',
    welfare: 'الرفاهية والمجتمع',
  } as Record<ThemeCategory, string>,

  resources: {
    fish: 'السمك',
    crops: 'الخضروات',
    wheat: 'القمح',
    flour: 'الدقيق',
    fruit: 'الفواكه',
    lamb: 'لحم الغنم',
    beef: 'لحم البقر',
    bread: 'الخبز',
    wood: 'الخشب',
    water: 'المياه',
    stone: 'الحجر',
    iron: 'الحديد',
    copper: 'النحاس',
    goldOre: 'خام الذهب',
    gem: 'الأحجار الكريمة',
    tools: 'الأدوات',
    jewelry: 'المجوهرات',
    oil: 'البترول',
    cotton: 'القطن',
    // Chain Step 3, chain-plan element 4 (flax): the bourse ticker and
    // the advisor name the second fiber by its own name.
    flax: 'الكتان',
    cloth: 'القماش',
    clothes: 'الملابس',
    // Chain Step 3, chain-plan element 5 (leather → shoes): the hide
    // is the pasture's byproduct, leather the tannery's craft, shoes
    // what the citizen wears.
    hide: 'الجلد الخام',
    leather: 'الجلد المدبوغ',
    shoes: 'الأحذية',
  } as Record<ResourceKey, string>,

  themes: {
    palace: {
      name: 'قصر الحاكم',
      summary: 'قلب المملكة ومقر الحكم ومنطلق الحراس. لا يمكن هدمه.',
    },
    wheat_farm: {
      name: 'مزرعة قمح',
      summary: 'تنتج 3 قمح كل 90 ثانية وتستهلك 1 مياه. يبقى القمح في مخزن المزرعة حتى يحمله العمال إلى الطاحونة أو مخزن المملكة.',
    },
    farm: {
      name: 'مزرعة خضروات',
      summary: 'تنتج 3 خضروات كل 90 ثانية وتستهلك 1 مياه.',
    },
    orchard: {
      name: 'بستان فواكه',
      summary: 'ينتج 3 فواكه كل 150 ثانية ويزيد تنوع الطعام.',
    },
    pasture: {
      name: 'مرعى',
      summary: 'ينتج 2 لحوم كل 120 ثانية ويستهلك 1 خضروات.',
    },
    sea: {
      name: 'بحر صيد',
      summary: 'ينتج 2 سمك كل 60 ثانية ويمنح ترفيهاً للبيوت المجاورة.',
    },
    well: {
      name: 'بئر ماء',
      summary: 'ينتج 3 مياه كل 45 ثانية دون الحاجة لعمال.',
    },
    bakery: {
      name: 'مخبز',
      summary: 'يخبز 1 دقيق + 1 مياه إلى 2 خبز كل 60 ثانية. يحتاج دقيقاً تصله من الطاحونة بحمل العمال.',
    },
    mill: {
      name: 'طاحونة',
      summary: 'تطحن 2 قمح إلى 2 دقيق كل 75 ثانية بطاحن واحد. يصلها القمح من مزارع القمح بحمل العمال، ويرحل دقيقها إلى المخابز.',
    },
    restaurant: {
      name: 'مطعم',
      summary: 'يطبخ الطبّاخ 1 خبز + 1 لحم + 1 مياه من مخزن المملكة إلى 2 وجبة كل 60 ثانية، ويأكل المواطنون الوجبات الحقيقية من مخزن المطعم — لا أطباق من الهواء.',
    },
    cafe: {
      name: 'مقهى',
      summary: 'يُحضّر 1 خضروات + 1 مياه من مخزن المملكة إلى 2 مشروب كل 45 ثانية، ويشرب المواطنون من مخزن المقهى الحقيقي.',
    },
    cotton_farm: {
      name: 'مزرعة قطن',
      summary: 'تنتج 3 قطن كل 90 ثانية بسقيها من مياه المملكة، ويرحل القطن على ظهور العمال إلى ورش النسيج.',
    },
    flax_farm: {
      name: 'مزرعة كتان',
      summary: 'تنتج 3 كتان كل 75 ثانية بسقيها من مياه المملكة — محصول أسرع وأرخص من القطن — ويرحل الكتان على ظهور العمال إلى ورش النسيج.',
    },
    weaver: {
      name: 'ورشة نسيج',
      summary: 'ينسج النسّاج (عامل واحد) على النول 2 قطن إلى 2 قماش كل 75 ثانية، ويرحل القماش إلى مصنع الملابس.',
    },
    clothing_factory: {
      name: 'مصنع ملابس',
      summary: 'يخيط الخيّاط (عامل واحد) 2 قماش إلى 2 ملابس كل 90 ثانية، وترحل الملابس إلى محلات الملابس ليبتاعها المواطنون.',
    },
    // Chain Step 3, chain-plan element 5 (leather → shoes): the tannery
    // tans the pasture's byproduct hide into leather; the shoe workshop
    // is the clothing factory's twin craft.
    tannery: {
      name: 'الدباغة',
      summary: 'يدبغ الدبّاغ (عامل واحد) 2 جلد خام وماء إلى 2 جلد مدبوغ كل 90 ثانية — الجلد يأتي من ذبح المرعى لا من العدم — ويرحل الجلد المدبوغ إلى ورش الأحذية.',
    },
    shoe_workshop: {
      name: 'ورشة أحذية',
      summary: 'يصنع صانع الأحذية (عامل واحد) 2 جلد مدبوغ إلى 2 حذاء كل 90 ثانية، وترحل الأحذية إلى محلات الملابس ليرتديها المواطنون.',
    },
    // Chain Step 3, chain-plan element 6 (iron/tools): the smith works
    // metal only, the carpenter wood only — the summaries say exactly
    // what THEMES/CHAIN_RECIPES do.
    blacksmith: {
      name: 'ورشة الحدّاد',
      summary: 'يطرق الحدّادان (عاملان) 1 حديد من مخزن المملكة إلى 2 أداة كل 120 ثانية — لا يلمس الخشب أبداً — وترحل الأدوات إلى مخزن المملكة، ويصون الحدّاد عدّة أماكن العمل كل شهر برسوم قانون الأسعار.',
    },
    carpenter: {
      name: 'المنجرة',
      summary: 'يصنع النجّار (عامل واحد) 2 خشب من مخزن المملكة إلى 1 أداة كل 100 ثانية — لا يلمس الحديد أبداً — وترحل الأدوات إلى مخزن المملكة، ويصون النجّار عدّة أماكن العمل كل شهر برسوم قانون الأسعار.',
    },
    clothing_shop: {
      name: 'محل ملابس',
      summary: 'يبيع التاجر (عامل واحد) الملابس التي تصله من المصنع للمواطنين بأموالهم الحقيقية — ما يبتاعه المواطن يلبسه فعلاً.',
    },
    forest: {
      name: 'غابة أخشاب',
      summary: 'تنتج 2 خشب كل 75 ثانية وتحتاج عاملاً واحداً.',
    },
    quarry: {
      name: 'محجر حجر',
      summary: 'ينتج 2 حجر كل 100 ثانية للبناء والصناعة.',
    },
    iron_mine: {
      name: 'منجم حديد',
      summary: 'ينتج 2 حديد كل 140 ثانية. يُبنى على الأرض الصخرية فقط.',
    },
    copper_mine: {
      name: 'منجم نحاس',
      summary: 'ينتج 2 نحاس كل 150 ثانية. يُبنى على الأرض الصخرية فقط.',
    },
    gold_mine: {
      name: 'منجم ذهب',
      summary: 'ينتج 1 خام ذهب كل 200 ثانية. يُبنى على الأرض الصخرية فقط.',
    },
    gem_mine: {
      name: 'منجم أحجار كريمة',
      summary: 'ينتج 1 أحجار كريمة كل 260 ثانية. يُبنى على الأرض الصخرية فقط.',
    },
    oil_well: {
      name: 'بئر بترول',
      summary: 'ينتج 2 بترول كل 180 ثانية ويُباع بسعر مرتفع في البورصة.',
    },
    house: {
      name: 'بيت',
      summary: 'يؤوي 5 من السكان في نصف مكعب.',
    },
    warehouse_bldg: {
      name: 'مخزن المدينة',
      summary: 'يوسّع سعة تخزين مخزن المملكة (+500 لكل سلعة) ويعمل فيه عامل واحد.',
    },
    workshop: {
      name: 'ورشة',
      summary: 'تحوّل 1 حديد + 1 خشب إلى 2 أدوات كل 150 ثانية.',
    },
    jeweler: {
      name: 'صائغ مجوهرات',
      summary: 'يحوّل 1 خام ذهب + 1 حجر كريم إلى 1 مجوهرات كل 240 ثانية.',
    },
    shop: {
      name: 'محل تجاري',
      summary: 'يبيع السلع للمواطنين ويمنح ترفيهاً (+15) — الدخل من مشتريات المواطنين.',
    },
    grand_market: {
      name: 'سوق المدينة',
      summary: 'يرفع أسعار البيع في البورصة بنسبة +10% للمملكة ويمنح ترفيهاً (+15).',
    },
    trade_office: {
      name: 'مكتب تجارة',
      summary: 'يخفض أسعار الشراء في البورصة بنسبة 5%.',
    },
    hotel: {
      name: 'فندق',
      summary: 'يستقبل المواطنين الأثرياء للإقامة والترفيه — الدخل من مشتريات المواطنين.',
    },
    mosque: {
      name: 'مسجد',
      summary: 'يساهم في ترفيه المملكة وطمأنينتها (+30 ضمن حدّ الترفيه الكلي) عند وجود مسجد واحد على الأقل، ويزوره السكان يومياً.',
    },
    theater: {
      name: 'مسرح',
      summary: 'يمنح +30 ترفيهاً للمملكة ويحتاج عاملين.',
    },
    garden: {
      name: 'حديقة عامة',
      summary: 'متنفس هادئ يستريح فيه السكان والأطفال في يومهم.',
    },
    clinic: {
      name: 'عيادة',
      summary: 'تعالج المرضى بدواء من مخزونها وبطبيب مقابل رسوم علاج، وترفع صحة السكان شهرياً، وتقلّص خسارة السكان إلى النصف عند تراجع الأحوال.',
    },
    school: {
      name: 'مدرسة',
      summary: 'تعلّم الأطفال من 6 إلى 13 سنة شهرياً فترفع ذكاءهم ومهارتهم، وتسرّع نمو السمعة بمقدار 1.5 ضعف، ويزورها الأطفال.',
    },
    cemetery: {
      name: 'مقبرة',
      summary: 'أرض وقف لدفن موتى المملكة: 30 قبراً في القطعة الواحدة، لكل متوفى قبر باسمه من السجل الأبدي، ويزوره أهله وأحباؤه.',
    },
  } as Record<ThemeId, { name: string; summary: string }>,

  footprint: {
    full: '1 مكعب',
    half: 'نصف مكعب',
  },

  buildDock: {
    title: 'قائمة البناء',
    cancelBuild: 'إلغاء البناء',
    activeHint: (themeName: string) => `انقر على أرضك لوضع: ${themeName}`,
    goldUnit: 'ذهب',
    workersNeeded: (n: number) => (n === 0 ? 'بدون عمال' : `${n} عمال`),
    rockyOnlyTag: 'أرض صخرية فقط',
    level2LockedCat: 'تُفتح في المستوى 2',
    flyToRocky: 'أقرب أرض صخرية',
    flyToProducer: (resName: string) => `اذهب لإنتاج ${resName}`,
    selectProducer: (themeName: string) => `ابنِ ${themeName}`,
    noRockyFound: 'لا توجد أرض صخرية قريبة حالياً',
  },

  inspector: {
    tabInfo: 'المملكة',
    tabBourse: 'البورصة',
    cubeTitle: (row: number, col: number) => `أرض (${row + 1} ، ${col + 1})`,
    closeSelection: 'العودة للملخص',
    ownedSand: 'أرض مملوكة',
    ownedSandHint: 'اختر مبنى من قائمة البناء لوضعه هنا.',
    rockyBadge: 'أرض صخرية — صالحة للمناجم',
    neutralSand: 'صحراء محايدة',
    neutralAdjacentHint: 'ملاصقة لأرضك ويمكنك شراؤها لتوسيع المملكة.',
    neutralFarHint: 'توسّع نحو الأراضي المجاورة أولاً للوصول إلى هذه المنطقة.',
    buyCubeAction: (cost: number) => `شراء الأرض (${cost} ذهب)`,
    distancePriceNote: (dist: number) =>
      `السعر يزداد مع البعد عن قصر الحاكم (المسافة: ${dist})`,
    notEnoughGold: 'الذهب غير كافٍ',
    villageTitle: (name: string) => `قرية مستقلة — ${name}`,
    villageDesc:
      'تنضم هذه القرية لمملكتك مجاناً وطوعاً عند مجاورتها لأرضك وبقاء السمعة 55 أو أكثر ليومين كاملين.',
    villageProgress: (days: number, required: number) =>
      `تقدم الانضمام الطوعي: ${days} / ${required} يوم`,
    villageNeedAdjacent: 'وسّع أرضك حتى تلامس هذه القرية لبدء كسب ولائها.',
    villageNeedRep: 'ارفع سمعتك إلى 55 على الأقل لكسب ولاء القرية.',
    palaceTitle: 'قصر الحاكم',
    palaceTerritory: 'مساحة المملكة',
    palaceCubesUnit: 'قطعة أرض',
    palaceVillagesJoined: 'القرى المنضمة طوعاً',
    palaceNonDemolishable: 'معلم دائم لا يمكن هدمه.',
    slotPrimary: 'النصف الأول',
    slotSecondary: 'النصف الثاني',
    emptyHalf: 'مساحة فارغة — يمكن إضافة مبنى نصف مكعب آخر بجانبه.',
    cycleLabel: 'دورة الإنتاج',
    secondsRemaining: (s: number) => `${s} ثانية متبقية`,
    outputPerCycle: (amount: number, resourceName: string) =>
      `ينتج ${amount} ${resourceName} في كل دورة`,
    houseCapacityLabel: (cap: number) => `يؤوي ${cap} من السكان`,
    seaAdjacencyBonus: (pct: number, neighbors: number) =>
      neighbors > 0
        ? `مكافأة تجاور البحار: +${pct}% (${neighbors} مجاور)`
        : 'ضع بحراً مجاوراً لزيادة إنتاج السمك +25% لكل بحر.',
    seaEntertainmentNote: 'يمنح +25 ترفيهاً عند مجاورته لبيت.',
    unstaffedBadge: 'لا يوجد عمال',
    // Chain Step 3, element 0 (meat split): the pasture's herd is the
    // player's visible choice — the kind cooked, the price the bourse
    // pays, and the herd on the ground are one fact.
    pastureHerdLabel: (animalAr: string) => `القطيع: ${animalAr}`,
    pastureSheep: 'أغنام — لحم غنم',
    pastureCattle: 'أبقار — لحم بقر',
    pastureConvertToCattle: 'تحويل القطيع إلى أبقار',
    pastureConvertToSheep: 'تحويل القطيع إلى أغنام',
    pastureConvertCost: 'التحويل يعيد دورة الإنتاج الحالية إلى الصفر (القطيع القديم يرحل).',
    unstaffedDetail: 'الإنتاج متوقف لعدم توفر عدد كافٍ من السكان للعمل.',
    shortages: {
      no_water: 'الإنتاج 0 — لا توجد مياه كافية في مخزن المملكة.',
      no_crops: 'الإنتاج 0 — لا توجد خضروات كافية في مخزن المملكة.',
      no_wheat: 'الإنتاج 0 — لا يوجد قمح كافٍ في مخزن الطاحونة.',
      no_flour: 'الإنتاج 0 — لا يوجد دقيق كافٍ في مخزن المخبز.',
      no_bread_protein: 'الإنتاج 0 — يتطلب 1 خبز و 1 لحم (غنم أو بقر) في مخزن المملكة.',
      no_iron_wood: 'الإنتاج 0 — يتطلب 1 حديد و 1 خشب في مخزن المملكة.',
      no_gold_gem: 'الإنتاج 0 — يتطلب 1 خام ذهب و 1 أحجار كريمة.',
      no_surplus_food: 'متوقف مؤقتاً — لا يوجد فائض طعام فوق حاجة السكان.',
    } as Record<Exclude<ShortageReason, null>, string>,
    demolish: 'هدم (لا يُسترد ثمن البناء — مخزون المبنى يعود إلى مخزن المملكة)',
  },

  people: {
    summaryTitle: 'أحوال الشعب',
    housingRatio: (pop: number, cap: number) => `${pop} / ${cap} سكن`,
    workersRatio: (employed: number, needed: number) =>
      `العمال: ${employed} / ${needed}`,
    hungerWarning: 'تنبيه جوع اليوم: الرضا محدد بحد أقصى 30 حتى يتوفر الطعام.',
    needsFood: 'الغذاء (45%) — من احتياجات المواطنين اليومية',
    needsWater: 'المياه (20%)',
    needsHousing: 'السكن (20%)',
    needsEntertainment: 'الترفيه والرفاهية (15%)',
    entertainmentSea: 'بحر مجاور لبيت (+25)',
    entertainmentShop: 'محل أو سوق مدينة (+15)',
    entertainmentTheater: 'مسرح (+30)',
    entertainmentMosque: 'مسجد (+30)',
    entertainmentVariety: 'تنوع الطعام (+15)',
    entertainmentCafe: 'مقهى (+10)',
    entertainmentRestaurant: 'مطعم (+15)',
    growthHintHigh: 'الرضا مرتفع: ستصل عائلات جديدة عند توفر سكن فارغ.',
    growthHintLow: 'الرضا منخفض: قد تغادر عائلات مع بداية اليوم الجديد.',
    growthHintLevel1Floor: 'حماية المستوى 1: لا ينخفض السكان عن 5.',
    reputationHint: 'متوسط بطيء للرضا يعكس مكانة حكمك.',
    schoolActiveHint: 'المدرسة تعلّم الأطفال شهرياً وتسرّع نمو السمعة بمقدار 1.5 ضعف.',
    clinicActiveHint: 'العيادة تعالج المرضى وتقلّص خسارة السكان إلى النصف.',
    dayRolloverHint: (secondsLeft: number) =>
      `نهاية اليوم بعد ${formatClock(secondsLeft)}`,
  },

  objectives: {
    title: 'الأهداف',
    rewardTag: (gold: number) => `+${gold} ذهب`,
    completedLabel: 'مكتمل',
    items: {
      build_sea: 'ابنِ بحراً',
      build_farm: 'ابنِ مزرعة',
      // Tier 4 (D1): the target is LEVEL_1_FOOD_TARGET (150) — the
      // label must say the real number (truth law).
      hold_30_food: 'اجمع 150 وحدة طعام',
      reach_60_satisfaction: 'ارفع الرضا إلى 60',
      reach_25_pop: 'الوصول إلى 25 من السكان',
      own_15_cubes: 'امتلاك 15 قطعة أرض',
      hold_200_gold: 'امتلاك 200 ذهب في وقت واحد',
      build_cemetery: 'ابنِ مقبرة لدفن الموتى بكرامة',
    } as Record<string, string>,
  },

  bourse: {
    title: 'البورصة',
    subtitle: 'تتغير الأسعار مرة كل يوم لعبة (ساعة حقيقية). سعر البيع نحو 70% من سعر الشراء ويُقرَّب لأسفل.',
    subtitleWorld: 'تتغير الأسعار مرة كل يوم حقيقي. سعر البيع نحو 70% من سعر الشراء ويُقرَّب لأسفل.',
    lockedHint: 'تُفتح البورصة عند الوصول إلى المستوى 2.',
    grandMarketActive: 'سوق المدينة مفعّل: أسعار البيع +10%',
    tradeOfficeActive: 'مكتب التجارة مفعّل: أسعار الشراء -5%',
    buyPrice: 'شراء',
    sellPrice: 'بيع',
    inStock: 'المخزون',
    buyAction: 'شراء',
    sellAction: 'بيع',
    maxLabel: 'الكل',
    defaultTicker:
      'البورصة: الأسواق مستقرة اليوم — تابع حركة الأسعار مع كل يوم جديد.',
    tickerUp: (resource: TradedResourceKey, pct: number) =>
      `البورصة: ارتفع سعر ${STRINGS.resources[resource]} بنسبة ${pct}% اليوم`,
    tickerDown: (resource: TradedResourceKey, pct: number) =>
      `البورصة: انخفض سعر ${STRINGS.resources[resource]} بنسبة ${pct}% اليوم`,
    tickerFlat: (resource: TradedResourceKey) =>
      `البورصة: استقر سعر ${STRINGS.resources[resource]} دون تغير كبير اليوم`,
    tickerVillageJoined: (villageName: string) =>
      `انضمت قرية ${villageName} إلى مملكتك طوعاً وأصبح أهلها جزءاً من شعبك`,
    // Mega-audit Tier 6 (F5): the bourse remembers 7 days — volume is
    // shown, the 7-day move is shown, and the advisor's §7.4 advice
    // speaks only from the engine's own anchor (base price) with its
    // honesty note attached.
    volumeLine: (bought: number, sold: number) =>
      `تداول اليوم: شراء ${bought} · بيع ${sold}`,
    sevenDayLabel: 'خلال ٧ أيام',
    adviceBuy: (resource: TradedResourceKey, pctBelowBase: number) =>
      `نصيحة البورصة: سعر ${STRINGS.resources[resource]} أدنى من قيمته الأساسية بنحو ${pctBelowBase}٪ والمخزون لا ينفد — اشتَرِ أو خزّن، ولا تبِع الآن`,
    adviceSell: (resource: TradedResourceKey, pctAboveBase: number) =>
      `نصيحة البورصة: سعر ${STRINGS.resources[resource]} أعلى من قيمته الأساسية بنحو ${pctAboveBase}٪ والمخزون يتراكم — بِع الآن قبل أن يعود السعر إلى أساسه`,
    adviceUrgentSell: (resource: TradedResourceKey) =>
      `نصيحة البورصة: مخزون ${STRINGS.resources[resource]} يتراكم منذ ثلاثة أيام بينما سعره يهبط — بِع تدريجياً ولا تنتظر، وتجنّب البيع دفعة واحدة حتى لا تضغط السعر أكثر`,
    adviceHonesty:
      'تنبيه صدق من مستشارك: نصيحة البورصة مبنية على القوة الوحيدة المؤكدة في حركة الأسعار — عودتها إلى قيمتها الأساسية عبر ٧ أيام. ضجيج السوق اليومي قد يبلغ ±٧٪، وهو أكبر من أي إشارة قصيرة، فلا توجد نصيحة أدق من هذه يمكن أن تصدق.',
  },

  // «السوق يعضّ بالدفتر»: the market-story / forensic log (4-ج) and the
  // scarcity band state (12-أ). Every line below is composed from
  // measured engine values at the moment of the event — the log is the
  // market explaining itself from the ledger, never a story generator.
  marketStory: {
    title: 'سجل السوق — لماذا تحركت الأسعار؟',
    empty: 'لا أحداث سوق كبيرة مسجلة بعد — حين يتحرك سعر بقوة أو تشحّ سلعة أو يتعثر عمل، يُكتب سببه الحقيقي هنا.',
    coverLabel: (days: number) => `التغطية: ${days} يوم`,
    ceilingLabel: (mult: number) => `سقف الندرة: ×${mult}`,
    priceMoveUp: (resource: TradedResourceKey, from: number, to: number, pct: number) =>
      `قفز سعر ${STRINGS.resources[resource]} من ${from} إلى ${to} ذهب (+${pct}٪)`,
    priceMoveDown: (resource: TradedResourceKey, from: number, to: number, pct: number) =>
      `هبط سعر ${STRINGS.resources[resource]} من ${from} إلى ${to} ذهب (${pct}٪)`,
    scarcity: (resource: TradedResourceKey, coverDays: number, ceiling: number) =>
      `شحّ ${STRINGS.resources[resource]}: مخزون المملكة يغطي ${coverDays} يوم فقط — اتسع سقف سعره إلى ×${ceiling}`,
    illiquid: (ownerName: string) =>
      `عمل ${ownerName} دخل حالة «ضيق السيولة»: نقدُه لا يغطي أجورَه وكلفةَ دورته القادمة`,
    insolvent: (ownerName: string) =>
      `عمل ${ownerName} دخل حالة «الإعسار»: صافيه سالب لثلاثة أيام متتالية — تبدأ التصفية`,
    liquidated: (ownerName: string, saleTotal: number, debtsPaid: number) =>
      `صُفّي عمل ${ownerName} بسعر السوق: بيع المخزون بـ${saleTotal} ذهب، وسُددت الأجور المتأخرة أولاً (${debtsPaid} ذهب)`,
  },

  // Mega-audit Tier 6 (conversation SEED): lines composed from real
  // state by conversations.ts. Openers carry the fact (with its real
  // numbers); replies vary by the LISTENER's real traits (a generous
  // listener answers helpfully, a sly one evasively); closers follow
  // the conversation's real effect on the pair's bond.
  conversations: {
    title: 'دفتر المحادثات',
    empty: 'لا محادثات مسجلة بعد — يتحدث الناس حين يجتمعون في عمل أو مجلس.',
    topicLabels: {
      prices: 'حديث السوق',
      vacancy_job: 'فرصة عمل',
      vacancy_home: 'سكن شاغر',
      health: 'سؤال عن الصحة',
      king: 'حديث عن الملك',
      work: 'حديث العمل',
    } as Record<string, string>,
    openers: {
      pricesUp: (resourceAr: string, price: number, pct: number) =>
        `سمعت أن سعر ${resourceAr} ارتفع إلى ${price} ذهب — زاد ${pct}٪ عن قيمته الأساسية.`,
      pricesDown: (resourceAr: string, price: number, pct: number) =>
        `سمعت أن سعر ${resourceAr} انخفض إلى ${price} ذهب — نقص ${pct}٪ عن قيمته الأساسية.`,
      vacancyJob: (themeAr: string) =>
        `يوجد مكان عمل شاغر في ${themeAr} لم يُشغَل بعد — والباحثون عن عمل كثر.`,
      vacancyHome: () =>
        'توجد بيوت شاغرة في المملكة، وبعض الأسر ما زالت تنتظر دورها في السكن.',
      health: (diseaseAr: string) =>
        `أمرّ بأيام صعبة — أصابني ${diseaseAr} ولم أتعافَ بعد.`,
      kingPositive: () =>
        'بصراحة، أنا راضٍ عن حال المملكة هذه الأيام — الأمور تمشي في طريقها.',
      kingNegative: () =>
        'بصراحة، حال المملكة لا يعجبني — الأمور أصعب مما ينبغي أن تكون.',
      workSkilled: (themeAr: string, level: number) =>
        `أعمل في ${themeAr} منذ زمن، ومهارتي فيها بلغت ${level} من ١٠٠ — الخبرة تفرق فعلاً.`,
      workLearning: (themeAr: string) =>
        `أعمل في ${themeAr} — ما زلت أتعلم أساسيات المهنة يوماً بعد يوم.`,
      workJobless: () =>
        'ما زلت أبحث عن عمل — كل يوم بلا شغل أثقل من الذي قبله.',
    },
    replies: {
      prices: {
        helpful: 'سأخبر أهل بيتي — الأسعار تهم كل بيت في المملكة.',
        plain: 'السوق هكذا دائماً: يوم فوق ويوم تحت.',
        evasive: 'لا أحب الخوض في الأسعار… كل واحد وحظه.',
      },
      vacancy_job: {
        helpful: 'سأدلّ من يبحث عن عمل على هذا المكان — الخبر النافع لا يُحبس.',
        plain: 'أتمنى أن يجد المكان من يشغله.',
        evasive: 'وما دخلي أنا؟ ليتني أملك واسطة لنفسي أولاً.',
      },
      vacancy_home: {
        helpful: 'سأخبر الأسرة التي تنتظر في طابور الإسكان.',
        plain: 'السكن نعمة — من يسكن يستقر قلبه.',
        evasive: 'بيوت شاغرة وناس تنتظر… تعبت من هذا الكلام.',
      },
      health: {
        helpful: 'سلامتك قبل كل شيء — لو احتجت أي شيء فبابي مفتوح.',
        plain: 'شفاك الله — الراحة نصف العلاج.',
        evasive: 'كلنا تعبانون في هذه الأيام… الله يعين الجميع.',
      },
      king: {
        helpful: 'الكلام الصادق عن الحال يصلح المملكة أكثر من المدح.',
        plain: 'الله يصلح الحال للجميع.',
        evasive: 'اخفض صوتك قليلاً… هذه مواضيع لا تُقال بصوت عالٍ.',
      },
      work: {
        helpful: 'المهارة تأتي بالممارسة — استمر وسترى الفرق.',
        plain: 'العمل رزق وعبادة في آن واحد.',
        evasive: 'أنا أعمل ما يُطلب مني فقط، لا أكثر.',
      },
    } as Record<string, { helpful: string; plain: string; evasive: string }>,
    closers: {
      warm: 'حديثك يريح القلب — سررت بلقائك.',
      neutral: 'إلى اللقاء إذن، ودمت بخير.',
      cold: '…حسناً، لكل واحد رأيه في النهاية.',
    },
  },

  toasts: {
    // Mega-audit Tier 3 anti-cheat: shown when a hand-edited save is
    // rejected at load. Plain player language — no technical terms.
    saveTamperedNotice:
      'اكتشفنا تعديلًا غير صالح في ملف الحفظ، فلم نقبله حفاظًا على عدل اللعبة — بدأت مملكة جديدة، ونسخة من الملف محفوظة للمراجعة.',
    newFamilies: 'وصلت عائلات جديدة',
    familiesLeft: 'غادرت عائلات بسبب سوء الأحوال',
    hungerOccurred: 'أرفف الغذاء لا تكفي — الشعب يعاني من الجوع؛ افتح المستشار لترى الحلقة المكسورة وسببها',
    // Tier 4 (D1): the founding lesson — the buffer is visible in the
    // stores, its days are computed from the real endowment.
    foundingMission: (days: number) =>
      `بدأت مملكتك بمخزون طعام يكفي نحو ${days} أيام — مهمتك الأولى: ابنِ مصدر طعام (مزرعة أو بحر) قبل أن ينفد.`,
    objectiveCompleted: (label: string, reward: number) =>
      reward > 0
        ? `تم إنجاز الهدف: ${label} (+${reward} ذهب)`
        : `تم إنجاز الهدف: ${label}`,
    villageJoined: (name: string) =>
      `انضمت قرية ${name} إلى مملكتك طوعاً! (+2 بيت مجاناً)`,
    level2Unlocked: 'تهانينا! فُتح المستوى 2: أول مدينة — اضغط على الترقية للتفاصيل',
    level2Completed: 'أنجزت أهداف المستوى 2! اضغط على الإنجاز للتفاصيل',
    cubePurchased: 'تم شراء أرض جديدة وتوسيع حدود المملكة',
    notEnoughGold: 'لا يوجد ذهب كافٍ لإتمام هذه العملية',
    notEnoughMaterials: 'المواد المطلوبة للبناء غير كافية في مخزن المملكة',
    rockyRequired: 'هذا المنجم يُبنى على الأرض الصخرية فقط',
    invalidPlacement: 'لا يمكن وضع هذا المبنى في هذا الموقع',
  },

  modals: {
    close: 'إغلاق',
    continuePlay: 'متابعة الحكم',
    awayTitle: 'بينما كنت غائباً',
    awaySubtitle: (durationText: string) =>
      `استمرت مملكتك في العمل لمدة ${durationText}.`,
    awayCappedNote: '(الحد الأقصى لفترة الغياب المحسوبة هو 90 يوماً في المملكة)',
    awayShopGold: 'ذهب من المحلات والمطاعم',
    awayResources: 'الموارد المنتجة',
    awayNoResources: 'لم تُنتج موارد إضافية أثناء الغياب.',
    awayPopulationChange: 'تغير السكان',
    awayBiggestMove: 'أكبر حركة في البورصة',
    awayNoMove: 'لم تتغير الأسعار خلال فترة الغياب.',
    level2Title: 'تهانينا! وصلت إلى المستوى 2',
    level2Subtitle: 'أول مدينة',
    level2Body:
      'أثبتّ جدارتك في بناء الأساس! أصبحت الآن متاحة لك جميع فئات البناء: المناجم والصناعة والتجارة والرفاهية وسوق البورصة لتنمية مدينتك.',
    level2Unlocks: [
      'المناجم والمحاجر والغابات لإنتاج الخشب والحجر والمعادن',
      'المخابز والبساتين والمطاعم والمقاهي والورش',
      'المسجد والمسرح والمدرسة والعيادة والحديقة العامة',
      'البورصة وسوق المدينة ومكتب التجارة',
    ],
    level3Title: 'أنجزت أهداف المستوى 2!',
    level3Subtitle: 'المستوى 3: مملكة بين الممالك',
    level3Body:
      'لقد ازدهرت أول مدينة لك! مملكتك الآن جزء من عالم مشترك فيه حكام آخرون: سفارات وتأشيرات بين الممالك، ومواطنون قد يرحلون إلى مملكة سمعتها أفضل — واصل تطوير مملكتك وكسب القرى المستقلة وضمّ الولايات.',
    settingsTitle: 'الإعدادات',
    soundLabel: 'المؤثرات الصوتية',
    soundOn: 'مفعّلة',
    soundOff: 'مكتومة',
    newGameTitle: 'بدء لعبة جديدة',
    newGameDesc: 'سيؤدي هذا إلى حذف تقدمك المحفوظ والبدء من جديد بـ 1,500 ذهب.',
    newGameButton: 'لعبة جديدة',
    newGameConfirmPrompt: 'هل أنت متأكد؟ لا يمكن التراجع عن حذف المملكة الحالية. الحفظ الذهبي يبقى محفوظًا كما هو — البداية الجديدة لا تمسّه.',
    newGameConfirmYes: 'نعم، ابدأ من جديد',
    newGameConfirmCancel: 'تراجع',
    goldenTitle: 'الحفظ الذهبي',
    goldenDesc:
      'نقطة رجوع آمنة لا يمسّها الحفظ التلقائي أبدًا. يمكنك تثبيت حالتك الحالية بنفسك، كما تُحفظ لقطة تلقائية عند بداية كل شهر جديد (لا تستبدل تثبيتك اليدوي أبدًا).',
    goldenNone: 'لا يوجد حفظ ذهبي بعد.',
    goldenKindManual: 'تثبيت يدوي',
    goldenKindAuto: 'لقطة شهرية تلقائية',
    goldenDayLabel: 'يوم المملكة',
    goldenRealDateLabel: 'تاريخ الحفظ الحقيقي',
    goldenPinButton: 'ثبّت الحالة الحالية كحفظ ذهبي',
    goldenRestoreButton: 'استعادة الحفظ الذهبي',
    goldenRestoreConfirmPrompt:
      'الاستعادة ستحذف كل تقدمك بعد هذا الحفظ وتعيد المملكة كما كانت يومه بالضبط. هل أنت متأكد؟',
    goldenRestoreConfirmYes: 'نعم، استعد الحفظ الذهبي',
    goldenRestoreDone: 'تمت استعادة الحفظ الذهبي',
    goldenTampered:
      'ملف الحفظ الذهبي معدّل أو تالف، فلا يمكن استعادته حفاظًا على عدل اللعبة.',
  },

  mobile: {
    inspectorButton: 'التفاصيل والأهداف',
    bourseButton: 'البورصة',
  },

  world3d: {
    recenterMap: 'العودة للمملكة',
    zoomIn: 'تقريب',
    zoomOut: 'تبعيد',
    webglFallbackTitle: 'تعذر تشغيل العرض ثلاثي الأبعاد',
    webglFallbackBody:
      'يبدو أن متصفحك لا يدعم العرض ثلاثي الأبعاد حالياً. لا يزال بإمكانك متابعة حالة مملكتك والأهداف والبورصة من القوائم الجانبية.',
  },
};

/**
 * Mega-audit Tier 5 (B9): the ONE name-fallback for player-facing labels.
 * Registries are complete today, so every current id resolves to its
 * Arabic name and behaviour is unchanged — but if a future id ever
 * reaches the UI before its Arabic name, the player sees a neutral
 * Arabic word, never the raw English enum (the pattern was previously
 * copy-pasted as `?? id` in at least five places).
 */
export type NameFallbackKind = 'theme' | 'objective' | 'resource';

const NAME_FALLBACK_AR: Record<NameFallbackKind, string> = {
  theme: 'مبنى',
  objective: 'هدف',
  resource: 'مورد',
};

export function nameOrFallbackAr(
  name: string | undefined,
  kind: NameFallbackKind
): string {
  return name ?? NAME_FALLBACK_AR[kind];
}

/**
 * Causes-UI sandbox (Chain-4 defect ع-8): display-layer translation
 * for engine text that embeds raw theme ids in «» quotes — the Mizan
 * profession-unemployment detector speaks «bakery» because its module
 * is purity-barred from importing this text layer. Replace every
 * exact «<themeId>» token with the theme's Arabic name; unknown ids
 * and unquoted text pass through untouched, so the helper can only
 * ever translate, never invent.
 */
export function translateQuotedThemeIds(textAr: string): string {
  let out = textAr;
  for (const [id, theme] of Object.entries(STRINGS.themes)) {
    const quoted = `«${id}»`;
    if (out.includes(quoted)) {
      out = out.split(quoted).join(`«${theme.name}»`);
    }
  }
  return out;
}

export function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatDurationArabic(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  if (hours > 0 && minutes > 0) {
    return `${hours} ساعة و ${minutes} دقيقة`;
  }
  if (hours > 0) {
    return `${hours} ساعة`;
  }
  return `${Math.max(1, minutes)} دقيقة`;
}
