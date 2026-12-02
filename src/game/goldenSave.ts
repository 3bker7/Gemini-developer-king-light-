// QW4 — Golden Save (مخزن الحفظ الذهبي). Board quick-win lane, found
// FORGOTTEN by the Scribe's book (book-neglected.md م-3) and carried
// here: a protected rollback slot for the kingdom, separate from the
// rolling autosave, so a player (or a tester about to touch the save)
// always has one known-good point to return to.
//
// Design, stated plainly:
// - ONE golden slot under GOLDEN_SAVE_KEY. The rolling save
//   (saveGameToStorage / SAVE_KEY) never writes or clears it, and
//   starting a new game (clearSavedGame) deliberately leaves it in
//   place — deleting a safety net silently would defeat its purpose;
//   the settings surface shows its real date so it is never mistaken
//   for the current kingdom's own save.
// - The slot is filled two ways:
//     'manual' — the king deliberately pins the current state in the
//                settings surface. A manual pin is STICKY: the
//                automatic snapshot never overwrites it.
//     'auto'   — a snapshot taken when a game-month boundary is
//                crossed (totalMonths increases). It replaces only a
//                previous AUTO snapshot, only at a later month —
//                never mid-month, never over a manual pin.
// - Integrity: the record carries the same standard as the main save —
//   the inner payload is a normally integrity-stamped PersistedSaveData
//   (saveIntegrity.ts), and the whole record (metadata + payload)
//   carries its own HMAC-SHA256 stamp over the canonical
//   serialization. A record whose stamps do not verify is refused:
//   restore never applies edited bytes.
// - Restore is a REWIND, not a copy: the golden payload replaces the
//   rolling save wholesale (with lastSavedAt moved to the restore
//   moment, so no offline-progress gap is simulated for the real time
//   the snapshot sat in the slot — the kingdom returns EXACTLY to the
//   snapshot). The golden slot itself is not consumed by restoring.
//   What save-scumming can and cannot do is analysed in
//   SANDBOX-REPORT.md; in one line: inside the local state nothing can
//   be duplicated, because the whole state is replaced atomically.
import { GOLDEN_SAVE_KEY, SAVE_KEY } from './constants';
import { serializeGameState } from './save';
import {
  canonicalizeSaveValue,
  hmacSha256Hex,
  stampSaveIntegrity,
  verifySaveIntegrity,
} from './saveIntegrity';
import type { GameState, PersistedSaveData } from './types';

const GOLDEN_FORMAT = 1;
const GOLDEN_INTEGRITY_KEY = 'noor-alshaab|golden-save|v1|king-of-light';
const GOLDEN_FORMAT_PREFIX = 'v1:';

export type GoldenSaveKind = 'manual' | 'auto';

export interface GoldenSaveMeta {
  kind: GoldenSaveKind;
  /** Absolute game day of the snapshot (state.day). */
  gameDay: number;
  /** Completed game months at the snapshot (state.totalMonths). */
  totalMonths: number;
  /** Real-world timestamp (ms) when the snapshot was taken. */
  savedAt: number;
}

export interface GoldenSaveRecord extends GoldenSaveMeta {
  format: number;
  save: PersistedSaveData;
  integrity: string;
}

export type GoldenReadResult =
  | { status: 'ok'; record: GoldenSaveRecord }
  | { status: 'missing' }
  | { status: 'tampered' };

export type AutoGoldenResult = 'written' | 'kept-manual' | 'already-current';

export type RestoreGoldenResult =
  | { status: 'restored'; meta: GoldenSaveMeta; save: PersistedSaveData }
  | { status: 'missing' }
  | { status: 'tampered' };

function computeGoldenIntegrity(record: GoldenSaveRecord): string {
  const rest: Record<string, unknown> = {
    ...(record as unknown as Record<string, unknown>),
  };
  delete rest.integrity;
  return (
    GOLDEN_FORMAT_PREFIX +
    hmacSha256Hex(GOLDEN_INTEGRITY_KEY, canonicalizeSaveValue(rest))
  );
}

function buildGoldenRecord(
  state: GameState,
  kind: GoldenSaveKind,
  now: number
): GoldenSaveRecord {
  const record: GoldenSaveRecord = {
    format: GOLDEN_FORMAT,
    kind,
    gameDay: state.day,
    totalMonths: state.totalMonths,
    savedAt: now,
    // serializeGameState stamps the inner payload's own integrity.
    save: serializeGameState(state, now),
    integrity: '',
  };
  record.integrity = computeGoldenIntegrity(record);
  return record;
}

