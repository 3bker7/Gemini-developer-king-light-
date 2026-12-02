// ============================================================================
// V5 Prompt 10 — Complete Family (E1, E3, E4)
//
// The household is the game's real social unit: spouses, parents and
// children linked bidirectionally, children born into households
// (citizens.ts reconcile births), marriages merging households
// (marriageOffice.ts), orphans and widows produced truthfully by Prompt 4
// mortality. This module owns:
//   - life stages (child -> youth -> adult -> elder) as ONE definition
//     every system reads (needs/spending/schedules each encode the same
//     boundaries; this is the inspectable source for UI + harness);
//   - read-only family views for the CitizenCard (real links, living or
//     remembered through the eternal record — never invented);
//   - the hydrate repair pass: fixes inconsistent links WITHOUT
//     inventing or deleting citizens;
//   - the population-cause ledger (E3): every population change names
//     its cause, and the away/monthly reporting reads from it.
//
// Hard rules honoured here:
//   - parentIds pointing at DECEASED citizens are legitimate genealogy
//     (the eternal record), never "corruption" to be scrubbed;
//   - repairs only re-home/re-link LIVING citizens using facts already
//     in the save (a resident parent, a guardian mortality would pick);
//   - no money moves in this module at all — family economics rides the
//     existing audited paths (spending.ts household food pooling).
// ============================================================================

import { ageYears } from './citizens';
import type {
  Citizen,
  DeceasedRecord,
  PopulationMonthCauses,
} from './types';

// ---------------------------------------------------------------------------
// E4: Life stages — one definition.
// Boundaries match the systems that already encode them:
//   child  < 14  (food need 0.6, never works, never emigrates alone,
//                 school ages 6-13 live inside this stage)
//   youth  14-17 (food need 1.0, files a CV at 14, may marry at 15+,
//                 still a minor for household purposes)
//   adult  18-59 (full citizen: births eligible 18-40 for mothers,
//                 class derivation, wardrobe, private sector)
//   elder  60+   (food need 0.8, elder-care institution effects)
// ---------------------------------------------------------------------------

export type LifeStage = 'child' | 'youth' | 'adult' | 'elder';

export function lifeStageOfAge(ageInYears: number): LifeStage {
  const age = Math.max(0, Math.floor(ageInYears));
  if (age < 14) return 'child';
  if (age < 18) return 'youth';
  if (age < 60) return 'adult';
  return 'elder';
}

export function lifeStageOf(citizen: Citizen, totalMonths: number): LifeStage {
  return lifeStageOfAge(ageYears(citizen, totalMonths));
}

export const LIFE_STAGE_LABEL_AR: Record<LifeStage, string> = {
  child: 'طفل',
  youth: 'شاب',
  adult: 'بالغ',
  elder: 'مُسنّ',
};

export function lifeStageLabelAr(citizen: Citizen, totalMonths: number): string {
  return LIFE_STAGE_LABEL_AR[lifeStageOf(citizen, totalMonths)];
}

/** A minor for household/guardianship purposes (cannot head a household). */
export function isMinor(citizen: Citizen, totalMonths: number): boolean {
  return ageYears(citizen, totalMonths) < 14;
}

// ---------------------------------------------------------------------------
// E1: Household + family views (read-only, truthful)
// ---------------------------------------------------------------------------

export function getHouseholdMembers(
  citizens: Citizen[],
  householdId: number
): Citizen[] {
  return citizens
    .filter((c) => c.householdId === householdId)
    .sort((a, b) => a.id - b.id);
}

export interface FamilyMemberRef {
  citizenId: number;
  name: string;
  /** True when the person is in the living registry; false = eternal record. */
  alive: boolean;
  ageYears: number | null;
  stage: LifeStage | null;
  /** Arabic relation label from the viewed citizen's perspective. */
  relationAr: string;
}

export interface FamilyView {
  householdId: number;
  householdSize: number;
  homeCubeId: number | null;
  spouse: FamilyMemberRef | null;
  parents: FamilyMemberRef[];
  children: FamilyMemberRef[];
  /** Living household members other than spouse/parents/children (e.g. siblings, in-laws). */
  householdOthers: FamilyMemberRef[];
  /** True when this citizen is a minor living with no adult in the household. */
  minorWithoutAdult: boolean;
}

function livingRef(
  c: Citizen,
  totalMonths: number,
  relationAr: string
): FamilyMemberRef {
  const age = ageYears(c, totalMonths);
  return {
    citizenId: c.id,
    name: c.name,
    alive: true,
    ageYears: age,
    stage: lifeStageOfAge(age),
    relationAr,
  };
}

function deceasedRef(
  rec: DeceasedRecord,
  relationAr: string
): FamilyMemberRef {
  return {
    citizenId: rec.citizenId,
    name: rec.name,
    alive: false,
    ageYears: rec.ageAtDeath,
    stage: null,
    relationAr,
  };
}

