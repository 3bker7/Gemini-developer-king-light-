import {
  BASE_BUY_PRICES,
  FOOD_PER_PERSON_PER_DAY,
  MONTH_DAYS,
  TRADED_RESOURCES,
} from './constants';
import { computePeoplesBankNetWorth, getBankCubeAskPrice } from './bank';
import {
  computeClassDistribution,
  computeUpkeepDue,
} from './classes';
import { computeBourseAdvice } from './economy';
import { computeMonthlyPayroll } from './payroll';
import { getHousingQueue } from './housingOffice';
import { getActiveCVs } from './laborOffice';
import {
  chebyshevDistance,
  findProvinceForCube,
  formatProvinceTitle,
  PALACE_PROVINCE_NAME,
} from './provinces';
import {
  computeIstisnaMarginRate,
  computeIstisnaPotentialCapacity,
  istisnaIncomeBaseline,
  istisnaOutstanding,
  istisnaTierCap,
} from './construction';
import { STRINGS } from './strings';
import type {
  AdvisorAction,
  AdvisorBriefing,
  BankLoan,
  ConstructionIstisna,
  BourseHistoryMap,
  BriefLine,
  BriefSeverity,
  Citizen,
  Cube,
  FaxAdvice,
  GameState,
  LastMonthStats,
  LedgerEntry,
  OfficeFax,
  OfficeFaxStatus,
  PeoplesBank,
  PriceMap,
  Province,
  ProvinceEvent,
  SalarySystemMode,
  ThemeId,
  TradedResourceKey,
  Warehouse,
} from './types';

const VALID_FAX_STATUSES: ReadonlySet<OfficeFaxStatus> = new Set([
  'unread',
  'read',
  'acted',
  'dismissed',
]);

const SEVERITY_ORDER: Record<BriefSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  positive: 3,
  info: 4,
};

export function sanitizeOfficeFaxesOnHydrate(
  raw: OfficeFax[] | undefined
): OfficeFax[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  return raw.map((f, idx) => {
    let id =
      typeof f.id === 'string' && f.id.length > 0 ? f.id : `fax-${f.month ?? 0}-${idx}`;
    if (seenIds.has(id)) {
      id = `${id}-dup-${idx}`;
    }
    seenIds.add(id);
    return {
      ...f,
      id,
      status: VALID_FAX_STATUSES.has(f.status) ? f.status : 'unread',
    };
  });
}

export function countUnreadFaxes(officeFaxes: OfficeFax[]): number {
  let count = 0;
  for (let i = 0; i < officeFaxes.length; i++) {
    if (officeFaxes[i].status === 'unread') count += 1;
  }
  return count;
}

export function classifyBankFaxKind(
  fax: OfficeFax
): 'networth' | 'seize' | 'missed_installment' {
  if (
    fax.id.startsWith('fax-bankwarn-') ||
    fax.textAr.includes('ثروة بنك الشعب')
  ) {
    return 'networth';
  }
  if (
    fax.id.startsWith('fax-seize-') ||
    fax.textAr.includes('محجوزة')
  ) {
    return 'seize';
  }
  return 'missed_installment';
}

export function getFaxIssueKey(fax: OfficeFax): string {
  if (fax.office === 'housing') return 'housing:queue';
  if (fax.office === 'labor') return 'labor:cv';
  if (fax.office === 'registry') {
    return fax.id.startsWith('fax-orphan-') ? 'registry:orphan' : 'registry:death';
  }
  if (fax.id.startsWith('fax-bank-offline-')) return 'bank:offline_deferred';
  return `bank:${classifyBankFaxKind(fax)}`;
}

// Element 5.1 & H5: Offline flood control — merge unread faxes of same (office, issueKey),
// never touching read/acted/dismissed history.
export function appendOrMergeFaxes(
  existing: OfficeFax[],
  incoming: OfficeFax[],
  isOffline: boolean
): OfficeFax[] {
  if (incoming.length === 0) return existing;
  const next = existing.map((f) => ({ ...f }));
  for (const fax of incoming) {
    const normalized: OfficeFax = {
      ...fax,
      status: VALID_FAX_STATUSES.has(fax.status) ? fax.status : 'unread',
    };
    if (isOffline && normalized.status === 'unread') {
      const key = getFaxIssueKey(normalized);
      let mergedIndex = -1;
      for (let i = next.length - 1; i >= 0; i--) {
        if (next[i].status === 'unread' && getFaxIssueKey(next[i]) === key) {
          mergedIndex = i;
          break;
        }
      }
      if (mergedIndex !== -1) {
        next[mergedIndex] = {
          ...next[mergedIndex],
          month: normalized.month,
          textAr: normalized.textAr,
          actionThemeId: normalized.actionThemeId ?? next[mergedIndex].actionThemeId,
        };
        continue;
      }
    }
    next.push(normalized);
  }
  return next;
}

