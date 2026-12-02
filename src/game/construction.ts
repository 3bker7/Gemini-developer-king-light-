import {
  BANK_RESERVE_FLOOR,
  BUYBACK_START_MULT,
  TRUST_DELTA_MISSED,
  TRUST_DELTA_REPAID,
  getScheduledInstallment,
  type LoanTermMonths,
} from './bank';
import { getCubePurchasePrice } from './production';
import { derivedBuildCost } from './pricing';
import { cleanAmount, cleanCounter } from './cleanAmounts';
import {
  MAX_PLAUSIBLE_TOTAL_MONTHS,
  ISTISNA_COLLATERAL_COVER_PERCENT,
  ISTISNA_COLLATERAL_ID,
  ISTISNA_COLLATERAL_THRESHOLD_GOLD,
  ISTISNA_COVERAGE_MULTIPLE,
  ISTISNA_FIELD_CAP,
  ISTISNA_FREEZE_MISSES,
  ISTISNA_INCOME_MULTIPLE,
  ISTISNA_LIMIT_FLOOR,
  ISTISNA_MARGIN_BASE,
  ISTISNA_MARGIN_MAX,
  ISTISNA_MARGIN_MIN,
  ISTISNA_MARGIN_PER_BASKET_POINT,
  ISTISNA_SELF_CONTRIBUTION_PERCENT,
  ISTISNA_TERM_MONTHS,
  ISTISNA_TIER_CAPS_GOLD,
  PALACE_CONSTRUCTION_RESERVE,
  THEMES,
  VALVE_CONSTRUCTION_MONTHLY_CAP,
} from './constants';
import { transferGold } from './goldLedger';
import type {
  ConstructionIstisna,
  Cube,
  GameState,
  LastMonthStats,
  OfficeFax,
  PriceMap,
  ThemeId,
} from './types';

// ============================================================================
// Board queue #2 — UNFREEZE CONSTRUCTION (board vote V3 winner).
//
// The measured freeze: kingdoms end 167 months with 11 owned cubes and
// treasuries at exactly 0 while gold sits sequestered in the palace
// (1,276–3,622) and the People's Bank (1,150–1,810). Every build and
// land payment in this engine moves treasury gold INTO the palace, and
// the Tier 2 release valve only ever released it back for payroll /
// upkeep shortfalls — never for construction. Two mechanisms, one
// funding order, payroll always senior:
//
//   1. Treasury gold (as before).
//   2. The palace construction release: the SAME ledgered valve,
//      extended to construction, bounded twice — the palace always
//      keeps PALACE_CONSTRUCTION_RESERVE (so next month's payroll
//      valve can never be starved by building: at the current wage
//      scale a full month of wages + upkeep runs well under the
//      reserve in every measured sim) and a per-month release cap
//      (VALVE_CONSTRUCTION_MONTHLY_CAP) so a rich palace cannot drain
//      into a one-month building spree.
//   3. استصناع البناء (construction ISTISNA') from the People's
//      Bank — see the ConstructionIstisna type and the sheikh's
//      ruling (audit 2026-11-30, item 4): the bank commissions the
//      building from the palace (the manufacturer), bears the
//      non-delivery risk, owns the building at delivery, and sells
//      it to the king at the declared deferred price (manufacturing
//      cost + a profit margin whose amount is known at contract).
//      The king's debt is that sale price, recorded only when the
//      building is actually delivered — funding and placement are
//      atomic in the reducers, so an undelivered build records no
//      payment and no debt, and its loss can never reach the king.
//      NO riba exists in this product (owner's binding order):
//      the contracted price never grows with delay, there is no
//      late fee, and default costs trust, freezes new contracts,
//      and feeds the satisfaction arrears channel — never more debt.
//
// Every leg is a real transferGold movement; world gold is conserved
// exactly on every path.
// ============================================================================

export function createConstructionIstisna(): ConstructionIstisna {
  return {
    status: 'none',
    principal: 0,
    margin: 0,
    repayable: 0,
    paidSoFar: 0,
    deferredDue: 0,
    monthsElapsed: 0,
    missedCount: 0,
    startMonth: 0,
    totalCommissioned: 0,
    settledContracts: 0,
    pledgedCubeId: null,
  };
}

/**
 * The bank's declared Istisna' profit margin for a building
 * commissioned THIS month. The rate is only the pricing rule —
 * priced off the bourse's own inflation basket (the same index the
 * engine recomputes from real prices), 4% at basket par, ±2 points
 * per 10 basket points, bounded [2%, 12%] — while the CONTRACTED
 * margin is a known AMOUNT, computed from the actual manufacturing
 * cost and recorded in the contract at the moment of the build
 * (the sheikh's condition: no unknown margin, no gharar). It is a
 * sale margin, not a time charge: it does not accrue, compound, or
 * grow with delay.
 */
export function computeIstisnaMarginRate(inflationIndex: number): number {
  const idx = Number.isFinite(inflationIndex) ? inflationIndex : 100;
  const raw =
    ISTISNA_MARGIN_BASE + (idx - 100) * ISTISNA_MARGIN_PER_BASKET_POINT;
  return Math.min(ISTISNA_MARGIN_MAX, Math.max(ISTISNA_MARGIN_MIN, raw));
}

/** One month's recorded treasury inflows (the ceiling's income leg). */
export function istisnaIncomeBaseline(stats: LastMonthStats | undefined): number {
  if (!stats) return 0;
  return Math.max(
    0,
    Math.floor(
      (stats.foodRevenue ?? 0) +
        (stats.leisureRevenue ?? 0) +
        (stats.businessTax ?? 0) +
        (stats.taxWithheld ?? 0)
    )
  );
}

