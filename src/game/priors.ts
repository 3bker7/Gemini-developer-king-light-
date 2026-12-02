// ── Chain Step 3: the STEP-5 HOOKS (Citizen-Intelligence Committee,
// committee-citizen-intelligence-2026-11-30.md §4) ───────────────────
//
// Six lightweight hooks planted NOW, inside Chain Step 3, so the
// citizen-intelligence build (Chain Step 5) never has to rewrite
// this step's systems. NO intelligence system is built here — these
// are the seams it will attach to:
//
//  1. DECISION LOG — every consequential citizen decision writes its
//     record (action + top factors + outcome) through the SINGLE
//     write point `appendDecisionLog`. Wired today at the two live
//     mood-consumption sites (the monthly opinion pull in
//     monthlyProcessor, the leisure gate in spending.ts). This log
//     is Step 5's source for the «لماذا؟» line, its audit trail and
//     its learning evidence.
//  2. PRIORS INTERFACE — a citizen's learned priors (D1: context key
//     -> {weight, evidence count, last month}) are read and written
//     ONLY through getPrior / priorWeight / applyPriorEvidence in
//     this module. No other system may touch Citizen.priors directly
//     (the gate test fs-scans for it). Evidence count IS confidence:
//     priors harden as evidence accumulates.
//  3. CULTURE VECTOR (D4) — kingdom-level named dimensions stored as
//     INTEGER {sum, evidence} pairs (the value is derived, never
//     stored), with a whitelist hydrate sanitizer. In this step it
//     is DESCRIPTIVE MEASUREMENT ONLY: no decision system may read
//     it (the same law as the Mizan م5 gauges; the gate test
//     fs-scans that decisions/spending never mention it). Step 5
//     records evidence from real human movement — births,
//     immigration, defection, deaths — never from a timer.
//  4. LEARNING DETERMINISM — evidence application here is a pure
//     function of its inputs (no unseeded randomness anywhere in
//     this module; the gate test scans for it). Any future stochastic
//     learning update must take the seeded rng (rng.ts, F4) as a
//     parameter, exactly as the offline path requires, so offline
//     replay stays bit-for-bit including learning.
//  5. CALIBRATION HOOK — setLearningEnabled(false) makes prior
//     evidence application and culture evidence recording NO-OPS, so
//     Step 5's simulations can run «متعلِّم × عشوائي» (learner vs
//     random) on the same seed and measure what learning changes.
//  6. CACHE-REBUILD GATE — the culture vector is a CACHE of its
//     evidence ledger: rebuildCultureFromEvidence(ledger) must
//     reproduce it exactly (integers make this an identity, not an
//     approximation). The ledger folds old entries into its
//     checkpoint, so the rebuild stays exact forever.

import type {
  Citizen,
  CitizenPriors,
  CultureEvidenceLedger,
  CultureVector,
  DecisionRecord,
  PriorEntry,
} from './types';

export const DECISION_LOG_CAP = 600;
export const MAX_PRIOR_CONTEXTS = 24;
export const PRIOR_WEIGHT_LIMIT = 100;
export const CULTURE_LEDGER_CAP = 400;
export const CULTURE_DELTA_LIMIT = 100;

// ── 5. Calibration switch ───────────────────────────────────────────

let learningEnabled = true;

export function setLearningEnabled(enabled: boolean): void {
  learningEnabled = enabled === true;
}

export function isLearningEnabled(): boolean {
  return learningEnabled;
}

// ── 2. The priors interface (the ONLY read/write path) ─────────────

export function getPrior(citizen: Citizen, contextKey: string): PriorEntry | null {
  const entry = citizen.priors?.[contextKey];
  if (!entry) return null;
  return { weight: entry.weight, evidence: entry.evidence, lastMonth: entry.lastMonth };
}

/** The learned weight for a context, 0 when nothing was learned. */
export function priorWeight(citizen: Citizen, contextKey: string): number {
  return citizen.priors?.[contextKey]?.weight ?? 0;
}

