/**
 * Mizan م7 — the five READ-ONLY failure detectors (Chain Step 3,
 * chain-plan element 7; Mizan plan §5 + §3), plus QW3's sixth: the
 * treasury stress alert (إنذار إجهاد الخزانة), the board session-1
 * winning quick-win the Mizan plan §4-2 already named «تغطية على
 * الحافة» — the treasury cover under its §3-2 floor of 1.5 months.
 *
 * Each detector watches one of the Scale's five failure states —
 * inflation, deflation, class inflation, unreachable access, chronic
 * profession unemployment — with a NUMERIC condition taken from the
 * Mizan plan's own bands (§3). Their ONLY output is display data
 * for the Mizan panel. NO detector ever changes a game number, opens a
 * valve, or feeds a decision — this module imports nothing from the
 * game engine (types only), holds no state, and mutates nothing it
 * is given (the gate test deep-freezes its input). Their display
 * home is the Mizan panel alone (BoursePanel) — neither the advisor
 * nor the absence report carries them. Two runs of the
 * same seed, detectors on or off, must match number-for-number;
 * that invariance is structural here, and the food-channel suite
 * still proves it end-to-end at the processor level.
 *
 * The access detector's condition follows §5-4's own symptom list,
 * read with the owner's correction (2026-11-30 14:11): gold recorded
 * behind a reserve is LAWFUL saving, not a disease — the disease is
 * gold unreachable WHILE legitimate work freezes. So the detector
 * fires on (gap > 10% for two consecutive month boundaries) AND
 * (wage arrears outstanding at the boundary): a full bank beside
 * unpaid wages is the queue-2 disease exactly; a full bank beside
 * paid wages is a rich kingdom, and the detector stays silent.
 */
import type { MizanEntitySnapshot, MizanMonthSnapshot } from './types';

export type MizanDetectorId =
  | 'inflation'
  | 'deflation'
  | 'class_inflation'
  | 'unreachable_access'
  | 'profession_unemployment'
  | 'treasury_stress';

export interface MizanDetectorReport {
  id: MizanDetectorId;
  active: boolean;
  /** One Arabic sentence for the advisor/panel, naming the numbers. */
  detailAr: string;
  /** The measured numbers behind the sentence (display only). */
  numbers: Record<string, number>;
}

/** §3-3: the basket's healthy band on any rolling window. */
export const BASKET_INDEX_MIN = 85;
export const BASKET_INDEX_MAX = 125;
/** §5-4: a recorded-vs-available gap above this share is suspicious. */
export const ACCESS_GAP_PCT = 10;
/** §5-3: food-vs-asset divergence that names class inflation. */
export const CLASS_INFLATION_DIVERGENCE = 15;
/** §5-5: a profession queue at/above this length is "long". */
export const PROFESSION_QUEUE_LONG = 5;
/** §3-2: the treasury-cover healthy band is [1.5, 6] months; under
 * the floor the kingdom lives on the edge of arrears (QW3). */
export const TREASURY_COVER_FLOOR_MONTHS = 1.5;

function gapPct(e: MizanEntitySnapshot): number {
  if (e.recorded <= 0) return 0;
  return ((e.recorded - e.available) / e.recorded) * 100;
}

const ENTITY_AR: Record<string, string> = {
  treasury: 'الخزينة',
  palace: 'القصر',
  bank: 'البنك',
};

/**
 * Run all six detectors over a snapshot series (oldest → newest,
 * newest last). Fewer than one snapshot → every detector silent:
 * a detector with no measurement does not speak.
 */
