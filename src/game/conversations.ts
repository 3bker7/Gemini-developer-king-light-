import {
  BASE_BUY_PRICES,
  HOUSE_CAPACITY,
  THEMES,
  TRADED_RESOURCES,
} from './constants';
import { DISEASE_BY_ID } from './health';
import {
  affinityScoreBetween,
  applyAffinityDeltas,
  areKin,
  pairKey,
  traitFrictionDistance,
  traitStepIndexOf,
} from './personality';
import { hashSeedString } from './rng';
import { skillLevelFor } from './skills';
import { STRINGS } from './strings';
import type {
  Citizen,
  ConversationLine,
  ConversationRecord,
  ConversationTopicKind,
  Cube,
  PriceMap,
  ThemeId,
  Warehouse,
} from './types';

/**
 * Mega-audit Tier 6 — CONVERSATION SEED (owner authorization
 * 2026-11-29: "plant a seed inside the fix program").
 *
 * What this seed is — and is not:
 * - When two citizens share a REAL co-location this month (the same
 *   work crew, or the same chosen evening venue — the exact contact
 *   sources of the F3 peer system), a conversation can happen.
 * - Its topic is drawn from the world's real state, in a truthful
 *   priority: a participant's actual illness (named), the bourse's
 *   largest real price deviation from base (named, with the price),
 *   an actually-vacant job slot (named), actually-empty housing, a
 *   strongly-held real opinion of the king (praise or complaint by
 *   its sign), or the speaker's real work and earned skill level.
 *   Every number in every line exists in the state it was drawn from.
 * - Lines are COMPOSED, not templated blindly: the opener carries the
 *   fact, the reply is chosen by the listener's real traits (a
 *   generous listener answers helpfully, a sly one evasively), and
 *   the closer follows what the exchange did to the pair's bond.
 * - The conversation MOVES the pair's affinity (F3) by a real,
 *   recorded delta, and the record is written into BOTH participants'
 *   conversation books (Citizen.conversationLog), readable in the
 *   CitizenCard as an open book.
 * - NOT here (post-freeze, by the owner's own sequencing): the full
 *   free-conversation engine, intelligence-service monitoring, and
 *   petitions to the king. This seed is the data + relationship
 *   foundation those will read.
 *
 * Bounds: at most MAX_CONVERSATIONS_PER_MONTH per month, at most one
 * conversation per citizen per month, logs capped at
 * MAX_CONVERSATION_LOG records per citizen. Kin pairs are excluded —
 * family bonds live on the family fields, and the affinity substrate
 * (personality.ts) is for peers. Selection is deterministic given
 * (state, rng): the monthly processor threads its rng in, so the
 * offline path's seeded stream makes offline conversations identical
 * for identical saves (Tier 6 F4).
 */

export const MAX_CONVERSATIONS_PER_MONTH = 6;
export const MAX_CONVERSATION_LOG = 12;
export const CONVERSATION_MIN_AGE_YEARS = 14;

export const CONVERSATION_TOPIC_KINDS: readonly ConversationTopicKind[] = [
  'prices',
  'vacancy_job',
  'vacancy_home',
  'health',
  'king',
  'work',
];

interface TopicFact {
  topic: ConversationTopicKind;
  /** The citizen whose state carries the fact (speaks first). */
  holder: Citizen;
  openerAr: string;
}

function ageInYears(citizen: Citizen, totalMonths: number): number {
  return Math.floor(Math.max(0, totalMonths - citizen.birthMonth) / 12);
}

