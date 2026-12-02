// ── Chain Step 3 (B29): the AssetShare ledger & share trading ──────
//
// Indivisible estate assets (a private business plot, the family
// home) are no longer handed whole to one adult or liquidated by
// the palace: they vest in ALL faraid heirs as exact fractional
// shares (AssetShareRecord, fractions always summing to exactly 1).
// The manager (وكيل) operates a business asset — he is the cube's
// privateOwnerId so labor, ads and taxes keep working — but he owns
// only his own entry. Shares are tradable: a sale is an instant spot
// contract at a declared silver price, bound by شفعة — co-heirs may
// buy at the same price until the end of the offer's creation month
// before any outsider may, and while a home carries the protected
// residence right (Halal Committee ruling, file 3, 2026-11-30) its
// shares trade between co-heirs ONLY, every buyer taking his share
// with the right standing. Accumulating 100% restores sole
// ownership and the record collapses (unless a residence right
// still stands on the home — the record then stays as the ledger
// the right binds).
//
// Money moves citizen -> citizen through the purse (wealth gold +
// wageSilver fraction) at exact silver value: nothing is minted,
// nothing is skimmed, no fee exists.

import type {
  AssetShareRecord,
  Citizen,
  Cube,
  LedgerEntry,
  ResidenceRight,
  ShareOffer,
} from './types';
import { frac, fAdd, fSub, fCmp, FRAC_ZERO, FRAC_ONE, type Frac } from './faraid';
import { purseValueSilver } from './silver';
import { ageYears } from './citizens';

export const INHERITANCE_ADULT_AGE = 18;

export const MAX_ASSET_SHARE_RECORDS = 500;
export const MAX_SHARE_OFFERS = 200;

export function shareOf(record: AssetShareRecord, citizenId: number): Frac {
  const e = record.shares.find((s) => s.citizenId === citizenId);
  return e ? frac(e.num, e.den) : FRAC_ZERO;
}

/** The Bayt al-Mal (palace) fraction of an asset — 0 for records
 *  written before the field existed. */
export function palaceShareOf(record: AssetShareRecord): Frac {
  return frac(record.palaceNum ?? 0, record.palaceDen ?? 1);
}

export function sharesSumToOne(record: AssetShareRecord): boolean {
  const total = record.shares.reduce(
    (acc, s) => fAdd(acc, frac(s.num, s.den)),
    palaceShareOf(record)
  );
  return total.n === 1 && total.d === 1;
}

/** Add (or subtract, with a negative fraction) a citizen's entry,
 *  keeping entries merged, reduced and zero-free. Mutates the
 *  record's shares array. */
export function adjustShare(record: AssetShareRecord, citizenId: number, delta: Frac): void {
  const idx = record.shares.findIndex((s) => s.citizenId === citizenId);
  const current = idx >= 0 ? frac(record.shares[idx].num, record.shares[idx].den) : FRAC_ZERO;
  const next = fAdd(current, delta);
  if (next.n <= 0) {
    if (idx >= 0) record.shares.splice(idx, 1);
    return;
  }
  const entry = { citizenId, num: next.n, den: next.d };
  if (idx >= 0) record.shares[idx] = entry;
  else record.shares.push(entry);
}

/**
 * A shareholder died: his fraction redistributes by HIS OWN estate —
 * his faraid heirs take their fractions of it, and his estate's
 * Bayt al-Mal fraction joins the record's palace fraction (exact
 * rational arithmetic — the record still sums to exactly 1
 * afterwards). Returns the updated record, or null when the palace
 * reaches 1/1 (no citizen entries remain: full reversion — the
 * caller releases the asset and deletes the record).
 */
export function redistributeShareOnDeath(
  record: AssetShareRecord,
  deceasedId: number,
  heirs: { id: number; num: number; den: number }[],
  baytFrac: Frac = FRAC_ZERO
): AssetShareRecord | null {
  const held = shareOf(record, deceasedId);
  if (held.n === 0) return record;
  const next: AssetShareRecord = {
    ...record,
    shares: record.shares
      .filter((s) => s.citizenId !== deceasedId)
      .map((s) => ({ ...s })),
  };
  for (const h of heirs) {
    const part = frac(held.n * h.num, held.d * h.den);
    adjustShare(next, h.id, part);
  }
  if (baytFrac.n > 0) {
    const palacePart = frac(held.n * baytFrac.n, held.d * baytFrac.d);
    const palace = fAdd(palaceShareOf(next), palacePart);
    next.palaceNum = palace.n;
    next.palaceDen = palace.d;
  }
  if (record.managerId === deceasedId) next.managerId = null;
  if (next.shares.length === 0) return null; // palace holds 1/1
  return next;
}