// Element 1.2 & H1: Pure, deterministic live-state advice (never stored, never uses Date.now/Math.random).
export function adviseFax(fax: OfficeFax, state: GameState): FaxAdvice {
  if (fax.office === 'housing') {
    const queue = getHousingQueue(state.citizens, state.totalMonths);
    const oldestWaiting = queue.reduce((m, q) => Math.max(m, q.waitingMonths), 0);
    if (queue.length === 0) {
      return {
        dataAr: 'طابور الإسكان الحالي: 0 أسرة منتظرة',
        recommendationAr: 'انتهت الحاجة — تم حل مشكلة السكن',
        action: { type: 'none' },
        resolved: true,
      };
    }
    return {
      dataAr: `طابور الإسكان الحالي: ${queue.length} أسرة · أقدم انتظار: ${oldestWaiting} شهر`,
      recommendationAr: `يُنصح ببناء ${queue.length} بيت (بيت لكل أسرة منتظرة)`,
      action: { type: 'arm_theme', themeId: 'house' },
      resolved: false,
    };
  }

  if (fax.office === 'bank') {
    const kind = classifyBankFaxKind(fax);

    if (kind === 'networth' || kind === 'seize') {
      const bankNetWorth = computePeoplesBankNetWorth(
        state.peoplesBank,
        state.cubes,
        state.prices,
        state.totalMonths
      );
      const bankCubes = state.cubes.filter((c) => c.owner === 'bank');
      let cheapestCube: Cube | null = null;
      let cheapestAsk = Infinity;
      for (const c of bankCubes) {
        const ask = getBankCubeAskPrice(state.cubes, c, state.totalMonths);
        if (
          ask < cheapestAsk ||
          (ask === cheapestAsk && cheapestCube !== null && c.id < cheapestCube.id)
        ) {
          cheapestAsk = ask;
          cheapestCube = c;
        }
      }

      if (kind === 'seize') {
        if (bankCubes.length === 0) {
          return {
            dataAr: `أراضي بنك الشعب حالياً: 0 · خزينة المملكة: ${state.gold} ذهب`,
            recommendationAr: 'انتهت الحاجة — تم استرداد الأراضي المحجوزة',
            action: { type: 'none' },
            resolved: true,
          };
        }
        return {
          dataAr: `أراضي لدى بنك الشعب: ${bankCubes.length} · أرخص سعر استرداد: ${cheapestAsk} ذهب`,
          recommendationAr: cheapestCube
            ? `راجع الأراضي المحجوزة للاسترداد (الأرخص حالياً ${cheapestAsk} ذهب)`
            : 'راجع لوحة البنك لاسترداد الأراضي المحجوزة',
          action: cheapestCube
            ? { type: 'focus_cube', cubeId: cheapestCube.id }
            : { type: 'open_bank' },
          resolved: false,
        };
      }

      // People's Bank netWorth warning fax
      const dataAr = `ثروة بنك الشعب: ${bankNetWorth} ذهب · خزينة المملكة: ${state.gold} ذهب`;
      if (bankNetWorth <= 2 * state.gold) {
        return {
          dataAr,
          recommendationAr: 'انتهت الحاجة — ثروة بنك الشعب لم تعد تتجاوز ضعف خزنتك',
          action: { type: 'none' },
          resolved: true,
        };
      }

      if (cheapestCube) {
        return {
          dataAr,
          recommendationAr: `يُنصح بمراجعة الأراضي المحجوزة للاسترداد (الأرخص ${cheapestAsk} ذهب)`,
          action: { type: 'focus_cube', cubeId: cheapestCube.id },
          resolved: false,
        };
      }
      return {
        dataAr,
        recommendationAr: 'راجع لوحة بنك الشعب لموازنة الخزنة ومتابعة استثماراته',
        action: { type: 'open_bank' },
        resolved: false,
      };
    }

    // Missed-installment / offline deferred bank fax
    const activeLoan = state.bankLoans.find((l) => l.status === 'active') ?? null;
    if (!activeLoan) {
      return {
        dataAr: 'لا يوجد قرض حسن قائم حالياً في قصر الشعب',
        recommendationAr: 'انتهت الحاجة — لا يوجد قرض قائم',
        action: { type: 'none' },
        resolved: true,
      };
    }

    const dataAr = `القرض الحسن القائم: المسدّد ${activeLoan.paidSoFar}/${activeLoan.repayable} ذهب · تعثرات: ${activeLoan.missedCount}/3`;

    // Check warehouse surplus: qty >= 20 and price >= base (only if Bourse is unlocked at level >= 2)
    let bestResource: TradedResourceKey | null = null;
    let bestSurplusValue = -1;
    if (state.level >= 2) {
      for (const res of TRADED_RESOURCES) {
        const qty = state.warehouse[res] ?? 0;
        const price = state.prices[res] ?? 0;
        const base = BASE_BUY_PRICES[res] ?? Infinity;
        if (qty >= 20 && price >= base) {
          const val = qty * price;
          if (val > bestSurplusValue) {
            bestSurplusValue = val;
            bestResource = res;
          }
        }
      }
    }

    if (bestResource) {
      const resLabel = STRINGS.resources[bestResource] ?? bestResource;
      return {
        dataAr,
        recommendationAr: `بِع من فائض ${resLabel} في البورصة لتغطية القسط`,
        action: { type: 'open_bourse' },
        resolved: false,
      };
    }

    return {
      dataAr,
      recommendationAr: 'راجع لوحة البنك وادفع من الخزنة أو اسدد مبكراً جزئياً',
      action: { type: 'open_bank' },
      resolved: false,
    };
  }

  if (fax.office === 'registry') {
    const totalDeceased = state.eternalRecord.length;
    const heldEstates = state.palaceOfPeople.heldEstates;
    if (fax.id.startsWith('fax-orphan-')) {
      return {
        dataAr: `بلاغ أسرة يتيمة من السجل المدني · إجمالي السجل الأبدي: ${totalDeceased}`,
        recommendationAr: 'الأطفال في مسكنهم بأمان — تابع أحوال السجل المدني ورعايتهم',
        action: { type: 'none' },
        resolved: false,
      };
    }
    return {
      dataAr: `إجمالي الوفيات في السجل الأبدي: ${totalDeceased} · تركات محفوظة: ${heldEstates} ذهب`,
      recommendationAr: 'اطّلع على تبويب السجل الأبدي في مكاتب القصر لحفظ أسماء المتوفين',
      action: { type: 'none' },
      resolved: false,
    };
  }

  // office === 'labor'
  const cvs = getActiveCVs(state.citizens, state.totalMonths);
  const unfilledAds = state.privateAds.filter((a) => a.filledBy === null).length;
  const dataAr = `السير الذاتية النشطة: ${cvs.length} · إعلانات القطاع الخاص الشاغرة: ${unfilledAds}`;

  if (cvs.length === 0) {
    return {
      dataAr,
      recommendationAr: 'انتهت الحاجة — لا توجد سير ذاتية بانتظار التوظيف',
      action: { type: 'none' },
      resolved: true,
    };
  }

  // Bucket CV top attributes into farms (physical), workshops (professional), services (social)
  let physicalCount = 0;
  let professionalCount = 0;
  let socialCount = 0;
  for (const cv of cvs) {
    if (cv.topAttribute === 'physical' || cv.topAttribute === 'health') {
      physicalCount += 1;
    } else if (
      cv.topAttribute === 'professional' ||
      cv.topAttribute === 'intelligence'
    ) {
      professionalCount += 1;
    } else {
      socialCount += 1;
    }
  }

  let recommendedTheme: ThemeId = 'farm';
  let bucketLabel = 'المزارع';
  if (
    state.level >= 2 &&
    professionalCount > physicalCount &&
    professionalCount >= socialCount
  ) {
    recommendedTheme = 'workshop';
    bucketLabel = 'الورش الحرفية';
  } else if (
    state.level >= 2 &&
    socialCount > physicalCount &&
    socialCount > professionalCount
  ) {
    recommendedTheme = 'shop';
    bucketLabel = 'المحلات والخدمات';
  }

  const themeName = STRINGS.themes[recommendedTheme]?.name ?? recommendedTheme;
  return {
    dataAr,
    recommendationAr: `أعلى طلب توظيف في ${bucketLabel} — يُنصح ببناء ${themeName}`,
    action: { type: 'arm_theme', themeId: recommendedTheme },
    resolved: false,
  };
}