function chooseTopicFact(
  a: Citizen,
  b: Citizen,
  ctx: {
    cubes: readonly Cube[];
    citizens: readonly Citizen[];
    prices: PriceMap;
    totalMonths: number;
  }
): TopicFact | null {
  // 1. Health — a participant's real, named illness.
  for (const c of [a, b]) {
    if (c.illness) {
      const def = DISEASE_BY_ID.get(c.illness.diseaseId);
      if (def) {
        return {
          topic: 'health',
          holder: c,
          openerAr: STRINGS.conversations.openers.health(def.nameAr),
        };
      }
    }
  }
  // 2. Prices — the bourse's largest real deviation from base.
  let bestRes: (typeof TRADED_RESOURCES)[number] | null = null;
  let bestDev = 0;
  for (const resource of TRADED_RESOURCES) {
    const base = BASE_BUY_PRICES[resource];
    const price = ctx.prices[resource] ?? base;
    if (base <= 0) continue;
    const dev = Math.abs(price / base - 1);
    if (dev > bestDev) {
      bestDev = dev;
      bestRes = resource;
    }
  }
  if (bestRes !== null && bestDev >= 0.1) {
    const base = BASE_BUY_PRICES[bestRes];
    const price = ctx.prices[bestRes] ?? base;
    const pct = Math.round(bestDev * 100);
    return {
      topic: 'prices',
      holder: a,
      openerAr:
        price >= base
          ? STRINGS.conversations.openers.pricesUp(
              STRINGS.resources[bestRes],
              price,
              pct
            )
          : STRINGS.conversations.openers.pricesDown(
              STRINGS.resources[bestRes],
              price,
              pct
            ),
    };
  }
  // 3. A real vacant job slot in a player workplace.
  const seated = new Set<string>();
  for (const c of ctx.citizens) {
    if (c.jobCubeId !== null && c.jobThemeId !== null) {
      seated.add(`${c.jobCubeId}:${c.jobSlot ?? 0}`);
    }
  }
  for (const cube of ctx.cubes) {
    if (cube.owner !== 'player') continue;
    const slotThemes: Array<ThemeId | null> = [cube.themeId, cube.secondThemeId];
    for (let slot = 0; slot < 2; slot++) {
      const themeId = slotThemes[slot];
      if (!themeId || THEMES[themeId].workers <= 0) continue;
      if (!seated.has(`${cube.id}:${slot}`)) {
        return {
          topic: 'vacancy_job',
          holder: a,
          openerAr: STRINGS.conversations.openers.vacancyJob(
            STRINGS.themes[themeId]?.name ?? themeId
          ),
        };
      }
    }
  }
  // 4. Real empty housing capacity (people.ts getHouseCapacity,
  // inlined to keep this module's import graph acyclic).
  let houseUnits = 0;
  for (const cube of ctx.cubes) {
    if (cube.owner !== 'player') continue;
    if (cube.themeId === 'house') houseUnits += 1;
    if (cube.secondThemeId === 'house') houseUnits += 1;
  }
  const housed = ctx.citizens.filter((c) => c.homeCubeId !== null).length;
  if (houseUnits * HOUSE_CAPACITY > housed) {
    return {
      topic: 'vacancy_home',
      holder: a,
      openerAr: STRINGS.conversations.openers.vacancyHome(),
    };
  }
  // 5. A strongly held real opinion of the king.
  const holder =
    Math.abs(a.opinionOfKing) >= Math.abs(b.opinionOfKing) ? a : b;
  if (Math.abs(holder.opinionOfKing) >= 40) {
    return {
      topic: 'king',
      holder,
      openerAr:
        holder.opinionOfKing >= 0
          ? STRINGS.conversations.openers.kingPositive()
          : STRINGS.conversations.openers.kingNegative(),
    };
  }
  // 6. Work — the speaker's real trade and earned skill (or his search).
  const worker = a.jobThemeId !== null ? a : b.jobThemeId !== null ? b : null;
  if (worker && worker.jobThemeId) {
    const level = skillLevelFor(worker, worker.jobThemeId);
    const themeAr = STRINGS.themes[worker.jobThemeId]?.name ?? worker.jobThemeId;
    return {
      topic: 'work',
      holder: worker,
      openerAr:
        level > 0
          ? STRINGS.conversations.openers.workSkilled(themeAr, level)
          : STRINGS.conversations.openers.workLearning(themeAr),
    };
  }
  const jobless = ageInYears(a, ctx.totalMonths) >= CONVERSATION_MIN_AGE_YEARS ? a : b;
  return {
    topic: 'work',
    holder: jobless,
    openerAr: STRINGS.conversations.openers.workJobless(),
  };
}