export function runMizanDetectors(
  snapshots: readonly MizanMonthSnapshot[]
): MizanDetectorReport[] {
  const last = snapshots[snapshots.length - 1];
  const prev = snapshots[snapshots.length - 2];
  if (!last) {
    return (
      [
        'inflation',
        'deflation',
        'class_inflation',
        'unreachable_access',
        'profession_unemployment',
        'treasury_stress',
      ] as MizanDetectorId[]
    ).map((id) => ({ id, active: false, detailAr: '', numbers: {} }));
  }

  // 5-1) Inflation: the basket index above its band (§3-3).
  const inflation: MizanDetectorReport = {
    id: 'inflation',
    active: last.basketIndex > BASKET_INDEX_MAX,
    detailAr:
      last.basketIndex > BASKET_INDEX_MAX
        ? `مؤشر سلة المعيشة ${Math.round(last.basketIndex)} فوق نطاقه [85، 125] — كفة النقد تثقل على سلع ثابتة؛ العلاج عرضٌ جديد أو استيراد موثق السبب، لا تجميد أسعار.`
        : '',
    numbers: { basketIndex: last.basketIndex },
  };

  // 5-2) Deflation: the basket index below its band (§3-3).
  const deflation: MizanDetectorReport = {
    id: 'deflation',
    active: last.basketIndex < BASKET_INDEX_MIN,
    detailAr:
      last.basketIndex < BASKET_INDEX_MIN
        ? `مؤشر سلة المعيشة ${Math.round(last.basketIndex)} تحت نطاقه [85، 125] — طلبٌ يموت وأسعار تنزلق؛ انظر المنح والضرائب والبناء.`
        : '',
    numbers: { basketIndex: last.basketIndex },
  };

  // 5-3) Class inflation (§5-3): the FOOD basket climbs away from the
  // asset basket — daily money chasing a fixed food stock while asset
  // prices stay calm. The silver-ratio jump is the second fingerprint;
  // it joins once the م5 gauge lands (element 8).
  const divergence = last.foodBasketIndex - last.assetIndex;
  const classInflation: MizanDetectorReport = {
    id: 'class_inflation',
    active: divergence >= CLASS_INFLATION_DIVERGENCE && last.foodBasketIndex > 100,
    detailAr:
      divergence >= CLASS_INFLATION_DIVERGENCE && last.foodBasketIndex > 100
        ? `تضخم طبقي: سلة الأكل عند ${Math.round(last.foodBasketIndex)} بينما سلة الأصول عند ${Math.round(last.assetIndex)} — النقد اليومي يطارد مخزون أكل شبه ثابت.`
        : '',
    numbers: {
      foodBasketIndex: last.foodBasketIndex,
      assetIndex: last.assetIndex,
      divergence,
    },
  };

  // 5-4) Unreachable access (§5-4 + the owner's 14:11 correction):
  // a >10% recorded-vs-available gap at TWO consecutive boundaries
  // AND arrears outstanding — frozen work beside recorded money.
  const stuckNow = last.entities.filter((e) => gapPct(e) > ACCESS_GAP_PCT);
  const stuckPrev = new Set(
    (prev?.entities ?? []).filter((e) => gapPct(e) > ACCESS_GAP_PCT).map((e) => e.id)
  );
  const stuckBoth = stuckNow.filter((e) => stuckPrev.has(e.id));
  const accessActive = stuckBoth.length > 0 && last.arrearsSilver > 0;
  const access: MizanDetectorReport = {
    id: 'unreachable_access',
    active: accessActive,
    detailAr: accessActive
      ? `تعذّر وصول: ${stuckBoth
          .map(
            (e) =>
              `${ENTITY_AR[e.id] ?? e.id} مسجل ${e.recorded} ومتاح ${e.available} (فجوة ${Math.round(gapPct(e))}٪)`
          )
          .join('، ')} لشهرين متتاليين وبينما متأخرات أجور ${last.arrearsSilver} فضة قائمة — مال موجود وشغل متجمد: راجع الصمامات والاحتياطيات.`
      : '',
    numbers: {
      arrearsSilver: last.arrearsSilver,
      ...Object.fromEntries(stuckNow.map((e) => [`gap_${e.id}`, Math.round(gapPct(e))])),
    },
  };

  // 5-5) Chronic profession unemployment (§5-5): a long queue in one
  // profession at two consecutive boundaries WHILE another theme's
  // seats stand vacant — a labour market with no price signal.
  const longNow = Object.entries(last.waitingByTheme).filter(
    ([, n]) => n >= PROFESSION_QUEUE_LONG
  );
  const longBoth = longNow.filter(
    ([theme]) => (prev?.waitingByTheme[theme] ?? 0) >= PROFESSION_QUEUE_LONG
  );
  const vacantOther = last.vacantThemes.filter(
    (t) => !longBoth.some(([theme]) => theme === t)
  );
  const unemploymentActive = longBoth.length > 0 && vacantOther.length > 0;
  const unemployment: MizanDetectorReport = {
    id: 'profession_unemployment',
    active: unemploymentActive,
    detailAr: unemploymentActive
      ? `بطالة مهنية مزمنة: طابور «${longBoth[0][0]}» بطول ${longBoth[0][1]} لشهرين متتاليين بينما مقاعد «${vacantOther[0]}» شاغرة — الأجر لا يتحرك فلا إشارة تعيد التموضع.`
      : '',
    numbers: {
      waiting: longBoth[0]?.[1] ?? 0,
      vacantThemes: last.vacantThemes.length,
    },
  };

  // QW3) Treasury stress (إنذار إجهاد الخزانة; Mizan plan §4-2's
  // «تغطية على الحافة», §3-2's floor): the measured cover under 1.5
  // months. The alert is a level reading with an edge memory: it
  // stands while the cover is under the floor and clears the month
  // the cover recovers to the floor or above; `crossed` marks the
  // single month the fall through the floor happened, so the firing
  // is once per crossing, never a per-month re-announcement — and
  // the data itself is monthly, so no per-tick spam can exist.
  // Direction and cause are spoken only when the ledger recorded
  // them: no previous cover → no direction claimed; no recorded
  // outflow decomposition → no cause claimed.
  const coverNow = last.treasuryCoverMonths ?? null;
  const coverPrev = prev?.treasuryCoverMonths ?? null;
  const stressActive =
    coverNow !== null && coverNow < TREASURY_COVER_FLOOR_MONTHS;
  const stressCrossed =
    stressActive && coverPrev !== null && coverPrev >= TREASURY_COVER_FLOOR_MONTHS;
  const outflowParts: Array<{ key: string; labelAr: string; gold: number }> = last.treasuryOutflow
    ? [
        { key: 'payroll', labelAr: 'الأجور', gold: Math.max(0, last.treasuryOutflow.payrollGold) },
        { key: 'upkeep', labelAr: 'الصيانة', gold: Math.max(0, last.treasuryOutflow.upkeepGold) },
        {
          key: 'livingAllowance',
          labelAr: 'معونة المعيشة',
          gold: Math.max(0, last.treasuryOutflow.livingAllowanceGold),
        },
      ]
    : [];
  const outflowTotalGold = outflowParts.reduce((sum, p) => sum + p.gold, 0);
  const topOutflow =
    outflowTotalGold > 0
      ? outflowParts.reduce((a, b) => (b.gold > a.gold ? b : a))
      : null;
  const incomeGold = last.treasuryIncomeGold ?? null;
  let stressDetail = '';
  if (stressActive && coverNow !== null) {
    const lines = [
      `إنذار إجهاد الخزانة: تغطية الخزينة ${coverNow} شهر — تحت أرضية ${TREASURY_COVER_FLOOR_MONTHS} شهر (النطاق الصحي [1.5، 6] بمعدل مصروف الشهر الماضي).`,
    ];
    if (coverPrev !== null) {
      if (coverNow < coverPrev) {
        lines.push(`وهي تهبط — كانت ${coverPrev} شهر في الشهر الماضي.`);
      } else if (coverNow > coverPrev) {
        lines.push(`وهي تصعد من ${coverPrev} شهر في الشهر الماضي، لكنها لم تبلغ الأرضية بعد.`);
      } else {
        lines.push(`وهي ثابتة عند مستواها منذ الشهر الماضي (${coverPrev} شهر).`);
      }
    }
    if (topOutflow) {
      lines.push(
        `أكبر مصروف في الشهر الماضي: ${topOutflow.labelAr} ${topOutflow.gold} ذهب (${Math.round(
          (topOutflow.gold / outflowTotalGold) * 100
        )}٪ من مصروف الشهر ${outflowTotalGold} ذهب).`
      );
    }
    if (incomeGold !== null && outflowTotalGold > 0 && incomeGold < outflowTotalGold) {
      lines.push(`ودخل الشهر الماضي ${incomeGold} ذهب لم يغطِّ مصروفه.`);
    }
    stressDetail = lines.join(' ');
  }
  const treasuryStress: MizanDetectorReport = {
    id: 'treasury_stress',
    active: stressActive,
    detailAr: stressDetail,
    numbers: {
      measured: coverNow !== null ? 1 : 0,
      coverMonths: coverNow ?? 0,
      prevCoverMonths: coverPrev ?? 0,
      floorMonths: TREASURY_COVER_FLOOR_MONTHS,
      crossed: stressCrossed ? 1 : 0,
      outflowGold: outflowTotalGold,
      topOutflowGold: topOutflow?.gold ?? 0,
      incomeGold: incomeGold ?? 0,
    },
  };

  return [inflation, deflation, classInflation, access, unemployment, treasuryStress];
}