/** Debt still owed on the current contract (0 unless active/frozen). */
export function istisnaOutstanding(m: ConstructionIstisna): number {
  if (m.status !== 'active' && m.status !== 'frozen') return 0;
  return Math.max(0, m.repayable - m.paidSoFar);
}

/** Overdue (deferred) amount feeding the satisfaction arrears channel. */
export function istisnaOverdue(m: ConstructionIstisna | undefined): number {
  if (!m) return 0;
  if (m.status !== 'active' && m.status !== 'frozen') return 0;
  return Math.max(0, Math.floor(m.deferredDue));
}

/**
 * The bank's total commissioning ceiling before outstanding debt:
 * the lesser of its real holdings above the reserve floor and the
 * income-based ceiling. Status-independent — the advisor quotes it
 * before activation; draws subtract the outstanding sale price.
 */
export function computeIstisnaPotentialCapacity(
  peoplesBankGold: number,
  stats: LastMonthStats | undefined
): number {
  const bankAvailable = Math.max(
    0,
    Math.floor(peoplesBankGold) - BANK_RESERVE_FLOOR
  );
  const incomeCap = Math.max(
    ISTISNA_LIMIT_FLOOR,
    ISTISNA_INCOME_MULTIPLE * istisnaIncomeBaseline(stats)
  );
  return Math.min(bankAvailable, incomeCap);
}

/**
 * How much MORE the bank would commission right now: the ceiling
 * minus the sale price still outstanding. Zero unless the facility
 * is ready/active (activation is the king's choice) and not frozen.
 */
export function computeIstisnaCapacity(state: GameState): number {
  const m = state.constructionIstisna;
  if (!m || (m.status !== 'ready' && m.status !== 'active')) return 0;
  return Math.max(
    0,
    computeIstisnaPotentialCapacity(state.peoplesBank.gold, state.lastMonthStats) -
      istisnaOutstanding(m)
  );
}

/** Valve headroom for construction this month (reserve + monthly cap). */
export function computeValveConstructionRoom(state: GameState): number {
  const reserveRoom = Math.max(
    0,
    Math.floor(state.palaceOfPeople.gold) - PALACE_CONSTRUCTION_RESERVE
  );
  const releasedThisMonth =
    state.valveConstructionMonth === state.totalMonths
      ? Math.max(0, Math.floor(state.valveConstructionReleased))
      : 0;
  const capRoom = Math.max(0, VALVE_CONSTRUCTION_MONTHLY_CAP - releasedThisMonth);
  return Math.min(reserveRoom, capRoom);
}

// ============================================================================
// ELIGIBILITY GATE (owner decision 2026-11-30, binding — the six
// conditions and their thresholds live in constants.ts). Checked
// before ANY istisna' draw; every condition reads real state, and
// every refusal names its condition WITH its number, so the king is
// told plainly why he was accepted or refused and where to fix it.
// ============================================================================

/**
 * Condition 4 — the bank's charter. Subsistence buildings close a
 * documented deficit (food, water, housing, health); productive
 * assets earn their keep. Everything else — the palace itself,
 * worship, education, burial, leisure and amenity — is honourable
 * and the CROWN funds it from its own money; the bank does not
 * commission it. This is a financing charter, not a value judgment.
 */
export const ISTISNA_SUBSISTENCE_THEMES: ReadonlySet<ThemeId> = new Set<ThemeId>([
  'wheat_farm', 'farm', 'orchard', 'pasture', 'sea', // food production
  'well', // water
  'bakery', 'mill', 'restaurant', // food processing & distribution
  'house', // housing
  'clinic', // health
]);
export const ISTISNA_PRODUCTIVE_THEMES: ReadonlySet<ThemeId> = new Set<ThemeId>([
  'cotton_farm', 'weaver', 'clothing_factory', 'clothing_shop',
  'forest', 'quarry', 'iron_mine', 'copper_mine', 'gold_mine',
  'gem_mine', 'oil_well', 'warehouse_bldg', 'workshop', 'jeweler',
  'shop', 'grand_market', 'trade_office', 'hotel',
]);
export function istisnaThemeEligible(themeId: ThemeId): boolean {
  return ISTISNA_SUBSISTENCE_THEMES.has(themeId) || ISTISNA_PRODUCTIVE_THEMES.has(themeId);
}

/** Condition 5: the graduated ceiling for a settled-contracts count. */
export function istisnaTierCap(settledContracts: number): number {
  const n = Math.max(0, Math.floor(settledContracts));
  return n >= ISTISNA_TIER_CAPS_GOLD.length
    ? Number.POSITIVE_INFINITY
    : ISTISNA_TIER_CAPS_GOLD[n];
}

/**
 * Market value of a standing building: what it would cost to build NOW.
 * B22 (Chain Step 3, element 1): this is the derived build cost (anchor
 * moved by the theme's own material index inside the level-1 band), NOT
 * the old basket-wide repricing — a wooden building's value follows wood,
 * not the whole basket. Absent prices -> the anchor cost.
 */
export function buildingMarketValue(themeId: ThemeId, prices?: PriceMap): number {
  return derivedBuildCost(themeId, prices);
}

export type IstisnaBlockReason =
  | 'not_activated'
  | 'frozen'
  | 'arrears'
  | 'overdue'
  | 'land_ineligible'
  | 'theme_ineligible'
  | 'self_contribution'
  | 'no_income'
  | 'coverage'
  | 'tier_ceiling'
  | 'collateral'
  | 'bank_capacity';