function replyVariantFor(listener: Citizen): 'helpful' | 'plain' | 'evasive' {
  if (traitStepIndexOf(listener.traits, 'generosity') <= 1) return 'helpful';
  if (traitStepIndexOf(listener.traits, 'honesty') >= 3) return 'evasive';
  return 'plain';
}

function conversationDelta(
  topic: ConversationTopicKind,
  a: Citizen,
  b: Citizen,
  listener: Citizen
): number {
  let delta = 2;
  const friction = traitFrictionDistance(a, b);
  if (friction >= 6) delta -= 4;
  if (topic === 'health' && traitStepIndexOf(listener.traits, 'generosity') <= 1) {
    delta += 2;
  }
  if (
    topic === 'king' &&
    Math.abs(a.opinionOfKing) >= 20 &&
    Math.abs(b.opinionOfKing) >= 20 &&
    Math.sign(a.opinionOfKing) !== Math.sign(b.opinionOfKing)
  ) {
    delta -= 3;
  }
  if (topic === 'vacancy_job' && listener.jobThemeId === null) delta += 1;
  delta = Math.max(-6, Math.min(6, delta));
  if (delta === 0) delta = friction >= 6 ? -1 : 1;
  return delta;
}

export interface ConversationGenInput {
  citizens: Citizen[];
  cubes: readonly Cube[];
  warehouse: Warehouse;
  prices: PriceMap;
  totalMonths: number;
  rng?: () => number;
}

export interface ConversationGenResult {
  citizens: Citizen[];
  conversations: ConversationRecord[];
}

/**
 * Generate this month's conversations from real co-located pairs
 * (crew-mates and venue-sharers — the F3 contact sources), apply
 * their affinity effects through the ONE affinity write path, and
 * write the records into both participants' books. Pure.
 */
