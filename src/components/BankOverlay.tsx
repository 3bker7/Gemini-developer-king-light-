import {
  AlertTriangle,
  Building,
  Check,
  Coins,
  CreditCard,
  Gauge,
  Landmark,
  MapPin,
  TrendingUp,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  computePeoplesBankNetWorth,
  getBankCubeAskPrice,
  getMaxLoan,
  getScheduledInstallment,
  isEligibleCollateralCube,
  LOAN_TERMS,
  MIN_LOAN,
  type LoanTermMonths,
} from '../game/bank';
import {
  buildingMarketValue,
  computeIstisnaCapacity,
  computeIstisnaMarginRate,
  computeIstisnaPotentialCapacity,
  istisnaIncomeBaseline,
  istisnaOutstanding,
  istisnaTierCap,
} from '../game/construction';
import {
  BASE_BUY_PRICES,
  ISTISNA_COLLATERAL_THRESHOLD_GOLD,
  ISTISNA_COVERAGE_MULTIPLE,
  ISTISNA_SELF_CONTRIBUTION_PERCENT,
  ISTISNA_TERM_MONTHS,
  TRADED_RESOURCES,
} from '../game/constants';
import { findPalaceCube, getCubePurchasePrice, getManhattanDistanceToPalace } from '../game/production';
import { STRINGS } from '../game/strings';
import type { Cube, GameState, TradedResourceKey } from '../game/types';

interface BankOverlayProps {
  state: GameState;
  onClose: () => void;
  onTakeLoan: (principal: number, termMonths: 3 | 6 | 12, collateralCubeIds: number[]) => void;
  onRepayLoanFull: () => void;
  onActivateIstisna: () => void;
  onRepayIstisnaFull: () => void;
}