/** The snapshot ring's bound: three boundaries of memory are enough
 * for every two-month condition above. */
export const MIZAN_SNAPSHOT_RING = 3;

function cleanNum(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  return Math.max(0, Math.floor(n));
}

function cleanIndex(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 100;
  return Math.min(1000, Math.max(0, Math.round(n)));
}

/**
 * Hydrate sanitizer for the snapshot ring: every number re-measured
 * against its own bound, entities capped at the three real seats,
 * queues keyed by string with non-negative counts. A forged snapshot
 * can at worst make a DISPLAY detector speak wrongly for a month —
 * it can never move a game number, because nothing reads these for
 * decisions (and the fs-scan fence in the suites pins that).
 */
export function sanitizeMizanSnapshotsOnHydrate(raw: unknown): MizanMonthSnapshot[] {
  if (!Array.isArray(raw)) return [];
  const out: MizanMonthSnapshot[] = [];
  for (const item of raw.slice(-MIZAN_SNAPSHOT_RING)) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Partial<MizanMonthSnapshot>;
    const entities: MizanEntitySnapshot[] = [];
    if (Array.isArray(s.entities)) {
      for (const rawE of s.entities.slice(0, 3)) {
        if (!rawE || typeof rawE !== 'object') continue;
        const e = rawE as Partial<MizanEntitySnapshot>;
        if (typeof e.id !== 'string') continue;
        entities.push({
          id: e.id.slice(0, 16),
          recorded: cleanNum(e.recorded),
          available: Math.min(cleanNum(e.available), cleanNum(e.recorded)),
        });
      }
    }
    const waitingByTheme: Record<string, number> = {};
    if (s.waitingByTheme && typeof s.waitingByTheme === 'object') {
      for (const [k, v] of Object.entries(s.waitingByTheme).slice(0, 64)) {
        const n = cleanNum(v);
        if (n > 0) waitingByTheme[k.slice(0, 32)] = n;
      }
    }
    out.push({
      totalMonths: cleanNum(s.totalMonths),
      basketIndex: cleanIndex(s.basketIndex),
      foodBasketIndex: cleanIndex(s.foodBasketIndex),
      assetIndex: cleanIndex(s.assetIndex),
      silverRatioPct:
        typeof s.silverRatioPct === 'number' && Number.isFinite(s.silverRatioPct)
          ? Math.min(100, Math.max(0, s.silverRatioPct))
          : null,
      valueDwellMonths:
        typeof s.valueDwellMonths === 'number' && Number.isFinite(s.valueDwellMonths)
          ? Math.min(1200, Math.max(0, s.valueDwellMonths))
          : null,
      treasuryCoverMonths:
        typeof s.treasuryCoverMonths === 'number' && Number.isFinite(s.treasuryCoverMonths)
          ? Math.min(1200, Math.max(0, Math.round(s.treasuryCoverMonths * 10) / 10))
          : null,
      treasuryOutflow:
        s.treasuryOutflow && typeof s.treasuryOutflow === 'object'
          ? {
              payrollGold: cleanNum(s.treasuryOutflow.payrollGold),
              upkeepGold: cleanNum(s.treasuryOutflow.upkeepGold),
              livingAllowanceGold: cleanNum(s.treasuryOutflow.livingAllowanceGold),
            }
          : null,
      treasuryIncomeGold:
        typeof s.treasuryIncomeGold === 'number' && Number.isFinite(s.treasuryIncomeGold)
          ? cleanNum(s.treasuryIncomeGold)
          : null,
      arrearsSilver: cleanNum(s.arrearsSilver),
      entities,
      waitingByTheme,
      vacantThemes: Array.isArray(s.vacantThemes)
        ? s.vacantThemes.filter((t): t is string => typeof t === 'string').slice(0, 64)
        : [],
    });
  }
  return out;
}
