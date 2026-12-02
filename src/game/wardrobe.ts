import type { Citizen, CitizenWardrobe, ThemeId, WardrobeOutfit, WardrobeShoes } from './types';

/**
 * V5 Prompt 8 — Citizen wardrobe (خزانة مواطن).
 *
 * Truth rules (the standing "bodies must not lie" rule, applied to dress):
 * - An outfit exists ONLY because a clothing-shop sale created it: the
 *   citizen paid the LIVE bourse price of clothes (pricing.ts
 *   derivedClothingPrice — B22 abolished the fixed CLOTHING_PRICE 15)
 *   of his own money through the audited gold ledger and the shop's
 *   real clothes stock fell by exactly one.
 * - What a citizen renders in is a PURE function of his wardrobe, wealth
 *   band and job (see getCitizenRenderWardrobe): same citizen state ->
 *   same render data, always. A rich merchant never renders in rags; a
 *   poor labourer never renders in finery he did not buy.
 * - Wear accrues only on the outfit actually worn, one month at a time,
 *   through the monthly spending pass. At WEAR_MAX the outfit is worn
 *   out and the citizen falls back to his default dress until he buys
 *   again — clothes are a recurring real need, not a one-time unlock.
 */

/** A citizen never spends his last coins on clothes: he keeps a reserve. */
export const CLOTHING_BUY_RESERVE = 10;
export const OUTFIT_WEAR_PER_MONTH = 25;
export const WEAR_MAX = 100;
export const MAX_OUTFITS_PER_CITIZEN = 4;
// Chain Step 3, chain-plan element 5 (leather → shoes): shoes wear at
// the SAME monthly rate as outfits (25/month — a pair lasts four
// months of daily wear), so the shoes slot is a recurring real need,
// not a one-time unlock.
/** Leather colours per band (hex, shared with the 3D layer). */
export const SHOES_WEAR_PER_MONTH = OUTFIT_WEAR_PER_MONTH;
export const SHOES_LEATHER_COLORS: readonly (readonly number[])[] = [
  // 0 plain: workaday tanned leather
  [0x8b5a2b, 0x7a4a22, 0x6b4423],
  // 1 dressed: richer oiled brown
  [0x5a3a22, 0x4a2e1a, 0x6b3a1a],
  // 2 fine: dark polished leather
  [0x3a2412, 0x2e1a0c, 0x4a2e1a],
];

/** Robe palettes by band (hex colours, shared with the 3D layer). */
export const WARDROBE_BAND_PALETTES: readonly (readonly number[])[] = [
  // 0 plain: honest earth tones
  [0x8a6244, 0x6e7855, 0x7a6a53, 0x5f6e5a],
  // 1 dressed: richer dyed cloth
  [0x9e4c5b, 0x4f747b, 0xb56d49, 0x775a78, 0x3f6d4e],
  // 2 fine: deep prestigious dyes
  [0x243b55, 0x5b2a6e, 0x7a1f2b, 0x1f4d3a],
];

/** Default dress for a manual labourer who owns no outfit: dull work cloth. */
export const WORK_DRESS_PALETTE: readonly number[] = [0x6b635a, 0x7b6a52, 0x5c5648];
/** Mega-audit Tier 1 (V3): trim colour of a citizen whose CURRENT class
 *  is unemployed — the visible grey of a man who has fallen. */
export const CLASS_TRIM_GREY = 0x8f8a80;

/** Desaturate a hex colour toward its own grey by factor f in [0,1]. */
export function mixTowardGrey(color: number, f: number): number {
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  const grey = Math.round((r + g + b) / 3);
  const mix = (c: number) => Math.round(c + (grey - c) * f);
  return ((mix(r) << 16) | (mix(g) << 8) | mix(b)) >>> 0;
}
/** Default dress accent (headscarf/trim) per tier. */
export const WARDROBE_ACCENTS = {
  work: 0xd9b866,
  plain: 0xd9b866,
  dressed: 0xe8dcc0,
  fine: 0xd8ab3d,
} as const;

const LABOUR_JOB_THEMES: ReadonlySet<ThemeId> = new Set<ThemeId>([
  'farm',
  'wheat_farm',
  'cotton_farm',
  'pasture',
  'forest',
  'quarry',
  'iron_mine',
  'copper_mine',
  'gold_mine',
  'gem_mine',
  'sea',
  'oil_well',
]);

