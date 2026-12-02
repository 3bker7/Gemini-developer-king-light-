import {
  Backpack,
  BookOpen,
  Briefcase,
  Eye,
  FileText,
  Hammer,
  Heart,
  HelpCircle,
  Home,
  Plane,
  Scale,
  ScrollText,
  Shield,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { SharesPanel } from './SharesPanel';
import { ageYears } from '../game/citizens';
import { CHAIN_INTRO_CARDS } from '../game/chains';
import {
  formatEstateDistributionAr,
  getCemeteryStats,
} from '../game/inheritance';
import { getHousingQueue } from '../game/housingOffice';
import { getActiveCVs } from '../game/laborOffice';
import { flooredWage } from '../game/payroll';
import { wageMarketLines } from '../game/wagePressure';
import { countMarriageEligibleSingles } from '../game/marriageOffice';
import {
  DEATH_CAUSE_LABELS_AR,
  ETERNAL_RECORD_EMPTY_AR,
  formatEstateHeldLineAr,
  formatGameMonthAr,
  getVisibleEternalRecord,
  MAX_ETERNAL_DISPLAY_ROWS,
  resolveDeceasedFamilyForCitizen,
} from '../game/mortality';
import { CLASS_LABELS_AR } from '../game/classes';
import { opinionBandAr, TRAIT_LABELS_AR } from '../game/personality';
import { STRINGS } from '../game/strings';
import {
  buildPackagePreviewSelection,
  buildPiecePreviewSelection,
  getPackagePriceLabelAr,
  getPackageVariantDisplayName,
  getVariantDisplayName,
  GROUND_SKIN_NAMES_AR,
  isCompletePackageApplied,
  isPackageOwned,
  PACKAGE_COVERED_THEMES,
  PACKAGE_IDS,
  POSSESSIONS_INTRO_CARD,
  resolveBuildingPackage,
  resolveGroundSkinId,
  resolveOutfitPaletteId,
  SKINS_STORE_INTRO_CARD,
  THEME_PACKAGES,
  type AdvisorIntroCard,
  type PackageId,
  type VisualSelection,
} from '../game/themePackages';
import type {
  CitizenAttrKey,
  DeceasedRecord,
  GameState,
  PoliceRecordKind,
  ThemeId,
} from '../game/types';
import { pickVisaApplicants, VISA_FEE_GOLD } from '../game/visas';
import type { WorldKingdom, WorldPos } from '../net/worldTypes';

export type PalaceOfficeTab =
  | 'labor'
  | 'housing'
  | 'marriage'
  | 'police'
  | 'travel'
  | 'citizens'
  | 'eternal'
  | 'store'
  | 'shares'
  | 'possessions';

interface PalaceOfficesOverlayProps {
  state: GameState;
  activeTab: PalaceOfficeTab;
  onChangeTab: (tab: PalaceOfficeTab) => void;
  onBuildHouseFromFax: () => void;
  onClose: () => void;
  isOnlineWorld?: boolean;
  myUid?: string | null;
  myWorldPos?: WorldPos | null;
  worldKingdoms?: WorldKingdom[];
  onToggleBorderOpen?: (open: boolean) => void;
  // Graphics Round 2/3: theme-package selection + store (presentation only)
  onApplyPackage?: (packageId: PackageId) => void;
  onSetBuildingVariant?: (themeId: ThemeId, packageId: PackageId) => void;
  onClaimPackage?: (packageId: PackageId) => void;
  // Chain Step 3, element 9: share-trading panel actions (B29 ledger).
  onCreateShareOffer?: (
    sellerId: number,
    cubeId: number,
    num: number,
    den: number,
    priceSilver: number
  ) => void;
  onAcceptShareOffer?: (offerId: number, buyerId: number) => void;
  onCancelShareOffer?: (offerId: number, byCitizenId: number) => void;
  /** Round 3 preview: a throwaway selection shown in the world, never saved. */
  previewSelection?: VisualSelection | null;
  onSetPreview?: (selection: VisualSelection | null) => void;
}

const ATTR_LABELS_AR: Record<CitizenAttrKey, string> = {
  physical: 'القوة البدنية',
  professional: 'المهارة المهنية',
  social: 'الاجتماعية',
  health: 'الصحة',
  intelligence: 'الذكاء',
};

const POLICE_KIND_LABELS: Record<PoliceRecordKind, { label: string; cls: string }> = {
  birth: {
    label: 'ولادة',
    cls: 'bg-[#E3F3E6] border-[#9CD0A7] text-[#2D6E3B]',
  },
  marriage: {
    label: 'زواج',
    cls: 'bg-[#F8E7C1] border-[#E2BA64] text-[#8A5F12]',
  },
  housing: {
    label: 'إسكان',
    cls: 'bg-[#E0EFEF] border-[#8EC5C0] text-[#14524A]',
  },
  dissolution: {
    label: 'انفصال',
    cls: 'bg-[#FBE2DF] border-[#E5ABA3] text-[#A83629]',
  },
  land_sale: {
    label: 'بيع أرض',
    cls: 'bg-[#FBF0D2] border-[#C9962E] text-[#7D530D]',
  },
  death: {
    label: 'وفاة',
    cls: 'bg-[#ECE7DD] border-[#B9AE9A] text-[#4F4336]',
  },
};

const MAX_CITIZEN_ROWS = 50;

const STORE_INTRO_SEEN_KEY = 'noor-skins-store-intro-seen-v1';
const POSSESSIONS_INTRO_SEEN_KEY = 'noor-possessions-intro-seen-v1';

/**
 * B9 advisor intro block (Round 2 pattern): opens on first visit, «فهمت»
 * records it in localStorage, and the ؟ button replays it on demand.
 */
function IntroCardBlock({
  card,
  seenKey,
  replayLabel,
}: {
  card: AdvisorIntroCard;
  seenKey: string;
  replayLabel: string;
}) {
  const [introOpen, setIntroOpen] = useState(false);

  useEffect(() => {
    try {
      if (!window.localStorage.getItem(seenKey)) {
        setIntroOpen(true);
      }
    } catch {
      setIntroOpen(true);
    }
  }, [seenKey]);

  const dismissIntro = () => {
    setIntroOpen(false);
    try {
      window.localStorage.setItem(seenKey, '1');
    } catch {
      // Storage unavailable — the card simply replays next visit.
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setIntroOpen(true)}
        aria-label={replayLabel}
        className="w-6 h-6 rounded-full bg-[#EFE2C2] hover:bg-[#E5D3A8] border border-[#DFC996] text-[#8A5F12] flex items-center justify-center transition-colors shrink-0"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      {introOpen && (
        <div className="p-3 rounded-xl bg-[#14524A] text-white space-y-1.5 w-full">
          <div className="text-[12px] font-extrabold">
            المستشار: {card.titleAr}
          </div>
          <p className="leading-relaxed">{card.benefitAr}</p>
          <p className="leading-relaxed text-white/85">{card.helpAr}</p>
          <button
            type="button"
            onClick={dismissIntro}
            className="px-3 py-1.5 rounded-lg bg-[#C9962E] hover:bg-[#B5851F] text-white text-[11px] font-extrabold transition-colors"
          >
            فهمت
          </button>
        </div>
      )}
    </>
  );
}

/**
 * Graphics Round 3 — «متجر حزم المظهر» (Appearance Packages Store). The ONE store surface
 * (it replaces the Round 2 «الحزم والمظهر» tab): browse packages and their
 * pieces by their full «building — package» names, PREVIEW any of them in
 * the world (temporary, visibly marked, never persisted), and claim a
 * package — free throughout testing, with ownership recorded per player.
 * Activation lives in «ممتلكاتي», not here.
 */
function SkinsStorePanel({
  state,
  onApplyPackage,
  onClaimPackage,
  previewSelection,
  onSetPreview,
}: {
  state: GameState;
  onApplyPackage?: (packageId: PackageId) => void;
  onClaimPackage?: (packageId: PackageId) => void;
  previewSelection?: VisualSelection | null;
  onSetPreview?: (selection: VisualSelection | null) => void;
}) {
  const selection = state.visualSelection;
  const previewing = previewSelection != null;

  const endPreview = () => onSetPreview?.(null);

  return (
    <>
      <div className="flex items-center justify-between">
        <span className="font-extrabold text-[#2B2118]">متجر حزم المظهر</span>
        <IntroCardBlock
          card={SKINS_STORE_INTRO_CARD}
          seenKey={STORE_INTRO_SEEN_KEY}
          replayLabel="ما هو متجر حزم المظهر؟"
        />
      </div>

      {previewing && (
        <div className="p-2.5 rounded-xl bg-[#FBF0D2] border-2 border-[#C9962E] space-y-1.5">
          <div className="flex items-center gap-1.5 font-extrabold text-[#7D530D]">
            <Eye className="w-4 h-4" />
            وضع المعاينة
          </div>
          <p className="text-[11px] font-bold text-[#7D530D] leading-relaxed">
            الشكل الذي تراه في المملكة الآن معاينة مؤقتة — لم يُحفظ ولم يُشترَ
            شيء. إنهاء المعاينة يرجع مملكتك لشكلها المحفوظ كما كان بالضبط.
          </p>
          <button
            type="button"
            onClick={endPreview}
            className="px-2.5 py-1.5 rounded-lg bg-[#C9962E] hover:bg-[#B5851F] text-white text-[11px] font-extrabold transition-colors"
          >
            إنهاء المعاينة
          </button>
        </div>
      )}

      {PACKAGE_IDS.map((pkgId) => {
        const pkg = THEME_PACKAGES[pkgId];
        const owned = isPackageOwned(selection, pkgId);
        const isKingdomPackage = selection.packageId === pkgId;
        const fullyApplied =
          isKingdomPackage && Object.keys(selection.overrides).length === 0;
        const isPackagePreviewed =
          previewing &&
          previewSelection.packageId === pkgId &&
          Object.keys(previewSelection.overrides).length === 0;
        const priceLabel = getPackagePriceLabelAr(pkg);
        return (
          <div
            key={pkgId}
            className={`p-2.5 rounded-xl border space-y-2 ${
              isKingdomPackage
                ? 'bg-[#FDF8EC] border-[#C9962E]'
                : 'bg-[#FDF8EC] border-[#E3D3AC]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold text-[#2B2118]">{pkg.nameAr}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md border text-[10px] font-extrabold ${
                  owned
                    ? 'bg-[#E0EFEF] border-[#8EC5C0] text-[#14524A]'
                    : 'bg-[#E3F3E6] border-[#9CD0A7] text-[#2D6E3B]'
                }`}
              >
                {owned ? 'في ممتلكاتك' : priceLabel}
              </span>
            </div>
            <p className="text-[11px] text-[#4F3F2B] leading-relaxed">
              {pkg.taglineAr}
            </p>

            {/* The package's pieces — every one named «building — package» */}
            <div className="space-y-1">
              {PACKAGE_COVERED_THEMES.filter(
                (themeId) => pkg.variants[themeId]
              ).map((themeId) => {
                const isPiecePreviewed =
                  previewing &&
                  previewSelection.packageId === selection.packageId &&
                  previewSelection.overrides[themeId] === pkgId;
                return (
                  <div
                    key={themeId}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-[#F8EED6] border border-[#E3D3AC]"
                  >
                    <span className="text-[11px] font-bold text-[#2B2118]">
                      {getPackageVariantDisplayName(pkgId, themeId)}
                      {isPiecePreviewed && (
                        <span className="text-[#8A5F12]"> · معاينة</span>
                      )}
                    </span>
                    <button
                      type="button"
                      disabled={!onSetPreview}
                      onClick={() =>
                        isPiecePreviewed
                          ? endPreview()
                          : onSetPreview?.(
                              buildPiecePreviewSelection(selection, themeId, pkgId)
                            )
                      }
                      className="px-2 py-1 rounded-lg bg-[#14524A] hover:bg-[#1B685E] text-white text-[10px] font-extrabold transition-colors shrink-0"
                    >
                      {isPiecePreviewed ? 'إنهاء' : 'معاينة'}
                    </button>
                  </div>
                );
              })}
              <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-[#F8EED6] border border-[#E3D3AC]">
                <span className="text-[11px] font-bold text-[#2B2118]">
                  أرضية: {GROUND_SKIN_NAMES_AR[pkg.groundSkinId]} — {pkg.nameAr}
                </span>
                <button
                  type="button"
                  disabled={!onSetPreview}
                  onClick={() =>
                    isPackagePreviewed
                      ? endPreview()
                      : onSetPreview?.(
                          buildPackagePreviewSelection(selection, pkgId)
                        )
                  }
                  className="px-2 py-1 rounded-lg bg-[#14524A] hover:bg-[#1B685E] text-white text-[10px] font-extrabold transition-colors shrink-0"
                >
                  {isPackagePreviewed ? 'إنهاء' : 'معاينة'}
                </button>
              </div>
              <p className="text-[10px] font-bold text-[#6F5C43] leading-relaxed px-1">
                ملابس الشعب من {pkg.nameAr} لا تظهر إلا عند تطبيق الحزمة كاملة
                على المملكة.
              </p>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {!owned ? (
                <button
                  type="button"
                  disabled={!onClaimPackage}
                  onClick={() => onClaimPackage?.(pkgId)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#C9962E] hover:bg-[#B5851F] text-white text-[11px] font-extrabold transition-colors"
                >
                  شراء الحزمة — {priceLabel}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={fullyApplied || !onApplyPackage}
                  onClick={() => onApplyPackage?.(pkgId)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold transition-colors ${
                    fullyApplied
                      ? 'bg-[#EFE2C2] text-[#8A5F12] cursor-default'
                      : 'bg-[#14524A] hover:bg-[#1B685E] text-white'
                  }`}
                >
                  {fullyApplied
                    ? 'مُطبّقة على المملكة كلها الآن'
                    : isKingdomPackage
                      ? 'إعادة تطبيقها على كل المباني'
                      : 'تفعيل على المملكة'}
                </button>
              )}
              <button
                type="button"
                disabled={!onSetPreview}
                onClick={() =>
                  isPackagePreviewed
                    ? endPreview()
                    : onSetPreview?.(
                        buildPackagePreviewSelection(selection, pkgId)
                      )
                }
                className="px-2.5 py-1.5 rounded-lg bg-[#EFE2C2] hover:bg-[#E5D3A8] border border-[#DFC996] text-[#7D530D] text-[11px] font-extrabold transition-colors"
              >
                {isPackagePreviewed ? 'إنهاء المعاينة' : 'معاينة الحزمة كاملة'}
              </button>
            </div>
            {owned && !fullyApplied && (
              <p className="text-[10px] font-bold text-[#6F5C43]">
                التفعيل والتبديل بين ممتلكاتك متاح أيضًا من «ممتلكاتي».
              </p>
            )}
          </div>
        );
      })}

      {/* Truthful kingdom status (persisted selection, never the preview) */}
      <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-1">
        <div className="text-[11px] font-bold text-[#4F3F2B]">
          أرضية المملكة المحفوظة: {GROUND_SKIN_NAMES_AR[resolveGroundSkinId(selection)]}{' '}
          — {THEME_PACKAGES[selection.packageId].nameAr}
        </div>
        <div className="text-[11px] font-bold text-[#4F3F2B]">
          ملابس الشعب الحالية:{' '}
          {resolveOutfitPaletteId(selection) === 'pharaonic_linen'
            ? 'فرعونية — كتان أبيض وياقة ذهبية (الحزمة كاملة)'
            : selection.packageId === 'pharaonic' &&
                !isCompletePackageApplied(selection, 'pharaonic')
              ? 'أساسية — الملابس الفرعونية تحتاج تطبيق الحزمة على كل المباني'
              : 'أساسية'}
        </div>
      </div>
    </>
  );
}

/**
 * Graphics Round 3 — «ممتلكاتي» (My Possessions). The player's categorized
 * inventory: the kingdom's REAL resources (read from state, display only)
 * and the skins he owns. Activation lives here: apply an owned package to
 * the whole kingdom, swap a building among owned packages, or revert to
 * the free base package. Unowned pieces cannot be activated from here.
 */
function PossessionsPanel({
  state,
  onApplyPackage,
  onSetBuildingVariant,
  onGoToStore,
}: {
  state: GameState;
  onApplyPackage?: (packageId: PackageId) => void;
  onSetBuildingVariant?: (themeId: ThemeId, packageId: PackageId) => void;
  onGoToStore?: () => void;
}) {
  const selection = state.visualSelection;
  const ownedIds = PACKAGE_IDS.filter((pid) => isPackageOwned(selection, pid));
  const unownedIds = PACKAGE_IDS.filter((pid) => !isPackageOwned(selection, pid));
  const isBaseClean =
    selection.packageId === 'base' &&
    Object.keys(selection.overrides).length === 0;

  const resourceRows = useMemo(() => {
    const names = STRINGS.resources as Record<string, string>;
    return Object.entries(state.warehouse)
      .filter(([, amount]) => typeof amount === 'number' && amount > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([key, amount]) => ({
        key,
        name: names[key] ?? key,
        amount: Math.floor(amount),
      }));
  }, [state.warehouse]);

  return (
    <>
      <div className="flex items-center justify-between">
        <span className="font-extrabold text-[#2B2118]">ممتلكاتي</span>
        <IntroCardBlock
          card={POSSESSIONS_INTRO_CARD}
          seenKey={POSSESSIONS_INTRO_SEEN_KEY}
          replayLabel="ما هي ممتلكاتي؟"
        />
      </div>

      {/* الموارد — the kingdom's real resources, display only */}
      <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-1.5">
        <div className="font-extrabold text-[#2B2118]">الموارد</div>
        <div className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#F8EED6] border border-[#E3D3AC]">
          <span className="text-[11px] font-bold text-[#2B2118]">الذهب</span>
          <span className="text-[11px] font-extrabold text-[#8A5F12] tabular-nums-latin">
            {Math.floor(state.gold)}
          </span>
        </div>
        {resourceRows.length === 0 ? (
          <p className="text-[11px] font-bold text-[#6F5C43]">
            مخزن المملكة فارغ حاليًا.
          </p>
        ) : (
          resourceRows.map((row) => (
            <div
              key={row.key}
              className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#F8EED6] border border-[#E3D3AC]"
            >
              <span className="text-[11px] font-bold text-[#2B2118]">
                {row.name}
              </span>
              <span className="text-[11px] font-extrabold text-[#14524A] tabular-nums-latin">
                {row.amount}
              </span>
            </div>
          ))
        )}
      </div>

      {/* حزم المظهر — owned packages: activate / swap / revert */}
      <div className="space-y-1.5">
        <div className="font-extrabold text-[#2B2118]">حزم المظهر التي أملكها</div>
        {ownedIds.map((pkgId) => {
          const pkg = THEME_PACKAGES[pkgId];
          const isKingdomPackage = selection.packageId === pkgId;
          const fullyApplied =
            isKingdomPackage && Object.keys(selection.overrides).length === 0;
          return (
            <div
              key={pkgId}
              className={`p-2.5 rounded-xl border space-y-1.5 ${
                isKingdomPackage
                  ? 'bg-[#FDF8EC] border-[#C9962E]'
                  : 'bg-[#FDF8EC] border-[#E3D3AC]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-[#2B2118]">{pkg.nameAr}</span>
                <span className="px-1.5 py-0.5 rounded-md bg-[#E0EFEF] border border-[#8EC5C0] text-[#14524A] text-[10px] font-extrabold">
                  {fullyApplied
                    ? 'مفعّلة على المملكة'
                    : isKingdomPackage
                      ? 'مفعّلة مع تبديلات'
                      : 'مملوكة'}
                </span>
              </div>
              <p className="text-[11px] font-bold text-[#6F5C43]">
                أرضية: {GROUND_SKIN_NAMES_AR[pkg.groundSkinId]}
              </p>
              <button
                type="button"
                disabled={fullyApplied || !onApplyPackage}
                onClick={() => onApplyPackage?.(pkgId)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold transition-colors ${
                  fullyApplied
                    ? 'bg-[#EFE2C2] text-[#8A5F12] cursor-default'
                    : 'bg-[#14524A] hover:bg-[#1B685E] text-white'
                }`}
              >
                {fullyApplied
                  ? 'مُطبّقة على المملكة كلها الآن'
                  : isKingdomPackage
                    ? 'إعادة تطبيقها على كل المباني'
                    : 'تفعيل على المملكة كلها'}
              </button>
            </div>
          );
        })}

        {/* Per-building swaps — owned packages only */}
        <div className="font-extrabold text-[#2B2118]">تبديل مبنى واحد</div>
        {PACKAGE_COVERED_THEMES.map((themeId) => {
          const current = resolveBuildingPackage(selection, themeId);
          const swappable = ownedIds.filter(
            (pid) => THEME_PACKAGES[pid].variants[themeId]
          );
          return (
            <div
              key={themeId}
              className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-1.5"
            >
              <div className="font-extrabold text-[#2B2118]">
                {getVariantDisplayName(selection, themeId)}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {swappable.map((pid) => (
                  <button
                    key={pid}
                    type="button"
                    disabled={pid === current || !onSetBuildingVariant}
                    onClick={() => onSetBuildingVariant?.(themeId, pid)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-extrabold transition-colors ${
                      pid === current
                        ? 'bg-[#EFE2C2] text-[#8A5F12] cursor-default'
                        : 'bg-[#14524A] hover:bg-[#1B685E] text-white'
                    }`}
                  >
                    {pid === current ? 'الحالية: ' : 'تبديل إلى: '}
                    {THEME_PACKAGES[pid].nameAr}
                  </button>
                ))}
              </div>
            </div>
          );
        })}

        {/* Revert to the free base package */}
        <button
          type="button"
          disabled={isBaseClean || !onApplyPackage}
          onClick={() => onApplyPackage?.('base')}
          className={`w-full px-2.5 py-2 rounded-lg text-[11px] font-extrabold transition-colors ${
            isBaseClean
              ? 'bg-[#EFE2C2] text-[#8A5F12] cursor-default'
              : 'bg-[#14524A] hover:bg-[#1B685E] text-white'
          }`}
        >
          {isBaseClean
            ? 'أنت على الحزمة الأساسية المجانية الآن'
            : 'الرجوع للحزمة الأساسية المجانية'}
        </button>

        {/* Unowned — not activatable here; the store is their home */}
        {unownedIds.map((pkgId) => (
          <div
            key={pkgId}
            className="p-2.5 rounded-xl bg-[#F5EFE0] border border-[#D8CBA8] space-y-1.5 opacity-80"
          >
            <div className="font-extrabold text-[#6F5C43]">
              {THEME_PACKAGES[pkgId].nameAr} — لا تملكها بعد
            </div>
            <button
              type="button"
              disabled={!onGoToStore}
              onClick={onGoToStore}
              className="px-2.5 py-1.5 rounded-lg bg-[#C9962E] hover:bg-[#B5851F] text-white text-[11px] font-extrabold transition-colors"
            >
              الحصول عليها من متجر حزم المظهر —{' '}
              {getPackagePriceLabelAr(THEME_PACKAGES[pkgId])}
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

export function PalaceOfficesOverlay({
  state,
  activeTab,
  onChangeTab,
  onBuildHouseFromFax,
  onClose,
  isOnlineWorld = false,
  myUid = null,
  myWorldPos = null,
  worldKingdoms = [],
  onToggleBorderOpen,
  onApplyPackage,
  onSetBuildingVariant,
  onClaimPackage,
  onCreateShareOffer,
  onAcceptShareOffer,
  onCancelShareOffer,
  previewSelection = null,
  onSetPreview,
}: PalaceOfficesOverlayProps) {
  const { citizens, totalMonths, policeRecords, officeFaxes, eternalRecord } =
    state;

  const citizenById = useMemo(() => {
    const map = new Map<number, (typeof citizens)[number]>();
    for (const c of citizens) map.set(c.id, c);
    return map;
  }, [citizens]);

  const eternalById = useMemo(() => {
    const map = new Map<number, DeceasedRecord>();
    for (const rec of eternalRecord) map.set(rec.citizenId, rec);
    return map;
  }, [eternalRecord]);

  // V5 Prompt 11: settled estates + cemetery truth for the eternal tab.
  const [inheritanceHelpOpen, setInheritanceHelpOpen] = useState(false);
  const [cemeteryHelpOpen, setCemeteryHelpOpen] = useState(false);
  const [wageHelpOpen, setWageHelpOpen] = useState(false);
  // Mega-audit Tier 1 (V6): which eternal record's «life book» is open.
  const [lifeBookFor, setLifeBookFor] = useState<number | null>(null);
  const inheritanceCard = CHAIN_INTRO_CARDS.find((c) => c.id === 'inheritance');
  const cemeteryCard = CHAIN_INTRO_CARDS.find((c) => c.id === 'cemetery');
  const wageMarketCard = CHAIN_INTRO_CARDS.find((c) => c.id === 'wage_market');
  const estatesByCitizen = useMemo(() => {
    const map = new Map<number, (typeof state.estates)[number]>();
    for (const e of state.estates) map.set(e.citizenId, e);
    return map;
  }, [state.estates]);
  const gravesByCitizen = useMemo(() => {
    const map = new Map<number, (typeof state.cemetery.graves)[number]>();
    for (const g of state.cemetery.graves) map.set(g.citizenId, g);
    return map;
  }, [state.cemetery]);
  const cemeteryStats = useMemo(
    () => getCemeteryStats(state.cemetery, state.cubes),
    [state.cemetery, state.cubes]
  );
  const heirNameOf = (id: number): string | null =>
    citizenById.get(id)?.name ?? eternalById.get(id)?.name ?? null;

  const visibleEternal = useMemo(
    () => getVisibleEternalRecord(eternalRecord, MAX_ETERNAL_DISPLAY_ROWS),
    [eternalRecord]
  );
  const remainingEternalCount = Math.max(
    0,
    eternalRecord.length - MAX_ETERNAL_DISPLAY_ROWS
  );

  const activeCvs = useMemo(
    () => getActiveCVs(citizens, totalMonths),
    [citizens, totalMonths]
  );

  // Mizan م4: the labour market's wage lines — one per profession
  // with a standing building, priced through the same flooredWage
  // the settlement pays, with the real counts that moved it.
  const wageLines = useMemo(
    () =>
      wageMarketLines(
        citizens,
        state.cubes,
        totalMonths,
        state.wagePressure.factors
      ),
    [citizens, state.cubes, totalMonths, state.wagePressure]
  );

  const holdersByTheme = useMemo(() => {
    const counts = new Map<ThemeId, number>();
    for (const c of citizens) {
      if (c.jobThemeId) {
        counts.set(c.jobThemeId, (counts.get(c.jobThemeId) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [citizens]);

  const housingQueue = useMemo(
    () => getHousingQueue(citizens, totalMonths),
    [citizens, totalMonths]
  );

  const latestHousingFax = useMemo(() => {
    for (let i = officeFaxes.length - 1; i >= 0; i--) {
      if (officeFaxes[i].office === 'housing') return officeFaxes[i];
    }
    return null;
  }, [officeFaxes]);

  const thisMonthMarriages = useMemo(
    () =>
      policeRecords
        .filter((r) => r.kind === 'marriage' && r.month === totalMonths)
        .reverse(),
    [policeRecords, totalMonths]
  );

  const eligibleSingles = useMemo(
    () => countMarriageEligibleSingles(citizens, totalMonths),
    [citizens, totalMonths]
  );

  const latestPoliceRecords = useMemo(
    () => policeRecords.slice(-20).reverse(),
    [policeRecords]
  );

  const visibleCitizens = useMemo(
    () => citizens.slice(0, MAX_CITIZEN_ROWS),
    [citizens]
  );
  const remainingCitizensCount = Math.max(0, citizens.length - MAX_CITIZEN_ROWS);

  const visaApplicants = useMemo(() => {
    if (!isOnlineWorld) return [];
    return pickVisaApplicants(
      state,
      worldKingdoms,
      myWorldPos ?? { wx: 0, wy: 0 },
      myUid
    );
  }, [isOnlineWorld, myUid, myWorldPos, state, worldKingdoms]);

  const visaHistory = useMemo(
    () => (state.visaHistory ?? []).slice(-20).reverse(),
    [state.visaHistory]
  );

  const tabs: Array<{
    id: PalaceOfficeTab;
    label: string;
    icon: typeof Briefcase;
  }> = [
    { id: 'labor', label: 'العمل', icon: Briefcase },
    { id: 'housing', label: 'الإسكان', icon: Home },
    { id: 'marriage', label: 'الزواج', icon: Heart },
    { id: 'police', label: 'الشرطة', icon: Shield },
    { id: 'travel', label: 'مكتب السفر', icon: Plane },
    { id: 'citizens', label: 'سجل المواطنين', icon: Users },
    { id: 'eternal', label: 'السجل الأبدي', icon: BookOpen },
    { id: 'store', label: 'متجر حزم المظهر', icon: ShoppingBag },
    { id: 'shares', label: 'سجل الأنصبة', icon: Scale },
    { id: 'possessions', label: 'ممتلكاتي', icon: Backpack },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/50"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="دواوين المملكة"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[520px] max-h-[82dvh] parchment-panel border-2 border-[#C9962E] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#F4E7C8] border-b border-[#E3D3AC] shrink-0">
          <div className="flex items-center gap-2 text-[#2B2118]">
            <ScrollText className="w-5 h-5 text-[#14524A]" />
            <div>
              <h2 className="text-sm font-extrabold">دواوين المملكة</h2>
              <p className="text-[11px] font-bold text-[#6F5C43] tabular-nums-latin">
                الشهر {totalMonths} · {citizens.length} مواطن
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={STRINGS.modals.close}
            className="w-8 h-8 rounded-lg hover:bg-[#E7D5AE] text-[#4F3F2B] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Five Office Tabs */}
        <div className="px-3 pt-2.5 pb-2 bg-[#F8EED6] border-b border-[#E3D3AC] flex items-center gap-1 overflow-x-auto shrink-0">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-[#14524A] text-white shadow-sm'
                    : 'bg-[#EFE2C2] text-[#4F3F2B] hover:bg-[#E5D3A8]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Tab Body (Read-only state display) */}
        <div className="flex-1 overflow-y-auto parchment-scroll p-3.5 space-y-3 text-xs">
          {activeTab === 'labor' && (
            <>
              <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#2B2118]">
                    السير الذاتية النشطة
                  </span>
                  <span className="text-[11px] font-extrabold text-[#14524A] tabular-nums-latin">
                    {activeCvs.length} باحث
                  </span>
                </div>
                {activeCvs.length === 0 ? (
                  <p className="text-[11px] text-[#8A7759]">
                    لا توجد سير ذاتية بانتظار التوظيف حالياً.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {activeCvs.slice(0, 30).map((cv) => {
                      const c = citizenById.get(cv.citizenId);
                      if (!c) return null;
                      const age = ageYears(c, totalMonths);
                      return (
                        <div
                          key={cv.citizenId}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#F7EED8] border border-[#E7D8B4]"
                        >
                          <div className="min-w-0">
                            <div className="font-extrabold text-[#2B2118] truncate">
                              {c.name}{' '}
                              <span className="text-[11px] font-bold text-[#6F5C43] tabular-nums-latin">
                                ({age} سنة)
                              </span>
                            </div>
                            <div className="text-[10px] font-bold text-[#6F5C43]">
                              الأبرز: {ATTR_LABELS_AR[cv.topAttribute]} (
                              {c.attrs[cv.topAttribute]})
                            </div>
                          </div>
                          <div className="text-left shrink-0">
                            <div className="text-[10px] font-extrabold text-[#8A5F12] tabular-nums-latin">
                              انتظار {cv.waitingMonths} شهر
                            </div>
                            <div className="text-[10px] font-bold text-[#14524A]">
                              يبحث عن عمل
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {activeCvs.length > 30 && (
                      <p className="text-[11px] font-bold text-[#6F5C43] text-center">
                        و {activeCvs.length - 30} آخرون
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2">
                <div className="font-extrabold text-[#2B2118]">
                  العاملون حسب المنشأة
                </div>
                {holdersByTheme.length === 0 ? (
                  <p className="text-[11px] text-[#8A7759]">
                    لم يُعيَّن عمال بعد — يجري التوزيع في مطلع كل شهر.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    {holdersByTheme.map(([themeId, count]) => (
                      <div
                        key={themeId}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#F7EED8] border border-[#E7D8B4]"
                      >
                        <span className="font-bold text-[#2B2118] truncate">
                          {STRINGS.themes[themeId].name}
                        </span>
                        <span className="font-extrabold text-[#14524A] tabular-nums-latin">
                          {count}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Mizan م4: market wages — the factor, its wage, and the
                  real counts behind it, per profession. */}
              <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#2B2118]">
                    أجور السوق
                  </span>
                  {wageMarketCard && (
                    <button
                      type="button"
                      onClick={() => setWageHelpOpen((v) => !v)}
                      className="px-2 py-1 rounded-lg bg-[#EFE6D2] border border-[#C9BEA9] text-[11px] font-extrabold text-[#6F5528]"
                    >
                      ؟ أجور تتحرك بالسوق
                    </button>
                  )}
                </div>
                {wageHelpOpen && wageMarketCard && (
                  <div className="p-2.5 rounded-xl bg-[#F7EED8] border border-[#E7D8B4] text-[11px] font-bold text-[#4F3F2B] space-y-1">
                    <div className="font-extrabold text-[#14524A]">{wageMarketCard.titleAr}</div>
                    <div>{wageMarketCard.benefitAr}</div>
                    <div>{wageMarketCard.helpAr}</div>
                  </div>
                )}
                {wageLines.length === 0 ? (
                  <p className="text-[11px] text-[#8A7759]">
                    لا منشآت عاملة بعد — لا سوق أجور قبل أول مبنى.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {wageLines.map((line) => {
                      const wage = flooredWage(
                        line.tableWage,
                        state.minimumWageGold,
                        line.factor
                      );
                      return (
                        <div
                          key={line.themeId}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#F7EED8] border border-[#E7D8B4]"
                        >
                          <span className="font-bold text-[#2B2118] truncate">
                            {STRINGS.themes[line.themeId].name}
                          </span>
                          <span className="text-[10px] font-bold text-[#6F5C43] text-left shrink-0">
                            <span className="text-[11px] font-extrabold text-[#14524A] tabular-nums-latin">
                              الأجر {wage}
                              {line.factor !== 1
                                ? ` بدل ${Math.max(line.tableWage, state.minimumWageGold)}`
                                : ''}
                            </span>
                            {' · '}
                            {line.vacant} مقعد شاغر · {line.waiters} منتظر
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Element 5.1: Private sector job ads (إعلانات القطاع الخاص) */}
              <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#2B2118]">
                    إعلانات القطاع الخاص
                  </span>
                  <span className="text-[11px] font-extrabold text-[#8A5F12] tabular-nums-latin">
                    {state.privateAds.length} إعلان
                  </span>
                </div>
                {state.privateAds.length === 0 ? (
                  <p className="text-[11px] text-[#8A7759]">
                    لا توجد إعلانات توظيف خاصة حالياً.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {state.privateAds.map((ad) => {
                      const owner = citizenById.get(ad.ownerId);
                      const worker =
                        ad.filledBy !== null
                          ? citizenById.get(ad.filledBy)
                          : null;
                      return (
                        <div
                          key={ad.id}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#F7EED8] border border-[#E7D8B4]"
                        >
                          <div className="min-w-0">
                            <div className="font-extrabold text-[#2B2118] truncate">
                              {STRINGS.themes[ad.themeId].name}
                            </div>
                            <div className="text-[10px] font-bold text-[#6F5C43] truncate">
                              المالك: {owner?.name ?? 'مواطن'} · الأجر:{' '}
                              <span className="tabular-nums-latin text-[#8A5F12]">
                                {ad.wage} ذهب
                              </span>
                            </div>
                          </div>
                          {worker ? (
                            <span className="px-2 py-0.5 rounded-md bg-[#E3F3E6] border border-[#9CD0A7] text-[#2D6E3B] text-[10px] font-extrabold shrink-0">
                              {worker.name}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-[#F8E7C1] border border-[#E2BA64] text-[#8A5F12] text-[10px] font-extrabold shrink-0">
                              شاغرة
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'housing' && (
            <>
              {latestHousingFax && (
                <div className="p-3 rounded-xl bg-[#F8E7C1] border border-[#C9962E] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#6D4707]">
                      <FileText className="w-4 h-4 shrink-0" />
                      <span>برقية مكتب الإسكان</span>
                    </div>
                    <span className="text-[10px] font-bold text-[#8A5F12] tabular-nums-latin">
                      شهر {latestHousingFax.month}
                    </span>
                  </div>
                  <p className="text-[11px] font-bold text-[#2B2118] leading-relaxed">
                    {latestHousingFax.textAr}
                  </p>
                  <button
                    type="button"
                    onClick={onBuildHouseFromFax}
                    className="w-full py-1.5 px-3 rounded-lg bg-[#14524A] hover:bg-[#1B685E] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Hammer className="w-3.5 h-3.5 text-[#F2CA6B]" />
                    <span>ابنِ بيتاً</span>
                  </button>
                </div>
              )}

              <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#2B2118]">
                    قائمة انتظار الإسكان
                  </span>
                  <span className="text-[11px] font-extrabold text-[#14524A] tabular-nums-latin">
                    {housingQueue.length} طلب
                  </span>
                </div>
                {housingQueue.length === 0 ? (
                  <p className="text-[11px] text-[#8A7759]">
                    لا توجد طلبات سكن معلّقة حالياً.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {housingQueue.slice(0, 30).map((item, idx) => (
                      <div
                        key={item.applicantId}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#F7EED8] border border-[#E7D8B4]"
                      >
                        <div className="min-w-0">
                          <div className="font-extrabold text-[#2B2118] truncate">
                            <span className="text-[#8A5F12] tabular-nums-latin">
                              #{idx + 1}
                            </span>{' '}
                            {item.spouseName
                              ? `${item.applicantName} و${item.spouseName}`
                              : item.applicantName}
                          </div>
                          <div className="text-[10px] font-bold text-[#6F5C43]">
                            انتظار {item.waitingMonths} شهر
                            {item.employed ? ' · يعمل' : ''}
                            {item.married ? ' · متزوج' : ''}
                            {item.children > 0
                              ? ` · ${item.children} أبناء`
                              : ''}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-md bg-[#14524A]/10 text-[#14524A] text-[11px] font-extrabold shrink-0 tabular-nums-latin">
                          أولوية {item.priority}
                        </span>
                      </div>
                    ))}
                    {housingQueue.length > 30 && (
                      <p className="text-[11px] font-bold text-[#6F5C43] text-center tabular-nums-latin">
                        و {housingQueue.length - 30} آخرون
                      </p>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'marriage' && (
            <>
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC]">
                <span className="font-extrabold text-[#2B2118]">
                  المؤهلون للزواج حالياً
                </span>
                <span className="text-sm font-extrabold text-[#14524A] tabular-nums-latin">
                  {eligibleSingles} أعزب/عزباء
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#2B2118]">
                    عقود الزواج هذا الشهر
                  </span>
                  <span className="text-[11px] font-extrabold text-[#8A5F12] tabular-nums-latin">
                    {thisMonthMarriages.length} عقد
                  </span>
                </div>
                {thisMonthMarriages.length === 0 ? (
                  <p className="text-[11px] text-[#8A7759]">
                    لم تُسجَّل عقود زواج في هذا الشهر بعد.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {thisMonthMarriages.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#F7EED8] border border-[#E7D8B4]"
                      >
                        <span className="font-bold text-[#2B2118]">
                          {rec.textAr}
                        </span>
                        <span className="text-[10px] font-extrabold text-[#8A5F12] shrink-0 tabular-nums-latin">
                          شهر {rec.month}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'police' && (
            <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-[#2B2118]">
                  السجل المدني المختوم (آخر 20 قيداً)
                </span>
                <span className="text-[11px] font-extrabold text-[#14524A] tabular-nums-latin">
                  الإجمالي: {policeRecords.length}
                </span>
              </div>
              {latestPoliceRecords.length === 0 ? (
                <p className="text-[11px] text-[#8A7759]">
                  لا توجد قيود مسجلة في دفتر الشرطة بعد.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {latestPoliceRecords.map((rec) => {
                    const meta = POLICE_KIND_LABELS[rec.kind];
                    return (
                      <div
                        key={rec.id}
                        className="flex items-start justify-between gap-2 p-2 rounded-lg bg-[#F7EED8] border border-[#E7D8B4]"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-extrabold ${meta.cls}`}
                          >
                            {meta.label}
                          </span>
                          <div className="text-[11px] font-bold text-[#2B2118]">
                            {rec.textAr}
                          </div>
                        </div>
                        <span className="text-[10px] font-extrabold text-[#6F5C43] shrink-0 tabular-nums-latin">
                          شهر {rec.month}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'travel' && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-[#2B2118]">
                      سياسة الحدود والسفر
                    </div>
                    <div className="text-[10px] font-bold text-[#6F5C43]">
                      رسوم التأشيرة {VISA_FEE_GOLD} ذهب يدفعها المسافر لقصر العالم (حتى 3 شهرياً)
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!onToggleBorderOpen}
                    onClick={() => onToggleBorderOpen?.(!state.borderOpen)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition-colors disabled:opacity-60 ${
                      state.borderOpen
                        ? 'bg-[#14524A] hover:bg-[#1B685E] text-white'
                        : 'bg-[#A83629] hover:bg-[#8E2B20] text-white'
                    }`}
                  >
                    {state.borderOpen ? 'الحدود مفتوحة' : 'الحدود مغلقة'}
                  </button>
                </div>
                {!state.borderOpen && (
                  <p className="text-[11px] font-bold text-[#8E2B20] bg-[#FBE2DF] border border-[#E5ABA3] rounded-lg px-2.5 py-1.5 leading-relaxed">
                    الحدود مغلقة حالياً: لا تُصدر تأشيرات سفر جديدة، ويبقى المواطنون المستاؤون داخل المملكة مع استمرار أثر الاستياء على الرضا العام.
                  </p>
                )}
              </div>

              <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#2B2118]">
                    المتقدمون للسفر هذا الشهر
                  </span>
                  <span className="text-[11px] font-extrabold text-[#14524A] tabular-nums-latin">
                    {visaApplicants.length} / 3
                  </span>
                </div>
                {!isOnlineWorld ? (
                  <p className="text-[11px] text-[#8A7759]">
                    تُصدر تأشيرات السفر بين الممالك المجاورة عند الاتصال بالعالم المشترك فقط.
                  </p>
                ) : visaApplicants.length === 0 ? (
                  <p className="text-[11px] text-[#8A7759]">
                    لا يوجد مواطنون مؤهلون للسفر هذا الشهر أو لا توجد مملكة مجاورة بسمعة أعلى بـ 15 نقطة على الأقل ضمن مسافة 6 خطوات.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {visaApplicants.map((app) => {
                      const c = citizenById.get(app.citizenId);
                      return (
                        <div
                          key={app.citizenId}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#F7EED8] border border-[#E7D8B4]"
                        >
                          <div className="min-w-0">
                            <div className="font-extrabold text-[#2B2118] truncate">
                              {c?.name ?? `مواطن #${app.citizenId}`}
                            </div>
                            <div className="text-[10px] font-bold text-[#6F5C43]">
                              {app.reasonAr} · الثروة:{' '}
                              <span className="tabular-nums-latin">
                                {c?.wealth ?? 0}
                              </span>{' '}
                              ذهب
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-md bg-[#E0EFEF] border border-[#8EC5C0] text-[#14524A] text-[10px] font-extrabold shrink-0">
                            إلى {app.toKingdomNameAr}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#2B2118]">
                    سجل التأشيرات (المغادرون والقادمون)
                  </span>
                  <span className="text-[11px] font-extrabold text-[#8A5F12] tabular-nums-latin">
                    {visaHistory.length} قيد
                  </span>
                </div>
                {visaHistory.length === 0 ? (
                  <p className="text-[11px] text-[#8A7759]">
                    لم تُسجَّل حركات سفر بتأشيرات بعد.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {visaHistory.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#F7EED8] border border-[#E7D8B4]"
                      >
                        <div className="min-w-0">
                          <div className="font-extrabold text-[#2B2118] truncate">
                            {rec.citizenName}
                          </div>
                          <div className="text-[10px] font-bold text-[#6F5C43]">
                            {rec.direction === 'out'
                              ? `غادر إلى ${rec.toKingdomNameAr ?? 'مملكة أخرى'}`
                              : `وصل من ${rec.toKingdomNameAr ?? 'مملكة أخرى'}`}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-extrabold shrink-0 tabular-nums-latin ${
                            rec.direction === 'in'
                              ? 'bg-[#E3F3E6] border-[#9CD0A7] text-[#2D6E3B]'
                              : 'bg-[#F8E7C1] border-[#E2BA64] text-[#8A5F12]'
                          }`}
                        >
                          {rec.direction === 'in' ? 'قادم' : 'مغادر'} · شهر{' '}
                          {rec.month}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'citizens' && (
            <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-[#2B2118]">
                  سجل المواطنين
                </span>
                <span className="text-[11px] font-extrabold text-[#14524A] tabular-nums-latin">
                  {citizens.length} مواطن
                </span>
              </div>
              <div className="space-y-1">
                {visibleCitizens.map((c) => {
                  const age = ageYears(c, totalMonths);
                  const statusLabel = c.jobThemeId
                    ? `${STRINGS.themes[c.jobThemeId].name}${
                        c.employerId != null ? ' (خاص)' : ''
                      }`
                    : age < 14
                      ? 'طالب'
                      : age >= 60
                        ? 'متقاعد'
                        : 'يبحث عن عمل';
                  const { deceasedParents, deceasedSpouse } =
                    resolveDeceasedFamilyForCitizen(c, eternalById, eternalRecord);
                  const hasDeceasedFamily =
                    deceasedParents.length > 0 || deceasedSpouse !== null;
                  return (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-[#F7EED8] border border-[#E7D8B4] text-[11px]"
                    >
                      <div className="min-w-0">
                        <div className="font-extrabold text-[#2B2118] truncate">
                          {c.name}{' '}
                          <span className="font-bold text-[#6F5C43] tabular-nums-latin">
                            ({age} سنة)
                          </span>
                        </div>
                        <div className="text-[10px] font-bold text-[#6F5C43]">
                          {statusLabel} · أسرة #{c.householdId}
                          {c.homeCubeId === null ? ' (بلا سكن)' : ''}
                          {' · '}
                          <span
                            className={
                              c.opinionOfKing >= 10
                                ? 'text-[#B58119] font-extrabold'
                                : c.opinionOfKing <= -10
                                  ? 'text-[#A83629] font-extrabold'
                                  : 'text-[#6F5C43]'
                            }
                          >
                            {opinionBandAr(c.opinionOfKing)}
                          </span>
                        </div>
                        {hasDeceasedFamily && (
                          <div className="text-[10px] font-bold text-[#7A6B58]">
                            {deceasedParents.length > 0 && (
                              <span>
                                الوالدان:{' '}
                                {deceasedParents
                                  .map((p) => `${p.name} (متوفى)`)
                                  .join('، ')}
                              </span>
                            )}
                            {deceasedParents.length > 0 && deceasedSpouse && ' · '}
                            {deceasedSpouse && (
                              <span>
                                زوج سابق: {deceasedSpouse.name} (متوفى)
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <span className="font-extrabold text-[#8A5F12] shrink-0 tabular-nums-latin">
                        {c.wealth} ذهب
                      </span>
                    </div>
                  );
                })}
              </div>
              {remainingCitizensCount > 0 && (
                <p className="pt-1 text-center text-[11px] font-extrabold text-[#6F5C43] tabular-nums-latin">
                  و {remainingCitizensCount} آخرون
                </p>
              )}
            </div>
          )}

          {activeTab === 'store' && (
            <SkinsStorePanel
              state={state}
              onApplyPackage={onApplyPackage}
              onClaimPackage={onClaimPackage}
              previewSelection={previewSelection}
              onSetPreview={onSetPreview}
            />
          )}

          {activeTab === 'shares' && (
            <SharesPanel
              state={state}
              onCreateOffer={(sellerId, cubeId, num, den, priceSilver) =>
                onCreateShareOffer?.(sellerId, cubeId, num, den, priceSilver)
              }
              onAcceptOffer={(offerId, buyerId) =>
                onAcceptShareOffer?.(offerId, buyerId)
              }
              onCancelOffer={(offerId, byCitizenId) =>
                onCancelShareOffer?.(offerId, byCitizenId)
              }
            />
          )}

          {activeTab === 'possessions' && (
            <PossessionsPanel
              state={state}
              onApplyPackage={onApplyPackage}
              onSetBuildingVariant={onSetBuildingVariant}
              onGoToStore={() => onChangeTab('store')}
            />
          )}

          {activeTab === 'eternal' && (
            <div className="space-y-2.5">
              {/* V5 Prompt 11 (B9): advisor intros with ؟ replay */}
              <div className="flex items-center gap-2">
                {inheritanceCard && (
                  <button
                    type="button"
                    onClick={() => setInheritanceHelpOpen((v) => !v)}
                    className="px-2 py-1 rounded-lg bg-[#EFE6D2] border border-[#C9BEA9] text-[11px] font-extrabold text-[#6F5528]"
                  >
                    ؟ الميراث
                  </button>
                )}
                {cemeteryCard && (
                  <button
                    type="button"
                    onClick={() => setCemeteryHelpOpen((v) => !v)}
                    className="px-2 py-1 rounded-lg bg-[#EFE6D2] border border-[#C9BEA9] text-[11px] font-extrabold text-[#6F5528]"
                  >
                    ؟ المقبرة
                  </button>
                )}
              </div>
              {inheritanceHelpOpen && inheritanceCard && (
                <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] text-[11px] font-bold text-[#4F3F2B] space-y-1">
                  <div className="font-extrabold text-[#14524A]">{inheritanceCard.titleAr}</div>
                  <div>{inheritanceCard.benefitAr}</div>
                  <div>{inheritanceCard.helpAr}</div>
                </div>
              )}
              {cemeteryHelpOpen && cemeteryCard && (
                <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] text-[11px] font-bold text-[#4F3F2B] space-y-1">
                  <div className="font-extrabold text-[#14524A]">{cemeteryCard.titleAr}</div>
                  <div>{cemeteryCard.benefitAr}</div>
                  <div>{cemeteryCard.helpAr}</div>
                </div>
              )}

              {/* V5 Prompt 11: the cemetery — real plots, real graves */}
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F3ECE0] border border-[#C9BEA9] text-[#3F352A]">
                <span className="font-extrabold text-[11px]">مقبرة المملكة</span>
                <span className="font-extrabold text-[11px] text-[#6F5528] tabular-nums-latin">
                  {cemeteryStats.plots} قطعة · {cemeteryStats.buried}/{cemeteryStats.capacity} قبر
                  {cemeteryStats.queued > 0
                    ? ` · ${cemeteryStats.queued} بانتظار قبر`
                    : ''}
                  {cemeteryStats.totalVisits > 0
                    ? ` · ${cemeteryStats.totalVisits} زيارة`
                    : ''}
                </span>
              </div>

              {state.palaceOfPeople.heldEstates > 0 && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F3ECE0] border border-[#C9BEA9] text-[#3F352A]">
                  <span className="font-extrabold text-[11px]">
                    أمانات التركات المحفوظة لدى قصر الشعب
                  </span>
                  <span className="font-extrabold text-xs text-[#6F5528] tabular-nums-latin">
                    {state.palaceOfPeople.heldEstates} ذهب
                  </span>
                </div>
              )}

              <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#2B2118]">
                    السجل الأبدي
                  </span>
                  <span className="text-[11px] font-extrabold text-[#5E5142] tabular-nums-latin">
                    {eternalRecord.length} قيد
                  </span>
                </div>

                {visibleEternal.length === 0 ? (
                  <p className="py-4 text-center text-xs font-bold text-[#7A6B58]">
                    {ETERNAL_RECORD_EMPTY_AR}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {visibleEternal.map((rec) => {
                      const lastJobLabel =
                        rec.lastJobThemeId &&
                        STRINGS.themes[rec.lastJobThemeId as ThemeId]
                          ? STRINGS.themes[rec.lastJobThemeId as ThemeId].name
                          : null;
                      const estateLine = formatEstateHeldLineAr(rec.estateAmount);
                      // V5 Prompt 11: a settled estate shows its real
                      // distribution; the legacy "held" line remains only
                      // for pre-Prompt-11 deaths that were never settled.
                      const estate = estatesByCitizen.get(rec.citizenId);
                      const grave = gravesByCitizen.get(rec.citizenId);
                      return (
                        <div
                          key={`${rec.citizenId}-${rec.deathMonth}`}
                          className="p-2.5 rounded-lg bg-[#F5EFE2] border border-[#DBD0BC] space-y-1 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="font-extrabold text-[#2B2118] truncate">
                              {rec.name}{' '}
                              <span className="font-bold text-[#6F5C43] tabular-nums-latin">
                                ({rec.ageAtDeath} سنة)
                              </span>
                            </div>
                            <span className="px-2 py-0.5 rounded border bg-[#ECE7DD] border-[#B9AE9A] text-[#4F4336] text-[10px] font-extrabold shrink-0">
                              {DEATH_CAUSE_LABELS_AR[rec.cause]}
                            </span>
                          </div>
                          <div className="text-[10px] font-bold text-[#6F5C43] tabular-nums-latin">
                            الولادة: {formatGameMonthAr(rec.birthMonth)} · الوفاة:{' '}
                            {formatGameMonthAr(rec.deathMonth)}
                            {lastJobLabel ? ` · آخر عمل: ${lastJobLabel}` : ''}
                          </div>
                          {estate ? (
                            <div className="space-y-0.5">
                              <div className="text-[10px] font-extrabold text-[#14524A] tabular-nums-latin">
                                سُوّيت التركة ({estate.goldTotal} ذهب) في {formatGameMonthAr(estate.settledMonth)}:
                              </div>
                              {formatEstateDistributionAr(estate, heirNameOf).map(
                                (line) => (
                                  <div
                                    key={line}
                                    className="text-[10px] font-bold text-[#7D5A1B] tabular-nums-latin"
                                  >
                                    {line}
                                  </div>
                                )
                              )}
                            </div>
                          ) : (
                            estateLine && (
                              <div className="text-[10px] font-extrabold text-[#7D5A1B] tabular-nums-latin">
                                {estateLine}
                              </div>
                            )
                          )}
                          {grave && (
                            <div className="text-[10px] font-bold text-[#5E5142] tabular-nums-latin">
                              {grave.cubeId !== null
                                ? `مدفون في المقبرة — قبر رقم ${(grave.slot ?? 0) + 1}${grave.visits > 0 ? ` · زاره أهله ${grave.visits} مرة` : ''}`
                                : 'بانتظار قطعة مقبرة للدفن'}
                            </div>
                          )}
                          {/* Mega-audit Tier 1 (V6): the citizen's BOOK —
                              his frozen life, readable at his record. */}
                          {rec.lifeSummary && (
                            <div className="pt-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setLifeBookFor((prev) =>
                                    prev === rec.citizenId ? null : rec.citizenId
                                  )
                                }
                                className="px-2 py-0.5 rounded-md bg-[#EFE6D2] border border-[#C9BEA9] text-[10px] font-extrabold text-[#6F5528]"
                              >
                                {lifeBookFor === rec.citizenId
                                  ? 'إغلاق كتاب حياته'
                                  : '📖 كتاب حياته'}
                              </button>
                              {lifeBookFor === rec.citizenId && (
                                <div className="mt-1.5 p-2 rounded-lg bg-[#FDF8EC] border border-[#E3D3AC] space-y-1.5">
                                  <div className="flex flex-wrap gap-1">
                                    {(
                                      Object.keys(
                                        TRAIT_LABELS_AR
                                      ) as Array<keyof typeof TRAIT_LABELS_AR>
                                    ).map((axis) => (
                                      <span
                                        key={axis}
                                        className="px-1.5 py-0.5 rounded bg-[#F4E7C8] border border-[#DFC996] text-[10px] font-extrabold text-[#4F3F2B]"
                                      >
                                        {
                                          TRAIT_LABELS_AR[axis][
                                            rec.lifeSummary!.traits[
                                              axis
                                            ] as never
                                          ]
                                        }
                                      </span>
                                    ))}
                                  </div>
                                  {rec.lifeSummary.topMemories.length > 0 ? (
                                    <div className="space-y-0.5">
                                      <div className="text-[10px] font-extrabold text-[#14524A]">
                                        أبرز ما عاشه:
                                      </div>
                                      {rec.lifeSummary.topMemories.map((m) => (
                                        <div
                                          key={`${m.kind}-${m.month}`}
                                          className="text-[10px] font-bold text-[#4F3F2B] tabular-nums-latin"
                                        >
                                          • {m.textAr} ({formatGameMonthAr(m.month)})
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <div className="text-[10px] font-bold text-[#7A6B58]">
                                      لا ذكريات مسجلة في حياته
                                    </div>
                                  )}
                                  {rec.lifeSummary.classHistory.length > 0 && (
                                    <div className="text-[10px] font-bold text-[#4F3F2B] tabular-nums-latin">
                                      رحلته بين الطبقات:{' '}
                                      {rec.lifeSummary.classHistory
                                        .map((t) => CLASS_LABELS_AR[t.classId])
                                        .join(' ← ')}
                                    </div>
                                  )}
                                  <div className="text-[10px] font-bold text-[#4F3F2B] tabular-nums-latin">
                                    {rec.lifeSummary.finalClass
                                      ? `مات وهو في طبقة: ${CLASS_LABELS_AR[rec.lifeSummary.finalClass]} · `
                                      : ''}
                                    رأيه الأخير في الملك:{' '}
                                    {opinionBandAr(rec.lifeSummary.opinionOfKing)}{' '}
                                    ({rec.lifeSummary.opinionOfKing})
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {remainingEternalCount > 0 && (
                  <p className="pt-1 text-center text-[11px] font-extrabold text-[#6F5C43] tabular-nums-latin">
                    و {remainingEternalCount} آخرون في السجل
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