export interface IstisnaEligibility {
  /** The largest istisna' leg the gate allows for this build. */
  maxLeg: number;
  /** Why maxLeg is below the requested remainder (null when it is not). */
  block: { reason: IstisnaBlockReason; detailAr: string } | null;
  ownFunds: number;
  requiredSelf: number;
  income: number;
  tierCap: number;
  /** Cube that would be (or already is) pledged if the draw proceeds at maxLeg. */
  pledgeCubeId: number | null;
}

/** The most valuable pledgeable building the king owns, if any. */
export function findIstisnaPledgeCandidate(
  state: GameState
): { cubeId: number; themeId: ThemeId; value: number } | null {
  const embassy = new Set(state.embassyPlots.map((p) => p.cubeId));
  let best: { cubeId: number; themeId: ThemeId; value: number } | null = null;
  for (const cube of state.cubes) {
    if (cube.owner !== 'player' || !cube.themeId) continue;
    if (cube.themeId === 'palace' || cube.themeId === 'cemetery') continue;
    if (cube.collateralLoanId != null) continue;
    if (cube.privateOwnerId != null) continue; // a citizen's property is not the king's to pledge
    if (embassy.has(cube.id)) continue;
    const value = buildingMarketValue(cube.themeId, state.prices);
    if (!best || value > best.value || (value === best.value && cube.id < best.cubeId)) {
      best = { cubeId: cube.id, themeId: cube.themeId, value };
    }
  }
  return best;
}

/**
 * Evaluate the six conditions for one prospective draw. `ownFunds`
 * is what the funding plan already raised from the king's own money
 * (treasury + valve) toward THIS build; `remaining` is what the
 * bank is being asked to commission. Conditions are checked in the
 * owner's order; the first condition that binds names the block.
 */
export function evaluateIstisnaEligibility(
  state: GameState,
  args: { cost: number; ownFunds: number; remaining: number; themeId: ThemeId | null }
): IstisnaEligibility {
  const m = state.constructionIstisna;
  const cost = Math.max(0, Math.floor(args.cost));
  const ownFunds = Math.max(0, Math.floor(args.ownFunds));
  const remaining = Math.max(0, Math.floor(args.remaining));
  const requiredSelf = Math.ceil((cost * ISTISNA_SELF_CONTRIBUTION_PERCENT) / 100);
  const income = istisnaIncomeBaseline(state.lastMonthStats);
  const tierCap = istisnaTierCap(m.settledContracts);
  const base: IstisnaEligibility = {
    maxLeg: 0,
    block: null,
    ownFunds,
    requiredSelf,
    income,
    tierCap,
    pledgeCubeId: null,
  };
  const blocked = (reason: IstisnaBlockReason, detailAr: string, maxLeg = 0): IstisnaEligibility => ({
    ...base,
    maxLeg,
    block: { reason, detailAr },
  });

  // Facility state (activation is the king's choice; frozen is condition 2's unsettled default).
  if (m.status === 'none' || m.status === 'settled') {
    return blocked('not_activated', 'استصناع البناء غير مفعّل — فعّله من بنك الشعب أولًا');
  }
  if (m.status === 'frozen') {
    return blocked('frozen', 'التسهيل مجمّد لتعثّر سابق لم يُسوَّ بعد — سدّد العقد القائم أولًا');
  }
  // Condition 2 — clean record.
  const arrears = Math.max(0, Math.floor(state.arrears));
  if (arrears > 0) {
    return blocked('arrears', `لديك متأخرات أجور قائمة ${arrears} ذهب — سدّدها أولًا ليُفتح لك التسهيل`);
  }
  if (m.deferredDue > 0) {
    return blocked('overdue', `عليك قسط استصناع متأخر ${Math.floor(m.deferredDue)} ذهب لم يُسدَّد — سوِّه أولًا`);
  }
  // Condition 4 — real need or a productive asset (land is not a building).
  if (args.themeId === null) {
    return blocked('land_ineligible', 'الاستصناع للمباني فقط — الأرض تُشترى من مال الملك نفسه');
  }
  if (!istisnaThemeEligible(args.themeId)) {
    return blocked('theme_ineligible', 'بنك الشعب لا يستصنع مباني الزينة والترف ولا البنية الاجتماعية — هذه يموّلها الملك من ماله');
  }
  // Condition 1 — self-contribution first.
  if (ownFunds < requiredSelf) {
    return blocked(
      'self_contribution',
      `مساهمتك الذاتية ${ownFunds} من ${requiredSelf} ذهب (${ISTISNA_SELF_CONTRIBUTION_PERCENT}٪ من تكلفة البناء) — البنك لا يموّل ١٠٠٪`
    );
  }
  // Condition 3 — proven coverage.
  if (income <= 0) {
    return blocked('no_income', 'لا دخل مسجلًا للمملكة بعد — أثبت دخل شهر كامل أولًا ليُقاس قدرتك على السداد');
  }
  const marginRate = computeIstisnaMarginRate(state.inflationIndex);
  const outstanding = istisnaOutstanding(m);
  const maxRepayable = Math.floor(income / ISTISNA_COVERAGE_MULTIPLE) * ISTISNA_TERM_MONTHS;
  const legByCoverage = Math.floor((maxRepayable - outstanding) / (1 + marginRate));
  if (legByCoverage <= 0) {
    const installment = Math.ceil(Math.max(0, outstanding) / ISTISNA_TERM_MONTHS);
    return blocked(
      'coverage',
      `دخل الشهر الماضي ${income} ذهب لا يغطي القسط الشهري ${installment} ذهب بهامش أمان ×${ISTISNA_COVERAGE_MULTIPLE}`
    );
  }
  let maxLeg = Math.min(remaining, legByCoverage);
  let block: IstisnaEligibility['block'] =
    maxLeg < remaining
      ? {
          reason: 'coverage',
          detailAr: `دخل الشهر الماضي ${income} ذهب يغطي قسطًا حتى ${Math.floor(income / ISTISNA_COVERAGE_MULTIPLE)} ذهب شهريًا بهامش أمان ×${ISTISNA_COVERAGE_MULTIPLE} — التمويل محدود بهذا السقف`,
        }
      : null;
  // Condition 5 — graduated ceiling by the king's record.
  const currentPrincipal = m.status === 'active' ? Math.max(0, Math.floor(m.principal)) : 0;
  const tierHeadroom = tierCap - currentPrincipal;
  if (tierHeadroom <= 0) {
    return blocked('tier_ceiling', `بلغت سقف سجل سدادك الحالي ${tierCap} ذهب — سدّد عقدًا كاملًا ليرتفع سقفك`);
  }
  if (maxLeg > tierHeadroom) {
    maxLeg = tierHeadroom;
    block = {
      reason: 'tier_ceiling',
      detailAr: `سقف سجل سدادك الحالي ${tierCap} ذهب (${Math.max(0, Math.floor(m.settledContracts))} عقدًا مسددًا) — سدّد عقدًا كاملًا ليرتفع`,
    };
  }
  // Condition 6 — collateral for large facilities.
  let pledgeCubeId: number | null = null;
  const principalAfter = currentPrincipal + maxLeg;
  if (principalAfter > ISTISNA_COLLATERAL_THRESHOLD_GOLD) {
    const existing =
      m.pledgedCubeId != null
        ? state.cubes.find(
            (c) =>
              c.id === m.pledgedCubeId &&
              c.owner === 'player' &&
              c.themeId &&
              c.collateralLoanId === ISTISNA_COLLATERAL_ID
          )
        : undefined;
    const candidate = existing
      ? { cubeId: existing.id, themeId: existing.themeId as ThemeId, value: buildingMarketValue(existing.themeId as ThemeId, state.prices) }
      : findIstisnaPledgeCandidate(state);
    const needed = Math.ceil((principalAfter * ISTISNA_COLLATERAL_COVER_PERCENT) / 100);
    if (!candidate || candidate.value < needed) {
      const noPledgeLeg = Math.max(0, ISTISNA_COLLATERAL_THRESHOLD_GOLD - currentPrincipal);
      if (noPledgeLeg < maxLeg) {
        maxLeg = noPledgeLeg;
        block = {
          reason: 'collateral',
          detailAr: `تسهيل يتجاوز ${ISTISNA_COLLATERAL_THRESHOLD_GOLD} ذهب يحتاج رهن أصل قائم بقيمة سوقية لا تقل عن ${needed} ذهب — لا أصل قابل للرهن بهذه القيمة`,
        };
      }
    } else {
      pledgeCubeId = candidate.cubeId;
    }
  }
  // The bank's own holdings/income ceiling (the pre-gate formula).
  const capacity = computeIstisnaCapacity(state);
  if (maxLeg > capacity) {
    maxLeg = Math.max(0, capacity);
    if (!block) {
      block = {
        reason: 'bank_capacity',
        detailAr: `سيولة بنك الشعب وسقف دخلك يحدّان التمويل المتاح الآن بـ${maxLeg} ذهب`,
      };
    }
  }
  return { ...base, maxLeg, block, pledgeCubeId };
}