export function createDefaultWardrobe(): CitizenWardrobe {
  return { outfits: [], current: -1 };
}

function sanitizeOutfit(raw: unknown): WardrobeOutfit | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Partial<WardrobeOutfit>;
  const num = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : fallback;
  const bandRaw = num(o.band, 0);
  return {
    palette: Math.max(0, num(o.palette, 0)),
    style: Math.max(0, num(o.style, 0)),
    band: (bandRaw === 2 ? 2 : bandRaw === 1 ? 1 : 0) as 0 | 1 | 2,
    wear: Math.max(0, Math.min(WEAR_MAX, num(o.wear, 0))),
    boughtMonth: Math.max(0, num(o.boughtMonth, 0)),
  };
}

/** Hydrate-safe: an old save has no wardrobe at all -> default dress. */
export function sanitizeWardrobeOnHydrate(raw: unknown): CitizenWardrobe {
  if (!raw || typeof raw !== 'object') return createDefaultWardrobe();
  const data = raw as Partial<CitizenWardrobe>;
  const outfits: WardrobeOutfit[] = [];
  if (Array.isArray(data.outfits)) {
    for (const entry of data.outfits) {
      const outfit = sanitizeOutfit(entry);
      if (outfit) outfits.push(outfit);
      if (outfits.length >= MAX_OUTFITS_PER_CITIZEN) break;
    }
  }
  const current =
    typeof data.current === 'number' &&
    Number.isInteger(data.current) &&
    data.current >= 0 &&
    data.current < outfits.length
      ? data.current
      : -1;
  // Chain Step 3, chain-plan element 5 (leather → shoes): the shoes
  // slot — absent (null) on old saves, so the citizen is barefoot
  // until he buys his first pair. A forged pair is clamped like an
  // outfit (band 0..2, wear 0..WEAR_MAX).
  return { outfits, current, shoes: sanitizeShoes(data.shoes) };
}

function sanitizeShoes(raw: unknown): WardrobeShoes | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Partial<WardrobeShoes>;
  const num = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : fallback;
  const bandRaw = num(o.band, 0);
  return {
    band: (bandRaw === 2 ? 2 : bandRaw === 1 ? 1 : 0) as 0 | 1 | 2,
    wear: Math.max(0, Math.min(WEAR_MAX, num(o.wear, 0))),
    boughtMonth: Math.max(0, num(o.boughtMonth, 0)),
  };
}

export function getWardrobe(citizen: Citizen): CitizenWardrobe {
  return citizen.wardrobe ?? createDefaultWardrobe();
}

/** The outfit actually on the citizen's back right now, or null. */
export function currentOutfit(citizen: Citizen): WardrobeOutfit | null {
  const wardrobe = getWardrobe(citizen);
  if (wardrobe.current < 0 || wardrobe.current >= wardrobe.outfits.length) return null;
  const outfit = wardrobe.outfits[wardrobe.current];
  if (!outfit || outfit.wear >= WEAR_MAX) return null;
  return outfit;
}

/** The pair of shoes actually on the citizen's feet right now, or null
 * (barefoot — never bought a pair, or the pair wore out). */
export function currentShoes(citizen: Citizen): WardrobeShoes | null {
  const shoes = getWardrobe(citizen).shoes ?? null;
  if (!shoes || shoes.wear >= WEAR_MAX) return null;
  return shoes;
}

/** Wealth band a purchase would fall into (palette pool + prestige). */
export function purchaseBandForWealth(wealth: number): 0 | 1 | 2 {
  if (wealth >= 160) return 2;
  if (wealth >= 70) return 1;
  return 0;
}

/** Build the outfit a purchase creates — fully deterministic. */
export function makePurchasedOutfit(
  citizenId: number,
  purchaseSeq: number,
  wealth: number,
  month: number
): WardrobeOutfit {
  const band = purchaseBandForWealth(wealth);
  const pool = WARDROBE_BAND_PALETTES[band];
  return {
    palette: Math.abs(citizenId * 7 + purchaseSeq * 3) % pool.length,
    style: Math.abs(citizenId + purchaseSeq) % 3,
    band,
    wear: 0,
    boughtMonth: Math.max(0, Math.floor(month)),
  };
}