/**
 * Choose the managing agent (وكيل) of a shared business asset: the
 * highest-scored ADULT shareholder (the scorer is the inheritance
 * heir-choice score, injected to keep this module cycle-free).
 * Returns null when no shareholder is an adult — the palace then
 * administers the asset and the business pauses.
 */
export function pickShareManager(
  record: AssetShareRecord,
  citizensById: Map<number, Citizen>,
  score: (c: Citizen) => number,
  totalMonths: number
): number | null {
  let best: Citizen | null = null;
  let bestScore = -Infinity;
  for (const s of record.shares) {
    const c = citizensById.get(s.citizenId);
    if (!c || ageYears(c, totalMonths) < INHERITANCE_ADULT_AGE) continue;
    const sc = score(c);
    if (sc > bestScore || (sc === bestScore && best !== null && c.id < best.id)) {
      best = c;
      bestScore = sc;
    }
  }
  return best ? best.id : null;
}

// ── The protected residence right (Halal Committee, file 3) ────────

export function cubeHasResidenceRight(cube: Cube): boolean {
  const r = cube.residenceRight;
  return !!r && (r.widowId !== null || r.minorIds.length > 0);
}

/**
 * Monthly lapse maintenance: a widow's protection ends on her death,
 * remarriage or voluntary departure from the home; a minor's ends
 * at 18, death or departure. Returns NEW cubes (inputs untouched)
 * plus the ids of cubes whose right fully lapsed this pass.
 */
export function refreshResidenceRights(
  cubes: Cube[],
  citizens: Citizen[],
  totalMonths: number
): { cubes: Cube[]; lapsedCubeIds: number[] } {
  const byId = new Map(citizens.map((c) => [c.id, c]));
  const lapsedCubeIds: number[] = [];
  const next = cubes.map((cube) => {
    const r = cube.residenceRight;
    if (!r) return cube;
    let widowId = r.widowId;
    if (widowId !== null) {
      const w = byId.get(widowId);
      if (
        !w ||
        w.homeCubeId !== cube.id ||
        (w.spouseId !== null && w.spouseId !== r.deceasedId)
      ) {
        widowId = null;
      }
    }
    const minorIds = r.minorIds.filter((id) => {
      const m = byId.get(id);
      return !!m && ageYears(m, totalMonths) < INHERITANCE_ADULT_AGE && m.homeCubeId === cube.id;
    });
    if (widowId === null && minorIds.length === 0) {
      lapsedCubeIds.push(cube.id);
      return { ...cube, residenceRight: null };
    }
    if (widowId !== r.widowId || minorIds.length !== r.minorIds.length) {
      return { ...cube, residenceRight: { ...r, widowId, minorIds } };
    }
    return cube;
  });
  return { cubes: next, lapsedCubeIds };
}

export function sanitizeResidenceRight(
  raw: unknown,
  citizensById: Map<number, Citizen>,
  totalMonths: number
): ResidenceRight | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<ResidenceRight>;
  const deceasedId =
    typeof r.deceasedId === 'number' && Number.isFinite(r.deceasedId)
      ? Math.trunc(r.deceasedId)
      : 0;
  let widowId: number | null = null;
  if (typeof r.widowId === 'number' && citizensById.has(r.widowId)) {
    widowId = Math.trunc(r.widowId);
  }
  const minorIds: number[] = [];
  if (Array.isArray(r.minorIds)) {
    for (const v of r.minorIds) {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      const c = citizensById.get(Math.trunc(v));
      if (c && ageYears(c, totalMonths) < INHERITANCE_ADULT_AGE && !minorIds.includes(c.id)) {
        minorIds.push(c.id);
      }
    }
  }
  if (widowId === null && minorIds.length === 0) return null;
  return {
    deceasedId,
    widowId,
    minorIds,
    sinceMonth:
      typeof r.sinceMonth === 'number' && Number.isFinite(r.sinceMonth)
        ? Math.max(0, Math.trunc(r.sinceMonth))
        : 0,
  };
}

// ── Hydrate sanitizers ──────────────────────────────────────────────

