/**
 * Chain Step 3, element 9 (UX/UI): the share-trading panel — the
 * dedicated surface for the B29 fractional-ownership ledger. Until
 * this panel the faraid engine + AssetShare ledger + shuf'a trading
 * existed with actions but NO UI: the king could not see a shared
 * asset, an open offer, or the shuf'a window anywhere.
 *
 * Natural home (B8): the palace offices — estates are
 * palace-administered, and the palace's own co-ownership fraction is
 * shown on every record (it is real co-ownership, never hidden).
 * Every number here is the ledger's own: fractions are the exact
 * rationals of the record, prices the offers' declared silver.
 * Trades settle through the reducer's spot contracts (تقابض فوري);
 * refusals come back as toasts with their reasons.
 */
import { useMemo, useState } from 'react';
import { CHAIN_INTRO_CARDS } from '../game/chains';
import { cubeHasResidenceRight, INHERITANCE_ADULT_AGE } from '../game/assetShares';
import { ageYears } from '../game/citizens';
import { STRINGS } from '../game/strings';
import type { GameState } from '../game/types';

interface SharesPanelProps {
  state: GameState;
  onCreateOffer: (
    sellerId: number,
    cubeId: number,
    num: number,
    den: number,
    priceSilver: number
  ) => void;
  onAcceptOffer: (offerId: number, buyerId: number) => void;
  onCancelOffer: (offerId: number, byCitizenId: number) => void;
}

function fracText(num: number, den: number): string {
  if (den === 1) return `${num}`;
  return `${num}/${den}`;
}

function silverText(silver: number): string {
  const gold = Math.floor(silver / 100);
  const rest = silver % 100;
  if (gold > 0 && rest > 0) return `${gold} ذهب و${rest} فضة`;
  if (gold > 0) return `${gold} ذهب`;
  return `${rest} فضة`;
}