/**
 * The complete, truthful family of one citizen. Spouse and children are
 * resolved against the living registry first; parents and children who
 * died are still shown — from the eternal record — because a family does
 * not stop existing when a member dies (Prompt 4's record is forever).
 * Nothing is invented: a link appears only if the data carries it.
 */
export function getFamilyView(
  citizen: Citizen,
  citizens: Citizen[],
  eternalRecord: DeceasedRecord[],
  totalMonths: number
): FamilyView {
  const byId = new Map<number, Citizen>();
  for (const c of citizens) byId.set(c.id, c);
  const deadById = new Map<number, DeceasedRecord>();
  for (const r of eternalRecord) {
    if (!deadById.has(r.citizenId)) deadById.set(r.citizenId, r);
  }

  const spouse: FamilyMemberRef | null = (() => {
    if (citizen.spouseId === null) return null;
    const living = byId.get(citizen.spouseId);
    if (living) {
      return livingRef(
        living,
        totalMonths,
        living.gender === 'f' ? 'الزوجة' : 'الزوج'
      );
    }
    // A living citizen's spouseId is cleared by mortality/emigration when
    // the spouse leaves the registry, so a spouseId that resolves to
    // nobody living is a stale link — report no spouse rather than
    // inventing one. (The citizens.ts sanitizer clears such links.)
    return null;
  })();

  const parents: FamilyMemberRef[] = [];
  if (citizen.parentIds) {
    for (const pid of new Set(citizen.parentIds)) {
      if (pid === citizen.id) continue;
      const living = byId.get(pid);
      if (living) {
        parents.push(
          livingRef(living, totalMonths, living.gender === 'f' ? 'الأم' : 'الأب')
        );
        continue;
      }
      const dead = deadById.get(pid);
      if (dead) {
        parents.push(deceasedRef(dead, dead.gender === 'f' ? 'الأم' : 'الأب'));
      }
    }
  }

  const children: FamilyMemberRef[] = [];
  const seenChildIds = new Set<number>();
  for (const c of citizens) {
    if (c.parentIds && c.parentIds.includes(citizen.id)) {
      children.push(livingRef(c, totalMonths, c.gender === 'f' ? 'الابنة' : 'الابن'));
      seenChildIds.add(c.id);
    }
  }
  for (const rec of eternalRecord) {
    if (
      rec.parentIds.includes(citizen.id) &&
      !seenChildIds.has(rec.citizenId) &&
      !byId.has(rec.citizenId)
    ) {
      children.push(
        deceasedRef(rec, rec.gender === 'f' ? 'الابنة' : 'الابن')
      );
      seenChildIds.add(rec.citizenId);
    }
  }
  children.sort((a, b) => a.citizenId - b.citizenId);

  const familyIds = new Set<number>();
  if (spouse) familyIds.add(spouse.citizenId);
  for (const p of parents) if (p.alive) familyIds.add(p.citizenId);
  for (const ch of children) if (ch.alive) familyIds.add(ch.citizenId);

  const members = getHouseholdMembers(citizens, citizen.householdId);
  const householdOthers: FamilyMemberRef[] = members
    .filter((m) => m.id !== citizen.id && !familyIds.has(m.id))
    .map((m) => livingRef(m, totalMonths, 'من أهل البيت'));

  const hasAdult = members.some((m) => !isMinor(m, totalMonths));

  return {
    householdId: citizen.householdId,
    householdSize: members.length,
    homeCubeId: citizen.homeCubeId,
    spouse,
    parents,
    children,
    householdOthers,
    minorWithoutAdult: isMinor(citizen, totalMonths) && !hasAdult,
  };
}

/** Living children of a citizen (registry truth, both parents' view). */
export function getLivingChildrenOf(
  citizens: Citizen[],
  citizenId: number
): Citizen[] {
  return citizens
    .filter((c) => c.parentIds !== null && c.parentIds.includes(citizenId))
    .sort((a, b) => a.id - b.id);
}

// ---------------------------------------------------------------------------
// E1: Hydrate repair — consistency without invention.
//
// Runs AFTER sanitizeCitizensOnHydrate (which already enforces symmetric
// spouse links and unifies spouses' household/home). This pass handles
// what that pass does not:
//   1. parentIds hygiene: at most 2 entries, never a self-reference.
//      (Ids of deceased parents are KEPT — genealogy, not corruption.)
//   2. A minor (<14) living apart from BOTH living parents follows the
//      resident parent (household + home) — a child lives with his
//      parents unless mortality already placed him with a guardian, in
//      which case he shares the guardian's household and this rule does
//      not fire (his parents are not living residents anywhere).
//   3. A household of ONLY minors with no living parent anywhere: move
//      the minors into the household of the best living guardian
//      candidate (adult sibling -> grandparent/aunt/uncle -> any adult
//      household member of a relative), mirroring mortality's priority.
//      If no candidate exists, the minors stay exactly as they are —
//      truthful registry orphans, never silently deleted or adopted by
//      an invented family.
// Returns a new array; citizens are copied only when actually changed.
// ---------------------------------------------------------------------------