export function generateMonthlyConversations(
  input: ConversationGenInput
): ConversationGenResult {
  const { citizens, cubes, prices, totalMonths } = input;
  const byId = new Map<number, Citizen>();
  for (const c of citizens) byId.set(c.id, c);

  // Candidate pairs from real co-location.
  const pairSet = new Map<string, [Citizen, Citizen]>();
  const addPair = (a: Citizen, b: Citizen) => {
    if (a.id === b.id || areKin(a, b)) return;
    if (
      ageInYears(a, totalMonths) < CONVERSATION_MIN_AGE_YEARS ||
      ageInYears(b, totalMonths) < CONVERSATION_MIN_AGE_YEARS
    ) {
      return;
    }
    pairSet.set(pairKey(a.id, b.id), a.id < b.id ? [a, b] : [b, a]);
  };
  const crewGroups = new Map<string, Citizen[]>();
  const venueGroups = new Map<number, Citizen[]>();
  for (const c of citizens) {
    if (c.jobCubeId !== null && c.jobThemeId !== null) {
      const key = `${c.jobCubeId}:${c.jobSlot ?? 0}`;
      const group = crewGroups.get(key) ?? [];
      group.push(c);
      crewGroups.set(key, group);
    }
    if (c.preferredVenueCubeId !== null && c.preferredVenueCubeId !== undefined) {
      const group = venueGroups.get(c.preferredVenueCubeId) ?? [];
      group.push(c);
      venueGroups.set(c.preferredVenueCubeId, group);
    }
  }
  for (const group of crewGroups.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) addPair(group[i], group[j]);
    }
  }
  for (const group of venueGroups.values()) {
    const sorted = [...group].sort((x, y) => x.id - y.id);
    for (let i = 0; i < sorted.length; i++) {
      addPair(sorted[i], sorted[(i + 1) % sorted.length]);
      if (sorted.length > 2) addPair(sorted[i], sorted[(i + 2) % sorted.length]);
    }
  }

  const candidates = [...pairSet.values()];
  // Deterministic order: by a seeded shuffle when an rng is threaded
  // (offline), else by a stable content hash — never by Math.random
  // unless the caller is the live path passing its default through.
  if (input.rng) {
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(input.rng() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
  } else {
    candidates.sort((p, q) => {
      const hp = hashSeedString(`conv:${totalMonths}:${p[0].id}:${p[1].id}`);
      const hq = hashSeedString(`conv:${totalMonths}:${q[0].id}:${q[1].id}`);
      return hp - hq || p[0].id - q[0].id || p[1].id - q[1].id;
    });
  }

  const spoken = new Set<number>();
  const records: ConversationRecord[] = [];
  const deltas = new Map<string, number>();
  const recordByParticipant = new Map<number, ConversationRecord[]>();

  for (const [a, b] of candidates) {
    if (records.length >= MAX_CONVERSATIONS_PER_MONTH) break;
    if (spoken.has(a.id) || spoken.has(b.id)) continue;
    const fact = chooseTopicFact(a, b, {
      cubes,
      citizens,
      prices,
      totalMonths,
    });
    if (!fact) continue;
    const holder = fact.holder;
    const listener = holder.id === a.id ? b : a;
    const delta = conversationDelta(fact.topic, a, b, listener);
    const replies = STRINGS.conversations.replies[fact.topic];
    const replyAr = replies
      ? replies[replyVariantFor(listener)]
      : STRINGS.conversations.replies.work.plain;
    const closerAr =
      delta >= 3
        ? STRINGS.conversations.closers.warm
        : delta <= -2
          ? STRINGS.conversations.closers.cold
          : STRINGS.conversations.closers.neutral;
    const lines: ConversationLine[] = [
      { speakerId: holder.id, textAr: fact.openerAr },
      { speakerId: listener.id, textAr: replyAr },
      { speakerId: holder.id, textAr: closerAr },
    ];
    const placeThemeId: ThemeId | null =
      a.jobCubeId !== null && a.jobCubeId === b.jobCubeId
        ? a.jobThemeId
        : null;
    const record: ConversationRecord = {
      id: `conv-${totalMonths}-${Math.min(a.id, b.id)}-${Math.max(a.id, b.id)}`,
      month: totalMonths,
      participantIds: [a.id, b.id],
      topic: fact.topic,
      lines,
      affinityDelta: delta,
      placeThemeId,
    };
    records.push(record);
    spoken.add(a.id);
    spoken.add(b.id);
    deltas.set(pairKey(a.id, b.id), delta);
    for (const p of [a, b]) {
      const arr = recordByParticipant.get(p.id) ?? [];
      arr.push(record);
      recordByParticipant.set(p.id, arr);
    }
  }

  if (records.length === 0) return { citizens, conversations: [] };

  // Truth rule: a record claims only the movement the bond actually
  // kept. The F3 write path forgets sub-threshold scores, so a lone
  // passing chat with a stranger may honestly move nothing — while in
  // the real monthly flow the contacts pass runs first and a
  // conversation's delta lands on a stored bond and applies in full.
  // Rewrite each record's delta to (stored after − stored before)
  // BEFORE the books are written, so the book, the record and the
  // circle can never disagree.
  const beforeScores = new Map<string, number>();
  for (const record of records) {
    const [x, y] = record.participantIds;
    const holderCitizen = byId.get(x);
    beforeScores.set(
      record.id,
      holderCitizen ? affinityScoreBetween(holderCitizen, y) : 0
    );
  }
  let next = applyAffinityDeltas(citizens, deltas);
  const nextById = new Map<number, Citizen>();
  for (const c of next) nextById.set(c.id, c);
  for (const record of records) {
    const [x, y] = record.participantIds;
    const after = nextById.get(x);
    const applied = after ? affinityScoreBetween(after, y) : 0;
    record.affinityDelta = applied - (beforeScores.get(record.id) ?? 0);
  }
  next = next.map((c) => {
    const mine = recordByParticipant.get(c.id);
    if (!mine) return c;
    const log = [...(c.conversationLog ?? []), ...mine];
    return {
      ...c,
      conversationLog:
        log.length > MAX_CONVERSATION_LOG
          ? log.slice(log.length - MAX_CONVERSATION_LOG)
          : log,
    };
  });
  return { citizens: next, conversations: records };
}