/** Build the pair of shoes a purchase creates — one pair at a time
 * (no collection): the band follows the same wealth bands as outfits,
 * the leather colour is deterministic per citizen and band. */
export function makePurchasedShoes(
  citizenId: number,
  purchaseSeq: number,
  wealth: number,
  month: number
): WardrobeShoes {
  return {
    band: purchaseBandForWealth(wealth),
    wear: 0,
    boughtMonth: Math.max(0, Math.floor(month)),
  };
}

/**
 * Monthly wear: only the outfit being worn accrues wear. Returns a new
 * wardrobe object; worn-out outfits stay in the list (they are the
 * citizen's history) but stop being wearable.
 * Chain Step 3, chain-plan element 5 (leather → shoes): the shoes wear
 * too — and they wear EVEN WHEN the citizen owns no outfit (the old
 * early return skipped them: a barefoot-by-outfit citizen with shoes
 * never wore his shoes out). When neither an outfit nor shoes need
 * ageing, the same object is returned (the old identity behaviour).
 */
export function ageWardrobeOneMonth(wardrobe: CitizenWardrobe): CitizenWardrobe {
  const hasOutfit =
    wardrobe.current >= 0 && wardrobe.current < wardrobe.outfits.length;
  const shoes = wardrobe.shoes ?? null;
  const hasShoes = shoes !== null && shoes.wear < WEAR_MAX;
  if (!hasOutfit && !hasShoes) return wardrobe;
  const outfits = hasOutfit
    ? wardrobe.outfits.map((o, i) =>
        i === wardrobe.current
          ? { ...o, wear: Math.min(WEAR_MAX, o.wear + OUTFIT_WEAR_PER_MONTH) }
          : o
      )
    : wardrobe.outfits;
  return {
    outfits,
    current: wardrobe.current,
    shoes: hasShoes
      ? { ...shoes, wear: Math.min(WEAR_MAX, shoes.wear + SHOES_WEAR_PER_MONTH) }
      : shoes,
  };
}

export type WardrobeTier = 'work' | 'plain' | 'dressed' | 'fine';

export interface CitizenRenderWardrobe {
  tier: WardrobeTier;
  robeColor: number;
  accentColor: number;
  styleVariant: number;
  /** True when the render comes from an outfit the citizen actually bought. */
  wearingOwnedOutfit: boolean;
  /** Chain Step 3, chain-plan element 5 (leather → shoes): true when
   * the citizen wears a pair he bought; false = barefoot (the 3D
   * layer renders skin feet). shoesColor is the pair's leather colour. */
  wearingShoes: boolean;
  shoesColor: number | null;
}

function hashIndex(seed: number, length: number): number {
  return Math.abs(Math.floor(seed)) % Math.max(1, length);
}

/**
 * THE render mapping (E5): a pure function of the citizen's wardrobe,
 * wealth and job. No randomness, no time, no hidden state — the harness
 * proves same citizen -> same render data, and that buying an outfit is
 * what changes it.
 */
