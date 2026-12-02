import { useState } from 'react';
import { BookOpen, Clock, Coins, Compass, Crown, Frown, Heart, Lightbulb, MapPin, Meh, MessagesSquare, Navigation, ScrollText, Shirt, Smile, Sparkles, User, Users, Utensils, Wrench, X } from 'lucide-react';
import { CHAIN_INTRO_CARDS } from '../game/chains';
import { explainClassAr } from '../game/classes';
import { ageYears, LAND_REJECTION_REASONS } from '../game/citizens';
import { minuteOfDayOf } from '../game/clock';
import { STRINGS } from '../game/strings';
import { explainCitizenDrive } from '../game/decisions';
import {
  getFamilyView,
  lifeStageLabelAr,
  type FamilyMemberRef,
} from '../game/family';
import {
  currentOutfit,
  currentShoes,
  getCitizenRenderWardrobe,
  getWardrobe,
} from '../game/wardrobe';
import { formatCitizenCardHealth } from '../game/health';
import { formatConversationBook } from '../game/conversations';
import { formatRelationshipCircle } from '../game/personality';
import { formatCitizenCardSkills } from '../game/skills';
import { getInheritanceReceivedBy } from '../game/inheritance';
import { formatCitizenCardNeeds } from '../game/needs';
import {
  formatCitizenCardPersonality,
  generateTraits,
} from '../game/personality';
import {
  formatCitizenScheduleLineAr,
  SCHEDULE_CONSTANTS,
} from '../game/schedules';
import type { Citizen, GameState, ThemeId } from '../game/types';

export type CitizenRoleId =
  | 'farmer'
  | 'fisher'
  | 'miner'
  | 'woodcutter'
  | 'baker'
  | 'miller'
  | 'shopkeeper'
  | 'manager'
  | 'man'
  | 'woman'
  | 'child'
  | 'elder'
  | 'police';

export interface CitizenInfo {
  id: number;
  citizenId?: number | null;
  name: string;
  role: CitizenRoleId;
  roleLabelAr: string;
  destinationAr: string;
  moodAr: string;
  moodTone: 'good' | 'neutral' | 'low';
  workThemeId: ThemeId | null;
  prayerStatus?: 'to_prayer' | 'praying' | 'returning' | null;
  x: number;
  z: number;
}

interface CitizenCardProps {
  citizen: CitizenInfo;
  state?: GameState;
  staffedSlots?: Set<string>;
  isFollowing: boolean;
  onToggleFollow: () => void;
  onClose: () => void;
  /** V5 Prompt 10 (E7): navigate to a family member's card (registry id). */
  onSelectCitizen?: (citizenId: number) => void;
}