export function sanitizeAssetSharesOnHydrate(
  raw: unknown,
  validCubeIds: Set<number>,
  citizensById: Map<number, Citizen>,
  totalMonths: number
): AssetShareRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: AssetShareRecord[] = [];
  const seenCubes = new Set<number>();
  for (const item of raw) {
    if (out.length >= MAX_ASSET_SHARE_RECORDS) break;
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<AssetShareRecord>;
    const cubeId =
      typeof rec.cubeId === 'number' && Number.isFinite(rec.cubeId)
        ? Math.trunc(rec.cubeId)
        : -1;
    if (cubeId < 0 || !validCubeIds.has(cubeId) || seenCubes.has(cubeId)) continue;
    if (!Array.isArray(rec.shares)) continue;
    // Merge duplicate entries per citizen in exact arithmetic.
    const merged = new Map<number, Frac>();
    let valid = true;
    for (const s of rec.shares) {
      if (!s || typeof s !== 'object') { valid = false; break; }
      const e = s as { citizenId?: unknown; num?: unknown; den?: unknown };
      if (
        typeof e.citizenId !== 'number' || !Number.isFinite(e.citizenId) ||
        typeof e.num !== 'number' || !Number.isFinite(e.num) ||
        typeof e.den !== 'number' || !Number.isFinite(e.den)
      ) { valid = false; break; }
      const cid = Math.trunc(e.citizenId);
      if (!citizensById.has(cid)) { valid = false; break; }
      const f = frac(Math.trunc(e.num), Math.trunc(e.den));
      if (f.n <= 0 || fCmp(f, FRAC_ONE) > 0) { valid = false; break; }
      merged.set(cid, fAdd(merged.get(cid) ?? FRAC_ZERO, f));
    }
    const palaceFrac = frac(
      typeof rec.palaceNum === 'number' && Number.isFinite(rec.palaceNum)
        ? Math.trunc(rec.palaceNum)
        : 0,
      typeof rec.palaceDen === 'number' && Number.isFinite(rec.palaceDen)
        ? Math.trunc(rec.palaceDen)
        : 1
    );
    if (!valid || (merged.size === 0 && palaceFrac.n === 0)) continue;
    if (palaceFrac.n < 0 || fCmp(palaceFrac, FRAC_ONE) > 0) continue;
    const total = [...merged.values()].reduce(
      (a, f) => fAdd(a, f),
      palaceFrac
    );
    // A record whose fractions (citizens + Bayt al-Mal) do not sum to
    // exactly 1 is corrupt — it is dropped whole rather than silently
    // rescaled (rescaling would fabricate ownership). The asset
    // falls back to its cube state; ownership of a business plot
    // stays with its recorded operator until a future settlement
    // rebuilds the ledger.
    if (total.n !== 1 || total.d !== 1) continue;
    const managerCitizen =
      typeof rec.managerId === 'number' && Number.isFinite(rec.managerId)
        ? citizensById.get(Math.trunc(rec.managerId))
        : undefined;
    const managerId =
      managerCitizen && merged.has(managerCitizen.id) &&
      ageYears(managerCitizen, totalMonths) >= INHERITANCE_ADULT_AGE
        ? managerCitizen.id
        : null;
    seenCubes.add(cubeId);
    out.push({
      cubeId,
      originCitizenId:
        typeof rec.originCitizenId === 'number' && Number.isFinite(rec.originCitizenId)
          ? Math.trunc(rec.originCitizenId)
          : 0,
      managerId,
      shares: [...merged.entries()].map(([citizenId, f]) => ({
        citizenId,
        num: f.n,
        den: f.d,
      })),
      palaceNum: palaceFrac.n,
      palaceDen: palaceFrac.d,
      createdMonth:
        typeof rec.createdMonth === 'number' && Number.isFinite(rec.createdMonth)
          ? Math.max(0, Math.trunc(rec.createdMonth))
          : 0,
    });
  }
  return out;
}

export function sanitizeShareOffersOnHydrate(
  raw: unknown,
  validCubeIds: Set<number>,
  citizensById: Map<number, Citizen>
): ShareOffer[] {
  if (!Array.isArray(raw)) return [];
  const out: ShareOffer[] = [];
  const seenIds = new Set<number>();
  for (const item of raw) {
    if (out.length >= MAX_SHARE_OFFERS) break;
    if (!item || typeof item !== 'object') continue;
    const o = item as Partial<ShareOffer>;
    const id = typeof o.id === 'number' && Number.isFinite(o.id) ? Math.trunc(o.id) : -1;
    const cubeId =
      typeof o.cubeId === 'number' && Number.isFinite(o.cubeId) ? Math.trunc(o.cubeId) : -1;
    const sellerId =
      typeof o.sellerId === 'number' && Number.isFinite(o.sellerId) ? Math.trunc(o.sellerId) : -1;
    const priceSilver =
      typeof o.priceSilver === 'number' && Number.isFinite(o.priceSilver)
        ? Math.trunc(o.priceSilver)
        : 0;
    if (id < 0 || seenIds.has(id)) continue;
    if (cubeId < 0 || !validCubeIds.has(cubeId)) continue;
    if (!citizensById.has(sellerId)) continue;
    if (priceSilver <= 0) continue;
    const f = frac(
      typeof o.num === 'number' && Number.isFinite(o.num) ? Math.trunc(o.num) : 0,
      typeof o.den === 'number' && Number.isFinite(o.den) ? Math.trunc(o.den) : 1
    );
    if (f.n <= 0 || fCmp(f, FRAC_ONE) > 0) continue;
    seenIds.add(id);
    out.push({
      id,
      cubeId,
      sellerId,
      num: f.n,
      den: f.d,
      priceSilver,
      createdMonth:
        typeof o.createdMonth === 'number' && Number.isFinite(o.createdMonth)
          ? Math.max(0, Math.trunc(o.createdMonth))
          : 0,
    });
  }
  return out;
}