export function getCitizenRenderWardrobe(citizen: Citizen): CitizenRenderWardrobe {
  const outfit = currentOutfit(citizen);
  // Chain Step 3, chain-plan element 5 (leather → shoes): the feet are
  // a pure function of the shoes slot — bought pair = leather shoes in
  // the band's colour, no pair (or worn out) = barefoot.
  const shoes = currentShoes(citizen);
  const shoesPart = {
    wearingShoes: shoes !== null,
    shoesColor: shoes
      ? SHOES_LEATHER_COLORS[shoes.band][
          hashIndex(citizen.id * 3 + 1, SHOES_LEATHER_COLORS[shoes.band].length)
        ]
      : null,
  };
  if (outfit) {
    const pool = WARDROBE_BAND_PALETTES[outfit.band];
    const tier: WardrobeTier =
      outfit.band === 2 ? 'fine' : outfit.band === 1 ? 'dressed' : 'plain';
    let robeColor = pool[hashIndex(outfit.palette, pool.length)];
    let accentColor: number = WARDROBE_ACCENTS[tier];
    // Mega-audit Tier 1 (V3): the body wears the citizen's CURRENT
    // class, not only the band he bought in. His owned clothes stay
    // his — but a rich man's trim turns gold, and a man who has fallen
    // to unemployed wears the same clothes visibly faded, grey-trimmed.
    // (Middle/working change nothing: their station reads as-is.)
    if (citizen.wealthClass === 'investor' || citizen.wealthClass === 'rich') {
      accentColor = WARDROBE_ACCENTS.fine;
    } else if (citizen.wealthClass === 'unemployed') {
      robeColor = mixTowardGrey(robeColor, 0.45);
      accentColor = CLASS_TRIM_GREY;
    }
    return {
      tier,
      robeColor,
      accentColor,
      styleVariant: outfit.style,
      wearingOwnedOutfit: true,
      ...shoesPart,
    };
  }

  // Default dress — truthful to the citizen's station, never finery:
  // finery exists in this kingdom only on the backs of those who bought it.
  if (citizen.jobThemeId && LABOUR_JOB_THEMES.has(citizen.jobThemeId)) {
    return {
      tier: 'work',
      robeColor: WORK_DRESS_PALETTE[hashIndex(citizen.id * 5 + 1, WORK_DRESS_PALETTE.length)],
      accentColor: WARDROBE_ACCENTS.work,
      styleVariant: hashIndex(citizen.id, 3),
      wearingOwnedOutfit: false,
      ...shoesPart,
    };
  }
  // Mega-audit Tier 1 (V3): with no owned outfit, default dress follows
  // the CURRENT derived class when one has been derived — a rich or
  // middle-class citizen dresses decently (never in bought finery),
  // an unemployed citizen dresses in faded grey-trimmed cloth.
  if (
    citizen.wealthClass === 'investor' ||
    citizen.wealthClass === 'rich' ||
    citizen.wealthClass === 'middle'
  ) {
    const pool = WARDROBE_BAND_PALETTES[1];
    return {
      tier: 'plain',
      robeColor: pool[hashIndex(citizen.id * 5 + 2, pool.length)],
      accentColor:
        citizen.wealthClass === 'middle'
          ? WARDROBE_ACCENTS.plain
          : WARDROBE_ACCENTS.dressed,
      styleVariant: hashIndex(citizen.id, 3),
      wearingOwnedOutfit: false,
      ...shoesPart,
    };
  }
  if (citizen.wealthClass === 'unemployed') {
    const pool = WARDROBE_BAND_PALETTES[0];
    return {
      tier: 'plain',
      robeColor: mixTowardGrey(
        pool[hashIndex(citizen.id * 5 + 3, pool.length)],
        0.35
      ),
      accentColor: CLASS_TRIM_GREY,
      styleVariant: hashIndex(citizen.id, 3),
      wearingOwnedOutfit: false,
      ...shoesPart,
    };
  }
  if (citizen.wealth >= 100) {
    // A wealthy citizen who has not bought clothes still dresses decently
    // (dressed palette) — but not in fine cloth: that must be earned at a shop.
    const pool = WARDROBE_BAND_PALETTES[1];
    return {
      tier: 'plain',
      robeColor: pool[hashIndex(citizen.id * 5 + 2, pool.length)],
      accentColor: WARDROBE_ACCENTS.plain,
      styleVariant: hashIndex(citizen.id, 3),
      wearingOwnedOutfit: false,
      ...shoesPart,
    };
  }
  const pool = WARDROBE_BAND_PALETTES[0];
  return {
    tier: 'plain',
    robeColor: pool[hashIndex(citizen.id * 5 + 3, pool.length)],
    accentColor: WARDROBE_ACCENTS.plain,
    styleVariant: hashIndex(citizen.id, 3),
    wearingOwnedOutfit: false,
    ...shoesPart,
  };
}

/** Stable key the 3D layer uses to know when a citizen's dress changed. */
export function wardrobeRenderKey(citizen: Citizen): string {
  const r = getCitizenRenderWardrobe(citizen);
  return `${r.tier}:${r.robeColor}:${r.accentColor}:${r.styleVariant}:${r.wearingOwnedOutfit ? 1 : 0}:${r.wearingShoes ? 1 : 0}:${r.shoesColor ?? ''}`;
}