export interface AdvisorBriefingInput {
  month: number;
  arrears: number;
  bankLoans: BankLoan[];
  inflationIndex: number;
  lastMonthStats: LastMonthStats;
  citizens: Citizen[];
  totalMonths: number;
  peoplesBank: PeoplesBank;
  cubes: Cube[];
  prices: PriceMap;
  gold: number;
  citizenWealth: number;
  population: number;
  satisfaction: number;
  provinces?: Province[];
  provinceEvents?: ProvinceEvent[];
  pendingArrivals?: number;
  // Tier 4 (D1): the advisor reads the real stores for the founding
  // food guidance. Optional so older direct callers keep compiling.
  warehouse?: Warehouse;
  // Mega-audit Tier 6 (F5): the bourse's 7-day memory. When present,
  // the §7.4 price-advice rule speaks (with its honesty note); when
  // absent or short, it honestly stays silent.
  priceHistory?: BourseHistoryMap;
  stockHistory?: BourseHistoryMap;
  // Board repair V1: the payroll-projection warning's inputs — the
  // palace fund beside the treasury, and the wage system that prices
  // the next payroll. Optional for older direct callers.
  palaceGold?: number;
  salaryMode?: SalarySystemMode;
  minimumWageGold?: number;
  /** Mizan م4: the market factor map — the payroll projection
   * quotes the wage the settlement will actually pay. Absent ⇒
   * every factor 1 (the pre-م4 table projection). */
  wagePressure?: Partial<Record<ThemeId, number>>;
  // Board queue #2: the Istisna' construction contract, so the
  // advisor can quote the bank's real commissioning capacity and
  // name a frozen/deferred contract with its true numbers (B8:
  // the bank is one tap away via open_bank). Optional for older
  // direct callers.
  constructionIstisna?: ConstructionIstisna;
}

