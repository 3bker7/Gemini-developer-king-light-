// Graphics Round 2 — Named theme packages (حزم المظهر).
//
// Data-first registry: a package is pure data (id, Arabic name, which
// buildings it restyles, which ground skin and citizen-outfit palette it
// carries). The 3D layer reads this registry to pick a model variant; the
// game-logic layer never reads it, so a package can never change an outcome.
//
// Owner directive (احمد, 2026-11-29): every variant is labelled
// «<building name> — <package name>» wherever it appears, players switch
// freely during the testing period to compare and prune losers later, and
// ALL packages are FREE while testing lasts (price fields exist as data
// only; nothing is ever charged in this round).
//
// Citizen outfits follow the owner's standing rule: a package's outfit
// palette unlocks ONLY when the COMPLETE package is applied kingdom-wide
// (every covered building + the ground), never from single pieces.

import { STRINGS } from './strings';
import type { ThemeId } from './types';

export type PackageId = 'base' | 'pharaonic';
export type GroundSkinId = 'base_sand' | 'pharaonic_stone';
export type OutfitPaletteId = 'base' | 'pharaonic_linen';

export interface ThemePackage {
  id: PackageId;
  /** Arabic display name, e.g. «حزمة الفراعنة». */
  nameAr: string;
  taglineAr: string;
  /** Ground skin applied to the whole kingdom while this package is selected. */
  groundSkinId: GroundSkinId;
  /** Citizen outfit palette carried by this package (complete-package rule). */
  outfitPaletteId: OutfitPaletteId;
  /**
   * Per-building variant mapping: themeId -> the package whose model renders
   * for that building. A building absent from the map has no variant in this
   * package and falls back to the base model.
   */
  variants: Partial<Record<ThemeId, PackageId>>;
  /** Testing-period rule: everything is unlocked and free. */
  freeDuringTesting: true;
  /** Price data slot for the post-testing era; never charged in this round. */
  priceDiamonds: number;
}

export const PACKAGE_IDS: readonly PackageId[] = ['base', 'pharaonic'];

export const THEME_PACKAGES: Record<PackageId, ThemePackage> = {
  base: {
    id: 'base',
    nameAr: 'الحزمة الأساسية',
    taglineAr: 'مظهر المملكة الأصلي — تصميمات اللعبة الأساسية بما فيها قصر الجولة الأولى.',
    groundSkinId: 'base_sand',
    outfitPaletteId: 'base',
    // Chain Step 2 (completion plan 1أ+1ب): EVERY theme in the registry now
    // has a registered base variant — a distinct base design per building,
    // so the base package covers the whole kingdom, not five buildings.
    variants: {
      palace: 'base',
      wheat_farm: 'base',
      farm: 'base',
      orchard: 'base',
      pasture: 'base',
      sea: 'base',
      well: 'base',
      bakery: 'base',
      mill: 'base',
      restaurant: 'base',
      cafe: 'base',
      cotton_farm: 'base',
      flax_farm: 'base',
      weaver: 'base',
      clothing_factory: 'base',
      // Chain Step 3, chain-plan element 5 (leather → shoes): the
      // tannery and the shoe workshop are base-package buildings.
      tannery: 'base',
      shoe_workshop: 'base',
      // Chain Step 3, chain-plan element 6 (iron/tools): the smith and
      // the carpenter are base-package buildings.
      blacksmith: 'base',
      carpenter: 'base',
      clothing_shop: 'base',
      forest: 'base',
      quarry: 'base',
      iron_mine: 'base',
      copper_mine: 'base',
      gold_mine: 'base',
      gem_mine: 'base',
      oil_well: 'base',
      house: 'base',
      warehouse_bldg: 'base',
      workshop: 'base',
      jeweler: 'base',
      shop: 'base',
      grand_market: 'base',
      trade_office: 'base',
      hotel: 'base',
      mosque: 'base',
      theater: 'base',
      garden: 'base',
      clinic: 'base',
      school: 'base',
      cemetery: 'base',
    },
    freeDuringTesting: true,
    priceDiamonds: 0,
  },
  pharaonic: {
    id: 'pharaonic',
    nameAr: 'حزمة الفراعنة',
    taglineAr: 'حجر رملي وذهب ولازورد: بوابات صرحية ومسلات وقرص شمس على طراز مصر القديمة.',
    groundSkinId: 'pharaonic_stone',
    outfitPaletteId: 'pharaonic_linen',
    variants: {
      palace: 'pharaonic',
      house: 'pharaonic',
      mosque: 'pharaonic',
      shop: 'pharaonic',
      grand_market: 'pharaonic',
    },
    freeDuringTesting: true,
    priceDiamonds: 0,
  },
};

