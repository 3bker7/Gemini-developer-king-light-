// Decision-Trace Recorder (مسجّل آثار القرارات) — sandbox build
// `sandbox/trace-recorder`, planner item #1 from the AI team's sim-data
// review (2026-12-01): the project's most expensive data gap was that
// NO king-decision traces existed anywhere — the battery personas are
// scripts whose reducer actions were never recorded as
// (state → action → why → outcome) triples.
//
// This module is the recorder. It interposes on the dispatches a king
// policy applies (in the battery harness: SET_TAX_POLICY,
// BUY_MATERIALS, BUY_CUBES_BULK, PLACE_THEME, TRADE_RESOURCE) and, ONLY
// when enabled, appends one structured record per dispatch:
//
//   { v, runId, persona, month, seq, action, reason,
//     before: KingStateSummary, after: OutcomeSummary }
//
// HARD INVARIANTS (proven by sandbox-tests/trace-recorder-test.ts):
//  1. Recording changes NOTHING. The recorder never reads its own
//     records, never alters an action, and never feeds back into the
//     reducer. With the recorder OFF, dispatch is a direct call to the
//     real reducer; with it ON, the same run produces bit-identical
//     outcomes (battery headline numbers + final-state hash).
//  2. Recording can never break a run. Every recorder-internal step
//     (summary, fingerprint, sink hook) is failure-isolated: an error
//     drops the record (counted in `droppedCount`) and the real
//     reducer's result is returned untouched.
//  3. Reconciliation is arithmetic, not trust: for an enabled run,
//     records.length + droppedCount === executedCount, where
//     executedCount is incremented on the dispatch path itself,
//     independently of whether a record was produced.
//
// The summary is the KING'S VIEW: only quantities a real king could
// see from the game's own surfaces (treasury, palace/bank purses,
// citizen wealth, treasury cover, the bourse basket index, stored
// satisfaction, population, warehouse stocks and bourse prices) —
// the same definitions the Mizan battery itself uses.

import type { GameState } from './types';
import type { GameAction } from './gameState';
import { computeInflationIndex } from './economy';

export const TRACE_SCHEMA_VERSION = 1;

/** Food basics whose bourse prices the battery watches (its BASICS). */
export const TRACE_BASICS = [
  'fish', 'crops', 'wheat', 'flour', 'bread', 'lamb', 'beef', 'fruit',
] as const;

/** What the king sees when he decides — all pure reads of GameState. */
export interface KingStateSummary {
  treasuryGold: number;
  treasurySilver: number;
  palaceGold: number;
  bankGold: number;
  citizenWealth: number;
  /** Battery worldGold: treasury + citizens + palace + bank. */
  worldGold: number;
  /** Months of outflow the treasury (+ reachable palace valve) covers;
   *  null when last month's outflow was 0 (the battery's own formula). */
  cover: number | null;
  /** Bourse basket index (100 = genesis anchors). */
  basket: number;
  satisfaction: number;
  population: number;
  foodTotal: number;
  stocks: Record<string, number>;
  prices: Record<string, number>;
  minimumWageGold: number;
  taxMode: string;
  taxPercent: number;
  level: number;
  reputation: number;
  ownedCubes: number;
  builtCount: number;
}

export interface OutcomeSummary {
  /** True when the dispatch actually changed the kingdom (decided by
   *  an outcome fingerprint, never by state-reference identity). */
  accepted: boolean;
  treasuryGold: number;
  worldGold: number;
  foodTotal: number;
  builtCount: number;
}

export interface KingDecisionRecord {
  v: number;
  runId: string;
  persona: string;
  month: number;
  seq: number;
  action: Record<string, unknown>;
  reason: string;
  before: KingStateSummary;
  after: OutcomeSummary;
}

export interface DispatchContext {
  runId: string;
  persona: string;
  month: number;
  /** Why the policy took this action, in its own terms (the condition
   *  that fired). Supplied by the harness at each dispatch site. */
  reason: string;
}

type Reducer = (state: GameState, action: GameAction) => GameState;

function warehouseOf(s: GameState): Record<string, number> {
  return s.warehouse as unknown as Record<string, number>;
}

/** The battery's own food total (foodOf in sim-mizan-battery.ts),
 *  minus one term: the pre-split legacy `meat` key is not a live
 *  resource (the chains fence allows it only as cleanAmounts'
 *  migration read) — hydrate migrates it away, so it is identically
 *  0 on every state this recorder can observe, and the split goods
 *  (lamb + beef) carry its value. */
export function kingFoodTotal(s: GameState): number {
  const w = warehouseOf(s);
  return (
    (w.fish ?? 0) + (w.crops ?? 0) + (w.wheat ?? 0) + (w.fruit ?? 0) +
    (w.bread ?? 0) + (w.lamb ?? 0) + (w.beef ?? 0)
  );
}

function citizenWealthOf(s: GameState): number {
  return s.citizens.reduce((a, c) => a + (c.wealth || 0), 0);
}

function builtCountOf(s: GameState): number {
  return s.cubes.filter((c) => c.themeId || c.secondThemeId).length;
}