// ── Trading (شُفعة + instant spot contract) ────────────────────────

export interface ShareTradingSlice {
  citizens: Citizen[];
  cubes: Cube[];
  assetShares: AssetShareRecord[];
  shareOffers: ShareOffer[];
}

export type ShareTradeResult =
  | { ok: true; ledgerItem: Omit<LedgerEntry, 'id' | 'day'> | null; collapsedToCitizenId?: number }
  | { ok: false; reasonAr: string };

function purseOf(c: Citizen): { gold: number; silver: number } {
  return { gold: Math.max(0, Math.trunc(c.wealth)), silver: Math.max(0, Math.trunc(c.wageSilver ?? 0)) % 100 };
}

function setPurse(c: Citizen, valueSilver: number): void {
  const v = Math.max(0, Math.trunc(valueSilver));
  c.wealth = Math.floor(v / 100);
  c.wageSilver = v % 100;
}

export function createShareOffer(
  state: ShareTradingSlice,
  input: {
    sellerId: number;
    cubeId: number;
    num: number;
    den: number;
    priceSilver: number;
    month: number;
    nextOfferId: number;
  }
): ShareTradeResult & { offer?: ShareOffer } {
  const seller = state.citizens.find((c) => c.id === input.sellerId);
  if (!seller) return { ok: false, reasonAr: 'البائع غير موجود' };
  if (ageYears(seller, input.month) < INHERITANCE_ADULT_AGE) {
    return { ok: false, reasonAr: 'القاصر لا يبيع أنصبة — ماله في أمانة القصر' };
  }
  const record = state.assetShares.find((r) => r.cubeId === input.cubeId);
  if (!record) return { ok: false, reasonAr: 'لا يوجد سجل أنصبة لهذا الأصل' };
  const offered = frac(input.num, input.den);
  if (offered.n <= 0 || fCmp(offered, FRAC_ONE) > 0) {
    return { ok: false, reasonAr: 'نصيب معروض غير صالح' };
  }
  const priceSilver = Math.trunc(input.priceSilver);
  if (!Number.isFinite(priceSilver) || priceSilver <= 0) {
    return { ok: false, reasonAr: 'الثمن يجب أن يكون فضة موجبة معلنة' };
  }
  // The seller may not commit more than he holds across open offers.
  const held = shareOf(record, seller.id);
  const committed = state.shareOffers
    .filter((o) => o.cubeId === input.cubeId && o.sellerId === seller.id)
    .reduce((acc, o) => fAdd(acc, frac(o.num, o.den)), FRAC_ZERO);
  if (fCmp(fAdd(committed, offered), held) > 0) {
    return { ok: false, reasonAr: 'المعروض يتجاوز ما يملكه البائع فعلًا' };
  }
  const offer: ShareOffer = {
    id: input.nextOfferId,
    cubeId: input.cubeId,
    sellerId: seller.id,
    num: offered.n,
    den: offered.d,
    priceSilver,
    createdMonth: Math.max(0, Math.trunc(input.month)),
  };
  state.shareOffers.push(offer);
  return { ok: true, ledgerItem: null, offer };
}

export function cancelShareOffer(
  state: ShareTradingSlice,
  offerId: number,
  byCitizenId: number
): boolean {
  const idx = state.shareOffers.findIndex((o) => o.id === offerId);
  if (idx < 0) return false;
  if (state.shareOffers[idx].sellerId !== byCitizenId) return false;
  state.shareOffers.splice(idx, 1);
  return true;
}

