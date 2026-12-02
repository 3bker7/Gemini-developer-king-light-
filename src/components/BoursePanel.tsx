import { useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Gauge,
  Globe,
  Landmark,
  Minus,
  Newspaper,
  Scale,
} from 'lucide-react';
import {
  PRICE_BANDS,
  TRADE_BATCH_QUANTITIES,
  TRADED_RESOURCES,
} from '../game/constants';
import {
  getEffectiveBuyPrice,
  getSellPrice,
  scarcityCeilingMultiplier,
} from '../game/economy';
import { STRINGS, translateQuotedThemeIds } from '../game/strings';
import { CHAIN_INTRO_CARDS } from '../game/chains';
import { computeMizanGauges } from '../game/mizanGauges';
import { runMizanDetectors } from '../game/mizanDetectors';
import type { GameState, TradedResourceKey } from '../game/types';
import {
  ONLINE_BOURSE_DAILY_KINGDOM_CAP,
  type WorldNewsletter,
} from '../net/worldTypes';
import { ResourceIcon } from './ResourceIcon';

interface BoursePanelProps {
  state: GameState;
  compact?: boolean;
  isWorldBourse?: boolean;
  worldBourseDay?: number | null;
  worldBourseUsedToday?: Partial<Record<TradedResourceKey, number>>;
  worldNewsletter?: WorldNewsletter | null;
  worldFromLocalLines?: string[];
  onTrade: (
    resource: TradedResourceKey,
    side: 'buy' | 'sell',
    quantity: number | 'max'
  ) => void;
}

function getInflationBadgeClass(index: number): string {
  if (index < 110) {
    return 'bg-[#E3F3E6] border-[#9CD0A7] text-[#2D6E3B]';
  }
  if (index <= 130) {
    return 'bg-[#F8E7C1] border-[#E2BA64] text-[#8A5F12]';
  }
  return 'bg-[#FBE2DF] border-[#E5ABA3] text-[#A83629]';
}