export function repairHouseholdLinksOnHydrate(
  citizens: Citizen[],
  totalMonths: number
): Citizen[] {
  const byId = new Map<number, Citizen>();
  for (const c of citizens) byId.set(c.id, c);
  const changed = new Map<number, Citizen>();
  const current = (c: Citizen): Citizen => changed.get(c.id) ?? c;

  const result: Citizen[] = citizens.map((c) => {
    // (1) parentIds hygiene: a citizen is never his own parent. A
    // legitimate pair is untouched. If removing self-references leaves
    // one real parent, the pair becomes [p, p] so every includes()-based
    // consumer (kinship, orphan checks) still finds that parent; views
    // dedupe for display. If none remain, the record becomes null.
    if (c.parentIds && c.parentIds.includes(c.id)) {
      const cleaned = c.parentIds.filter((pid) => pid !== c.id);
      const next: [number, number] | null =
        cleaned.length >= 2
          ? [cleaned[0], cleaned[1]]
          : cleaned.length === 1
            ? [cleaned[0], cleaned[0]]
            : null;
      const copy = { ...c, parentIds: next };
      changed.set(c.id, copy);
      return copy;
    }
    return c;
  });
  for (const c of result) byId.set(c.id, c);

  // (2) Minors follow a living resident parent.
  for (const rawChild of result) {
    const child = current(rawChild);
    if (!isMinor(child, totalMonths)) continue;
    if (child.spouseId !== null) continue;
    if (!child.parentIds) continue;
    const parents = child.parentIds
      .map((pid) => {
        const p = byId.get(pid);
        return p ? current(p) : undefined;
      })
      .filter((p): p is Citizen => p !== undefined);
    const residentParent = parents
      .filter((p) => p.homeCubeId !== null)
      .sort((a, b) => a.id - b.id)[0];
    if (!residentParent) continue;
    if (
      child.householdId === residentParent.householdId &&
      child.homeCubeId === residentParent.homeCubeId
    ) {
      continue;
    }
    // If the child already lives with the OTHER living parent in the same
    // household, the family is together — nothing to repair.
    const livesWithOtherParent = parents.some(
      (p) =>
        p.id !== residentParent.id &&
        p.householdId === child.householdId &&
        p.homeCubeId !== null &&
        p.homeCubeId === child.homeCubeId
    );
    if (livesWithOtherParent) continue;
    changed.set(child.id, {
      ...child,
      householdId: residentParent.householdId,
      homeCubeId: residentParent.homeCubeId,
    });
  }

  // (3) Minor-only households with no living parent: guardian re-homing.
  const afterStep2: Citizen[] = result.map((c) => current(c));
  const households = new Map<number, Citizen[]>();
  for (const c of afterStep2) {
    const arr = households.get(c.householdId);
    if (arr) arr.push(c);
    else households.set(c.householdId, [c]);
  }
  const byId2 = new Map<number, Citizen>();
  for (const c of afterStep2) byId2.set(c.id, c);

  for (const members of households.values()) {
    if (members.length === 0) continue;
    if (!members.every((m) => isMinor(m, totalMonths))) continue;
    // A living parent in another household would have been handled by
    // step (2) when resident; a living HOMELESS parent means the family
    // is together in homelessness — do not split it.
    const anyLivingParent = members.some((m) =>
      (m.parentIds ?? []).some((pid) => byId2.has(pid))
    );
    if (anyLivingParent) continue;

    // Guardian candidates a save can actually PROVE: adult siblings
    // (they share a parent with one of the minors). Housed candidates
    // first, then lowest id — the same preference mortality applies.
    // (Grandparents/aunts/uncles are mortality's runtime path, where the
    // dying parent's record is at hand; at hydrate time a sibling link
    // is the strongest provable relation, so repair stops there.)
    const siblingCandidates: Citizen[] = [];
    for (const m of members) {
      if (!m.parentIds) continue;
      for (const c of afterStep2) {
        if (isMinor(c, totalMonths)) continue;
        if (c.householdId === m.householdId) continue;
        if (c.parentIds === null) continue;
        const shares = c.parentIds.some((pid) =>
          (m.parentIds as [number, number]).includes(pid)
        );
        if (shares && !siblingCandidates.some((s) => s.id === c.id)) {
          siblingCandidates.push(c);
        }
      }
    }
    siblingCandidates.sort((a, b) => {
      const ah = a.homeCubeId !== null ? 0 : 1;
      const bh = b.homeCubeId !== null ? 0 : 1;
      if (ah !== bh) return ah - bh;
      return a.id - b.id;
    });
    const guardian: Citizen | null =
      siblingCandidates.length > 0 ? siblingCandidates[0] : null;

    if (!guardian) continue; // truthful orphans stay as they are
    for (const m of members) {
      changed.set(m.id, {
        ...current(m),
        householdId: guardian.householdId,
        homeCubeId: guardian.homeCubeId,
      });
    }
  }

  return result.map((c) => changed.get(c.id) ?? c);
}