export const GROUND_SKIN_NAMES_AR: Record<GroundSkinId, string> = {
  base_sand: 'رمال الصحراء',
  pharaonic_stone: 'أرضية حجرية فرعونية',
};

/**
 * Buildings covered by the package system. Since Chain Step 2 this is
 * EVERY theme in the registry: the base package carries a registered
 * variant for all 41 (39 + blacksmith + carpenter, chain-plan
 * element 6), so every building displays its truthful «building —
 * package» name and can take part in per-building swaps. Non-base
 * packages still restyle only the subset in their own variants map
 * (the Pharaonic five); everywhere else they fall back to base.
 */
export const PACKAGE_COVERED_THEMES: readonly ThemeId[] = [
  'palace',
  'wheat_farm',
  'farm',
  'orchard',
  'pasture',
  'sea',
  'well',
  'bakery',
  'mill',
  'restaurant',
  'cafe',
  'cotton_farm',
  'flax_farm',
  'weaver',
  'clothing_factory',
  'tannery',
  'shoe_workshop',
  'blacksmith',
  'carpenter',
  'clothing_shop',
  'forest',
  'quarry',
  'iron_mine',
  'copper_mine',
  'gold_mine',
  'gem_mine',
  'oil_well',
  'house',
  'warehouse_bldg',
  'workshop',
  'jeweler',
  'shop',
  'grand_market',
  'trade_office',
  'hotel',
  'mosque',
  'theater',
  'garden',
  'clinic',
  'school',
  'cemetery',
];

/**
 * Graphics Round 3 — testing-period switch. While true, the Skins Store
 * grants ownership for 0 and every price label honestly reads
 * «مجاني — فترة التجربة». The Diamond price slots in the registry stay
 * data-only until the owner ends the testing period and flips this off.
 */
export const TESTING_FREE = true;

/** Persisted per-kingdom visual selection (presentation only, never logic). */
export interface VisualSelection {
  /** The package applied to the whole kingdom (ground + default variants). */
  packageId: PackageId;
  /** Per-building overrides: themeId -> package whose variant renders. */
  overrides: Partial<Record<ThemeId, PackageId>>;
  /**
   * Round 3 ownership: packages this player owns (recorded per player even
   * while claiming is free, because post-testing activation checks it).
   * The base package is always owned. Only owned packages can be activated.
   */
  ownedPackages: PackageId[];
}

export const DEFAULT_VISUAL_SELECTION: VisualSelection = {
  packageId: 'base',
  overrides: {},
  ownedPackages: ['base'],
};

export function isPackageId(value: unknown): value is PackageId {
  return value === 'base' || value === 'pharaonic';
}

/** Ownership is recorded state, never inferred from what is applied. */
export function isPackageOwned(
  selection: VisualSelection,
  packageId: PackageId
): boolean {
  return packageId === 'base' || selection.ownedPackages.includes(packageId);
}

/** Only owned packages may be applied kingdom-wide (base is always owned). */
export function canActivatePackage(
  selection: VisualSelection,
  packageId: PackageId
): boolean {
  return isPackageOwned(selection, packageId);
}

/** Only variants from owned packages may be swapped onto a building. */
export function canSetBuildingVariant(
  selection: VisualSelection,
  packageId: PackageId
): boolean {
  return isPackageOwned(selection, packageId);
}

/**
 * Claim a package in the store. While TESTING_FREE the charge is 0 and the
 * receipt is the free-testing label; ownership is recorded either way.
 * Pure: returns the same object when the claim changes nothing.
 */
export function claimPackage(
  selection: VisualSelection,
  packageId: PackageId
): VisualSelection {
  if (!isPackageId(packageId) || isPackageOwned(selection, packageId)) {
    return selection;
  }
  return {
    ...selection,
    ownedPackages: [...selection.ownedPackages, packageId],
  };
}

/** The amount a claim would charge right now (0 throughout testing). */
export function getClaimChargeDiamonds(pkg: ThemePackage): number {
  return TESTING_FREE ? 0 : pkg.priceDiamonds;
}