// Element 1.3 & H1: Pure, deterministic monthly briefing computed once per month boundary.
export function computeAdvisorBriefing(
  input: AdvisorBriefingInput
): AdvisorBriefing {
  const lines: BriefLine[] = [];
  const activeLoan = input.bankLoans.find((l) => l.status === 'active') ?? null;
  const housingQueue = getHousingQueue(input.citizens, input.totalMonths);
  const bankNetWorth = computePeoplesBankNetWorth(
    input.peoplesBank,
    input.cubes,
    input.prices,
    input.totalMonths
  );
  const avgCitizenWealth = Math.floor(
    input.citizenWealth / Math.max(1, input.population)
  );

  // 1. arrears > 0 -> critical. Mega-audit Tier 5: the old line claimed
  // satisfaction is "capped at 50" — Tier 2 (S3) replaced that cliff
  // with a proportional per-capita penalty, so the text now says what
  // the engine does. Tier 5 (E4): persistent lines carry a second
  // phrasing chosen by the band of their own driving value, so a
  // months-long condition does not read byte-identical every month —
  // the wording changes because the kingdom's numbers changed.
  if (input.arrears > 0) {
    lines.push({
      severity: 'critical',
      textAr:
        input.arrears >= 500
          ? `متأخرات رواتب متراكمة: ${input.arrears} ذهب — كل شهر بلا سداد يزيد خفض رضا الشعب`
          : `متأخرات رواتب ${input.arrears} ذهب — تخفض رضا الشعب كل شهر حتى تُسدَّد`,
      action: { type: 'none' },
    });
  }

  // 1b. Board repair V1 — the payroll-projection warning (the salary
  // panel's honesty valve): when the projected NEXT payroll under
  // the king's own system exceeds a quarter of everything he can
  // actually pay with (treasury + palace fund), the advisor says so
  // with the real numbers — no decree is blocked, but none is
  // silent either. The projection is the engine's own payroll
  // computation on the current crew, not an estimate.
  if (input.salaryMode) {
    const projected = computeMonthlyPayroll(
      input.cubes,
      input.population,
      input.salaryMode,
      input.minimumWageGold ?? 0,
      input.wagePressure
    );
    const available = Math.max(0, input.gold) + Math.max(0, input.palaceGold ?? 0);
    if (projected.workers > 0 && projected.due > available / 4) {
      lines.push({
        severity: 'high',
        textAr:
          input.salaryMode === 'monthly'
            ? `رواتب الشهر القادم المتوقعة ${projected.due} ذهب لطاقم من ${projected.workers} عاملاً — تتجاوز ربع مواردك المتاحة (الخزينة ${input.gold} + قصر الشعب ${input.palaceGold ?? 0})`
            : `رواتب الشهر القادم المتوقعة ${projected.due} ذهب لطاقم من ${projected.workers} عاملاً تُدفع يومياً — تتجاوز ربع مواردك المتاحة (الخزينة ${input.gold} + قصر الشعب ${input.palaceGold ?? 0})`,
        action: { type: 'none' },
      });
    }
  }

  // 2. active loan && missedCount >= 2 -> critical
  if (activeLoan && activeLoan.missedCount >= 2) {
    lines.push({
      severity: 'critical',
      textAr: 'قسطان متعثران — الحجز بعد شهر واحد',
      action: { type: 'open_bank' },
    });
  }

  // 2b. Board queue #2 — Istisna' construction (استصناع البناء):
  // the advisor speaks only with the contract's real numbers. A
  // frozen contract is critical; a deferred installment is named
  // with its duty framing (إنظار المعسر — the price never grows);
  // and when the treasury cannot build while the bank could
  // commission, the line quotes the real capacity and the declared
  // margin rate, one tap from the bank (B8 deep-link).
  const istisna = input.constructionIstisna;
  if (istisna) {
    const marginPct = (computeIstisnaMarginRate(input.inflationIndex) * 100)
      .toFixed(1)
      .replace(/\.0$/, '');
    if (istisna.status === 'frozen') {
      lines.push({
        severity: 'critical',
        textAr: `استصناع البناء مجمّد: ثمن مؤجل متبقٍّ ${istisnaOutstanding(istisna)} ذهب وأقساط مؤجلة ${istisna.deferredDue} ذهب — الثمن ثابت لا يزيد بالتأخير، وسداد الأقساط يعيد الاستصناع`,
        action: { type: 'open_bank' },
      });
    } else if (istisna.status === 'active' && istisna.deferredDue > 0) {
      lines.push({
        severity: 'high',
        textAr: `أقساط استصناع مؤجلة ${istisna.deferredDue} ذهب من ثمن ${istisna.repayable} ذهب — الإنظار واجب عند العسر والثمن لا ينمو بالتأجيل`,
        action: { type: 'open_bank' },
      });
    } else if (
      (istisna.status === 'none' || istisna.status === 'ready') &&
      input.gold < 100
    ) {
      const capacity =
        istisna.status === 'ready'
          ? Math.max(
              0,
              computeIstisnaPotentialCapacity(
                input.peoplesBank.gold,
                input.lastMonthStats
              ) - istisnaOutstanding(istisna)
            )
          : computeIstisnaPotentialCapacity(
              input.peoplesBank.gold,
              input.lastMonthStats
            );
      if (capacity >= 100) {
        lines.push({
          severity: 'medium',
          textAr:
            istisna.status === 'ready'
              ? `الخزينة ${input.gold} ذهب لا تكفي البناء — استصناع البناء جاهز: بنك الشعب يستصنع حتى ${capacity} ذهب بربح معلن (حاليًا ${marginPct}٪ يُحتسب مبلغًا معلومًا عند التعاقد)`
              : `الخزينة ${input.gold} ذهب لا تكفي البناء — بنك الشعب يستطيع استصناع مبانٍ حتى ${capacity} ذهب بربح معلن (حاليًا ${marginPct}٪) ويبيعها لك بثمن مؤجل: فعّل استصناع البناء من البنك`,
          action: { type: 'open_bank' },
        });
      }
    }
    // Eligibility gate (owner decision 2026-11-30): when the king
    // is poor enough to reach for the facility, the advisor names
    // the standing conditions that would refuse him — with their
    // numbers and a deep-link to where each is fixed (B8). The
    // per-build refusal itself is named by the build toast.
    if (
      (istisna.status === 'ready' || istisna.status === 'active') &&
      input.gold < 100
    ) {
      if (input.arrears > 0) {
        const palace = input.cubes.find((c) => c.themeId === 'palace');
        lines.push({
          severity: 'high',
          textAr: `أهلية الاستصناع: متأخرات أجور ${input.arrears} ذهب تمنع أي تمويل جديد حتى تُسدَّد — سجلّك النظيف شرط البنك الأول`,
          action: palace
            ? { type: 'focus_cube', cubeId: palace.id }
            : { type: 'open_bank' },
        });
      } else if (istisnaIncomeBaseline(input.lastMonthStats) <= 0) {
        lines.push({
          severity: 'medium',
          textAr: 'أهلية الاستصناع: لا دخل مسجلًا للمملكة بعد — البنك يشترط إثبات دخل شهر كامل قبل أول تمويل',
          action: { type: 'open_bank' },
        });
      } else {
        const tierCap = istisnaTierCap(istisna.settledContracts);
        const potential = Math.max(
          0,
          computeIstisnaPotentialCapacity(
            input.peoplesBank.gold,
            input.lastMonthStats
          ) - istisnaOutstanding(istisna)
        );
        if (Number.isFinite(tierCap) && tierCap < potential) {
          lines.push({
            severity: 'medium',
            textAr: `أهلية الاستصناع: سقف سجل سدادك الحالي ${tierCap} ذهب (${istisna.settledContracts} عقدًا مسددًا بالكامل) — كل سداد كامل يرفع سقفك`,
            action: { type: 'open_bank' },
          });
        }
      }
    }
  }

  // 3. inflationIndex > 130 -> high
  if (input.inflationIndex > 130) {
    lines.push({
      severity: 'high',
      textAr: `مؤشر الغلاء ${input.inflationIndex} — الأسعار تلتهم المرتبات`,
      action: { type: 'open_bourse' },
    });
  }

  // 4. lastMonthStats.unmetFood > 0 -> high
  // Causes-UI sandbox (Chain-4 defect ع-3): the hunger toast and the
  // food_channel card send the king HERE "to see the broken link and
  // its cause" — so the recorded causes are rendered, not just the
  // headcount. Each cause line is the engine's own recorded sentence
  // verbatim (lastMonthStats.foodShortageCauses), and its action is
  // the deep link to ITS broken link: arm_theme of the root theme the
  // cause object itself computed (foodShortageCauseRoots, index-
  // aligned). A cause with no buildable root (money, transport)
  // carries no button rather than a generic one that lies. When no
  // causes were recorded (pre-causes-UI saves), the headcount line
  // keeps its legacy farm deep link and no cause lines appear.
  if (input.lastMonthStats.unmetFood > 0) {
    const shortageCauses = input.lastMonthStats.foodShortageCauses ?? [];
    const shortageRoots = input.lastMonthStats.foodShortageCauseRoots ?? [];
    lines.push({
      severity: 'high',
      textAr: `${input.lastMonthStats.unmetFood} مواطن لم يجد غذاءً كافياً الشهر الماضي`,
      action:
        shortageCauses.length > 0
          ? { type: 'none' }
          : { type: 'arm_theme', themeId: 'farm' },
    });
    for (let i = 0; i < shortageCauses.length; i++) {
      const root = shortageRoots[i] ?? null;
      lines.push({
        severity: 'high',
        textAr: shortageCauses[i],
        action: root
          ? { type: 'arm_theme', themeId: root }
          : { type: 'none' },
      });
    }
  }

  // 5. housing queue >= 5 -> medium
  if (housingQueue.length >= 5) {
    lines.push({
      severity: 'medium',
      textAr:
        housingQueue.length >= 15
          ? `أسر بلا بيوت: ${housingQueue.length} أسرة تنتظر سكناً منذ شهور`
          : `طابور الإسكان وصل ${housingQueue.length} أسرة`,
      action: { type: 'arm_theme', themeId: 'house' },
    });
  }

  // 6. peoplesBank netWorth > 2 * gold -> medium
  if (bankNetWorth > 2 * input.gold) {
    lines.push({
      severity: 'medium',
      textAr:
        bankNetWorth > 4 * input.gold
          ? `بنك الشعب صار أغنى من خزينتك بأضعاف: ${bankNetWorth} ذهب`
          : `ثروة بنك الشعب ${bankNetWorth} تتضخم مقابل خزينتك`,
      action: { type: 'open_bank' },
    });
  }

  // 7. average citizen wealth < 20 && population >= 10 -> medium
  if (avgCitizenWealth < 20 && input.population >= 10) {
    lines.push({
      severity: 'medium',
      textAr:
        avgCitizenWealth < 10
          ? `جيوب المواطنين شبه فارغة: متوسط الثروة ${avgCitizenWealth} ذهب فقط`
          : `متوسط ثروة المواطن ${avgCitizenWealth} — الشعب فقير`,
      action: { type: 'none' },
    });
  }

  // 8. gold > 3000 && no active loan -> positive
  if (input.gold > 3000 && !activeLoan) {
    lines.push({
      severity: 'positive',
      textAr:
        input.gold > 8000
          ? `ذهب الخزينة يفيض (${input.gold}) — استثمره في التوسع قبل أن يأكله الغلاء`
          : `الخزينة ممتلئة (${input.gold}) — التوسع أو سداد المستقبل أرخص الآن`,
      action: { type: 'none' },
    });
  }

  // 9. satisfaction >= 75 -> positive
  if (input.satisfaction >= 75) {
    lines.push({
      severity: 'positive',
      textAr:
        input.satisfaction >= 90
          ? `رضا الشعب في قمته (${input.satisfaction}) — مملكتك تجذب القادمين الجدد`
          : `الشعب راضٍ (${input.satisfaction}) — ظروف مثالية للنمو والتوسع`,
      action: { type: 'none' },
    });
  }

  // Prompt 7 Element 5.2: Province & Arrival Camp briefing lines
  const provinces = input.provinces ?? [];
  const provinceEvents = input.provinceEvents ?? [];
  const pendingArrivals = Math.max(0, Math.floor(input.pendingArrivals ?? 0));
  const resolveProvinceTitle = (centerCubeId: number): string => {
    const direct = findProvinceForCube(provinces, centerCubeId);
    if (direct) return formatProvinceTitle(direct.nameAr);
    const refCube = input.cubes[centerCubeId];
    if (refCube && provinces.length > 0) {
      let nearest = provinces[0];
      let bestDist = Infinity;
      for (let i = 0; i < provinces.length; i++) {
        const pCube = input.cubes[provinces[i].centerCubeId];
        if (!pCube) continue;
        const d = chebyshevDistance(refCube, pCube);
        if (
          d < bestDist ||
          (d === bestDist && provinces[i].centerCubeId < nearest.centerCubeId)
        ) {
          bestDist = d;
          nearest = provinces[i];
        }
      }
      if (bestDist < Infinity) {
        return formatProvinceTitle(nearest.nameAr);
      }
    }
    return formatProvinceTitle(PALACE_PROVINCE_NAME);
  };

  // V5 Prompt 9: class economy truth — distribution computed from the
  // citizens themselves, upkeep forecast from the real formula. At most
  // one class line and one upkeep line, most urgent first.
  {
    const upkeep = computeUpkeepDue(
      input.cubes,
      input.population,
      input.totalMonths
    );
    const stats = input.lastMonthStats;
    if (upkeep.total > input.gold) {
      lines.push({
        severity: 'high',
        textAr: `صيانة الشهر القادم ${upkeep.total} ذهب تتجاوز خزينة المملكة (${input.gold}) — مبانٍ ستتدهور إن لم يتوفر الذهب`,
        action: { type: 'none' },
      });
    } else if (
      typeof stats.upkeepDue === 'number' &&
      typeof stats.upkeepPaid === 'number' &&
      stats.upkeepPaid < stats.upkeepDue
    ) {
      lines.push({
        severity: 'medium',
        textAr: `عجزت الخزينة عن صيانة الشهر الماضي كاملة (${stats.upkeepPaid} من ${stats.upkeepDue}) — مبانٍ متدهورة تنتظر الدفع`,
        action: { type: 'none' },
      });
    }

    const totalCitizens = input.citizens.length;
    if (totalCitizens >= 5) {
      const dist = computeClassDistribution(
        input.citizens,
        input.cubes,
        input.totalMonths
      );
      const unemployedShare = dist.unemployed / totalCitizens;
      const wealthyShare = (dist.rich + dist.investor) / totalCitizens;
      if (unemployedShare >= 0.34) {
        lines.push({
          severity: 'high',
          textAr:
            unemployedShare >= 0.5
              ? `أكثر من نصف الشعب بلا عمل: ${dist.unemployed} من ${totalCitizens} — ابنِ مشاريع تشغّلهم`
              : `البطالة تضرب المملكة: ${dist.unemployed} من ${totalCitizens} بلا عمل ولا مشروع`,
          action: { type: 'none' },
        });
      } else if ((stats.theftsCaught ?? 0) > 0) {
        lines.push({
          severity: 'medium',
          textAr: `ضُبطت ${stats.theftsCaught} سرقة هذا الشهر — جائعون يائسون يمدّون أيديهم`,
          action: { type: 'none' },
        });
      } else if (wealthyShare >= 0.25) {
        lines.push({
          severity: 'positive',
          textAr: `طبقة الأغنياء والمستثمرين تنمو: ${dist.rich + dist.investor} من ${totalCitizens} — مشاريع خاصة تتّسع`,
          action: { type: 'none' },
        });
      }
    }
  }

  // V5 Prompt 12: health truth — disease deaths first, then a sick
  // kingdom with no clinic (or a clinic with no doctor / no medicine).
  // Every number comes from lastMonthStats and the real map/registry.
  {
    const stats = input.lastMonthStats;
    const sick = stats.sickCitizens ?? 0;
    const clinicBuilt = input.cubes.some(
      (c) =>
        c.owner === 'player' &&
        (c.themeId === 'clinic' || c.secondThemeId === 'clinic')
    );
    const doctorWorking = input.citizens.some(
      (c) => c.jobThemeId === 'clinic'
    );
    if ((stats.diseaseDeaths ?? 0) > 0) {
      lines.push({
        severity: 'critical',
        textAr: `مات ${stats.diseaseDeaths} من الشعب بمرض هذا الشهر — المرض المهمل يقتل، والعيادة بدوائها وطبيبها هي الجواب`,
        action: { type: 'none' },
      });
    } else if (sick >= 3 && !clinicBuilt) {
      lines.push({
        severity: 'high',
        textAr: `${sick} مرضى في المملكة ولا عيادة فيها — ابنِ عيادة قبل أن يتحول المرض إلى وفيات`,
        action: { type: 'none' },
      });
    } else if (sick >= 3 && clinicBuilt && !doctorWorking) {
      lines.push({
        severity: 'high',
        textAr: `${sick} مرضى والعيادة بلا طبيب — الدواء وحده لا يعالج أحدًا`,
        action: { type: 'none' },
      });
    } else if (sick >= 3 && (stats.medicineStockTotal ?? 0) <= 0) {
      lines.push({
        severity: 'medium',
        textAr: `${sick} مرضى ودواء العيادات نفد — الاستيراد يحتاج ذهبًا في الخزينة`,
        action: { type: 'none' },
      });
    } else if ((stats.newIllnessCases ?? 0) >= 5) {
      lines.push({
        severity: 'medium',
        textAr: `انتشار مرضي: ${stats.newIllnessCases} إصابة جديدة هذا الشهر — راقب العيادات والمخالطين`,
        action: { type: 'none' },
      });
    }
  }

  const monthEvents = provinceEvents.filter((ev) => ev.month === input.month);
  const emittedProvinceTexts = new Set<string>();
  const pushUniqueLine = (line: BriefLine) => {
    if (emittedProvinceTexts.has(line.textAr)) return;
    emittedProvinceTexts.add(line.textAr);
    lines.push(line);
  };

  for (let i = 0; i < monthEvents.length; i++) {
    const ev = monthEvents[i];
    if (ev.kind === 'village_joined') {
      const title = resolveProvinceTitle(ev.centerCubeId);
      pushUniqueLine({
        severity: 'positive',
        textAr: `انضمت قرية جديدة — ${title} كبرت`,
        action: { type: 'none' },
      });
    } else if (ev.kind === 'village_defected') {
      const title = resolveProvinceTitle(ev.centerCubeId);
      pushUniqueLine({
        severity: 'critical',
        textAr: `قرية انفصلت عنك — راجع رضا ${title}`,
        action: { type: 'none' },
      });
    } else if (ev.kind === 'province_formed') {
      const title = resolveProvinceTitle(ev.centerCubeId);
      pushUniqueLine({
        severity: 'info',
        textAr: `تشكلت ولاية جديدة: ${title}`,
        action: { type: 'none' },
      });
    }
  }

  if (pendingArrivals > 0) {
    lines.push({
      severity: 'medium',
      textAr: `مخيم الوصول ممتلئ — ${pendingArrivals} قادم ينتظر`,
      action: { type: 'arm_theme', themeId: 'house' },
    });
  }

  // Mega-audit Tier 4 (D1): the founding lessons, repeated monthly
  // until they are DONE — food first, then water (amendment B8: the
  // advice is a deep-link button to the building itself). Days of
  // stock are computed from the real warehouse, never scripted.
  if (input.warehouse) {
    const hasFoodSource = input.cubes.some(
      (c) =>
        c.owner === 'player' &&
        (c.themeId === 'farm' ||
          c.themeId === 'wheat_farm' ||
          c.themeId === 'sea' ||
          c.themeId === 'orchard' ||
          c.themeId === 'pasture' ||
          c.secondThemeId === 'farm' ||
          c.secondThemeId === 'wheat_farm' ||
          c.secondThemeId === 'sea' ||
          c.secondThemeId === 'orchard' ||
          c.secondThemeId === 'pasture')
    );
    if (!hasFoodSource) {
      const w = input.warehouse;
      const foodTotal =
        (w.fish ?? 0) +
        (w.crops ?? 0) +
        (w.wheat ?? 0) +
        (w.fruit ?? 0) +
        (w.lamb ?? 0) +
        (w.beef ?? 0) +
        (w.bread ?? 0) +
        (w.flour ?? 0);
      const daysLeft = Math.floor(
        foodTotal / Math.max(1, input.population * FOOD_PER_PERSON_PER_DAY)
      );
      lines.push({
        severity: daysLeft <= 3 ? 'critical' : 'high',
        textAr:
          daysLeft <= 3
            ? `لا مصدر طعام بعد — المخزون يكفي ${daysLeft} أيام فقط. مهمتك الأولى: ابنِ مزرعة أو بحراً`
            : `لا مصدر طعام بعد — المخزون يكفي ${daysLeft} أيام. ابنِ مزرعة أو بحراً قبل أن ينفد`,
        action: { type: 'arm_theme', themeId: 'farm' },
      });
    } else {
      const hasWell = input.cubes.some(
        (c) =>
          c.owner === 'player' &&
          (c.themeId === 'well' || c.secondThemeId === 'well')
      );
      if (!hasWell) {
        lines.push({
          severity: 'medium',
          textAr: 'الطعام بدأ يتدفق — الدرس التالي: ابنِ بئراً حتى لا يعطش الشعب',
          action: { type: 'arm_theme', themeId: 'well' },
        });
      }
    }
  }

  // Mega-audit Tier 4 (D6): the unburied dead. The inheritance pass
  // already files a registry fax every month, but a fax never lands
  // as a prompt — with more than ten unburied the advisor says it
  // plainly, with the cemetery one tap away (B8 deep-link).
  if ((input.lastMonthStats.unburiedGraves ?? 0) > 10) {
    const hasCemetery = input.cubes.some(
      (c) =>
        c.owner === 'player' &&
        (c.themeId === 'cemetery' || c.secondThemeId === 'cemetery')
    );
    if (!hasCemetery) {
      lines.push({
        severity: 'high',
        textAr:
          (input.lastMonthStats.unburiedGraves ?? 0) > 30
            ? `الموتى يتراكمون بلا دفن: ${input.lastMonthStats.unburiedGraves} قبراً — ابنِ مقبرة تليق بموتى المملكة`
            : `${input.lastMonthStats.unburiedGraves} قبراً بلا دفن — ابنِ مقبرة تليق بموتى المملكة`,
        action: { type: 'arm_theme', themeId: 'cemetery' },
      });
    }
  }

  // Chain Step 3, element 9: the tool service speaks. Unmet repairs
  // mean workplaces ran on worn kits — the cause is craftsmen
  // capacity (or a private owner's empty wallet, which the line does
  // not claim to know); unmet consumables mean the warehouse ran out
  // of tool stock. Both lines carry their measured counts, and the
  // repair line deep-links to arming a blacksmith (B8).
  if ((input.lastMonthStats.toolRepairsUnmet ?? 0) > 0) {
    lines.push({
      severity: 'medium',
      textAr: `${input.lastMonthStats.toolRepairsUnmet} صيانة عدّة لم تُنجز الشهر الماضي — أماكن العمل تعمل بعدّة بالية؛ الحدادون والنجارون المتاحون لا يكفون الطلب`,
      action: { type: 'arm_theme', themeId: 'blacksmith' },
    });
  }
  if ((input.lastMonthStats.toolConsumablesUnmet ?? 0) > 0) {
    lines.push({
      severity: 'medium',
      textAr: `${input.lastMonthStats.toolConsumablesUnmet} عدّة مستهلكة لم تجد مخزون أدوات الشهر الماضي — مخزن المملكة فارغ من الأدوات`,
      action: { type: 'arm_theme', themeId: 'workshop' },
    });
  }

  // Mega-audit Tier 6 (F5): the §7.4 price-advice rule — keyed to the
  // price engine's own mean-reversion anchor over the full 7-day
  // memory, at most two actionable lines, and ALWAYS followed by its
  // honesty note when it speaks (a rule claiming more precision than
  // the formula contains would break this game's truth law).
  if (input.priceHistory && input.stockHistory && input.warehouse) {
    const advice = computeBourseAdvice(
      input.prices,
      input.priceHistory,
      input.stockHistory,
      input.warehouse
    ).filter((a) => a.kind !== 'hold');
    if (advice.length > 0) {
      for (const a of advice.slice(0, 2)) {
        lines.push({
          severity: a.kind === 'urgent_sell' ? 'high' : 'medium',
          textAr: a.textAr,
          action: { type: 'open_bourse' },
        });
      }
      lines.push({
        severity: 'info',
        textAr: STRINGS.bourse.adviceHonesty,
        action: { type: 'none' },
      });
    }
  }

  // Stable sort by severity
  lines.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);

  const topLine = lines.find((l) => l.action.type !== 'none');
  const topAction: AdvisorAction = topLine ? topLine.action : { type: 'none' };

  return {
    month: input.month,
    lines,
    topAction,
  };
}