/**
 * Apply ONE unit of evidence to a citizen's prior for a context:
 * weight moves by deltaWeight (clamped to ±100), evidence count
 * grows by 1 (evidence IS confidence), lastMonth updates. Returns a
 * NEW citizen object; returns the SAME object when learning is
 * disabled (calibration) or nothing would change. Deterministic —
 * no randomness is consumed here (hook 4).
 */
export function applyPriorEvidence(
  citizen: Citizen,
  contextKey: string,
  deltaWeight: number,
  month: number
): Citizen {
  if (!learningEnabled) return citizen;
  const key = typeof contextKey === 'string' ? contextKey.slice(0, 40) : '';
  if (key.length === 0) return citizen;
  const delta = Math.max(
    -PRIOR_WEIGHT_LIMIT,
    Math.min(PRIOR_WEIGHT_LIMIT, Math.trunc(deltaWeight) || 0)
  );
  const existing = citizen.priors?.[key];
  const priors: CitizenPriors = { ...(citizen.priors ?? {}) };
  if (!existing && Object.keys(priors).length >= MAX_PRIOR_CONTEXTS) {
    return citizen; // the map is full — a new context cannot evict learned ones
  }
  priors[key] = {
    weight: Math.max(
      -PRIOR_WEIGHT_LIMIT,
      Math.min(PRIOR_WEIGHT_LIMIT, (existing?.weight ?? 0) + delta)
    ),
    evidence: (existing?.evidence ?? 0) + 1,
    lastMonth: Math.max(0, Math.trunc(month) || 0),
  };
  return { ...citizen, priors };
}

/** Whitelist cleaner for a citizen's priors at hydrate: bounded
 *  contexts, clamped integer weights, honest evidence counts. */
export function sanitizePriorsOnHydrate(raw: unknown): CitizenPriors | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: CitizenPriors = {};
  const keys = Object.keys(raw as Record<string, unknown>).sort();
  for (const key of keys) {
    if (Object.keys(out).length >= MAX_PRIOR_CONTEXTS) break;
    if (key.length === 0 || key.length > 40) continue;
    const e = (raw as Record<string, unknown>)[key] as Partial<PriorEntry> | null;
    if (!e || typeof e !== 'object') continue;
    out[key] = {
      weight:
        typeof e.weight === 'number' && Number.isFinite(e.weight)
          ? Math.max(-PRIOR_WEIGHT_LIMIT, Math.min(PRIOR_WEIGHT_LIMIT, Math.trunc(e.weight)))
          : 0,
      evidence:
        typeof e.evidence === 'number' && Number.isFinite(e.evidence)
          ? Math.max(0, Math.min(1_000_000, Math.trunc(e.evidence)))
          : 0,
      lastMonth:
        typeof e.lastMonth === 'number' && Number.isFinite(e.lastMonth)
          ? Math.max(0, Math.trunc(e.lastMonth))
          : 0,
    };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

// ── 1. The decision log (the SINGLE write point) ────────────────────

export function sanitizeDecisionRecord(raw: unknown): DecisionRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<DecisionRecord>;
  if (typeof r.citizenId !== 'number' || !Number.isFinite(r.citizenId)) return null;
  if (typeof r.action !== 'string' || r.action.length === 0) return null;
  const factors: { key: string; weight: number }[] = [];
  if (Array.isArray(r.factors)) {
    for (const f of r.factors.slice(0, 4)) {
      if (!f || typeof f !== 'object') continue;
      const ff = f as { key?: unknown; weight?: unknown };
      if (typeof ff.key !== 'string' || ff.key.length === 0) continue;
      factors.push({
        key: ff.key.slice(0, 40),
        weight:
          typeof ff.weight === 'number' && Number.isFinite(ff.weight)
            ? Math.trunc(ff.weight)
            : 0,
      });
    }
  }
  return {
    citizenId: Math.trunc(r.citizenId),
    month:
      typeof r.month === 'number' && Number.isFinite(r.month)
        ? Math.max(0, Math.trunc(r.month))
        : 0,
    action: r.action.slice(0, 40),
    factors,
    outcome:
      typeof r.outcome === 'number' && Number.isFinite(r.outcome)
        ? Math.trunc(r.outcome)
        : 0,
  };
}