export function SharesPanel({
  state,
  onCreateOffer,
  onAcceptOffer,
  onCancelOffer,
}: SharesPanelProps) {
  const [helpOpen, setHelpOpen] = useState(false);
  const [formCubeId, setFormCubeId] = useState<number | null>(null);
  const [formSellerId, setFormSellerId] = useState<number | null>(null);
  const [formFrac, setFormFrac] = useState<string>('1/2');
  const [formPrice, setFormPrice] = useState<string>('100');
  const [buyerByOffer, setBuyerByOffer] = useState<Record<number, number>>({});

  const card = CHAIN_INTRO_CARDS.find((c) => c.id === 'share_trading');
  const citizenById = useMemo(
    () => new Map(state.citizens.map((c) => [c.id, c])),
    [state.citizens]
  );
  const cubeById = useMemo(
    () => new Map(state.cubes.map((c) => [c.id, c])),
    [state.cubes]
  );
  const nameOf = (id: number | null | undefined): string =>
    id !== null && id !== undefined
      ? (citizenById.get(id)?.name ?? `مواطن ${id}`)
      : '—';
  const assetLabel = (cubeId: number): string => {
    const cube = cubeById.get(cubeId);
    if (!cube) return `أصل ${cubeId}`;
    const theme = cube.themeId ?? cube.secondThemeId;
    const themeName = theme ? (STRINGS.themes[theme]?.name ?? theme) : 'أرض';
    return `${themeName} (قطعة ${cubeId})`;
  };
  const purseSilver = (id: number): number => {
    const c = citizenById.get(id);
    if (!c) return 0;
    return Math.max(0, Math.floor(c.wealth)) * 100 + Math.min(99, Math.max(0, Math.floor(c.wageSilver ?? 0)));
  };
  const isAdult = (id: number): boolean => {
    const c = citizenById.get(id);
    return !!c && ageYears(c, state.totalMonths) >= INHERITANCE_ADULT_AGE;
  };

  const records = state.assetShares ?? [];
  const offers = state.shareOffers ?? [];
  const formRecord = records.find((r) => r.cubeId === formCubeId) ?? records[0];
  const formSellers = formRecord
    ? formRecord.shares.filter((s) => isAdult(s.citizenId))
    : [];
  const formSeller =
    formSellers.find((s) => s.citizenId === formSellerId) ?? formSellers[0];

  return (
    <div className="space-y-2.5 text-[11px] font-bold text-[#2B2118]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[#8A5F12] font-extrabold">سجل الأنصبة — ملكية التركات المشتركة</span>
        {card && (
          <button
            type="button"
            aria-label="ما هذا؟"
            onClick={() => setHelpOpen((v) => !v)}
            className="w-5 h-5 rounded-full border border-[#8A5F12] text-[#8A5F12] text-[11px] font-extrabold leading-none flex items-center justify-center hover:bg-[#8A5F12] hover:text-white transition-colors"
          >
            ؟
          </button>
        )}
      </div>
      {helpOpen && card && (
        <div className="p-2 rounded-lg bg-white/70 border border-[#D8BE86] space-y-1">
          <div className="font-extrabold text-[#8A5F12]">{card.titleAr}</div>
          <div>{card.benefitAr}</div>
          <div className="text-[#4F3F2B]">{card.helpAr}</div>
        </div>
      )}

      {records.length === 0 && (
        <p className="text-[#6F5C43]">
          لا أصول مشتركة بعد — حين يموت مالك أصل لا يُقسّم (بيت أو مشروع) يدخل
          الورثة شركاء بأنصبة الفرائض الدقيقة، ويظهر سجله هنا.
        </p>
      )}

      {records.map((record) => (
        <div
          key={record.cubeId}
          className="p-2 rounded-lg bg-[#FBF6E9] border border-[#E3D3AC] space-y-1"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold">{assetLabel(record.cubeId)}</span>
            {(() => {
              const cube = cubeById.get(record.cubeId);
              return cube !== undefined && cubeHasResidenceRight(cube);
            })() && (
              <span className="text-[#2D6E3B]">حق سكن محمي</span>
            )}
          </div>
          <div className="opacity-80">
            تركة {nameOf(record.originCitizenId)} · الوكيل:{' '}
            {record.managerId !== null ? nameOf(record.managerId) : 'القصر يدير (لا وكيل بالغ)'}
          </div>
          <div className="tabular-nums-latin">
            {record.shares.map((s) => (
              <span key={s.citizenId} className="inline-block ml-2">
                {nameOf(s.citizenId)}: {fracText(s.num, s.den)} (
                {Math.round((s.num / s.den) * 100)}٪)
              </span>
            ))}
            {record.palaceNum > 0 && (
              <span className="inline-block ml-2 text-[#8A5F12]">
                بيت المال (القصر): {fracText(record.palaceNum, record.palaceDen)} (
                {Math.round((record.palaceNum / record.palaceDen) * 100)}٪)
              </span>
            )}
          </div>
        </div>
      ))}

      {offers.length > 0 && (
        <div className="space-y-1.5">
          <div className="font-extrabold text-[#8A5F12]">عروض بيع قائمة</div>
          {offers.map((offer) => {
            const inShufa = state.totalMonths <= offer.createdMonth;
            const record = records.find((r) => r.cubeId === offer.cubeId);
            const eligibleBuyers = state.citizens.filter((c) => {
              if (c.id === offer.sellerId || !isAdult(c.id)) return false;
              if (purseSilver(c.id) < offer.priceSilver) return false;
              if (inShufa) {
                return record?.shares.some((s) => s.citizenId === c.id) ?? false;
              }
              return true;
            });
            const buyerId = buyerByOffer[offer.id] ?? eligibleBuyers[0]?.id;
            return (
              <div
                key={offer.id}
                className="p-2 rounded-lg bg-white/70 border border-[#E3D3AC] space-y-1"
              >
                <div>
                  {nameOf(offer.sellerId)} يعرض {fracText(offer.num, offer.den)} من{' '}
                  {assetLabel(offer.cubeId)} مقابل {silverText(offer.priceSilver)}
                </div>
                <div className={inShufa ? 'text-[#8A5F12]' : 'opacity-80'}>
                  {inShufa
                    ? 'نافذة الشفعة مفتوحة: العرض للشركاء الورثة فقط حتى نهاية هذا الشهر.'
                    : 'العرض مفتوح لأي بالغ قادر — بعقد فوري عند القبول.'}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <select
                    aria-label="المشتري"
                    className="border border-[#C9962E] rounded px-1.5 py-1 bg-white"
                    value={buyerId ?? ''}
                    onChange={(e) =>
                      setBuyerByOffer((prev) => ({
                        ...prev,
                        [offer.id]: Number(e.target.value),
                      }))
                    }
                  >
                    {eligibleBuyers.length === 0 && (
                      <option value="">لا مشترٍ مؤهل الآن</option>
                    )}
                    {eligibleBuyers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({silverText(purseSilver(c.id))})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!buyerId}
                    onClick={() => buyerId && onAcceptOffer(offer.id, buyerId)}
                    className="px-2 py-1 rounded bg-[#14524A] text-white disabled:opacity-40"
                  >
                    قبول العرض
                  </button>
                  <button
                    type="button"
                    onClick={() => onCancelOffer(offer.id, offer.sellerId)}
                    className="px-2 py-1 rounded border border-[#A83629] text-[#A83629]"
                  >
                    إلغاء العرض
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {formRecord && formSeller && (
        <div className="p-2 rounded-lg bg-[#F4E7C8] border border-[#D8BE86] space-y-1.5">
          <div className="font-extrabold text-[#8A5F12]">عرض بيع جديد</div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <select
              aria-label="الأصل"
              className="border border-[#C9962E] rounded px-1.5 py-1 bg-white"
              value={formRecord.cubeId}
              onChange={(e) => {
                setFormCubeId(Number(e.target.value));
                setFormSellerId(null);
              }}
            >
              {records.map((r) => (
                <option key={r.cubeId} value={r.cubeId}>
                  {assetLabel(r.cubeId)}
                </option>
              ))}
            </select>
            <select
              aria-label="البائع"
              className="border border-[#C9962E] rounded px-1.5 py-1 bg-white"
              value={formSeller.citizenId}
              onChange={(e) => setFormSellerId(Number(e.target.value))}
            >
              {formSellers.map((s) => (
                <option key={s.citizenId} value={s.citizenId}>
                  {nameOf(s.citizenId)} (نصيبه {fracText(s.num, s.den)})
                </option>
              ))}
            </select>
            <select
              aria-label="النصيب المعروض"
              className="border border-[#C9962E] rounded px-1.5 py-1 bg-white"
              value={formFrac}
              onChange={(e) => setFormFrac(e.target.value)}
            >
              <option value="full">كامل نصيب البائع ({fracText(formSeller.num, formSeller.den)})</option>
              <option value="1/2">1/2 من الأصل</option>
              <option value="1/3">1/3 من الأصل</option>
              <option value="1/4">1/4 من الأصل</option>
              <option value="1/8">1/8 من الأصل</option>
            </select>
            <input
              aria-label="السعر بالفضة"
              type="number"
              min={1}
              className="w-24 border border-[#C9962E] rounded px-1.5 py-1 bg-white tabular-nums-latin"
              value={formPrice}
              onChange={(e) => setFormPrice(e.target.value)}
            />
            <span>فضة</span>
            <button
              type="button"
              onClick={() => {
                const price = Math.max(1, Math.floor(Number(formPrice) || 0));
                if (formFrac === 'full') {
                  onCreateOffer(formSeller.citizenId, formRecord.cubeId, formSeller.num, formSeller.den, price);
                } else {
                  const [n, d] = formFrac.split('/').map(Number);
                  onCreateOffer(formSeller.citizenId, formRecord.cubeId, n, d, price);
                }
              }}
              className="px-2 py-1 rounded bg-[#8A5F12] text-white"
            >
              سجّل العرض
            </button>
          </div>
          <div className="opacity-80">
            التسجيل يفتح نافذة الشفعة للشركاء حتى نهاية الشهر — لا بيع لخارج
            الشركاء قبل انقضائها، ولا بيع أصلًا على أصل يحمل حق سكن محميًّا.
          </div>
        </div>
      )}
    </div>
  );
}