export function CitizenCard({
  citizen,
  state,
  staffedSlots,
  isFollowing,
  onToggleFollow,
  onClose,
  onSelectCitizen,
}: CitizenCardProps) {
  const [wardrobeHelpOpen, setWardrobeHelpOpen] = useState(false);
  const [classHelpOpen, setClassHelpOpen] = useState(false);
  const [healthHelpOpen, setHealthHelpOpen] = useState(false);
  const [inheritanceHelpOpen, setInheritanceHelpOpen] = useState(false);
  const [familyHelpOpen, setFamilyHelpOpen] = useState(false);
  const [driveHelpOpen, setDriveHelpOpen] = useState(false);
  const registryCitizen: Citizen | undefined =
    state && typeof citizen.citizenId === 'number'
      ? state.citizens.find((c) => c.id === citizen.citizenId)
      : undefined;

  // Never render a card for a citizen who is no longer in the living registry (deceased/emigrated)
  if (state && typeof citizen.citizenId === 'number' && !registryCitizen) {
    return null;
  }

  const personalityView = registryCitizen
    ? formatCitizenCardPersonality(registryCitizen)
    : null;

  const needsView =
    registryCitizen && state
      ? formatCitizenCardNeeds(registryCitizen, state)
      : null;

  // V5 Prompt 8: the wardrobe section tells the truth about what this
  // citizen owns and wears — the same data his 3D body renders from.
  const wardrobeCard = CHAIN_INTRO_CARDS.find((c) => c.id === 'wardrobe');
  const wardrobeView = registryCitizen
    ? (() => {
        const render = getCitizenRenderWardrobe(registryCitizen);
        const outfit = currentOutfit(registryCitizen);
        const shoes = currentShoes(registryCitizen);
        const wardrobe = getWardrobe(registryCitizen);
        const tierAr =
          render.tier === 'fine'
            ? 'ملابس فاخرة'
            : render.tier === 'dressed'
              ? 'ملابس أنيقة'
              : render.tier === 'work'
                ? 'ملابس عمل'
                : 'ملابس عادية';
        return {
          tierAr,
          wearingOwnedOutfit: render.wearingOwnedOutfit,
          wearPct: outfit ? Math.round(outfit.wear) : null,
          ownedCount: wardrobe.outfits.length,
          // Chain Step 3, chain-plan element 5 (leather → shoes): the
          // feet — a bought pair with its wear, or barefoot.
          wearingShoes: render.wearingShoes,
          shoesWearPct: shoes ? Math.round(shoes.wear) : null,
        };
      })()
    : null;

  // V5 Prompt 9: the class section shows the derived class AND its
  // deciding factors — the same pure derivation the economy runs on.
  const classCard = CHAIN_INTRO_CARDS.find((c) => c.id === 'wealth_classes');
  const classView =
    registryCitizen && state
      ? explainClassAr(
          registryCitizen,
          state.citizens,
          state.cubes,
          state.totalMonths
        )
      : null;

  // V5 Prompt 10 (E7): the complete family — real links only, resolved
  // against the living registry and the eternal record (family.ts).
  const familyCard = CHAIN_INTRO_CARDS.find((c) => c.id === 'complete_family');
  const familyView =
    registryCitizen && state
      ? getFamilyView(
          registryCitizen,
          state.citizens,
          state.eternalRecord,
          state.totalMonths
        )
      : null;
  const stageView =
    registryCitizen && state
      ? {
          labelAr: lifeStageLabelAr(registryCitizen, state.totalMonths),
          age: ageYears(registryCitizen, state.totalMonths),
        }
      : null;

  // V5 Prompt 11 (E7): what this citizen actually inherited, and any
  // inheritance trust the palace still holds for him until adulthood —
  // read from the settled estate records, never estimated.
  const inheritanceCard = CHAIN_INTRO_CARDS.find((c) => c.id === 'inheritance');
  const inheritanceView =
    registryCitizen && state
      ? {
          received: getInheritanceReceivedBy(state.estates, registryCitizen.id),
          trust: Math.max(
            0,
            Math.floor(state.inheritanceTrusts[registryCitizen.id] ?? 0)
          ),
        }
      : null;
  const showInheritance =
    inheritanceView !== null &&
    (inheritanceView.received.length > 0 || inheritanceView.trust > 0);

  // V5 Prompt 12 (E7): the health section — the derived health view
  // (health.ts) with its deciding factors, his illness and its
  // treatment truth. The same pure function the harness audits.
  const healthCard = CHAIN_INTRO_CARDS.find((c) => c.id === 'health');
  const healthView =
    registryCitizen && state
      ? formatCitizenCardHealth(registryCitizen, state.totalMonths, state.prices)
      : null;

  // Mega-audit Tier 6 (F1): the skills section — levels earned by
  // real months of practice (skills.ts), the same numbers the pace
  // formula multiplies by. Hidden until the first skill is earned.
  const skillsView = registryCitizen
    ? formatCitizenCardSkills(registryCitizen)
    : null;

  // Mega-audit Tier 6 (F3): the relationship circle — peer bonds from
  // shared work and prayer (personality.ts), kin excluded (the family
  // section owns them). Hidden until the first real bond exists.
  const circleView =
    registryCitizen && state
      ? formatRelationshipCircle(registryCitizen, state.citizens)
      : null;

  // Mega-audit Tier 6 (conversation seed): the citizen's open book —
  // every conversation he took part in, newest first, each line
  // composed from a real state value at the time it was held.
  const bookView =
    registryCitizen && state
      ? formatConversationBook(registryCitizen, state.citizens)
      : null;

  // V5 Prompt 10 (E6, B12): the why-line — generated from the actual
  // drive weights (decisions.ts), the same numbers the harness audits.
  const driveCard = CHAIN_INTRO_CARDS.find((c) => c.id === 'citizen_drive');
  const driveView =
    registryCitizen && state
      ? explainCitizenDrive(registryCitizen, state)
      : null;

  const renderFamilyMember = (m: FamilyMemberRef) => (
    <div
      key={`${m.relationAr}-${m.citizenId}`}
      className="flex items-center justify-between gap-2"
    >
      <span className="text-[#6F5C43]">{m.relationAr}</span>
      {m.alive && onSelectCitizen ? (
        <button
          type="button"
          onClick={() => onSelectCitizen(m.citizenId)}
          className="font-extrabold text-[#14524A] underline decoration-dotted underline-offset-4 hover:text-[#1B685E] transition-colors"
        >
          {m.name}
          {m.ageYears !== null ? ` · ${m.ageYears} سنة` : ''}
        </button>
      ) : (
        <span className="font-extrabold text-[#2B2118]">
          {m.name}
          {!m.alive
            ? ' · متوفى'
            : m.ageYears !== null
              ? ` · ${m.ageYears} سنة`
              : ''}
        </span>
      )}
    </div>
  );

  let scheduleLineAr: string | null = null;
  if (citizen.prayerStatus === 'to_prayer') {
    scheduleLineAr = 'في طريقه إلى المسجد للصلاة';
  } else if (citizen.prayerStatus === 'praying') {
    scheduleLineAr = 'يصلّي في المسجد';
  } else if (citizen.prayerStatus === 'returning') {
    scheduleLineAr = 'عائد من الصلاة';
  } else if (state) {
    if (registryCitizen) {
      scheduleLineAr = formatCitizenScheduleLineAr(
        registryCitizen,
        state,
        staffedSlots
      );
    } else if (citizen.role === 'police') {
      const minute = minuteOfDayOf(state.clock);
      const sleeping =
        minute >= SCHEDULE_CONSTANTS.SLEEP_START_MINUTE ||
        minute < SCHEDULE_CONSTANTS.SLEEP_END_MINUTE;
      scheduleLineAr = sleeping
        ? 'نائم في القصر — الحراسة 05:00–22:00'
        : 'حراسة يومية 05:00–22:00';
    } else {
      const synthAge =
        citizen.role === 'child' ? 9 : citizen.role === 'elder' ? 62 : 28;
      const synthJobCube =
        citizen.workThemeId !== null
          ? state.cubes.find(
              (c) =>
                c.owner === 'player' &&
                (c.themeId === citizen.workThemeId ||
                  c.secondThemeId === citizen.workThemeId)
            )?.id ?? null
          : null;
      const synthBirthMonth = state.totalMonths - synthAge;
      const synthetic: Citizen = {
        id: citizen.id,
        name: citizen.name,
        gender: citizen.role === 'woman' ? 'f' : 'm',
        birthMonth: synthBirthMonth,
        householdId: 0,
        homeCubeId: null,
        spouseId: null,
        parentIds: null,
        jobCubeId: citizen.role === 'child' ? null : synthJobCube,
        jobThemeId:
          citizen.role === 'child' || synthJobCube === null
            ? null
            : citizen.workThemeId,
        wealth: 0,
        attrs: {
          physical: 50,
          professional: 50,
          social: 50,
          health: 50,
          intelligence: 50,
        },
        traits: generateTraits(citizen.id, synthBirthMonth),
        memories: [],
        opinionOfKing: 0,
        needHistory7: [],
        preferredVenueCubeId: null,
        cvFiled: false,
        housingRequestMonth: null,
      };
      scheduleLineAr = formatCitizenScheduleLineAr(
        synthetic,
        state,
        staffedSlots
      );
    }
  }
  const MoodIcon =
    citizen.moodTone === 'good'
      ? Smile
      : citizen.moodTone === 'neutral'
        ? Meh
        : Frown;

  const moodClass =
    citizen.moodTone === 'good'
      ? 'text-[#2D6E3B]'
      : citizen.moodTone === 'neutral'
        ? 'text-[#8A5F12]'
        : 'text-[#A83629]';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between pb-2 border-b border-[#E3D3AC]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#14524A]/12 text-[#14524A] flex items-center justify-center shrink-0">
            <User className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-[#2B2118] truncate">
              {citizen.name}
            </h3>
            <div className="text-[11px] font-bold text-[#6F5C43]">
              {citizen.roleLabelAr}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="w-7 h-7 rounded-lg hover:bg-[#EFE2C2] text-[#4F3F2B] flex items-center justify-center transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Live destination */}
      <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2">
        <div className="flex items-start gap-2 text-xs font-bold text-[#2B2118]">
          <Navigation className="w-3.5 h-3.5 text-[#14524A] shrink-0 mt-0.5" />
          <span className="leading-snug">{citizen.destinationAr}</span>
        </div>

        {scheduleLineAr && (
          <div className="flex items-start gap-2 pt-1.5 border-t border-[#EFE3C5] text-xs font-bold text-[#4F3F2B]">
            <Clock className="w-3.5 h-3.5 text-[#8A5F12] shrink-0 mt-0.5" />
            <span className="leading-snug">
              <span className="text-[#6F5C43]">جدوله اليوم: </span>
              <span className="tabular-nums-latin">{scheduleLineAr}</span>
            </span>
          </div>
        )}

        <div className="flex items-center gap-2 pt-1.5 border-t border-[#EFE3C5] text-xs font-bold">
          <MoodIcon className={`w-4 h-4 shrink-0 ${moodClass}`} />
          <span className={moodClass}>{citizen.moodAr}</span>
        </div>
      </div>

      {/* Personality, last memory & opinion of the king (living registry citizens) */}
      {personalityView && (
        <div className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-bold text-[#6F5C43] shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-[#8A5F12] shrink-0" />
              <span>الشخصية</span>
            </span>
            <div className="flex items-center gap-1.5 flex-wrap justify-end">
              {personalityView.distinctiveTraits.length > 0 ? (
                personalityView.distinctiveTraits.map((t) => (
                  <span
                    key={t.axis}
                    className="px-2 py-0.5 rounded-md bg-[#F4E7C8] border border-[#DFC996] text-[11px] font-extrabold text-[#4F3F2B]"
                  >
                    {t.labelAr}
                  </span>
                ))
              ) : (
                <span className="text-[11px] font-bold text-[#6F5C43]">
                  {personalityView.traitsFallbackAr}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-start gap-2 pt-1.5 border-t border-[#EFE3C5] font-bold text-[#4F3F2B]">
            <BookOpen className="w-3.5 h-3.5 text-[#6F5C43] shrink-0 mt-0.5" />
            <span className="leading-snug">
              <span className="text-[#6F5C43]">آخر ذكرى: </span>
              <span>{personalityView.lastMemoryAr}</span>
            </span>
          </div>

          {/* Causes-UI sandbox (Chain-4 defect ع-4): the recorded land
              denial, read back exactly as the engine recorded it — the
              king's chosen reason and the theme it cools down. Shown
              only when a denial is actually on record. */}
          {registryCitizen?.deniedLandReason &&
            (() => {
              const reasonLabel = LAND_REJECTION_REASONS.find(
                (r) => r.id === registryCitizen.deniedLandReason
              )?.labelAr;
              if (!reasonLabel) return null;
              const themeName = registryCitizen.deniedLandTheme
                ? STRINGS.themes[registryCitizen.deniedLandTheme]?.name
                : undefined;
              return (
                <div className="flex items-start gap-2 pt-1.5 border-t border-[#EFE3C5] font-bold text-[#4F3F2B]">
                  <MapPin className="w-3.5 h-3.5 text-[#A83629] shrink-0 mt-0.5" />
                  <span className="leading-snug">
                    <span className="text-[#6F5C43]">
                      رفض طلب أرض مسجل:{' '}
                    </span>
                    <span>
                      {themeName ? `${themeName} — ` : ''}السبب المسجل:{' '}
                      {reasonLabel}
                    </span>
                  </span>
                </div>
              );
            })()}

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EFE3C5] font-bold">
            <span className="flex items-center gap-1.5 text-[#6F5C43]">
              <Crown className="w-3.5 h-3.5 text-[#B58119] shrink-0" />
              <span>رأيه في الملك</span>
            </span>
            <span
              className={`font-extrabold tabular-nums-latin ${
                personalityView.opinionTone === 'positive'
                  ? 'text-[#B58119]'
                  : personalityView.opinionTone === 'negative'
                    ? 'text-[#A83629]'
                    : 'text-[#6F5C43]'
              }`}
            >
              {personalityView.opinionBandAr} ({personalityView.opinionSignedText})
            </span>
          </div>

          {needsView && (
            <div className="flex items-start gap-2 pt-1.5 border-t border-[#EFE3C5] font-bold text-[#4F3F2B]">
              <Utensils className="w-3.5 h-3.5 text-[#2D6E3B] shrink-0 mt-0.5" />
              <span className="leading-snug">
                <span className="text-[#6F5C43]">احتياجاته: </span>
                <span className="tabular-nums-latin">{needsView.needsLineAr}</span>
              </span>
            </div>
          )}

          {needsView?.preferredVenueNameAr && (
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EFE3C5] font-bold">
              <span className="flex items-center gap-1.5 text-[#6F5C43]">
                <MapPin className="w-3.5 h-3.5 text-[#14524A] shrink-0" />
                <span>مكانه المفضل</span>
              </span>
              <span className="font-extrabold text-[#2B2118]">
                {needsView.preferredVenueNameAr}
              </span>
            </div>
          )}

          {wardrobeView && (
            <div className="pt-1.5 border-t border-[#EFE3C5] font-bold text-[#4F3F2B] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#6F5C43]">
                  <Shirt className="w-3.5 h-3.5 text-[#5B2A63] shrink-0" />
                  <span>خزانة ملابسه</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="font-extrabold text-[#2B2118]">
                    {wardrobeView.tierAr}
                  </span>
                  {wardrobeCard && (
                    <button
                      type="button"
                      aria-label="ما هذا؟"
                      onClick={() => setWardrobeHelpOpen((v) => !v)}
                      className="w-5 h-5 rounded-full border border-[#5B2A63] text-[#5B2A63] text-[11px] font-extrabold leading-none flex items-center justify-center hover:bg-[#5B2A63] hover:text-white transition-colors"
                    >
                      ؟
                    </button>
                  )}
                </span>
              </div>
              <div className="text-[11px] leading-snug text-[#6F5C43]">
                {wardrobeView.wearingOwnedOutfit
                  ? `يرتدي طقمًا اشتراه بنفسه من محل الملابس · اهتراء ${wardrobeView.wearPct ?? 0}% · يملك ${wardrobeView.ownedCount} ${wardrobeView.ownedCount === 1 ? 'طقم' : 'أطقم'}`
                  : 'لم يشترِ ملابس بعد — يرتدي ما يناسب عمله وثروته الحالية'}
              </div>
              {/* Chain Step 3, chain-plan element 5 (leather → shoes):
                  the feet — a bought pair with its wear, or barefoot. */}
              <div className="text-[11px] leading-snug text-[#6F5C43]">
                {wardrobeView.wearingShoes
                  ? `يرتدي حذاءً جلديًّا اشتراه بنفسه من محل الملابس · اهتراء ${wardrobeView.shoesWearPct ?? 0}%`
                  : 'حافٍ — لم يشترِ حذاءً بعد، وسيبقى حافيًا حتى يصل حذاء إلى محل الملابس'}
              </div>
              {wardrobeHelpOpen && wardrobeCard && (
                <div className="p-2 rounded-lg bg-[#F6EFF6] border border-[#D3BCD6] text-[#3E2344] space-y-1">
                  <div className="font-extrabold text-[#5B2A63]">{wardrobeCard.titleAr}</div>
                  <div>{wardrobeCard.benefitAr}</div>
                  <div className="text-[#4F3F2B]">{wardrobeCard.helpAr}</div>
                </div>
              )}
            </div>
          )}

          {classView && (
            <div className="pt-1.5 border-t border-[#EFE3C5] font-bold text-[#4F3F2B] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#6F5C43]">
                  <Coins className="w-3.5 h-3.5 text-[#8A6414] shrink-0" />
                  <span>طبقته الاقتصادية</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="font-extrabold text-[#2B2118]">
                    {classView.labelAr}
                  </span>
                  {classCard && (
                    <button
                      type="button"
                      aria-label="ما هذا؟"
                      onClick={() => setClassHelpOpen((v) => !v)}
                      className="w-5 h-5 rounded-full border border-[#8A6414] text-[#8A6414] text-[11px] font-extrabold leading-none flex items-center justify-center hover:bg-[#8A6414] hover:text-white transition-colors"
                    >
                      ؟
                    </button>
                  )}
                </span>
              </div>
              <div className="text-[11px] leading-snug text-[#6F5C43]">
                {classView.reasonsAr.join(' · ')}
              </div>
              {classHelpOpen && classCard && (
                <div className="p-2 rounded-lg bg-[#FBF3DF] border border-[#E3C878] text-[#4F3F2B] space-y-1">
                  <div className="font-extrabold text-[#8A6414]">{classCard.titleAr}</div>
                  <div>{classCard.benefitAr}</div>
                  <div>{classCard.helpAr}</div>
                </div>
              )}
            </div>
          )}

          {healthView && (
            <div className="pt-1.5 border-t border-[#EFE3C5] font-bold text-[#4F3F2B] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#6F5C43]">
                  <Heart className="w-3.5 h-3.5 text-[#B03A2E] shrink-0" />
                  <span>صحته</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="font-extrabold text-[#2B2118]">
                    {healthView.bandAr} — {healthView.score}/100
                  </span>
                  {healthCard && (
                    <button
                      type="button"
                      aria-label="ما هذا؟"
                      onClick={() => setHealthHelpOpen((v) => !v)}
                      className="w-5 h-5 rounded-full border border-[#B03A2E] text-[#B03A2E] text-[11px] font-extrabold leading-none flex items-center justify-center hover:bg-[#B03A2E] hover:text-white transition-colors"
                    >
                      ؟
                    </button>
                  )}
                </span>
              </div>
              <div className="text-[11px] leading-snug text-[#6F5C43]">
                {healthView.factorsAr.join(' · ')}
              </div>
              {healthView.illnessLineAr && (
                <div className="text-[11px] leading-snug font-extrabold text-[#B03A2E]">
                  {healthView.illnessLineAr}
                </div>
              )}
              {healthView.treatmentLineAr && (
                <div className="text-[11px] leading-snug text-[#6F5C43]">
                  {healthView.treatmentLineAr}
                </div>
              )}
              {healthHelpOpen && healthCard && (
                <div className="p-2 rounded-lg bg-[#FBF3DF] border border-[#E3C878] text-[#4F3F2B] space-y-1">
                  <div className="font-extrabold text-[#8A6414]">{healthCard.titleAr}</div>
                  <div>{healthCard.benefitAr}</div>
                  <div>{healthCard.helpAr}</div>
                </div>
              )}
            </div>
          )}

          {showInheritance && inheritanceView && (
            <div className="pt-1.5 border-t border-[#EFE3C5] font-bold text-[#4F3F2B] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#6F5C43]">
                  <ScrollText className="w-3.5 h-3.5 text-[#8A6414] shrink-0" />
                  <span>الميراث</span>
                </span>
                {inheritanceCard && (
                  <button
                    type="button"
                    aria-label="ما هذا؟"
                    onClick={() => setInheritanceHelpOpen((v) => !v)}
                    className="w-5 h-5 rounded-full border border-[#8A6414] text-[#8A6414] text-[11px] font-extrabold leading-none flex items-center justify-center hover:bg-[#8A6414] hover:text-white transition-colors"
                  >
                    ؟
                  </button>
                )}
              </div>
              {inheritanceView.received.map((r) => (
                <div
                  key={`${r.fromCitizenId}-${r.settledMonth}`}
                  className="text-[11px] leading-snug text-[#6F5C43]"
                >
                  ورث عن {r.fromName} ({r.relationAr}):
                  {r.gold > 0
                    ? r.inTrust
                      ? ` ${r.gold} ذهب أمانة لدى القصر`
                      : ` ${r.gold} ذهب`
                    : ''}
                  {r.cubeIds.length > 0 ? ` · ${r.cubeIds.length} أرض/مشروع` : ''}
                  {r.outfitCount > 0 ? ` · ${r.outfitCount} زي` : ''}
                </div>
              ))}
              {inheritanceView.trust > 0 && (
                <div className="text-[11px] leading-snug text-[#8A6414]">
                  أمانة ميراث محفوظة لدى قصر الشعب حتى الرشد: {inheritanceView.trust} ذهب — لا تُنفق ولا تُمسّ قبل بلوغه 18.
                </div>
              )}
              {inheritanceHelpOpen && inheritanceCard && (
                <div className="p-2 rounded-lg bg-[#FBF3DF] border border-[#E3C878] text-[#4F3F2B] space-y-1">
                  <div className="font-extrabold text-[#8A6414]">{inheritanceCard.titleAr}</div>
                  <div>{inheritanceCard.benefitAr}</div>
                  <div>{inheritanceCard.helpAr}</div>
                </div>
              )}
            </div>
          )}

          {driveView && (
            <div className="pt-1.5 border-t border-[#EFE3C5] font-bold text-[#4F3F2B] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#6F5C43]">
                  <Lightbulb className="w-3.5 h-3.5 text-[#8A5F12] shrink-0" />
                  <span>لماذا يفعل ما يفعل؟</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="font-extrabold text-[#2B2118]">
                    مزاجه: {driveView.moodBandAr}
                  </span>
                  {driveCard && (
                    <button
                      type="button"
                      aria-label="ما هذا؟"
                      onClick={() => setDriveHelpOpen((v) => !v)}
                      className="w-5 h-5 rounded-full border border-[#8A5F12] text-[#8A5F12] text-[11px] font-extrabold leading-none flex items-center justify-center hover:bg-[#8A5F12] hover:text-white transition-colors"
                    >
                      ؟
                    </button>
                  )}
                </span>
              </div>
              <div className="text-[11px] leading-snug text-[#6F5C43]">
                {driveView.lineAr}
              </div>
              {driveHelpOpen && driveCard && (
                <div className="p-2 rounded-lg bg-[#FBF3DF] border border-[#E3C878] text-[#4F3F2B] space-y-1">
                  <div className="font-extrabold text-[#8A5F12]">{driveCard.titleAr}</div>
                  <div>{driveCard.benefitAr}</div>
                  <div>{driveCard.helpAr}</div>
                </div>
              )}
            </div>
          )}

          {familyView && (
            <div className="pt-1.5 border-t border-[#EFE3C5] font-bold text-[#4F3F2B] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#6F5C43]">
                  <Heart className="w-3.5 h-3.5 text-[#A83A5C] shrink-0" />
                  <span>الأسرة</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="font-extrabold text-[#2B2118]">
                    {stageView
                      ? `${stageView.labelAr} · ${stageView.age} سنة`
                      : ''}
                  </span>
                  {familyCard && (
                    <button
                      type="button"
                      aria-label="ما هذا؟"
                      onClick={() => setFamilyHelpOpen((v) => !v)}
                      className="w-5 h-5 rounded-full border border-[#A83A5C] text-[#A83A5C] text-[11px] font-extrabold leading-none flex items-center justify-center hover:bg-[#A83A5C] hover:text-white transition-colors"
                    >
                      ؟
                    </button>
                  )}
                </span>
              </div>
              <div className="text-[11px] leading-snug text-[#6F5C43] space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#6F5C43]">أهل البيت</span>
                  <span className="font-extrabold text-[#2B2118]">
                    {familyView.householdSize}{' '}
                    {familyView.householdSize === 1 ? 'فرد' : 'أفراد'}
                    {familyView.homeCubeId === null ? ' · بلا سكن بعد' : ''}
                  </span>
                </div>
                {familyView.spouse && renderFamilyMember(familyView.spouse)}
                {familyView.parents.map(renderFamilyMember)}
                {familyView.children.map(renderFamilyMember)}
                {familyView.householdOthers.map(renderFamilyMember)}
                {!familyView.spouse &&
                  familyView.parents.length === 0 &&
                  familyView.children.length === 0 &&
                  familyView.householdOthers.length === 0 && (
                    <div>يعيش وحده — لا أقارب معروفون في المملكة</div>
                  )}
                {familyView.minorWithoutAdult && (
                  <div className="text-[#A83629]">
                    طفل بلا بالغ في بيته — يحتاج وصيًا
                  </div>
                )}
              </div>
              {familyHelpOpen && familyCard && (
                <div className="p-2 rounded-lg bg-[#FBEDF2] border border-[#E3B3C3] text-[#4F3F2B] space-y-1">
                  <div className="font-extrabold text-[#A83A5C]">{familyCard.titleAr}</div>
                  <div>{familyCard.benefitAr}</div>
                  <div>{familyCard.helpAr}</div>
                </div>
              )}
            </div>
          )}

          {/* Board repair V1: the citizen's money — gold wealth plus
              his held silver fraction from silver-exact wage
              settlement (real money, shown, never invisible). */}
          {registryCitizen && (
            <div className="pt-1.5 border-t border-[#EFE3C5] font-bold text-[#4F3F2B]">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#6F5C43]">ماله</span>
                <span className="font-extrabold text-[#2B2118]">
                  {registryCitizen.wealth} ذهب
                  {(registryCitizen.wageSilver ?? 0) > 0
                    ? ` و${registryCitizen.wageSilver} فضة`
                    : ''}
                </span>
              </div>
            </div>
          )}

          {/* Mega-audit Tier 6 (F1): earned skills */}
          {skillsView && skillsView.length > 0 && (
            <div className="pt-1.5 border-t border-[#EFE3C5] font-bold text-[#4F3F2B] space-y-1">
              <div className="flex items-center gap-1.5 text-[#6F5C43]">
                <Wrench className="w-3.5 h-3.5 text-[#8A6D1F] shrink-0" />
                <span>المهارات</span>
              </div>
              <div className="text-[11px] leading-snug text-[#6F5C43] space-y-0.5">
                {skillsView.map((row) => (
                  <div
                    key={row.themeId}
                    className="flex items-center justify-between gap-2"
                  >
                    <span>{row.themeAr}</span>
                    <span className="font-extrabold text-[#2B2118]">
                      مستوى {row.level} · {row.practiceMonths} شهر ممارسة
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Mega-audit Tier 6 (F3): the peer relationship circle */}
          {circleView && circleView.length > 0 && (
            <div className="pt-1.5 border-t border-[#EFE3C5] font-bold text-[#4F3F2B] space-y-1">
              <div className="flex items-center gap-1.5 text-[#6F5C43]">
                <Users className="w-3.5 h-3.5 text-[#14524A] shrink-0" />
                <span>دائرة العلاقات</span>
              </div>
              <div className="text-[11px] leading-snug text-[#6F5C43] space-y-0.5">
                {circleView.map((entry) => (
                  <button
                    key={entry.citizenId}
                    type="button"
                    onClick={() => onSelectCitizen?.(entry.citizenId)}
                    className="w-full flex items-center justify-between gap-2 text-right hover:bg-[#F7EFDA] rounded-md px-1 py-0.5 transition-colors"
                  >
                    <span className="truncate">{entry.name}</span>
                    <span className="font-extrabold text-[#2B2118] shrink-0">
                      {entry.bandAr} · {entry.score}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Mega-audit Tier 6 (seed): the open conversation book */}
          {bookView && bookView.length > 0 && (
            <div className="pt-1.5 border-t border-[#EFE3C5] font-bold text-[#4F3F2B] space-y-1">
              <div className="flex items-center gap-1.5 text-[#6F5C43]">
                <MessagesSquare className="w-3.5 h-3.5 text-[#5B4A8A] shrink-0" />
                <span>كتاب الأحاديث</span>
              </div>
              <div className="space-y-1.5">
                {bookView.map((record) => (
                  <div
                    key={record.id}
                    className="p-2 rounded-lg bg-[#F4F0FB] border border-[#D8CFF0] text-[11px] leading-snug text-[#4F3F2B] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-[#5B4A8A]">
                        {record.topicAr} — مع {record.otherName}
                      </span>
                      <span className="text-[#6F5C43] shrink-0">
                        شهر {record.month}
                      </span>
                    </div>
                    {record.lines.map((line, i) => (
                      <div key={i} className="flex gap-1.5">
                        <span className="font-extrabold text-[#2B2118] shrink-0">
                          {line.speakerName}:
                        </span>
                        <span>{line.textAr}</span>
                      </div>
                    ))}
                    <div className="text-[#6F5C43]">
                      {record.affinityDelta > 0
                        ? `تقاربت العلاقة بعد هذا الحديث (+${record.affinityDelta})`
                        : record.affinityDelta < 0
                          ? `تباعدت العلاقة بعد هذا الحديث (${record.affinityDelta})`
                          : 'لم تتغير العلاقة بعد هذا الحديث'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Follow toggle button */}
      <button
        type="button"
        onClick={onToggleFollow}
        className={`w-full py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors border ${
          isFollowing
            ? 'bg-[#C9962E] hover:bg-[#D6A43E] border-[#A87A1F] text-[#2B2118]'
            : 'bg-[#14524A] hover:bg-[#1B685E] border-[#14524A] text-white'
        }`}
      >
        <Compass className="w-3.5 h-3.5" />
        <span>{isFollowing ? 'إيقاف التتبع' : 'تتبع'}</span>
      </button>
    </div>
  );
}