export interface ConstructionFundingPlan {
  cost: number;
  fromTreasury: number;
  fromValve: number;
  fromIstisna: number;
  ok: boolean;
  shortfall: number;
  /** Set when the bank gave less than the remainder: the binding eligibility condition, with its number. */
  istisnaBlock: { reason: IstisnaBlockReason; detailAr: string } | null;
  /** The pledge cube to record if the istisna' leg is drawn (condition 6). */
  pledgeCubeId: number | null;
}

/**
 * The funding order for one build/land payment of `cost` gold:
 * treasury first, the palace valve second (bounded), the bank's
 * Istisna last — and the Istisna leg passes the eligibility gate
 * (owner decision 2026-11-30). Land (themeId null) is never
 * istisna'-financed: the facility commissions buildings only.
 */
export function planConstructionFunding(
  state: GameState,
  cost: number,
  themeId: ThemeId | null = null
): ConstructionFundingPlan {
  const total = Math.max(0, Math.floor(cost));
  const fromTreasury = Math.min(Math.max(0, Math.floor(state.gold)), total);
  const afterTreasury = total - fromTreasury;
  const fromValve = Math.min(afterTreasury, computeValveConstructionRoom(state));
  const afterValve = afterTreasury - fromValve;
  let fromIstisna = 0;
  let istisnaBlock: ConstructionFundingPlan['istisnaBlock'] = null;
  let pledgeCubeId: number | null = null;
  if (afterValve > 0) {
    const eligibility = evaluateIstisnaEligibility(state, {
      cost: total,
      ownFunds: fromTreasury + fromValve,
      remaining: afterValve,
      themeId,
    });
    fromIstisna = Math.min(afterValve, eligibility.maxLeg);
    if (fromIstisna < afterValve) istisnaBlock = eligibility.block;
    if (fromIstisna > 0) pledgeCubeId = eligibility.pledgeCubeId;
  }
  const covered = fromTreasury + fromValve + fromIstisna;
  return {
    cost: total,
    fromTreasury,
    fromValve,
    fromIstisna,
    ok: covered >= total,
    shortfall: total - covered,
    istisnaBlock,
    pledgeCubeId,
  };
}

export interface AppliedConstructionFunding {
  state: GameState;
  marginRate: number;
  marginAdded: number;
}