export function BankOverlay({
  state,
  onClose,
  onTakeLoan,
  onRepayLoanFull,
  onActivateIstisna,
  onRepayIstisnaFull,
}: BankOverlayProps) {
  const maxLoanVal = getMaxLoan(state.bankTrust);
  const activeLoan = state.bankLoans.find((l) => l.status === 'active');

  const palace = findPalaceCube(state.cubes);
  const palaceCubeId = palace ? palace.id : null;

  // Financing Form state
  const [inputPrincipal, setInputPrincipal] = useState<number>(Math.min(500, maxLoanVal));
  const [selectedTerm, setSelectedTerm] = useState<LoanTermMonths>(6);
  const [selectedCollateral, setSelectedCollateral] = useState<number[]>([]);

  // Eligible collateral cubes
  const eligibleCubes = useMemo(() => {
    return state.cubes.filter((c) => isEligibleCollateralCube(state.cubes, c, palaceCubeId));
  }, [state.cubes, palaceCubeId]);

  const collateralTotalValue = useMemo(() => {
    let sum = 0;
    for (const cid of selectedCollateral) {
      const c = state.cubes[cid];
      if (c) sum += getCubePurchasePrice(state.cubes, c);
    }
    return sum;
  }, [selectedCollateral, state.cubes]);

  const effectivePrincipal = Math.max(MIN_LOAN, Math.min(maxLoanVal, inputPrincipal));
  // Qard hasan: the amount repaid is the principal itself, exactly.
  const previewRepayable = effectivePrincipal;
  const previewInstallment = Math.ceil(previewRepayable / selectedTerm);

  const canApply =
    !activeLoan &&
    effectivePrincipal >= MIN_LOAN &&
    effectivePrincipal <= maxLoanVal &&
    selectedCollateral.length > 0 &&
    collateralTotalValue >= effectivePrincipal &&
    state.palaceOfPeople.gold >= effectivePrincipal;

  const handleToggleCube = (cid: number) => {
    setSelectedCollateral((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
  };

  const handleApplyLoan = () => {
    if (!canApply) return;
    onTakeLoan(effectivePrincipal, selectedTerm, selectedCollateral);
    setSelectedCollateral([]);
  };

  // People's bank portfolio valuation
  const portfolioTotalVal = useMemo(() => {
    let sum = 0;
    for (const [res, count] of Object.entries(state.peoplesBank.portfolio)) {
      if (typeof count === 'number' && count > 0) {
        const price = state.prices[res as TradedResourceKey] ?? BASE_BUY_PRICES[res as TradedResourceKey] ?? 1;
        sum += count * price;
      }
    }
    return sum;
  }, [state.peoplesBank.portfolio, state.prices]);

  const bankCubes = useMemo(() => {
    return state.cubes.filter((c) => c.owner === 'bank');
  }, [state.cubes]);

  const bankLandsTotalAsk = useMemo(() => {
    let sum = 0;
    for (const c of bankCubes) {
      sum += getBankCubeAskPrice(state.cubes, c, state.totalMonths);
    }
    return sum;
  }, [bankCubes, state.cubes, state.totalMonths]);

  const bankNetWorth = useMemo(() => {
    return computePeoplesBankNetWorth(
      state.peoplesBank,
      state.cubes,
      state.prices,
      state.totalMonths
    );
  }, [state.peoplesBank, state.cubes, state.prices, state.totalMonths]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 bg-black/60 backdrop-blur-xs">
      <div
        className="w-full max-w-2xl max-h-[92vh] flex flex-col parchment-panel border-2 border-[#C9962E] shadow-2xl rounded-2xl overflow-hidden"
        dir="rtl"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-[#E2BA64] bg-[#F7EED8]/80">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#14524A] text-[#F2CA6B] flex items-center justify-center shadow-xs">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#2B2118]">
                قصر الشعب وبنك الشعب
              </h3>
              <p className="text-xs text-[#6F5C43]">
                قرض حسن برهن الأراضي من خزانة قصر الشعب، واستصناع بناء من بنك الشعب
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#6F5C43] hover:text-[#2B2118] hover:bg-[#EFE3C5] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* SECTION 1: قصر الشعب */}
          <div className="p-3 rounded-xl bg-[#FDF8EC] border border-[#C9962E] space-y-1.5 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-extrabold text-[#2B2118] text-sm">
                <Building className="w-4 h-4 text-[#C9962E]" />
                <span>قصر الشعب (الخزانة العامة)</span>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#F3E6C6] border border-[#DFC996] text-[#8A5F12] font-black text-sm tabular-nums-latin">
                {state.palaceOfPeople.gold} ذهب
              </span>
            </div>
            <p className="text-[#6F5C43] font-bold text-[11px] leading-relaxed">
              سيولة قصر الشعب — مصدر القروض الحسنة ومستقبِل رسوم العالم.
            </p>
          </div>

          {/* SECTION 2: قرضك الحسن (قصر الشعب) */}
          <div className="p-3.5 rounded-xl bg-[#FDF8EC] border border-[#DFC996] space-y-3">
            <div className="flex items-center justify-between border-b border-[#EFE3C5] pb-2">
              <div className="flex items-center gap-2 font-extrabold text-[#2B2118] text-sm">
                <CreditCard className="w-4 h-4 text-[#14524A]" />
                <span>قرضك الحسن من قصر الشعب</span>
              </div>
              {/* Trust Bar */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-extrabold text-[#6F5C43]">
                  ثقة قصر الشعب:
                </span>
                <span className="px-1.5 py-0.5 rounded-md bg-[#E3F3E6] border border-[#9CD0A7] text-[#2D6E3B] text-[11px] font-black tabular-nums-latin">
                  {state.bankTrust}%
                </span>
              </div>
            </div>

            {activeLoan ? (
              /* Active Loan Card */
              <div className="p-3 rounded-xl bg-[#F7EED8] border border-[#DFC996] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#2B2118] text-xs">
                    قرض حسن قائم — يُردّ أصلُه فقط، بلا أي زيادة
                  </span>
                  {/* Warning Pips for Missed Count */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold text-[#8E2A1F]">
                      الأقساط المتعثرة:
                    </span>
                    <div className="flex items-center gap-1">
                      {[0, 1, 2].map((idx) => (
                        <span
                          key={idx}
                          className={`w-2.5 h-2.5 rounded-full ${
                            idx < activeLoan.missedCount
                              ? 'bg-[#A83629]'
                              : 'bg-[#D2C39E]'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="p-2 rounded-lg bg-[#FDF8EC] border border-[#E3D3AC]">
                    <div className="text-[10px] text-[#6F5C43] font-bold">أصل القرض الحسن</div>
                    <div className="font-black text-[#2B2118] tabular-nums-latin">
                      {activeLoan.principal} ذهب
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-[#FDF8EC] border border-[#E3D3AC]">
                    <div className="text-[10px] text-[#6F5C43] font-bold">إجمالي المستحق (أصل القرض فقط)</div>
                    <div className="font-black text-[#8A5F12] tabular-nums-latin">
                      {activeLoan.repayable} ذهب
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-[#FDF8EC] border border-[#E3D3AC]">
                    <div className="text-[10px] text-[#6F5C43] font-bold">المدفوع حتى الآن</div>
                    <div className="font-black text-[#2D6E3B] tabular-nums-latin">
                      {activeLoan.paidSoFar} ذهب
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-[#FDF8EC] border border-[#E3D3AC]">
                    <div className="text-[10px] text-[#6F5C43] font-bold">القسط القادم</div>
                    <div className="font-black text-[#A83629] tabular-nums-latin">
                      {Math.min(
                        activeLoan.repayable - activeLoan.paidSoFar,
                        activeLoan.deferredDue +
                          getScheduledInstallment(
                            activeLoan.repayable,
                            activeLoan.termMonths as LoanTermMonths,
                            activeLoan.monthsElapsed,
                            activeLoan.paidSoFar
                          )
                      )}{' '}
                      ذهب
                    </div>
                  </div>
                </div>

                {/* Collateral cubes */}
                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-[#6F5C43]">
                    الأراضي المرهونة لهذا القرض ({activeLoan.collateralCubeIds.length} أراضٍ):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeLoan.collateralCubeIds.map((cid) => {
                      const cube = state.cubes[cid];
                      const dist = cube ? getManhattanDistanceToPalace(state.cubes, cube) : 0;
                      return (
                        <span
                          key={cid}
                          className="px-2 py-0.5 rounded-md bg-[#EAE0C5] text-[10px] font-bold text-[#2B2118] tabular-nums-latin"
                        >
                          {cube ? STRINGS.inspector.cubeTitle(cube.row, cube.col) : 'أرض'} (بعد {dist} عن القصر)
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Early Full Repay Button */}
                {(() => {
                  const rem = activeLoan.repayable - activeLoan.paidSoFar;
                  return (
                    <div className="pt-1">
                      <button
                        type="button"
                        disabled={state.gold < rem}
                        onClick={onRepayLoanFull}
                        className="w-full py-2 px-3 rounded-xl bg-[#14524A] hover:bg-[#1B685E] disabled:opacity-45 text-white font-extrabold flex items-center justify-center gap-2 transition-colors"
                      >
                        <Check className="w-4 h-4 text-[#F2CA6B]" />
                        <span>سداد كامل مبكر ({rem} ذهب)</span>
                      </button>
                      {state.gold < rem && (
                        <p className="text-[10px] font-bold text-[#A83629] text-center mt-1">
                          الخزنة تحتاج {rem - state.gold} ذهب إضافي للسداد الكامل
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>
            ) : (
              /* Financing Application Form */
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Principal input */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#4F3F2B]">
                      <span>مبلغ القرض الحسن المطلوب (ذهب)</span>
                      <span className="tabular-nums-latin text-[#8A5F12]">
                        الحد الأقصى: {maxLoanVal}
                      </span>
                    </div>
                    <input
                      type="number"
                      min={MIN_LOAN}
                      max={maxLoanVal}
                      step={50}
                      value={inputPrincipal}
                      onChange={(e) => setInputPrincipal(Number(e.target.value))}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#FAF4E4] border border-[#DFC996] font-black text-[#2B2118] text-sm tabular-nums-latin focus:outline-hidden focus:border-[#C9962E]"
                    />
                  </div>

                  {/* Term select */}
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold text-[#4F3F2B]">
                      مدة القرض الحسن (أشهر)
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {LOAN_TERMS.map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setSelectedTerm(t)}
                          className={`py-1.5 rounded-lg font-black text-xs transition-colors ${
                            selectedTerm === t
                              ? 'bg-[#14524A] text-white'
                              : 'bg-[#FAF4E4] border border-[#DFC996] text-[#2B2118] hover:bg-[#ECDDB8]'
                          }`}
                        >
                          {t} أشهر
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Collateral Picker */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-extrabold text-[#2B2118]">
                      اختيار الأراضي المرهونة كضمان:
                    </span>
                    <span
                      className={`font-black tabular-nums-latin ${
                        collateralTotalValue >= effectivePrincipal
                          ? 'text-[#2D6E3B]'
                          : 'text-[#A83629]'
                      }`}
                    >
                      المختار: {collateralTotalValue} / المطلوب: {effectivePrincipal} ذهب
                    </span>
                  </div>

                  {eligibleCubes.length === 0 ? (
                    <p className="text-[11px] text-[#8E2A1F] font-bold p-2 rounded-lg bg-[#FBE2DF] border border-[#E5ABA3]">
                      لا توجد أراضٍ شاغرة غير صخرية مؤهلة للرهن حالياً.
                    </p>
                  ) : (
                    <div className="max-h-32 overflow-y-auto p-1.5 rounded-lg bg-[#FAF4E4] border border-[#DFC996] grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {eligibleCubes.map((c) => {
                        const price = getCubePurchasePrice(state.cubes, c);
                        const isSelected = selectedCollateral.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handleToggleCube(c.id)}
                            className={`p-1.5 rounded-md text-right flex items-center justify-between text-[11px] transition-colors ${
                              isSelected
                                ? 'bg-[#14524A] text-white font-extrabold'
                                : 'bg-[#F5ECD4] hover:bg-[#ECDDB8] border border-[#DFC996] text-[#2B2118]'
                            }`}
                          >
                            <span>{STRINGS.inspector.cubeTitle(c.row, c.col)}</span>
                            <span className="tabular-nums-latin font-black">
                              {price} ذهب
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Live Preview */}
                <div className="p-2.5 rounded-lg bg-[#F5ECD4] border border-[#DFC996] flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[#6F5C43] font-bold">المسترد الإجمالي: </span>
                    <span className="font-black text-[#2B2118] tabular-nums-latin">
                      {previewRepayable} ذهب
                    </span>
                    <span className="text-[10px] text-[#8A5F12] mr-1">
                      (أصل القرض فقط — قرض حسن بلا أي زيادة)
                    </span>
                  </div>
                  <div>
                    <span className="text-[#6F5C43] font-bold">القسط الشهري: </span>
                    <span className="font-black text-[#14524A] tabular-nums-latin">
                      ~{previewInstallment} ذهب
                    </span>
                  </div>
                </div>

                {/* Submit button */}
                <button
                  type="button"
                  disabled={!canApply}
                  onClick={handleApplyLoan}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#14524A] hover:bg-[#1B685E] disabled:opacity-45 text-white font-extrabold text-xs transition-colors flex items-center justify-center gap-2"
                >
                  <CreditCard className="w-4 h-4 text-[#F2CA6B]" />
                  <span>طلب القرض الحسن ({effectivePrincipal} ذهب)</span>
                </button>
              </div>
            )}
          </div>

          {/* SECTION 2ب: استصناع البناء (بنك الشعب) — Board queue #2.
              Every number below is computed from live state: the
              bank's real capacity, the declared margin rate AND its
              amount on the full capacity, and the contract's frozen
              deferred price. The text states the istisna' ruling:
              the bank commissions and bears delivery risk, owns at
              delivery, and sells at the declared deferred price. */}
          {(() => {
            const ist = state.constructionIstisna;
            const marginRate = computeIstisnaMarginRate(state.inflationIndex);
            const marginPct = (marginRate * 100).toFixed(1).replace(/\.0$/, '');
            const potential = computeIstisnaPotentialCapacity(
              state.peoplesBank.gold,
              state.lastMonthStats
            );
            const capacity = computeIstisnaCapacity(state);
            const owed = istisnaOutstanding(ist);
            const nextDue =
              ist.status === 'active' || ist.status === 'frozen'
                ? Math.min(
                    owed,
                    ist.deferredDue +
                      getScheduledInstallment(
                        ist.repayable,
                        ISTISNA_TERM_MONTHS as 3 | 6 | 12,
                        ist.monthsElapsed,
                        ist.paidSoFar
                      )
                  )
                : 0;
            const statusAr =
              ist.status === 'none'
                ? 'غير مفعّل'
                : ist.status === 'ready'
                  ? 'جاهز للاستصناع'
                  : ist.status === 'active'
                    ? 'عقد قائم'
                    : ist.status === 'frozen'
                      ? 'مجمّد لتعثر السداد'
                      : 'مسدّد بالكامل';
            return (
              <div className="p-3.5 rounded-xl bg-[#FDF8EC] border border-[#DFC996] space-y-3">
                <div className="flex items-center justify-between border-b border-[#EFE3C5] pb-2">
                  <div className="flex items-center gap-2 font-extrabold text-[#2B2118] text-sm">
                    <Landmark className="w-4 h-4 text-[#14524A]" />
                    <span>استصناع البناء — بنك الشعب</span>
                  </div>
                  <span className="px-1.5 py-0.5 rounded-md bg-[#E3F3E6] border border-[#9CD0A7] text-[#2D6E3B] text-[11px] font-black">
                    {statusAr}
                  </span>
                </div>
                <p className="text-[#6F5C43] font-bold text-[11px] leading-relaxed">
                  البنك يستصنع المبنى لدى قصر الشعب ويتحمّل خطر عدم التسليم، فإذا سُلّم
                  البناء ملكه البنك وباعه لك بثمن مؤجل = تكلفة التصنيع + ربح معلوم
                  المقدار يُتفق عليه عند التعاقد. الثمن لا يزيد بالتأخير أبدًا، ولو
                  تعذّر تسليم بناء فخسارته على البنك لا عليك، وعند العسر تُنظَر
                  الأقساط دون أي زيادة.
                </p>
                {/* بوابة الأهلية (قرار المالك 2026-11-30): ستة شروط من
                    حالة المملكة الحقيقية — تُعرض بأرقامها كما هي. */}
                {(() => {
                  const income = istisnaIncomeBaseline(state.lastMonthStats);
                  const tierCap = istisnaTierCap(ist.settledContracts);
                  const pledgeCube =
                    ist.pledgedCubeId != null
                      ? state.cubes.find((c) => c.id === ist.pledgedCubeId)
                      : undefined;
                  const row = (ok: boolean | null, text: string) => (
                    <div className="flex items-start gap-1.5">
                      <span className={ok === null ? 'text-[#8A6D3B]' : ok ? 'text-[#2D6E3B]' : 'text-[#9C2B2B]'}>
                        {ok === null ? '•' : ok ? '✓' : '✗'}
                      </span>
                      <span>{text}</span>
                    </div>
                  );
                  return (
                    <div className="rounded-lg bg-[#F7EED8] px-2.5 py-2 space-y-1 text-[11px] font-bold text-[#6F5C43] leading-relaxed">
                      <div className="font-black text-[#2B2118]">بوابة الأهلية — الحصول على الاستصناع ليس سهلًا:</div>
                      {row(null, `١) مساهمة ذاتية أولًا: تدفع ${ISTISNA_SELF_CONTRIBUTION_PERCENT}٪ من تكلفة البناء من مالك (الخزينة + صمام القصر) — لا تمويل كامل أبدًا`)}
                      {row(
                        state.arrears <= 0 && ist.deferredDue <= 0 && ist.status !== 'frozen',
                        state.arrears > 0
                          ? `٢) سجل نظيف: لديك متأخرات أجور ${state.arrears} ذهب تمنع أي تمويل حتى تُسدَّد`
                          : ist.deferredDue > 0
                            ? `٢) سجل نظيف: عليك قسط متأخر ${ist.deferredDue} ذهب لم يُسدَّد`
                            : ist.status === 'frozen'
                              ? '٢) سجل نظيف: التسهيل مجمّد لتعثّر لم يُسوَّ بعد'
                              : '٢) سجل نظيف: لا متأخرات أجور ولا أقساط متعثرة'
                      )}
                      {row(
                        income > 0,
                        income > 0
                          ? `٣) قدرة سداد مثبتة: دخل الشهر الماضي ${income} ذهب يغطي قسطًا حتى ${Math.floor(income / ISTISNA_COVERAGE_MULTIPLE)} ذهب شهريًا (هامش أمان ×${ISTISNA_COVERAGE_MULTIPLE})`
                          : '٣) قدرة سداد مثبتة: لا دخل مسجلًا بعد — أثبت دخل شهر كامل أولًا'
                      )}
                      {row(null, '٤) حاجة حقيقية أو أصل منتج: غذاء وماء وسكن وعلاج أو أصل يدرّ دخلًا — لا زينة ولا ترف، والأرض لا تُستصنع')}
                      {row(
                        null,
                        Number.isFinite(tierCap)
                          ? `٥) سقف متدرج بسجلك: سدّدت ${ist.settledContracts} عقدًا بالكامل — سقف أصل التمويل الحالي ${tierCap} ذهب، وكل سداد كامل يرفعه`
                          : `٥) سقف متدرج بسجلك: سدّدت ${ist.settledContracts} عقدًا بالكامل — بلغت أعلى درجة، ويحدّك فقط مال البنك ودخلك`
                      )}
                      {row(
                        null,
                        pledgeCube && pledgeCube.themeId
                          ? `٦) رهن الكبار: «${STRINGS.themes[pledgeCube.themeId].name}» مرهون الآن (قيمته السوقية ${buildingMarketValue(pledgeCube.themeId, state.prices)} ذهب) — عند التعثر يُباع بسعر السوق ويعود الفائض لك`
                          : `٦) رهن الكبار: أي تسهيل يتجاوز أصله ${ISTISNA_COLLATERAL_THRESHOLD_GOLD} ذهب يرهن أصلًا قائمًا — عند التعثر يُباع بسعر السوق ويعود الفائض لك`
                      )}
                    </div>
                  );
                })()}
                {ist.status === 'none' || ist.status === 'settled' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#6F5C43]">
                      <span>أقصى ما يستطيع البنك استصناعه الآن:</span>
                      <span className="tabular-nums-latin text-[#2B2118] font-black">{potential} ذهب</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#6F5C43]">
                      <span>ربح البنك المعلن حاليًا ({marginPct}٪ من تكلفة التصنيع):</span>
                      <span className="tabular-nums-latin text-[#2B2118] font-black">
                        {Math.round(potential * marginRate)} ذهب على كامل الحد
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={potential <= 0}
                      onClick={onActivateIstisna}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#14524A] hover:bg-[#1B685E] disabled:opacity-45 text-white font-extrabold text-xs transition-colors"
                    >
                      {ist.status === 'settled' ? 'إعادة تفعيل استصناع البناء' : 'تفعيل استصناع البناء'}
                    </button>
                  </div>
                ) : ist.status === 'ready' ? (
                  <div className="space-y-1.5 text-[11px] font-bold text-[#6F5C43]">
                    <div className="flex items-center justify-between">
                      <span>المتاح للاستصناع الآن:</span>
                      <span className="tabular-nums-latin text-[#2B2118] font-black">{capacity} ذهب</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>ربح البنك المعلن على أي بناء يُستصنع الآن:</span>
                      <span className="tabular-nums-latin text-[#2B2118] font-black">{marginPct}٪ مبلغًا معلومًا عند التعاقد</span>
                    </div>
                    <p className="leading-relaxed">
                      عند بناء لا تكفيه أموالك (الخزينة وصمام القصر) قد يستصنع البنك
                      الباقي إن مررت ببوابة الأهلية بالأسفل — وسيظهر لك مصدر كل مبلغ
                      وربحه المعلوم، أو سبب الرفض برقمه، في إشعار البناء.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold text-[#6F5C43]">
                      <div className="flex items-center justify-between bg-[#F7EED8] rounded-lg px-2 py-1.5">
                        <span>تكلفة التصنيع:</span>
                        <span className="tabular-nums-latin text-[#2B2118] font-black">{ist.principal} ذهب</span>
                      </div>
                      <div className="flex items-center justify-between bg-[#F7EED8] rounded-lg px-2 py-1.5">
                        <span>الربح المعلوم المتفق عليه:</span>
                        <span className="tabular-nums-latin text-[#2B2118] font-black">{ist.margin} ذهب</span>
                      </div>
                      <div className="flex items-center justify-between bg-[#F7EED8] rounded-lg px-2 py-1.5">
                        <span>الثمن المؤجل كاملًا:</span>
                        <span className="tabular-nums-latin text-[#2B2118] font-black">{ist.repayable} ذهب</span>
                      </div>
                      <div className="flex items-center justify-between bg-[#F7EED8] rounded-lg px-2 py-1.5">
                        <span>سُدّد منه:</span>
                        <span className="tabular-nums-latin text-[#2B2118] font-black">{ist.paidSoFar} ذهب</span>
                      </div>
                      <div className="flex items-center justify-between bg-[#F7EED8] rounded-lg px-2 py-1.5">
                        <span>المتبقي:</span>
                        <span className="tabular-nums-latin text-[#2B2118] font-black">{owed} ذهب</span>
                      </div>
                      <div className="flex items-center justify-between bg-[#F7EED8] rounded-lg px-2 py-1.5">
                        <span>القسط القادم:</span>
                        <span className="tabular-nums-latin text-[#2B2118] font-black">{nextDue} ذهب</span>
                      </div>
                    </div>
                    {ist.deferredDue > 0 && (
                      <p className="text-[11px] font-bold text-[#8A5F12] leading-relaxed">
                        أقساط مؤجلة {ist.deferredDue} ذهب (إنظار معسر) — لن تُضاف أي زيادة
                        على الثمن مهما طال التأجيل.
                      </p>
                    )}
                    {ist.status === 'frozen' && (
                      <p className="text-[11px] font-bold text-[#9C2B2B] leading-relaxed">
                        الاستصناع الجديد مجمّد حتى يستقر سداد الأقساط.
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={state.gold < owed}
                      onClick={onRepayIstisnaFull}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#14524A] hover:bg-[#1B685E] disabled:opacity-45 text-white font-extrabold text-xs transition-colors"
                    >
                      سداد كامل مبكر ({owed} ذهب)
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {/* SECTION 3: بنك الشعب (بوت البورصة والأراضي) */}
          <div className="p-3.5 rounded-xl bg-[#FDF8EC] border border-[#DFC996] space-y-2.5">
            <div className="flex items-center justify-between border-b border-[#EFE3C5] pb-2">
              <div className="flex items-center gap-2 font-extrabold text-[#2B2118] text-sm">
                <TrendingUp className="w-4 h-4 text-[#C9962E]" />
                <span>بنك الشعب (محفظة البورصة والأراضي)</span>
              </div>
              <div className="flex items-center gap-1.5 font-black text-xs text-[#14524A]">
                <span>صافي الثروة:</span>
                <span className="tabular-nums-latin">{bankNetWorth} ذهب</span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <div className="p-2 rounded-lg bg-[#FAF4E4] border border-[#DFC996]">
                <div className="text-[10px] text-[#6F5C43] font-bold">سيولة البنك</div>
                <div className="font-black text-[#2B2118] tabular-nums-latin">
                  {state.peoplesBank.gold} ذهب
                </div>
              </div>
              <div className="p-2 rounded-lg bg-[#FAF4E4] border border-[#DFC996]">
                <div className="text-[10px] text-[#6F5C43] font-bold">قيمة السلع بالبورصة</div>
                <div className="font-black text-[#8A5F12] tabular-nums-latin">
                  {portfolioTotalVal} ذهب
                </div>
              </div>
              <div className="p-2 rounded-lg bg-[#FAF4E4] border border-[#DFC996]">
                <div className="text-[10px] text-[#6F5C43] font-bold">أراضٍ بحوزته</div>
                <div className="font-black text-[#14524A] tabular-nums-latin">
                  {bankCubes.length} أراضٍ ({bankLandsTotalAsk} ذهب)
                </div>
              </div>
            </div>

            {/* Last trade status line */}
            <div className="p-2 rounded-lg bg-[#FAF4E4] border border-[#DFC996] text-[11px] font-bold flex items-center justify-between">
              <span className="text-[#6F5C43]">آخر حركة تداول لبنك الشعب:</span>
              <span className="text-[#2B2118] font-black">
                {state.peoplesBank.lastTradeAr || 'لم يتداول هذا الشهر'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