/**
 * THE write point for decision records. Appends one or more records
 * and FIFO-caps the log at DECISION_LOG_CAP (the oldest fall off —
 * the log is a recent-evidence window, not an archive). Pure:
 * returns a new array, never mutates the input.
 */
export function appendDecisionLog(
  log: readonly DecisionRecord[],
  records: DecisionRecord | readonly DecisionRecord[]
): DecisionRecord[] {
  const incoming = Array.isArray(records) ? records : [records];
  if (incoming.length === 0) return [...log];
  const next = [...log, ...incoming];
  return next.length > DECISION_LOG_CAP
    ? next.slice(next.length - DECISION_LOG_CAP)
    : next;
}

export function sanitizeDecisionLogOnHydrate(raw: unknown): DecisionRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: DecisionRecord[] = [];
  for (const item of raw) {
    const rec = sanitizeDecisionRecord(item);
    if (rec) out.push(rec);
  }
  return out.length > DECISION_LOG_CAP
    ? out.slice(out.length - DECISION_LOG_CAP)
    : out;
}

// ── 3 + 6. Culture vector + evidence ledger ─────────────────────────

export function createEmptyCultureLedger(): CultureEvidenceLedger {
  return { checkpoint: {}, entries: [] };
}

/** The derived value of one culture dimension: sum / evidence, 0
 *  when nothing was ever recorded. Descriptive only (hook 3). */
export function cultureValue(vector: CultureVector, dim: string): number {
  const d = vector[dim];
  if (!d || d.evidence <= 0) return 0;
  return d.sum / d.evidence;
}

function foldEntryInto(
  vector: CultureVector,
  dim: string,
  delta: number
): void {
  const d = vector[dim] ?? { sum: 0, evidence: 0 };
  vector[dim] = { sum: d.sum + delta, evidence: d.evidence + 1 };
}

/**
 * Record ONE unit of culture evidence: the vector (cache) and the
 * ledger move together; when the ledger's live entries exceed
 * CULTURE_LEDGER_CAP the oldest fold into the checkpoint so the
 * rebuild identity holds forever. NO-OP when learning is disabled
 * (calibration, hook 5). Deterministic (hook 4).
 */
export function recordCultureEvidence(
  vector: CultureVector,
  ledger: CultureEvidenceLedger,
  dim: string,
  delta: number,
  month: number
): { vector: CultureVector; ledger: CultureEvidenceLedger } {
  if (!learningEnabled) return { vector, ledger };
  const key = typeof dim === 'string' ? dim.slice(0, 40) : '';
  if (key.length === 0) return { vector, ledger };
  const d = Math.max(
    -CULTURE_DELTA_LIMIT,
    Math.min(CULTURE_DELTA_LIMIT, Math.trunc(delta) || 0)
  );
  const nextVector: CultureVector = { ...vector };
  foldEntryInto(nextVector, key, d);
  let entries = [
    ...ledger.entries,
    { dim: key, delta: d, month: Math.max(0, Math.trunc(month) || 0) },
  ];
  let checkpoint = ledger.checkpoint;
  if (entries.length > CULTURE_LEDGER_CAP) {
    checkpoint = { ...ledger.checkpoint };
    const foldCount = entries.length - CULTURE_LEDGER_CAP;
    for (const e of entries.slice(0, foldCount)) {
      const cur = checkpoint[e.dim] ?? { sum: 0, evidence: 0 };
      checkpoint[e.dim] = { sum: cur.sum + e.delta, evidence: cur.evidence + 1 };
    }
    entries = entries.slice(foldCount);
  }
  return { vector: nextVector, ledger: { checkpoint, entries } };
}