/**
 * Execute a funding plan as real ledgered transfers. The treasury's
 * own share and the valve's released share settle treasury → palace
 * (the engine's build-payment sink, exactly as PLACE_THEME always
 * paid); the valve leg first moves palace → treasury as a named
 * release, mirroring the payroll valve's top-up-then-pay convention
 * so the ledger shows both legs truthfully. The bank's Istisna'
 * share moves bank → palace as the ISTISNA' PAYMENT: the bank, as
 * commissioning manufacturer, pays the palace (the manufacturer)
 * the manufacturing cost of its share and bears the delivery risk;
 * the contract recorded in the same atomic step is the bank's SALE
 * of the delivered building to the king at the deferred price
 * (cost + the margin amount declared at this moment). Caller must
 * have checked plan.ok, and callers apply funding ONLY on the
 * placement success path — an undelivered build never reaches here.
 */
export function applyConstructionFunding(
  state: GameState,
  plan: ConstructionFundingPlan,
  kind: 'build' | 'land',
  labelAr: string
): AppliedConstructionFunding | null {
  if (!plan.ok || plan.cost <= 0) return null;
  let next: GameState = state;

  if (plan.fromValve > 0) {
    const tx = transferGold(next, {
      from: 'palace',
      to: 'treasury',
      amount: plan.fromValve,
      kind,
      labelAr: 'صمام قصر الشعب — تمويل بناء',
      exact: true,
    });
    if (!tx.ok) return null;
    next = tx.state;
  }

  const treasuryPayment = plan.fromTreasury + plan.fromValve;
  if (treasuryPayment > 0) {
    const tx = transferGold(next, {
      from: 'treasury',
      to: 'palace',
      amount: treasuryPayment,
      kind,
      labelAr,
      exact: true,
    });
    if (!tx.ok) return null;
    next = tx.state;
  }

  let marginRate = 0;
  let marginAdded = 0;
  let istisna: ConstructionIstisna = next.constructionIstisna;
  if (plan.fromIstisna > 0) {
    const tx = transferGold(next, {
      from: 'bank',
      to: 'palace',
      amount: plan.fromIstisna,
      kind,
      labelAr: `استصناع بناء — دفع الاستصناع للمصنّع (قصر الشعب): ${labelAr}`,
      exact: true,
      // Bank -> palace touches no treasury account; the engine
      // records non-treasury movements only when asked, and this
      // payment MUST be in the ledger (every unit, named source).
      logNonTreasury: true,
    });
    if (!tx.ok) return null;
    next = tx.state;

    marginRate = computeIstisnaMarginRate(next.inflationIndex);
    marginAdded = Math.round(plan.fromIstisna * marginRate);
    const prev = next.constructionIstisna;
    if (prev.status === 'active' || prev.status === 'frozen') {
      istisna = {
        ...prev,
        principal: prev.principal + plan.fromIstisna,
        margin: prev.margin + marginAdded,
        repayable: prev.repayable + plan.fromIstisna + marginAdded,
        totalCommissioned: prev.totalCommissioned + plan.fromIstisna,
      };
    } else {
      // A fresh contract starts at this build (facility was 'ready',
      // or a settled contract financing again). The king's credit
      // record (settledContracts) is HIS, not the contract's — it
      // carries over; the pledge starts empty.
      istisna = {
        ...createConstructionIstisna(),
        status: 'active',
        principal: plan.fromIstisna,
        margin: marginAdded,
        repayable: plan.fromIstisna + marginAdded,
        startMonth: next.totalMonths,
        totalCommissioned: prev.totalCommissioned + plan.fromIstisna,
        settledContracts: prev.settledContracts,
      };
    }
    // Condition 6: a draw that takes the contract past the large-
    // facility threshold records its pledge NOW (the gate chose the
    // cube; the cube carries the marker so it cannot be demolished
    // or re-pledged while the contract lives).
    if (plan.pledgeCubeId != null && istisna.pledgedCubeId == null) {
      const target = next.cubes.find((c) => c.id === plan.pledgeCubeId);
      if (target && target.owner === 'player' && target.themeId && target.collateralLoanId == null) {
        istisna = { ...istisna, pledgedCubeId: target.id };
        next = {
          ...next,
          cubes: next.cubes.map((c) =>
            c.id === target.id ? { ...c, collateralLoanId: ISTISNA_COLLATERAL_ID } : c
          ),
        };
      }
    }
  }

  const releasedBefore =
    next.valveConstructionMonth === next.totalMonths
      ? Math.max(0, Math.floor(next.valveConstructionReleased))
      : 0;

  return {
    state: {
      ...next,
      constructionIstisna: istisna,
      valveConstructionMonth: next.totalMonths,
      valveConstructionReleased: releasedBefore + plan.fromValve,
    },
    marginRate,
    marginAdded,
  };
}

/**
 * Player-truth summary of a plan's non-treasury sources, for toasts:
 * names where the money really came from, with the Istisna margin
 * declared — never a silent source.
 */