/** Truthful price label: never shows a Diamond price while testing is free. */
export function getPackagePriceLabelAr(pkg: ThemePackage): string {
  if (TESTING_FREE) return FREE_DURING_TESTING_LABEL_AR;
  return pkg.priceDiamonds > 0 ? `${pkg.priceDiamonds} ماسة` : 'مجاني';
}

/**
 * A preview selection is a throwaway VisualSelection the renderer may use
 * instead of the persisted one. It is NEVER dispatched, saved or claimed —
 * ending the preview restores the exact persisted selection.
 */
export function buildPackagePreviewSelection(
  current: VisualSelection,
  packageId: PackageId
): VisualSelection {
  return {
    packageId,
    overrides: {},
    ownedPackages: current.ownedPackages,
  };
}

export function buildPiecePreviewSelection(
  current: VisualSelection,
  themeId: ThemeId,
  packageId: PackageId
): VisualSelection {
  return {
    ...current,
    overrides: { ...current.overrides, [themeId]: packageId },
  };
}

function isThemeIdKey(value: string): value is ThemeId {
  return (PACKAGE_COVERED_THEMES as readonly string[]).includes(value);
}

/**
 * Hydrate-safe sanitizer: unknown package ids fall back to the base package,
 * unknown override keys/values are dropped, and any malformed input yields
 * the default selection. Never throws, never loses the rest of the save.
 */
export function sanitizeVisualSelectionOnHydrate(raw: unknown): VisualSelection {
  if (!raw || typeof raw !== 'object') {
    return { packageId: 'base', overrides: {}, ownedPackages: ['base'] };
  }
  const obj = raw as Record<string, unknown>;
  const packageId: PackageId = isPackageId(obj.packageId) ? obj.packageId : 'base';
  const overrides: Partial<Record<ThemeId, PackageId>> = {};
  const rawOverrides = obj.overrides;
  if (rawOverrides && typeof rawOverrides === 'object') {
    for (const [key, value] of Object.entries(rawOverrides as Record<string, unknown>)) {
      if (isThemeIdKey(key) && isPackageId(value)) {
        overrides[key] = value;
      }
    }
  }
  // Ownership: keep only known package ids, dedupe, base is always owned.
  // Old saves (Round 2 and earlier) have no ownership field and default to
  // owning the base package only — the store grants the rest for free.
  const ownedPackages: PackageId[] = ['base'];
  if (Array.isArray(obj.ownedPackages)) {
    for (const value of obj.ownedPackages) {
      if (isPackageId(value) && !ownedPackages.includes(value)) {
        ownedPackages.push(value);
      }
    }
  }
  // Mega-audit Tier 3 (E7, RED-08): ownership must AGREE with the
  // applied selection. The old pass kept an unowned packageId and
  // unowned per-building overrides in force — invisible while every
  // package is free (TESTING_FREE), but the moment paid packages ship,
  // a hand-edited save would wear designs it never bought. An applied
  // package the player does not own falls back to base; unowned
  // overrides are dropped.
  const appliedPackageId: PackageId = ownedPackages.includes(packageId)
    ? packageId
    : 'base';
  for (const key of Object.keys(overrides) as Array<keyof typeof overrides>) {
    const value = overrides[key];
    if (value !== undefined && !ownedPackages.includes(value)) {
      delete overrides[key];
    }
  }
  return { packageId: appliedPackageId, overrides, ownedPackages };
}

/**
 * The package whose model actually renders for a building: the per-building
 * override wins, then the kingdom package — but only if that package really
 * has a variant for this building; otherwise the base model renders.
 */
export function resolveBuildingPackage(
  selection: VisualSelection,
  themeId: ThemeId
): PackageId {
  const chosen = selection.overrides[themeId] ?? selection.packageId;
  const pkg = THEME_PACKAGES[chosen];
  return pkg.variants[themeId] ? chosen : 'base';
}

/** Ground skin follows the kingdom package (overrides are per-building only). */
export function resolveGroundSkinId(selection: VisualSelection): GroundSkinId {
  return THEME_PACKAGES[selection.packageId].groundSkinId;
}

/** Truthful full display name: «بيت — حزمة الفراعنة». */
export function getVariantDisplayName(
  selection: VisualSelection,
  themeId: ThemeId
): string {
  const pkg = THEME_PACKAGES[resolveBuildingPackage(selection, themeId)];
  return `${STRINGS.themes[themeId].name} — ${pkg.nameAr}`;
}

