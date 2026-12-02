// «السوق يعضّ بالدفتر» (4-ج): the market-story / forensic audit log.
//
// The board's rule: a price that explodes WITHOUT a recorded cause
// chain is a defect the gate rejects, not a feature. So entries are
// built by the same code paths that move prices and settle
// bankruptcies, from the measured values of that exact moment —
// stock at close, days of cover, the rollover's own three components
// (reversion / trade pressure / daily fluctuation), the ceiling the
// scarcity band actually applied. Nothing here invents a narrative:
// a builder that cannot name its numbers does not get called.
import { PRICE_BANDS, TRADED_RESOURCES } from './constants';
import { scarcityCeilingMultiplier, type BourseMoveDetail } from './economy';
import { STRINGS } from './strings';
import type {
  MarketStoryEntry,
  MarketStoryKind,
  TradedResourceKey,
} from './types';

/** Board 4-ج threshold: a daily move at or beyond ±15% is a story. */
export const MARKET_STORY_MOVE_THRESHOLD_PCT = 15;
/** The log is a reading surface, not an archive: the last 200 events. */
export const MARKET_STORY_CAP = 200;

function fmt1(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

function fmt2(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(r);
}

function signed(n: number): string {
  return `${n >= 0 ? '+' : '−'}${fmt1(Math.abs(n))}`;
}

export interface StoryContext {
  day: number;
  month: number;
  /** The good's warehouse stock at the day's close (the bourse snapshot). */
  stockOf: (resource: TradedResourceKey) => number;
}

/**
 * Price-move entries: every move at or beyond the board's threshold,
 * with the rollover's own decomposition as the cause chain.
 */
export function buildPriceMoveEntries(
  moves: readonly BourseMoveDetail[],
  ctx: StoryContext
): MarketStoryEntry[] {
  const out: MarketStoryEntry[] = [];
  for (const m of moves) {
    if (Math.abs(m.percentChange) < MARKET_STORY_MOVE_THRESHOLD_PCT) continue;
    const causes: string[] = [];
    if (m.coverDays !== null) {
      causes.push(`تغطية المخزون: ${fmt1(m.coverDays)} يوم`);
      causes.push(`سقف السعر المطبق: ×${fmt2(m.ceilingMultiplier)}`);
    }
    causes.push(`مخزون المملكة عند الإغلاق: ${ctx.stockOf(m.resource)} وحدة`);
    causes.push(`عودة نحو القيمة الأساسية: ${signed(m.reversionComponent)} ذهب`);
    causes.push(`ضغط التداول (بيع/شراء): ${signed(m.pressureComponent)} ذهب`);
    causes.push(`تذبذب السوق اليومي: ${signed(m.noiseComponent)} ذهب`);
    out.push({
      day: ctx.day,
      month: ctx.month,
      kind: 'price_move',
      resource: m.resource,
      causes,
      textAr:
        m.percentChange >= 0
          ? STRINGS.marketStory.priceMoveUp(
              m.resource,
              m.previousPrice,
              m.newPrice,
              Math.round(m.percentChange)
            )
          : STRINGS.marketStory.priceMoveDown(
              m.resource,
              m.previousPrice,
              m.newPrice,
              Math.round(m.percentChange)
            ),
    });
  }
  return out;
}

/**
 * Scarcity entries: a good ENTERS extreme scarcity when its cover
 * crosses below 1 day, or its ceiling first reaches the hard 2.0 cap.
 * Crossing-based (not level-based), so a good that stays scarce for a
 * month writes one entry, not thirty.
 */
export function buildScarcityEntries(
  prevCover: Partial<Record<TradedResourceKey, number>>,
  nextCover: Partial<Record<TradedResourceKey, number>>,
  level: 1 | 2,
  ctx: StoryContext
): MarketStoryEntry[] {
  const baseHi = level === 2 ? PRICE_BANDS.level2.hi : PRICE_BANDS.level1.hi;
  const out: MarketStoryEntry[] = [];
  for (const resource of TRADED_RESOURCES) {
    const next = nextCover[resource];
    if (typeof next !== 'number' || !Number.isFinite(next)) continue;
    const prev = prevCover[resource];
    const prevVal =
      typeof prev === 'number' && Number.isFinite(prev)
        ? prev
        : Number.POSITIVE_INFINITY;
    const ceiling = scarcityCeilingMultiplier(next, baseHi);
    const prevCeiling = scarcityCeilingMultiplier(
      prevVal === Number.POSITIVE_INFINITY ? 999 : prevVal,
      baseHi
    );
    const crossedCritical = prevVal >= 1 && next < 1;
    const reachedCap = ceiling >= 2 && prevCeiling < 2;
    if (!crossedCritical && !reachedCap) continue;
    out.push({
      day: ctx.day,
      month: ctx.month,
      kind: 'scarcity',
      resource,
      causes: [
        `تغطية المخزون: ${fmt1(next)} يوم (كانت ${prevVal === Number.POSITIVE_INFINITY ? 'غير مقاسة' : `${fmt1(prevVal)} يوم`})`,
        `مخزون المملكة عند الإغلاق: ${ctx.stockOf(resource)} وحدة`,
        `سقف السعر المطبق: ×${fmt2(ceiling)}`,
      ],
      textAr: STRINGS.marketStory.scarcity(
        resource,
        Math.round(next * 10) / 10,
        Math.round(ceiling * 100) / 100
      ),
    });
  }
  return out;
}

/** Append entries, keeping only the newest MARKET_STORY_CAP. */
export function appendMarketStory(
  log: readonly MarketStoryEntry[],
  entries: readonly MarketStoryEntry[]
): MarketStoryEntry[] {
  if (entries.length === 0) return log as MarketStoryEntry[];
  const next = [...log, ...entries];
  return next.length > MARKET_STORY_CAP
    ? next.slice(next.length - MARKET_STORY_CAP)
    : next;
}

const STORY_KINDS: readonly MarketStoryKind[] = [
  'price_move',
  'scarcity',
  'illiquid',
  'insolvent',
  'liquidated',
];

/**
 * Hydrate whitelist for the story log: well-formed entries only, real
 * resources only, bounded strings, capped at the ring size. A forged
 * entry can invent neither a crash nor a bankruptcy — and even a valid
 * entry is display-only data: no decision system reads this log.
 */
export function sanitizeMarketStoryOnHydrate(raw: unknown): MarketStoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: MarketStoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const e = item as Record<string, unknown>;
    const day = e.day;
    const month = e.month;
    const kind = e.kind;
    const textAr = e.textAr;
    if (typeof day !== 'number' || !Number.isFinite(day) || day < 0) continue;
    if (typeof month !== 'number' || !Number.isFinite(month) || month < 0)
      continue;
    if (typeof kind !== 'string' || !STORY_KINDS.includes(kind as MarketStoryKind))
      continue;
    if (typeof textAr !== 'string' || textAr.length === 0) continue;
    const causes: string[] = [];
    if (Array.isArray(e.causes)) {
      for (const c of e.causes) {
        if (typeof c === 'string' && c.length > 0) {
          causes.push(c.slice(0, 200));
        }
        if (causes.length >= 8) break;
      }
    }
    const entry: MarketStoryEntry = {
      day: Math.floor(day),
      month: Math.floor(month),
      kind: kind as MarketStoryKind,
      causes,
      textAr: textAr.slice(0, 300),
    };
    if (
      typeof e.resource === 'string' &&
      (TRADED_RESOURCES as readonly string[]).includes(e.resource)
    ) {
      entry.resource = e.resource as TradedResourceKey;
    }
    if (typeof e.cubeId === 'number' && Number.isFinite(e.cubeId)) {
      entry.cubeId = Math.floor(e.cubeId);
    }
    if (typeof e.ownerId === 'number' && Number.isFinite(e.ownerId)) {
      entry.ownerId = Math.floor(e.ownerId);
    }
    out.push(entry);
  }
  return out.length > MARKET_STORY_CAP
    ? out.slice(out.length - MARKET_STORY_CAP)
    : out;
}