// ---------------------------------------------------------------------------
// E3: Population-cause ledger
// ---------------------------------------------------------------------------

export const POPULATION_LEDGER_CAP = 24;

export function emptyPopulationCauses(
  month: number
): PopulationMonthCauses {
  return { month, births: 0, arrivals: 0, deaths: 0, emigrated: 0 };
}

/**
 * Merge a cause delta into the ledger (immutable: returns a new array).
 * Entries stay sorted by month, capped at the most recent
 * POPULATION_LEDGER_CAP months. Non-finite/negative inputs are clamped
 * to zero — a corrupt caller can never fabricate a cause.
 */
export function recordPopulationCauses(
  ledger: PopulationMonthCauses[],
  month: number,
  delta: { births?: number; arrivals?: number; deaths?: number; emigrated?: number }
): PopulationMonthCauses[] {
  const safeMonth = Math.max(0, Math.trunc(month));
  const clean = (v: number | undefined): number =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  const d = {
    births: clean(delta.births),
    arrivals: clean(delta.arrivals),
    deaths: clean(delta.deaths),
    emigrated: clean(delta.emigrated),
  };
  if (d.births + d.arrivals + d.deaths + d.emigrated === 0) return ledger;

  const next = ledger.map((e) => ({ ...e }));
  let entry = next.find((e) => e.month === safeMonth);
  if (!entry) {
    entry = emptyPopulationCauses(safeMonth);
    next.push(entry);
  }
  entry.births += d.births;
  entry.arrivals += d.arrivals;
  entry.deaths += d.deaths;
  entry.emigrated += d.emigrated;
  next.sort((a, b) => a.month - b.month);
  return next.slice(-POPULATION_LEDGER_CAP);
}

/** The net population change a causes record explains. */
export function populationDeltaOf(causes: {
  births: number;
  arrivals: number;
  deaths: number;
  emigrated: number;
}): number {
  return causes.births + causes.arrivals - causes.deaths - causes.emigrated;
}

/** Hydrate sanitizer: validates a persisted ledger field by field. */
export function sanitizePopulationLedgerOnHydrate(
  raw: unknown
): PopulationMonthCauses[] {
  if (!Array.isArray(raw)) return [];
  const out: PopulationMonthCauses[] = [];
  const seenMonths = new Set<number>();
  for (const e of raw) {
    if (!e || typeof e !== 'object') continue;
    const rec = e as Partial<PopulationMonthCauses>;
    const month =
      typeof rec.month === 'number' && Number.isFinite(rec.month) && rec.month >= 0
        ? Math.trunc(rec.month)
        : null;
    if (month === null || seenMonths.has(month)) continue;
    const count = (v: unknown): number =>
      typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
    seenMonths.add(month);
    out.push({
      month,
      births: count(rec.births),
      arrivals: count(rec.arrivals),
      deaths: count(rec.deaths),
      emigrated: count(rec.emigrated),
    });
  }
  out.sort((a, b) => a.month - b.month);
  return out.slice(-POPULATION_LEDGER_CAP);
}

/**
 * One truthful Arabic sentence naming a period's population causes —
 * used by the away report and the monthly briefing so the player always
 * hears WHY the population moved, never just that it moved.
 */
export function formatPopulationCausesAr(causes: {
  births: number;
  arrivals: number;
  deaths: number;
  emigrated: number;
}): string {
  const parts: string[] = [];
  if (causes.births > 0) parts.push(`${causes.births} مولود جديد`);
  if (causes.arrivals > 0) parts.push(`${causes.arrivals} وافد جديد`);
  if (causes.deaths > 0) parts.push(`${causes.deaths} وفاة`);
  if (causes.emigrated > 0) parts.push(`${causes.emigrated} غادر المملكة`);
  const delta = populationDeltaOf(causes);
  if (parts.length === 0) return 'لم يتغير عدد السكان';
  const deltaAr =
    delta > 0
      ? `صافي الزيادة ${delta}`
      : delta < 0
        ? `صافي النقصان ${Math.abs(delta)}`
        : 'الصافي صفر';
  return `حركة السكان: ${parts.join(' · ')} — ${deltaAr}`;
}