export function getPackageVariantDisplayName(
  packageId: PackageId,
  themeId: ThemeId
): string {
  return `${STRINGS.themes[themeId].name} — ${THEME_PACKAGES[packageId].nameAr}`;
}

/**
 * Complete-package rule: a package counts as fully applied only when it is
 * the kingdom package AND no covered building is overridden away from it.
 * The ground always follows the kingdom package, so it is implied.
 */
export function isCompletePackageApplied(
  selection: VisualSelection,
  packageId: PackageId
): boolean {
  if (selection.packageId !== packageId) return false;
  const pkg = THEME_PACKAGES[packageId];
  for (const themeId of Object.keys(pkg.variants) as ThemeId[]) {
    if (resolveBuildingPackage(selection, themeId) !== packageId) return false;
  }
  return true;
}

/**
 * E5 pure hook: citizens wear the Pharaonic linen palette ONLY while the
 * complete Pharaonic package is applied kingdom-wide. Single pieces never
 * unlock outfits (owner's rule).
 */
export function resolveOutfitPaletteId(selection: VisualSelection): OutfitPaletteId {
  return isCompletePackageApplied(selection, 'pharaonic')
    ? THEME_PACKAGES.pharaonic.outfitPaletteId
    : 'base';
}

// B9 advisor intro card — same data shape as the established pattern on main
// (AdvisorIntroCard in src/game/chains.ts: id / titleAr / benefitAr / helpAr).
export interface AdvisorIntroCard {
  id: string;
  titleAr: string;
  benefitAr: string;
  helpAr: string;
}

export const PACKAGES_INTRO_CARD: AdvisorIntroCard = {
  id: 'theme_packages',
  titleAr: 'حزم المظهر',
  benefitAr:
    'مملكةك تستطيع أن تغيّر جلدها: حزم مظهر كاملة مثل «حزمة الفراعنة» تعيد تصميم القصر والبيوت والمسجد والسوق والأرضية نفسها بروح حضارة واحدة.',
  helpAr:
    'من قصر الحاكم افتح «متجر حزم المظهر»: عاين أي حزمة أو قطعة منها في المملكة قبل أن تأخذها، والشراء مجاني طوال فترة التجربة. ما تملكه يظهر في «ممتلكاتي» — ومن هناك تفعّل الحزم وتبدّل مبانيها أو ترجع للحزمة الأساسية المجانية. وملابس الشعب الفرعونية لا تظهر إلا إذا طبّقت الحزمة كاملة على المملكة كلها.',
};

// Graphics Round 3 — B9 intro card for the Skins Store.
export const SKINS_STORE_INTRO_CARD: AdvisorIntroCard = {
  id: 'skins_store',
  titleAr: 'متجر حزم المظهر',
  benefitAr:
    'هنا تعيش حزم المظهر: تصفّح الحزم وقطعها قطعة قطعة، وعاين أي شكل داخل مملكتك نفسها قبل أن تقرر — المعاينة مؤقتة ولا تُحفظ.',
  helpAr:
    'اضغط «معاينة» لترى الحزمة أو القطعة في العالم، و«إنهاء المعاينة» للرجوع لشكلك المحفوظ كما كان بالضبط. وزر «شراء الحزمة» يضيفها إلى ممتلكاتك — وطوال فترة التجربة الشراء مجاني تمامًا ومكتوب عليه «مجاني — فترة التجربة».',
};

// Graphics Round 3 — B9 intro card for «ممتلكاتي».
export const POSSESSIONS_INTRO_CARD: AdvisorIntroCard = {
  id: 'my_possessions',
  titleAr: 'ممتلكاتي',
  benefitAr:
    'كل ما تملكه في مكان واحد: موارد مملكتك الحقيقية، وحزم المظهر التي حصلت عليها من المتجر مصنفة باسمها.',
  helpAr:
    'من قسم حزم المظهر فعّل أي حزمة تملكها على المملكة كلها، أو بدّل مبنى واحدًا بين الحزم التي تملكها، أو ارجع في أي وقت للحزمة الأساسية المجانية. ما لا تملكه لا يمكن تفعيله من هنا — مكانه متجر حزم المظهر.',
};

export const FREE_DURING_TESTING_LABEL_AR = 'مجاني — فترة التجربة';