/**
 * THE GATE FUNCTION (hook 6): rebuild the culture vector from the
 * evidence ledger ALONE — checkpoint first, then live entries. Must
 * reproduce the stored vector EXACTLY (integer arithmetic).
 */
export function rebuildCultureFromEvidence(
  ledger: CultureEvidenceLedger
): CultureVector {
  const out: CultureVector = {};
  for (const [dim, d] of Object.entries(ledger.checkpoint)) {
    out[dim] = { sum: d.sum, evidence: d.evidence };
  }
  for (const e of ledger.entries) {
    foldEntryInto(out, e.dim, e.delta);
  }
  return out;
}

export function sanitizeCultureOnHydrate(
  rawVector: unknown,
  rawLedger: unknown
): { vector: CultureVector; ledger: CultureEvidenceLedger } {
  const cleanDim = (v: unknown): { sum: number; evidence: number } | null => {
    if (!v || typeof v !== 'object') return null;
    const d = v as { sum?: unknown; evidence?: unknown };
    if (typeof d.sum !== 'number' || !Number.isFinite(d.sum)) return null;
    if (typeof d.evidence !== 'number' || !Number.isFinite(d.evidence)) return null;
    return {
      sum: Math.max(-100_000_000, Math.min(100_000_000, Math.trunc(d.sum))),
      evidence: Math.max(0, Math.min(100_000_000, Math.trunc(d.evidence))),
    };
  };
  const vector: CultureVector = {};
  if (rawVector && typeof rawVector === 'object' && !Array.isArray(rawVector)) {
    for (const [dim, v] of Object.entries(rawVector as Record<string, unknown>)) {
      if (dim.length === 0 || dim.length > 40) continue;
      const cleaned = cleanDim(v);
      if (cleaned) vector[dim] = cleaned;
    }
  }
  const ledger: CultureEvidenceLedger = { checkpoint: {}, entries: [] };
  if (rawLedger && typeof rawLedger === 'object' && !Array.isArray(rawLedger)) {
    const raw = rawLedger as Partial<CultureEvidenceLedger>;
    if (raw.checkpoint && typeof raw.checkpoint === 'object') {
      for (const [dim, v] of Object.entries(raw.checkpoint)) {
        if (dim.length === 0 || dim.length > 40) continue;
        const cleaned = cleanDim(v);
        if (cleaned) ledger.checkpoint[dim] = cleaned;
      }
    }
    if (Array.isArray(raw.entries)) {
      for (const e of raw.entries) {
        if (!e || typeof e !== 'object') continue;
        const ee = e as { dim?: unknown; delta?: unknown; month?: unknown };
        if (typeof ee.dim !== 'string' || ee.dim.length === 0 || ee.dim.length > 40) continue;
        if (typeof ee.delta !== 'number' || !Number.isFinite(ee.delta)) continue;
        ledger.entries.push({
          dim: ee.dim,
          delta: Math.max(
            -CULTURE_DELTA_LIMIT,
            Math.min(CULTURE_DELTA_LIMIT, Math.trunc(ee.delta))
          ),
          month:
            typeof ee.month === 'number' && Number.isFinite(ee.month)
              ? Math.max(0, Math.trunc(ee.month))
              : 0,
        });
      }
    }
  }
  // The vector is a CACHE of the ledger: when a ledger exists, the
  // rebuilt vector wins over a stored (possibly forged) one. With
  // no ledger entries at all, the stored vector stands as-is
  // (pre-hook saves carry neither).
  if (ledger.entries.length > 0 || Object.keys(ledger.checkpoint).length > 0) {
    return { vector: rebuildCultureFromEvidence(ledger), ledger };
  }
  return { vector, ledger };
}