export function BoursePanel({
  state,
  compact = false,
  isWorldBourse = false,
  worldBourseDay = null,
  worldBourseUsedToday,
  worldNewsletter = null,
  worldFromLocalLines,
  onTrade,
}: BoursePanelProps) {
  // Chain Step 3, element 8 (Mizan م6): the Scale of the kingdom is
  // read where prices are made — this bourse. Every number below
  // comes from computeMizanGauges' named derivations; the six
  // failure detectors only display. Local/world bourse share the
  // panel; the Scale reads the LOCAL kingdom only.
  const [mizanHelpOpen, setMizanHelpOpen] = useState(false);
  const gauges = !isWorldBourse ? computeMizanGauges(state) : null;
  const detectors =
    !isWorldBourse && gauges
      ? runMizanDetectors(state.mizanSnapshots ?? []).filter((d) => d.active)
      : [];
  const mizanCard = CHAIN_INTRO_CARDS.find((c) => c.id === 'mizan');
  const entityAr: Record<string, string> = {
    treasury: 'الخزينة',
    palace: 'القصر',
    bank: 'البنك',
  };
  if (state.level < 2) {
    return (
      <div className="py-6 text-center text-xs font-bold text-[#6F5C43]">
        {STRINGS.bourse.lockedHint}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="space-y-0.5">
          <p className="text-[11px] leading-relaxed text-[#6F5C43]">
            {isWorldBourse ? STRINGS.bourse.subtitleWorld : STRINGS.bourse.subtitle}
          </p>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#2B2118] bg-[#F4E7C8] border border-[#D8BE86] rounded-lg px-2 py-0.5 tabular-nums-latin">
            <Landmark className="w-3.5 h-3.5 text-[#8A5F12] shrink-0" />
            <span>
              صندوق قصر الشعب: {state.palaceOfPeople.gold} ذهب — مشتري وبائع السوق
            </span>
          </p>
          {isWorldBourse && (
            <p className="text-[10px] font-bold text-[#14524A] tabular-nums-latin">
              حد التداول اليومي لكل مورد: {ONLINE_BOURSE_DAILY_KINGDOM_CAP} وحدة في اليوم الحقيقي
            </p>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          {isWorldBourse && (
            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border bg-[#E6F2EF] border-[#8CC3B8] text-[#14524A] text-xs font-extrabold">
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>بورصة العالم</span>
              {worldBourseDay !== null && (
                <span className="text-[10px] opacity-80 tabular-nums-latin">
                  · {new Date(worldBourseDay * 86_400_000).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })}
                </span>
              )}
            </div>
          )}
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-extrabold tabular-nums-latin shrink-0 ${getInflationBadgeClass(
              state.inflationIndex
            )}`}
          >
            <Gauge className="w-3.5 h-3.5 shrink-0" />
            <span>مؤشر الغلاء: {state.inflationIndex}</span>
          </div>
        </div>
      </div>

      {gauges && (
        <div className="p-2.5 rounded-lg bg-[#FBF6E9] border border-[#D8BE86] text-[11px] font-bold text-[#3A2E1A] space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[#8A5F12] font-extrabold">
              <Scale className="w-3.5 h-3.5 shrink-0" />
              ميزان المملكة
            </span>
            {mizanCard && (
              <button
                type="button"
                aria-label="ما هذا؟"
                onClick={() => setMizanHelpOpen((v) => !v)}
                className="w-5 h-5 rounded-full border border-[#8A5F12] text-[#8A5F12] text-[11px] font-extrabold leading-none flex items-center justify-center hover:bg-[#8A5F12] hover:text-white transition-colors"
              >
                ؟
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5 tabular-nums-latin">
            <div className="p-1.5 rounded bg-white/70 border border-[#E7D9AE]">
              مؤشر سلة المعيشة: {gauges.basketIndex}
              {gauges.basketTrendPoints !== null && (
                <span className="opacity-80">
                  {' '}
                  ({gauges.basketTrendPoints > 0 ? '+' : ''}
                  {gauges.basketTrendPoints} عن أقدم سعر مسجل)
                </span>
              )}
              <div className="opacity-70">النطاق الصحي [85، 125]</div>
            </div>
            <div className="p-1.5 rounded bg-white/70 border border-[#E7D9AE]">
              الأجر الحقيقي:{' '}
              {gauges.realWageGold !== null
                ? `${gauges.realWageGold} ذهب (اسمي ${gauges.nominalMedianWage})`
                : 'لا عمال بعد'}
              <div className="opacity-70">ما يشتريه أجر العامل الوسيط فعلًا</div>
            </div>
            <div className="p-1.5 rounded bg-white/70 border border-[#E7D9AE]">
              تغطية الخزينة:{' '}
              {gauges.treasuryCoverMonths !== null
                ? `${gauges.treasuryCoverMonths} شهر`
                : 'لا مصروف مسجل بعد'}
              <div className="opacity-70">بمعدل مصروف الشهر الماضي</div>
            </div>
            <div className="p-1.5 rounded bg-white/70 border border-[#E7D9AE]">
              أكل المملكة يكفي:{' '}
              {gauges.basicsCoverageDays !== null
                ? `${gauges.basicsCoverageDays} يوم`
                : 'لا استهلاك مسجل بعد'}
              <div className="opacity-70">رفوف + مخزن بمعدل استهلاك الشهر الماضي</div>
            </div>
          </div>
          {gauges.entities.length > 0 && (
            <div className="tabular-nums-latin">
              {gauges.entities.map((e) => (
                <span key={e.id} className="inline-block ml-2">
                  {entityAr[e.id] ?? e.id}: مسجل {e.recorded} · متاح {e.available}
                </span>
              ))}
            </div>
          )}
          <div className="tabular-nums-latin opacity-90">
            {gauges.silverRatioPct !== null && (
              <span className="inline-block ml-2">
                نسبة التداول الفضي: {gauges.silverRatioPct}٪
                {gauges.silverRatioTrend === 'up' && ' (صاعدة)'}
                {gauges.silverRatioTrend === 'down' && ' (هابطة)'}
                {gauges.silverRatioTrend === 'flat' && ' (ثابتة)'}
              </span>
            )}
            {gauges.valueDwellMonths !== null && (
              <span className="inline-block ml-2">
                بقاء القيمة عند المواطن: {gauges.valueDwellMonths} شهر
              </span>
            )}
            {gauges.livingAllowanceSharePct !== null && (
              <span className="inline-block ml-2">
                معونة المعيشة: {gauges.livingAllowanceSharePct}٪ من إيراد الشهر الماضي
              </span>
            )}
          </div>
          {detectors.map((d) => (
            <div
              key={d.id}
              className="p-1.5 rounded bg-[#FBE2DF] border border-[#E5ABA3] text-[#A83629] space-y-0.5"
            >
              <div>{translateQuotedThemeIds(d.detailAr)}</div>
              <div className="opacity-80">
                {d.id === 'inflation' &&
                  'وجهتك: راجع مخزون الأساسيات وخطط الإنتاج — الأسعار تُروى من العرض والطلب لا بقرار.'}
                {d.id === 'deflation' &&
                  'وجهتك: راجع الطلب والمنح والأجور — السوق يبرد حين يجفّ دخل الناس.'}
                {d.id === 'class_inflation' &&
                  'وجهتك: الغذاء يغلو والأصول ترخص — راجع سلاسل الغذاء أولًا.'}
                {d.id === 'unreachable_access' &&
                  'وجهتك: ديوان القصر — صمامات القصر والبنك هي عنق الزجاجة، والأجور المتأخرة في سجل الأجور.'}
                {d.id === 'profession_unemployment' &&
                  'وجهتك: مكتب العمل في دواوين القصر — وافق على طلبات الأعمال المعلقة أو ابنِ الثيم الشاغر.'}
                {d.id === 'treasury_stress' &&
                  'وجهتك: مالية القصر — راجع فاتورة الأجور والمنح والصيانة؛ التغطية تُبنى بدخل حقيقي أو مصروف أخف، لا برقم يُفرَض.'}
              </div>
            </div>
          ))}
          {/* «السوق يعضّ» 4-ب: businesses whose cash covers less than
              3 days, named BEFORE they fail — the tycoon's decision
              moment (rescue by qard hasan? buy? let the market work?). */}
          {(() => {
            const atRisk = state.cubes.filter(
              (c) =>
                typeof c.privateOwnerId === 'number' &&
                c.themeId &&
                c.privateSolvency &&
                (c.privateSolvency.cashCoverDays < 3 ||
                  c.privateSolvency.state === 'illiquid')
            );
            if (atRisk.length === 0) return null;
            return (
              <div className="p-1.5 rounded bg-[#FBE2DF] border border-[#E5ABA3] text-[#A83629] space-y-0.5">
                <div className="font-extrabold">
                  أعمال تغطيتها النقدية أقل من ٣ أيام:
                </div>
                {atRisk.map((c) => {
                  const owner = state.citizens.find(
                    (p) => p.id === c.privateOwnerId
                  );
                  return (
                    <div key={c.id} className="tabular-nums-latin">
                      {owner?.name ?? 'مواطن'} — تغطية{' '}
                      {c.privateSolvency?.cashCoverDays} يوم
                      {c.privateSolvency?.state === 'illiquid' &&
                        ' · في ضيق سيولة'}
                    </div>
                  );
                })}
              </div>
            );
          })()}
          {mizanHelpOpen && mizanCard && (
            <div className="p-2 rounded-lg bg-white/70 border border-[#D8BE86] text-[#3A2E1A] space-y-1">
              <div className="font-extrabold text-[#8A5F12]">{mizanCard.titleAr}</div>
              <div>{mizanCard.benefitAr}</div>
              <div className="text-[#4F3F2B]">{mizanCard.helpAr}</div>
            </div>
          )}
        </div>
      )}

      <div className={compact ? 'space-y-2.5' : 'grid grid-cols-1 sm:grid-cols-2 gap-3'}>
        {TRADED_RESOURCES.map((resource) => {
          const buyPrice = getEffectiveBuyPrice(
            state.prices[resource],
            state.cubes
          );
          const prevPrice = state.previousPrices[resource] ?? state.prices[resource];
          const sellPrice = getSellPrice(state.prices[resource], state.cubes);
          const stock = state.warehouse[resource];
          const diff = state.prices[resource] - prevPrice;
          const pct = prevPrice > 0 ? Math.round((diff / prevPrice) * 100) : 0;

          const usedToday = isWorldBourse
            ? Math.max(0, Math.floor(worldBourseUsedToday?.[resource] ?? 0))
            : 0;
          // Mega-audit Tier 6 (F5): the local bourse now shows its
          // memory — today's real trade volumes (the day's counters)
          // and the 7-day price change from the recorded closes.
          // Honest absence: no 7-day figure until two closes exist.
          const priceHist = state.priceHistory?.[resource] ?? [];
          const sevenDayPct =
            !isWorldBourse && priceHist.length >= 2 && priceHist[0] > 0
              ? Math.round(
                  ((priceHist[priceHist.length - 1] - priceHist[0]) /
                    priceHist[0]) *
                    100
                )
              : null;
          const remainingCap = isWorldBourse
            ? Math.max(0, ONLINE_BOURSE_DAILY_KINGDOM_CAP - usedToday)
            : Infinity;

          const rawMaxBuy = buyPrice > 0 ? Math.floor(state.gold / buyPrice) : 0;
          const maxBuy = Math.min(rawMaxBuy, remainingCap);
          const maxSell = Math.min(stock, remainingCap);
          const canSellAny = maxSell > 0 && sellPrice > 0;
          const palaceMaxSell =
            sellPrice > 0
              ? Math.floor(Math.max(0, state.palaceOfPeople.gold) / sellPrice)
              : 0;
          const palaceLimitsSell = canSellAny && palaceMaxSell < maxSell;

          return (
            <div
              key={resource}
              className="p-2.5 rounded-xl bg-[#FDF8EC] border border-[#E3D3AC] space-y-2"
            >
              {/* Header row */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-[#14524A]/10 text-[#14524A] flex items-center justify-center">
                    <ResourceIcon resource={resource} className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-extrabold text-[#2B2118]">
                      {STRINGS.resources[resource]}
                    </div>
                    <div className="text-[11px] text-[#6F5C43]">
                      {STRINGS.bourse.inStock}:{' '}
                      <span className="font-extrabold text-[#2B2118] tabular-nums-latin">
                        {stock}
                      </span>
                    </div>
                    {!isWorldBourse && (
                      <div className="text-[11px] text-[#6F5C43]">
                        <span className="tabular-nums-latin">
                          {STRINGS.bourse.volumeLine(
                            state.dailyBought[resource] ?? 0,
                            state.dailySold[resource] ?? 0
                          )}
                        </span>
                        {sevenDayPct !== null && (
                          <>
                            {' · '}
                            {STRINGS.bourse.sevenDayLabel}:{' '}
                            <span
                              className={`font-extrabold tabular-nums-latin ${
                                sevenDayPct > 0
                                  ? 'text-[#3E9B4F]'
                                  : sevenDayPct < 0
                                    ? 'text-[#C44536]'
                                    : 'text-[#8A7759]'
                              }`}
                            >
                              {sevenDayPct > 0 ? '+' : ''}
                              {sevenDayPct}%
                            </span>
                          </>
                        )}
                      </div>
                    )}
                    {/* «السوق يعضّ» 12-أ: the band state — measured Days
                        of Cover and the ceiling scarcity now allows.
                        Shown only while scarcity is actually biting
                        (cover < 2 days); a fed market shows nothing. */}
                    {!isWorldBourse &&
                      (() => {
                        const cover = state.bourseCoverDays?.[resource];
                        if (
                          typeof cover !== 'number' ||
                          !Number.isFinite(cover) ||
                          cover >= 2
                        ) {
                          return null;
                        }
                        const ceiling = scarcityCeilingMultiplier(
                          cover,
                          state.level === 2
                            ? PRICE_BANDS.level2.hi
                            : PRICE_BANDS.level1.hi
                        );
                        return (
                          <div className="text-[11px] font-extrabold text-[#A83629]">
                            <span className="tabular-nums-latin">
                              {STRINGS.marketStory.coverLabel(
                                Math.round(cover * 10) / 10
                              )}
                              {' · '}
                              {STRINGS.marketStory.ceilingLabel(
                                Math.round(ceiling * 100) / 100
                              )}
                            </span>
                          </div>
                        );
                      })()}
                  </div>
                </div>

                {/* Price & Daily change */}
                <div className="text-left">
                  <div className="flex items-center justify-end gap-1 text-[11px] font-bold">
                    {diff > 0 ? (
                      <span className="text-[#3E9B4F] flex items-center gap-0.5 tabular-nums-latin">
                        <ArrowUpRight className="w-3 h-3" />+{pct}%
                      </span>
                    ) : diff < 0 ? (
                      <span className="text-[#C44536] flex items-center gap-0.5 tabular-nums-latin">
                        <ArrowDownRight className="w-3 h-3" />
                        {pct}%
                      </span>
                    ) : (
                      <span className="text-[#8A7759] flex items-center gap-0.5">
                        <Minus className="w-3 h-3" />
                        0%
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#6F5C43]">
                    {STRINGS.bourse.buyPrice}{' '}
                    <span className="font-extrabold text-[#8A5F12] tabular-nums-latin">
                      {buyPrice}
                    </span>{' '}
                    · {STRINGS.bourse.sellPrice}{' '}
                    <span className="font-extrabold text-[#14524A] tabular-nums-latin">
                      {sellPrice}
                    </span>
                  </div>
                </div>
              </div>

              {/* Buy row */}
              <div className="flex items-center gap-1">
                <span className="text-[11px] font-extrabold text-[#14524A] w-9 shrink-0">
                  {STRINGS.bourse.buyAction}
                </span>
                {TRADE_BATCH_QUANTITIES.map((qty) => (
                  <button
                    key={`buy-${qty}`}
                    type="button"
                    disabled={maxBuy < qty}
                    onClick={() => onTrade(resource, 'buy', qty)}
                    className="flex-1 py-1 rounded-lg bg-[#14524A] hover:bg-[#1B685E] disabled:opacity-40 text-white text-[11px] font-bold tabular-nums-latin transition-colors"
                  >
                    +{qty}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={maxBuy <= 0}
                  onClick={() => onTrade(resource, 'buy', 'max')}
                  className="flex-1 py-1 rounded-lg bg-[#14524A] hover:bg-[#1B685E] disabled:opacity-40 text-white text-[11px] font-bold transition-colors"
                >
                  {STRINGS.bourse.maxLabel}
                </button>
              </div>

              {/* Sell row */}
              <div className="flex items-center gap-1">
                <span className="text-[11px] font-extrabold text-[#8A5F12] w-9 shrink-0">
                  {STRINGS.bourse.sellAction}
                </span>
                {TRADE_BATCH_QUANTITIES.map((qty) => (
                  <button
                    key={`sell-${qty}`}
                    type="button"
                    disabled={!canSellAny || maxSell < qty}
                    onClick={() => onTrade(resource, 'sell', qty)}
                    className="flex-1 py-1 rounded-lg bg-[#EFE0BC] hover:bg-[#E5CF9D] disabled:opacity-40 text-[#2B2118] text-[11px] font-bold tabular-nums-latin transition-colors"
                  >
                    -{qty}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={!canSellAny}
                  onClick={() => onTrade(resource, 'sell', 'max')}
                  className="flex-1 py-1 rounded-lg bg-[#EFE0BC] hover:bg-[#E5CF9D] disabled:opacity-40 text-[#2B2118] text-[11px] font-bold transition-colors"
                >
                  {STRINGS.bourse.maxLabel}
                </button>
              </div>
              {palaceLimitsSell && (
                <p className="text-[10px] font-bold text-[#8A5F12] tabular-nums-latin">
                  {palaceMaxSell === 0
                    ? 'صندوق قصر الشعب لا يكفي لشراء وحدة حالياً'
                    : `صندوق قصر الشعب يكفي لشراء ${palaceMaxSell} وحدة حالياً`}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {/* «السوق يعضّ» 4-ج: the market-story / forensic log — every
          significant move, scarcity entry and bankruptcy with its
          real cause chain, newest first. Local bourse only: the log
          records THIS kingdom's ledger. */}
      {!isWorldBourse && (
        <div className="p-3 rounded-xl bg-[#F7F1DE] border border-[#D8BE86] space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#2B2118]">
            <Newspaper className="w-4 h-4 text-[#14524A]" />
            <span>{STRINGS.marketStory.title}</span>
          </div>
          {(state.marketStory ?? []).length === 0 ? (
            <div className="text-[11px] font-bold text-[#6F5C43]">
              {STRINGS.marketStory.empty}
            </div>
          ) : (
            <ul className="space-y-1.5">
              {[...(state.marketStory ?? [])]
                .slice(-8)
                .reverse()
                .map((entry, idx) => (
                  <li
                    key={`ms-${entry.day}-${entry.kind}-${entry.resource ?? entry.cubeId ?? 'x'}-${idx}`}
                    className="p-1.5 rounded bg-white/70 border border-[#E7D9AE] space-y-0.5"
                  >
                    <div className="text-[11px] font-extrabold text-[#2B2118]">
                      {entry.textAr}
                      <span className="text-[#8A7759] font-bold tabular-nums-latin">
                        {' '}
                        · يوم {entry.day}
                      </span>
                    </div>
                    {entry.causes.map((cause, ci) => (
                      <div
                        key={ci}
                        className="text-[10px] font-bold text-[#6F5C43] tabular-nums-latin"
                      >
                        {cause}
                      </div>
                    ))}
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}
      {isWorldBourse && worldNewsletter && worldNewsletter.lines.length > 0 && (
        <div className="p-3 rounded-xl bg-[#F4E7C8] border border-[#C9962E] space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-[#2B2118]">
            <span className="flex items-center gap-1.5">
              <Newspaper className="w-4 h-4 text-[#14524A]" />
              <span>نشرة العالم</span>
            </span>
            <span className="text-[10px] font-bold text-[#6F5C43] tabular-nums-latin">
              {new Date(worldNewsletter.day * 86_400_000).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })}
            </span>
          </div>
          <ul className="space-y-1 text-[11px] font-bold text-[#3B2F20] leading-relaxed">
            {worldNewsletter.lines.map((line, idx) => (
              <li key={`wn-${idx}`}>• {line}</li>
            ))}
          </ul>
        </div>
      )}

      {isWorldBourse && worldFromLocalLines && worldFromLocalLines.length > 0 && (
        <div className="p-2.5 rounded-xl bg-[#E6F2EF] border border-[#8CC3B8] space-y-1">
          <div className="text-[11px] font-extrabold text-[#14524A]">
            من العالم
          </div>
          <ul className="space-y-0.5 text-[11px] font-bold text-[#1E4B44] leading-relaxed">
            {worldFromLocalLines.map((line, idx) => (
              <li key={`fw-${idx}`}>• {line}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