function writeGoldenRecord(record: GoldenSaveRecord): boolean {
  try {
    localStorage.setItem(GOLDEN_SAVE_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

/**
 * Read and fully verify the golden record: the record's own stamp AND
 * the inner save's stamp must both verify, and the metadata must match
 * the payload it describes (day/months are re-derived from the save, so
 * a hand-edited label cannot misrepresent an older snapshot).
 */
export function readGoldenSave(): GoldenReadResult {
  let raw: string | null;
  try {
    raw = localStorage.getItem(GOLDEN_SAVE_KEY);
  } catch {
    return { status: 'missing' };
  }
  if (!raw) return { status: 'missing' };
  let parsed: GoldenSaveRecord;
  try {
    parsed = JSON.parse(raw) as GoldenSaveRecord;
  } catch {
    return { status: 'tampered' };
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    parsed.format !== GOLDEN_FORMAT ||
    (parsed.kind !== 'manual' && parsed.kind !== 'auto') ||
    !parsed.save ||
    typeof parsed.save !== 'object' ||
    typeof parsed.integrity !== 'string'
  ) {
    return { status: 'tampered' };
  }
  const expected = computeGoldenIntegrity(parsed);
  if (parsed.integrity.length !== expected.length) {
    return { status: 'tampered' };
  }
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= parsed.integrity.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  if (diff !== 0) return { status: 'tampered' };
  if (verifySaveIntegrity(parsed.save) === 'tampered') {
    return { status: 'tampered' };
  }
  if (
    parsed.gameDay !== parsed.save.day ||
    parsed.totalMonths !== parsed.save.totalMonths ||
    typeof parsed.savedAt !== 'number' ||
    !Number.isFinite(parsed.savedAt)
  ) {
    return { status: 'tampered' };
  }
  return { status: 'ok', record: parsed };
}

/** Metadata for the settings surface; null when no trustworthy golden exists. */
export function readGoldenSaveMeta(): GoldenSaveMeta | null {
  const res = readGoldenSave();
  if (res.status !== 'ok') return null;
  const { kind, gameDay, totalMonths, savedAt } = res.record;
  return { kind, gameDay, totalMonths, savedAt };
}

/** The king deliberately pins the current state as the golden save. */
export function pinGoldenSave(state: GameState, now: number): GoldenSaveMeta {
  const record = buildGoldenRecord(state, 'manual', now);
  writeGoldenRecord(record);
  const { kind, gameDay, totalMonths, savedAt } = record;
  return { kind, gameDay, totalMonths, savedAt };
}

/**
 * The month-boundary automatic snapshot. Called when the live state's
 * totalMonths has grown past what the session last saw. It writes only
 * when the slot is empty or holds an AUTO snapshot from an EARLIER
 * month — so it fires at most once per game month, never mid-month,
 * and never over the king's manual pin.
 */
export function maybeAutoGoldenSave(
  state: GameState,
  now: number
): AutoGoldenResult {
  const existing = readGoldenSave();
  if (existing.status === 'ok') {
    if (existing.record.kind === 'manual') return 'kept-manual';
    if (existing.record.totalMonths >= state.totalMonths) {
      return 'already-current';
    }
  }
  // A tampered record is not a pin: the boundary snapshot replaces it
  // (the slot's purpose is a known-good point; a corrupt record is not
  // one, and the rolling save remains untouched either way).
  writeGoldenRecord(buildGoldenRecord(state, 'auto', now));
  return 'written';
}

/**
 * Restore the golden snapshot: the verified payload replaces the
 * rolling save (lastSavedAt moved to NOW and restamped, so the boot
 * path simulates no offline gap for the time the snapshot waited) and
 * is returned for immediate in-session hydration. The golden slot is
 * left intact — restoring never consumes the safety net.
 */
export function restoreGoldenSave(now: number): RestoreGoldenResult {
  const res = readGoldenSave();
  if (res.status !== 'ok') return { status: res.status };
  const restoredSave: PersistedSaveData = {
    ...(JSON.parse(JSON.stringify(res.record.save)) as PersistedSaveData),
    lastSavedAt: now,
  };
  stampSaveIntegrity(restoredSave);
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(restoredSave));
  } catch {
    // The in-session hydration below still applies the restore; the
    // next rolling autosave rewrites the key from live state anyway.
  }
  const { kind, gameDay, totalMonths, savedAt } = res.record;
  return {
    status: 'restored',
    meta: { kind, gameDay, totalMonths, savedAt },
    save: restoredSave,
  };
}