/** Pure: the king-view summary of a state. Never mutates. */
export function summarizeKingView(s: GameState): KingStateSummary {
  const w = warehouseOf(s);
  const citizenWealth = citizenWealthOf(s);
  const palaceGold = s.palaceOfPeople?.gold ?? 0;
  const bankGold = s.peoplesBank?.gold ?? 0;
  const outflow =
    (s.lastPayroll?.paid ?? 0) +
    (s.lastMonthStats?.upkeepPaid ?? 0) +
    (s.lastMonthStats?.livingAllowancePaid ?? 0);
  const palaceAvail = Math.max(0, Math.min(palaceGold - 500, 600));
  const stocks: Record<string, number> = {};
  for (const k of ['fish', 'crops', 'wheat', 'fruit', 'bread', 'lamb', 'beef', 'water', 'wood', 'stone']) {
    stocks[k] = w[k] ?? 0;
  }
  const prices: Record<string, number> = {};
  for (const r of TRACE_BASICS) {
    prices[r] = (s.prices as unknown as Record<string, number>)[r] ?? 0;
  }
  return {
    treasuryGold: s.gold,
    treasurySilver: s.treasurySilver ?? 0,
    palaceGold,
    bankGold,
    citizenWealth,
    worldGold: s.gold + citizenWealth + palaceGold + bankGold,
    cover: outflow > 0 ? Math.round(((s.gold + palaceAvail) / outflow) * 100) / 100 : null,
    basket: Math.round(computeInflationIndex(s.prices) * 10) / 10,
    satisfaction: s.satisfaction,
    population: s.population,
    foodTotal: kingFoodTotal(s),
    stocks,
    prices,
    minimumWageGold: s.minimumWageGold ?? 0,
    taxMode: s.taxPolicy?.mode ?? 'none',
    taxPercent: s.taxPolicy?.percent ?? 0,
    level: s.level,
    reputation: s.reputation,
    ownedCubes: s.cubes.filter((c) => c.owner === 'player').length,
    builtCount: builtCountOf(s),
  };
}

/**
 * A cheap deterministic fingerprint of everything a king dispatch is
 * allowed to change: the purses, the warehouse, the map's ownership /
 * themes, the tax policy and the wage floor. Used ONLY to decide
 * `accepted` — it is never written into game state.
 */
export function outcomeFingerprint(s: GameState): string {
  const w = warehouseOf(s);
  const wKeys = Object.keys(w).sort();
  const parts: unknown[] = [
    s.gold, s.treasurySilver ?? 0, citizenWealthOf(s),
    s.palaceOfPeople?.gold ?? 0, s.peoplesBank?.gold ?? 0,
    s.taxPolicy?.mode ?? 'none', s.taxPolicy?.percent ?? 0,
    s.minimumWageGold ?? 0,
    wKeys.map((k) => `${k}=${w[k]}`),
    s.cubes.map((c) => `${c.id}:${c.owner}:${c.themeId ?? ''}:${c.secondThemeId ?? ''}`),
  ];
  return JSON.stringify(parts);
}

function outcomeOf(beforeState: GameState, afterState: GameState): OutcomeSummary {
  return {
    accepted: outcomeFingerprint(beforeState) !== outcomeFingerprint(afterState),
    treasuryGold: afterState.gold,
    worldGold:
      afterState.gold + citizenWealthOf(afterState) +
      (afterState.palaceOfPeople?.gold ?? 0) + (afterState.peoplesBank?.gold ?? 0),
    foodTotal: kingFoodTotal(afterState),
    builtCount: builtCountOf(afterState),
  };
}

/** Actions are plain data; a JSON round-trip detaches the record from
 *  any object the caller later mutates. Falls back to the type tag. */
function sanitizeAction(action: GameAction): Record<string, unknown> {
  try {
    return JSON.parse(JSON.stringify(action)) as Record<string, unknown>;
  } catch {
    return { type: (action as { type?: unknown })?.type ?? 'unknown' };
  }
}

export class DecisionTraceRecorder {
  readonly enabled: boolean;
  readonly records: KingDecisionRecord[] = [];
  /** Every dispatch routed through this recorder, counted on the
   *  dispatch path itself — independent of record production. */
  executedCount = 0;
  /** Records that failed to build/sink while enabled. A drop never
   *  affects the run; it only shows up in this counter. */
  droppedCount = 0;
  /** Optional sink hook, invoked BEFORE a record is committed to the
   *  list. If it throws, the record is dropped (counted), never the
   *  run. Used by the harness to stream JSONL and by tests to prove
   *  failure isolation. */
  onRecord: ((rec: KingDecisionRecord) => void) | null = null;

  constructor(enabled: boolean) {
    this.enabled = enabled;
  }

  /**
   * Route one king dispatch through the recorder. Returns exactly
   * what the real reducer returns. When disabled this is a direct
   * reducer call (plus the independent executed counter).
   */
  dispatch(
    reducer: Reducer,
    state: GameState,
    action: GameAction,
    ctx: DispatchContext,
  ): GameState {
    this.executedCount++;
    if (!this.enabled) return reducer(state, action);

    let before: KingStateSummary | null = null;
    try {
      before = summarizeKingView(state);
    } catch {
      before = null; // summary failure drops the record, not the run
    }
    const next = reducer(state, action);
    if (before === null) {
      this.droppedCount++;
      return next;
    }
    try {
      const rec: KingDecisionRecord = {
        v: TRACE_SCHEMA_VERSION,
        runId: ctx.runId,
        persona: ctx.persona,
        month: ctx.month,
        seq: this.records.length + this.droppedCount + 1,
        action: sanitizeAction(action),
        reason: ctx.reason,
        before,
        after: outcomeOf(state, next),
      };
      if (this.onRecord) this.onRecord(rec);
      this.records.push(rec);
    } catch {
      this.droppedCount++;
    }
    return next;
  }

  /** All committed records as JSONL (one record per line). */
  toJSONL(): string {
    return this.records.map((r) => JSON.stringify(r)).join('\n');
  }
}