export function acceptShareOffer(
  state: ShareTradingSlice,
  input: { offerId: number; buyerId: number; month: number },
  scoreManager?: (c: Citizen) => number
): ShareTradeResult {
  const offerIdx = state.shareOffers.findIndex((o) => o.id === input.offerId);
  if (offerIdx < 0) return { ok: false, reasonAr: 'العرض غير موجود' };
  const offer = state.shareOffers[offerIdx];
  const record = state.assetShares.find((r) => r.cubeId === offer.cubeId);
  if (!record) return { ok: false, reasonAr: 'سجل الأنصبة لم يعد موجودًا' };
  const buyer = state.citizens.find((c) => c.id === input.buyerId);
  const seller = state.citizens.find((c) => c.id === offer.sellerId);
  if (!buyer || !seller) return { ok: false, reasonAr: 'أحد الطرفين لم يعد حيًا' };
  if (buyer.id === seller.id) return { ok: false, reasonAr: 'لا يبيع المرء لنفسه' };
  if (ageYears(buyer, input.month) < INHERITANCE_ADULT_AGE) {
    return { ok: false, reasonAr: 'القاصر لا يشتري أنصبة' };
  }
  const offered = frac(offer.num, offer.den);
  if (fCmp(offered, shareOf(record, seller.id)) > 0) {
    // The seller no longer holds what he offered — the offer dies.
    state.shareOffers.splice(offerIdx, 1);
    return { ok: false, reasonAr: 'البائع لم يعد يملك النصيب المعروض' };
  }
  const buyerIsCoHeir = shareOf(record, buyer.id).n > 0;
  const cube = state.cubes.find((c) => c.id === offer.cubeId);
  const protectedHome = !!cube && cubeHasResidenceRight(cube);
  if (protectedHome && !buyerIsCoHeir) {
    return {
      ok: false,
      reasonAr: 'بيت محمي بحق سكنى: أنصبته لا تُباع إلا بين الورثة الشركاء ما دام الحق قائمًا',
    };
  }
  // Shuf'a window: until the end of the creation month, co-heirs only.
  if (Math.trunc(input.month) <= offer.createdMonth && !buyerIsCoHeir) {
    return {
      ok: false,
      reasonAr: 'حق الشفعة: العرض محجوز للورثة الشركاء حتى نهاية شهر إنشائه',
    };
  }
  const buyerValue = purseValueSilver(purseOf(buyer));
  if (buyerValue < offer.priceSilver) {
    return { ok: false, reasonAr: 'مال المشتري لا يغطي الثمن المعلن' };
  }
  // Was this asset operated as a business before the trade? (The
  // manager-succession step below may vacate the operator seat; the
  // sole-ownership collapse still needs to know the asset was run.)
  const wasOperated =
    record.managerId !== null ||
    (cube !== undefined && cube.privateOwnerId !== null && cube.privateOwnerId !== undefined);
  // Instant spot exchange: the price moves in full, the share moves
  // in full, in the same act — no credit, no deferral, no fee.
  setPurse(buyer, buyerValue - offer.priceSilver);
  setPurse(seller, purseValueSilver(purseOf(seller)) + offer.priceSilver);
  adjustShare(record, seller.id, frac(-offered.n, offered.d));
  adjustShare(record, buyer.id, offered);
  state.shareOffers.splice(offerIdx, 1);
  // A manager who sold out entirely is replaced by the remaining
  // adult shareholders' choice; with no scorer supplied, the seat
  // stays vacant until the next settlement names one.
  if (record.managerId === seller.id && shareOf(record, seller.id).n === 0) {
    record.managerId = scoreManager
      ? pickShareManager(
          record,
          new Map(state.citizens.map((c) => [c.id, c])),
          scoreManager,
          input.month
        )
      : null;
    if (cube && cube.privateOwnerId === seller.id) {
      cube.privateOwnerId = record.managerId;
    }
  }
  // Sole ownership restored: the record collapses — except on a
  // home still carrying a residence right (see module header).
  let collapsedToCitizenId: number | undefined;
  if (record.shares.length === 1 && record.shares[0].num === record.shares[0].den) {
    const sole = record.shares[0].citizenId;
    if (!protectedHome) {
      state.assetShares.splice(state.assetShares.indexOf(record), 1);
      if (cube && wasOperated) {
        cube.privateOwnerId = sole;
      }
      collapsedToCitizenId = sole;
    } else {
      record.managerId = null;
    }
  }
  return {
    ok: true,
    collapsedToCitizenId,
    ledgerItem: {
      kind: 'trade',
      amount: Math.floor(offer.priceSilver / 100),
      labelAr: `بيع نصيب ${offered.n}/${offered.d} من أصل #${offer.cubeId} مقابل ${offer.priceSilver} فضة (عقد فوري)`,
    },
  };
}