// Element 1.3 & H1: Pure, deterministic monthly briefing computed directly from GameState.
export function advisorBriefing(state: GameState): AdvisorBriefing {
  return computeAdvisorBriefing({
    month: state.totalMonths,
    arrears: state.arrears,
    bankLoans: state.bankLoans,
    inflationIndex: state.inflationIndex,
    lastMonthStats: state.lastMonthStats,
    citizens: state.citizens,
    totalMonths: state.totalMonths,
    peoplesBank: state.peoplesBank,
    cubes: state.cubes,
    prices: state.prices,
    gold: state.gold,
    citizenWealth: state.citizenWealth,
    population: state.population,
    satisfaction: state.satisfaction,
    provinces: state.provinces,
    provinceEvents: state.provinceEvents,
    pendingArrivals: state.pendingArrivals,
    warehouse: state.warehouse,
    priceHistory: state.priceHistory,
    stockHistory: state.stockHistory,
    palaceGold: state.palaceOfPeople.gold,
    salaryMode: state.salarySystem?.mode,
    minimumWageGold: state.minimumWageGold,
    wagePressure: state.wagePressure.factors,
    constructionIstisna: state.constructionIstisna,
  });
}

// H4 Shared selector: single source of truth for month window treasury summary used by BOTH
// Inspector (خزينة المملكة) and AdvisorOverlay (موجز المملكة).
export function computeMonthLedgerSummary(ledger: LedgerEntry[], day: number): {
  monthStart: number;
  monthIn: number;
  monthOut: number;
  monthNet: number;
} {
  const safeDay = Math.max(1, day);
  const monthStart = Math.floor((safeDay - 1) / MONTH_DAYS) * MONTH_DAYS + 1;
  let monthIn = 0;
  let monthOut = 0;
  for (let i = 0; i < ledger.length; i++) {
    const e = ledger[i];
    if (e.day < monthStart) continue;
    if (e.amount > 0) monthIn += e.amount;
    else if (e.amount < 0) monthOut += Math.abs(e.amount);
  }
  return {
    monthStart,
    monthIn,
    monthOut,
    monthNet: monthIn - monthOut,
  };
}