/**
 * Hydrate whitelist for Citizen.conversationLog: a record survives
 * only if it is shaped like a real conversation — valid month, the
 * log's owner is a participant, a known topic, 1..4 lines spoken by
 * the participants with bounded text, a clamped delta, a real place
 * theme or null. Duplicates by id are dropped; the log is capped.
 */
export function sanitizeConversationLogOnHydrate(
  raw: unknown,
  selfId: number,
  totalMonths: number
): ConversationRecord[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ConversationRecord[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Partial<ConversationRecord>;
    if (
      typeof e.month !== 'number' ||
      !Number.isFinite(e.month) ||
      e.month < 0 ||
      e.month > totalMonths
    ) {
      continue;
    }
    if (
      !Array.isArray(e.participantIds) ||
      e.participantIds.length !== 2 ||
      !e.participantIds.every(
        (id) => typeof id === 'number' && Number.isFinite(id) && id >= 1
      ) ||
      !e.participantIds.includes(selfId)
    ) {
      continue;
    }
    if (
      typeof e.topic !== 'string' ||
      !CONVERSATION_TOPIC_KINDS.includes(e.topic as ConversationTopicKind)
    ) {
      continue;
    }
    if (!Array.isArray(e.lines) || e.lines.length < 1 || e.lines.length > 4) {
      continue;
    }
    const participants = new Set(e.participantIds);
    const lines: ConversationLine[] = [];
    let linesOk = true;
    for (const line of e.lines) {
      if (
        !line ||
        typeof line !== 'object' ||
        typeof line.speakerId !== 'number' ||
        !participants.has(line.speakerId) ||
        typeof line.textAr !== 'string' ||
        line.textAr.trim().length === 0
      ) {
        linesOk = false;
        break;
      }
      lines.push({
        speakerId: Math.floor(line.speakerId),
        textAr: line.textAr.slice(0, 280),
      });
    }
    if (!linesOk) continue;
    const id =
      typeof e.id === 'string' && e.id.length > 0
        ? e.id.slice(0, 64)
        : `conv-${Math.floor(e.month)}-${e.participantIds[0]}-${e.participantIds[1]}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      month: Math.floor(e.month),
      participantIds: [
        Math.floor(e.participantIds[0]),
        Math.floor(e.participantIds[1]),
      ],
      topic: e.topic as ConversationTopicKind,
      lines,
      affinityDelta:
        typeof e.affinityDelta === 'number' && Number.isFinite(e.affinityDelta)
          ? Math.max(-6, Math.min(6, Math.round(e.affinityDelta)))
          : 0,
      placeThemeId:
        typeof e.placeThemeId === 'string' && e.placeThemeId in THEMES
          ? (e.placeThemeId as ThemeId)
          : null,
    });
  }
  return out.length > MAX_CONVERSATION_LOG
    ? out.slice(out.length - MAX_CONVERSATION_LOG)
    : out;
}

export interface ConversationBookEntry {
  id: string;
  month: number;
  otherName: string;
  topicAr: string;
  lines: Array<{ speakerName: string; textAr: string }>;
  affinityDelta: number;
}

/** CitizenCard open book: this citizen's conversations, newest first. */
export function formatConversationBook(
  citizen: Citizen,
  citizens: readonly Citizen[]
): ConversationBookEntry[] {
  if (!citizen.conversationLog || citizen.conversationLog.length === 0) {
    return [];
  }
  const byId = new Map<number, Citizen>();
  for (const c of citizens) byId.set(c.id, c);
  const entries: ConversationBookEntry[] = [];
  for (const record of citizen.conversationLog) {
    const otherId =
      record.participantIds[0] === citizen.id
        ? record.participantIds[1]
        : record.participantIds[0];
    const other = byId.get(otherId);
    entries.push({
      id: record.id,
      month: record.month,
      otherName: other ? other.name : 'مواطن غادر المملكة',
      topicAr: STRINGS.conversations.topicLabels[record.topic] ?? record.topic,
      lines: record.lines.map((line) => ({
        speakerName: byId.get(line.speakerId)?.name ?? 'مواطن',
        textAr: line.textAr,
      })),
      affinityDelta: record.affinityDelta,
    });
  }
  return entries.reverse();
}