export function describeFundingSourcesAr(
  plan: ConstructionFundingPlan,
  marginRate: number
): string | null {
  const parts: string[] = [];
  if (plan.fromValve > 0) {
    parts.push(`صمام قصر الشعب موّل ${plan.fromValve} ذهب`);
  }
  if (plan.fromIstisna > 0) {
    const margin = Math.round(plan.fromIstisna * marginRate);
    parts.push(
      `بنك الشعب استصنع البناء بـ${plan.fromIstisna} ذهب وباعه للملك بثمن مؤجل — ربح معلوم ${margin} ذهب يُسدَّد على ${ISTISNA_TERM_MONTHS} أشهر`
    );
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

// ============================================================================
// REDUCER ACTIONS: ACTIVATE_ISTISNA, REPAY_ISTISNA_FULL
// ============================================================================
export function executeActivateIstisna(state: GameState): {
  state: GameState;
  success: boolean;
  errorAr?: string;
} {
  const m = state.constructionIstisna;
  if (m.status === 'ready') {
    return { state, success: false, errorAr: 'استصناع البناء مفعّلة بالفعل وجاهزة' };
  }
  if (m.status === 'active' || m.status === 'frozen') {
    return { state, success: false, errorAr: 'يوجد عقد استصناع بناء قائم بالفعل' };
  }
  if (state.peoplesBank.gold <= BANK_RESERVE_FLOOR) {
    return {
      state,
      success: false,
      errorAr: 'سيولة بنك الشعب لا تتجاوز احتياطيه — لا تمويل متاح حاليًا',
    };
  }
  return {
    state: {
      ...state,
      constructionIstisna: {
        ...createConstructionIstisna(),
        status: 'ready',
        totalCommissioned: m.totalCommissioned,
        settledContracts: m.settledContracts,
      },
    },
    success: true,
  };
}

export function executeRepayIstisnaFull(state: GameState): {
  state: GameState;
  success: boolean;
  errorAr?: string;
} {
  const m = state.constructionIstisna;
  if (m.status !== 'active' && m.status !== 'frozen') {
    return { state, success: false, errorAr: 'لا يوجد عقد استصناع بناء قائم للسداد' };
  }
  const remaining = m.repayable - m.paidSoFar;
  if (remaining <= 0) {
    return { state, success: false, errorAr: 'العقد مسدَّد بالكامل بالفعل' };
  }
  if (state.gold < remaining) {
    return { state, success: false, errorAr: 'ذهب الخزينة غير كافٍ لسداد كامل الاستصناع' };
  }
  const tx = transferGold(state, {
    from: 'treasury',
    to: 'bank',
    amount: remaining,
    kind: 'trade',
    labelAr: 'سداد كامل مبكر لاستصناع البناء',
    exact: true,
  });
  if (!tx.ok) {
    return { state, success: false, errorAr: 'ذهب الخزينة غير كافٍ لسداد كامل الاستصناع' };
  }
  // Settlement releases any pledge and grows the king's credit record.
  const cubes =
    m.pledgedCubeId != null
      ? tx.state.cubes.map((c) =>
          c.id === m.pledgedCubeId && c.collateralLoanId === ISTISNA_COLLATERAL_ID
            ? { ...c, collateralLoanId: null }
            : c
        )
      : tx.state.cubes;
  return {
    state: {
      ...tx.state,
      cubes,
      bankTrust: Math.min(100, state.bankTrust + TRUST_DELTA_REPAID),
      constructionIstisna: {
        ...m,
        status: 'settled',
        paidSoFar: m.repayable,
        deferredDue: 0,
        missedCount: 0,
        settledContracts: m.settledContracts + 1,
        pledgedCubeId: null,
      },
    },
    success: true,
  };
}

// ============================================================================
// MONTHLY PROCESSOR HOOK — installments (mirrors the bank-loan
// convention in processBankMonth): live play pays or misses; offline
// pays or defers silently. A miss NEVER grows the debt — the
// scheduled amount is deferred, capped by what is still owed.
// ============================================================================
export interface ProcessIstisnaMonthInput {
  constructionIstisna: ConstructionIstisna;
  peoplesBank: GameState['peoplesBank'];
  gold: number;
  bankTrust: number;
  totalMonths: number;
  day: number;
  isOffline?: boolean;
  /** The kingdom's cubes — needed to release or sell a pledge (condition 6). */
  cubes?: Cube[];
  /** Bourse basket at month start — the market-price anchor for a pledge sale. */
  inflationIndex?: number;
  /**
   * B22: live bourse prices — the pledge's market value is its derived
   * build cost. Absent -> the anchor cost.
   */
  prices?: PriceMap;
}

export interface ProcessIstisnaMonthResult {
  constructionIstisna: ConstructionIstisna;
  peoplesBank: GameState['peoplesBank'];
  gold: number;
  bankTrust: number;
  cubes: Cube[];
  ledgerItems: Array<{ kind: 'trade'; amount: number; labelAr: string }>;
  officeFaxes: OfficeFax[];
  toastMsg?: { message: string; tone: 'info' | 'success' | 'warning' };
  stats: { installmentsPaid: number; deferredAdded: number; missed: number; collateralSold: number };
}

export function processIstisnaMonth(
  input: ProcessIstisnaMonthInput
): ProcessIstisnaMonthResult {
  let m: ConstructionIstisna = { ...input.constructionIstisna };
  let peoplesBank = { ...input.peoplesBank };
  let gold = Math.max(0, Math.floor(input.gold));
  let bankTrust = Math.max(0, Math.min(100, Math.floor(input.bankTrust)));
  let cubes: Cube[] = input.cubes ?? [];
  const ledgerItems: ProcessIstisnaMonthResult['ledgerItems'] = [];
  const officeFaxes: OfficeFax[] = [];
  const stats = { installmentsPaid: 0, deferredAdded: 0, missed: 0, collateralSold: 0 };
  let toastMsg: ProcessIstisnaMonthResult['toastMsg'];

  const done = (): ProcessIstisnaMonthResult => ({
    constructionIstisna: m,
    peoplesBank,
    gold,
    bankTrust,
    cubes,
    ledgerItems,
    officeFaxes,
    toastMsg,
    stats,
  });

  /** Settlement releases the pledge: the marker comes off the cube. */
  const releasePledge = () => {
    if (m.pledgedCubeId == null) return;
    const id = m.pledgedCubeId;
    cubes = cubes.map((c) =>
      c.id === id && c.collateralLoanId === ISTISNA_COLLATERAL_ID
        ? { ...c, collateralLoanId: null }
        : c
    );
    m = { ...m, pledgedCubeId: null };
  };

  if (m.status !== 'active' && m.status !== 'frozen') return done();
  const owed = m.repayable - m.paidSoFar;
  if (owed <= 0) {
    m = { ...m, status: 'settled', deferredDue: 0, missedCount: 0, settledContracts: m.settledContracts + 1 };
    releasePledge();
    return done();
  }

  const scheduled = getScheduledInstallment(
    m.repayable,
    ISTISNA_TERM_MONTHS as LoanTermMonths,
    m.monthsElapsed,
    m.paidSoFar
  );
  const due = Math.min(owed, m.deferredDue + scheduled);

  if (gold >= due) {
    if (due > 0) {
      const slice = {
        gold,
        citizenWealth: 0,
        palaceOfPeople: { gold: 0, heldEstates: 0 },
        peoplesBank,
        ledger: [],
        day: input.day,
      };
      const tx = transferGold(slice, {
        from: 'treasury',
        to: 'bank',
        amount: due,
        kind: 'trade',
        labelAr: 'قسط استصناع بناء لبنك الشعب',
        exact: true,
      });
      if (tx.ok) {
        gold = tx.state.gold;
        peoplesBank = tx.state.peoplesBank;
        ledgerItems.push({ kind: 'trade', amount: -due, labelAr: 'قسط استصناع بناء لبنك الشعب' });
        stats.installmentsPaid += due;
      }
    }
    const paidSoFar = m.paidSoFar + due;
    const settledNow = paidSoFar >= m.repayable;
    m = {
      ...m,
      paidSoFar,
      deferredDue: 0,
      monthsElapsed: m.monthsElapsed + 1,
      missedCount: 0,
      settledContracts: settledNow ? m.settledContracts + 1 : m.settledContracts,
      status: settledNow ? 'settled' : m.status === 'frozen' ? 'active' : m.status,
    };
    if (settledNow) {
      releasePledge();
      bankTrust = Math.min(100, bankTrust + TRUST_DELTA_REPAID);
      if (!input.isOffline) {
        toastMsg = {
          message: 'تم سداد استصناع البناء بالكامل وارتفعت ثقة بنك الشعب',
          tone: 'success',
        };
      }
    }
    return done();
  }

  // Cannot cover the installment this month.
  if (input.isOffline) {
    // Offline defers silently (mirrors bank loans): no miss, no
    // trust loss, and the debt total does not move a single unit.
    m = {
      ...m,
      deferredDue: Math.min(owed, m.deferredDue + scheduled),
      monthsElapsed: m.monthsElapsed + 1,
    };
    stats.deferredAdded += scheduled;
    return done();
  }

  const missedCount = m.missedCount + 1;
  const freezes =
    missedCount >= ISTISNA_FREEZE_MISSES && m.status === 'active';
  m = {
    ...m,
    missedCount,
    deferredDue: Math.min(owed, m.deferredDue + scheduled),
    monthsElapsed: m.monthsElapsed + 1,
    status: freezes ? 'frozen' : m.status,
  };
  bankTrust = Math.max(0, bankTrust + TRUST_DELTA_MISSED);
  stats.missed += 1;
  officeFaxes.push({
    id: `fax-istisna-${input.totalMonths}-${missedCount}`,
    month: input.totalMonths,
    office: 'bank',
    textAr: `استصناع البناء: تعذّر سداد قسط هذا الشهر (${missedCount}/${ISTISNA_FREEZE_MISSES}) — أُنظِر المعسر فتأجّل ${m.deferredDue} ذهب دون أي زيادة على الثمن المتفق عليه`,
    status: 'unread',
  });
  if (freezes) {
    officeFaxes.push({
      id: `fax-istisna-freeze-${input.totalMonths}`,
      month: input.totalMonths,
      office: 'bank',
      textAr: 'استصناع البناء: جُمّد التمويل الجديد حتى يستقر سداد الأقساط — أصل الدين لم يتغير',
      status: 'unread',
    });
    toastMsg = {
      message: 'جُمّد تمويل استصناع البناء لتعثر السداد — سدّد الأقساط ليعود التمويل',
      tone: 'warning',
    };
  }

  // Condition 6 — DEFAULT SALE of the pledge (sheikh's rule): at
  // the freeze point, a pledged asset is SOLD at market price (land
  // price + the building's basket-repriced value, both real engine
  // prices). The bank buys it (its gold falls by the price, the
  // cube becomes the bank's at the standard buy-back ask, exactly
  // like a bank-loan seizure), the treasury receives the price and
  // immediately settles what is owed from it; the SURPLUS stays
  // with the king. Every leg is a transfer — world gold conserved.
  if (freezes && m.pledgedCubeId != null && owed > 0) {
    const cube = cubes.find((c) => c.id === m.pledgedCubeId);
    if (
      cube &&
      cube.owner === 'player' &&
      cube.themeId &&
      cube.collateralLoanId === ISTISNA_COLLATERAL_ID
    ) {
      const price =
        getCubePurchasePrice(cubes, cube) +
        buildingMarketValue(cube.themeId, input.prices);
      if (peoplesBank.gold >= price && price > 0) {
        const bankShare = Math.min(price, owed);
        peoplesBank = { ...peoplesBank, gold: peoplesBank.gold - price + bankShare };
        gold = gold + price - bankShare;
        const paidSoFar = m.paidSoFar + bankShare;
        const settledBySale = paidSoFar >= m.repayable;
        cubes = cubes.map((c) =>
          c.id === cube.id
            ? {
                ...c,
                owner: 'bank' as const,
                collateralLoanId: null,
                bankSeizedMonth: input.totalMonths,
                bankAskPrice: Math.round(getCubePurchasePrice(cubes, c) * BUYBACK_START_MULT),
              }
            : c
        );
        m = {
          ...m,
          paidSoFar,
          deferredDue: settledBySale ? 0 : Math.min(m.deferredDue, m.repayable - paidSoFar),
          status: settledBySale ? 'settled' : m.status,
          missedCount: settledBySale ? 0 : m.missedCount,
          settledContracts: settledBySale ? m.settledContracts + 1 : m.settledContracts,
          pledgedCubeId: null,
        };
        stats.collateralSold += price;
        ledgerItems.push({
          kind: 'trade',
          amount: price,
          labelAr: `بيع الأصل المرهون لبنك الشعب بسعر السوق ${price} ذهب`,
        });
        ledgerItems.push({
          kind: 'trade',
          amount: -bankShare,
          labelAr: 'سداد من ثمن الأصل المرهون لاستصناع البناء',
        });
        officeFaxes.push({
          id: `fax-istisna-sale-${input.totalMonths}`,
          month: input.totalMonths,
          office: 'bank',
          textAr: `استصناع البناء: بيع الأصل المرهون بسعر السوق ${price} ذهب — أخذ البنك ${bankShare} ذهب من دينه وبقي للملك فائض ${price - bankShare} ذهب`,
          status: 'unread',
        });
        toastMsg = {
          message: `بيع الأصل المرهون بسعر السوق ${price} ذهب: سُدّد للبنك ${bankShare} وبقي لك فائض ${price - bankShare}`,
          tone: 'warning',
        };
      }
    }
  }
  return done();
}

// ============================================================================
// HYDRATE SANITIZER — the contract is rebuilt field by field. The
// stored repayable is NEVER trusted: it is recomputed from the
// contract identity repayable = principal + margin (the only way an
// honest contract is ever written), paid/deferred are clamped by
// what is actually owed, and impossible status/money combinations
// collapse to the harmless side.
// ============================================================================
export function sanitizeConstructionIstisnaOnHydrate(
  raw: unknown
): ConstructionIstisna {
  const fallback = createConstructionIstisna();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback;
  const m = raw as Partial<ConstructionIstisna>;
  const status =
    m.status === 'ready' ||
    m.status === 'active' ||
    m.status === 'frozen' ||
    m.status === 'settled'
      ? m.status
      : 'none';
  if (status === 'none') return fallback;
  const principal = Math.min(
    ISTISNA_FIELD_CAP,
    cleanAmount(m.principal)
  );
  const margin = Math.min(ISTISNA_FIELD_CAP, cleanAmount(m.margin));
  const repayable = principal + margin;
  const paidSoFar = Math.min(repayable, cleanAmount(m.paidSoFar));
  const deferredDue = Math.min(
    Math.max(0, repayable - paidSoFar),
    cleanAmount(m.deferredDue)
  );
  const totalCommissioned = Math.min(
    ISTISNA_FIELD_CAP,
    cleanAmount(m.totalCommissioned)
  );
  // The credit record is a count of behaviour, clamped like every
  // counter; a forged record can raise the tier ceiling only within
  // the bank's real holdings/income formula, which still binds.
  const settledContracts = cleanCounter(m.settledContracts, 100000);
  // A pledge is only meaningful on a live contract; anything else
  // (ready/settled/none, negative, fractional) collapses to null.
  const pledgedCubeId =
    (status === 'active' || status === 'frozen') &&
    typeof m.pledgedCubeId === 'number' &&
    Number.isInteger(m.pledgedCubeId) &&
    m.pledgedCubeId >= 0
      ? m.pledgedCubeId
      : null;
  if ((status === 'active' || status === 'frozen') && repayable <= 0) {
    // An "active" contract that owes nothing is a settled facility.
    return {
      ...fallback,
      status: 'ready',
      totalCommissioned,
      settledContracts,
    };
  }
  // A 'ready' facility owes nothing yet (repayable 0, paid 0): the
  // paid-in-full collapse must NOT fire on 0 >= 0, or an activated
  // facility would silently die at the first hydrate (found by the
  // queue-#2 persona simulation, which hydrates every month).
  if (status === 'settled' || (repayable > 0 && paidSoFar >= repayable)) {
    return {
      status: 'settled',
      principal,
      margin,
      repayable,
      paidSoFar: repayable,
      deferredDue: 0,
      monthsElapsed: cleanCounter(m.monthsElapsed, MAX_PLAUSIBLE_TOTAL_MONTHS),
      missedCount: 0,
      startMonth: cleanCounter(m.startMonth, MAX_PLAUSIBLE_TOTAL_MONTHS),
      totalCommissioned: Math.max(totalCommissioned, principal),
      settledContracts,
      pledgedCubeId: null,
    };
  }
  return {
    status,
    principal,
    margin,
    repayable,
    paidSoFar,
    deferredDue,
    monthsElapsed: cleanCounter(m.monthsElapsed, MAX_PLAUSIBLE_TOTAL_MONTHS),
    missedCount: cleanCounter(m.missedCount, 1000),
    startMonth: cleanCounter(m.startMonth, MAX_PLAUSIBLE_TOTAL_MONTHS),
    totalCommissioned: Math.max(totalCommissioned, principal),
    settledContracts,
    pledgedCubeId,
  };
}
