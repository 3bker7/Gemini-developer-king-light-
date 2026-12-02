// ============================================================================
// V5 Prompt 11 — Inheritance & Cemetery (الميراث والمقابر)
//
// When a citizen dies, Prompt 4 (mortality.ts) already moved his gold to
// the Palace of the People as a held estate (palaceOfPeople.heldEstates)
// and froze his facts into the eternal record. THIS module settles that
// estate — once, exactly, and only from real state:
//
//   E1  Estate = the deceased's real assets at death: his gold
//       (DeceasedRecord.estateAmount), his private plots/businesses
//       (cubes still carrying privateOwnerId === his id), and his
//       wardrobe outfits (frozen into the record at death). Nothing is
//       invented and nothing is counted twice: each asset leaves the
//       deceased exactly once, in this one pass.
//   E2  Distribution by EXACT FARAID (B29, board Wave-0 correctness,
//       2026-11-30 — replacing the Prompt-11 invented weights, which
//       had no basis in علم الفرائض): the pure engine in faraid.ts
//       computes every heir's exact rational share of the pool —
//       fixed shares, العمريتان, the full hajb table, 'asaba order,
//       grandfather muqasama, المشتركة, الأكدرية, awl and radd —
//       after the fixed extraction order (funeral -> debts -> wasiyya
//       <= 1/3 -> faraid; the live game has no funeral fee, citizen
//       debt or will mechanic yet, so those stages honestly record
//       0). Fractions convert to SILVER by largest remainder, so an
//       estate conserves to the last silver — nothing minted, no
//       fraction evaporates. Indivisible assets (plots, businesses,
//       the family home) vest in ALL heirs as fractional AssetShare
//       entries (assetShares.ts); a manager (وكيل) — the
//       highest-scored adult shareholder — operates a shared business
//       as its privateOwnerId but owns only his own entry. Shares are
//       tradable between heirs under shuf'a (see assetShares.ts). The
//       family home carries the protected residence right of the
//       Halal Committee ruling (file 3, 2026-11-30): the widow for
//       life/remarriage/departure, minors until 18 — no forced
//       liquidation, no eviction, no palace buyout while it stands.
//       A minor heir's share NEVER enters his spendable wealth: it
//       stays in palace custody as a silver trust
//       (inheritanceTrustsSilver) until he turns 18.
//   E3  No living heirs -> the whole estate stays with the Palace of the
//       People as free funds, ledgered as inheritance income. It never
//       vanishes and is never minted.
//   E4  Every Prompt-11 death gets a grave. A cemetery plot (a built
//       'cemetery' cube) holds 30 graves; graves join to the eternal
//       record by citizenId so a grave and the record can never
//       disagree. Without a free plot the grave queues — visibly, with
//       a registry alert to the king.
//   E5  Settlement NEVER touches a living citizen's homeCubeId or
//       householdId: a widow keeps her home, orphans keep theirs. A
//       minor's trust is unreachable by the monthly spending pass
//       because it is not part of his wealth at all.
//   E6  Exploit hardening:
//       - Death-farming: heirs receive ONLY what the deceased truly
//         owned; neglect still costs satisfaction/reputation through
//         the existing needs/mortality systems. Distribution itself
//         moves gold, it never creates it (world gold conserved).
//       - Duplication: settlement is idempotent — an EstateRecord for
//         the citizen is the settlement receipt; a second pass (or a
//         save/load in between) settles nothing twice.
//       - Loops: an estate settles from a FROZEN death record; a dead
//         citizen can never inherit (heirs are drawn from the living
//         registry only), so A->B->A inheritance cycles cannot form.
//         A minor heir who dies before 18 has his unclaimed trust
//         folded into his OWN estate — accounted, never duplicated.
//       - Pre-Prompt-11 deaths (records without estateOutfits) are
//         NEVER settled retroactively; their gold stays legacy custody.
//
// Heir choice (plan §17.ثالثًا — order, standing, reputation, ability,
// experience, loyalty), scored from real fields only, children first:
//   score = (adult ? 1000 : 0) + intelligence + floor(social / 2)
//         + max(0, opinionOfKing) + (employed ? 10 : 0)
//         + floor(ageYears / 2) + (eldest child ? 25 : 0)
//   ties break by earlier birthMonth, then lower id. The eldest bonus
//   means birth order is respected unless a younger sibling is CLEARLY
//   more capable — exactly the plan's "no bypassing priority without a
//   reason inside the system".
// ============================================================================

import { MAX_GRAVE_VISITS } from './constants';
import { cleanAmount } from './cleanAmounts';
import { ageYears, sumCitizenWealth } from './citizens';
import { computeCitizenMood } from './decisions';
import {
  computeFaraidShares,
  silverByLargestRemainder,
  FRAC_ONE,
  type FaraidKinship,
} from './faraid';
import {
  pickShareManager,
  redistributeShareOnDeath,
  refreshResidenceRights,
  shareOf,
} from './assetShares';
import { creditCitizenSilver, SILVER_PER_GOLD } from './silver';
import {
  transferGold,
  type GoldStateSlice,
} from './goldLedger';
import { MAX_OUTFITS_PER_CITIZEN, WEAR_MAX } from './wardrobe';
import type {
  AssetShareRecord,
  CemeteryState,
  Citizen,
  Cube,
  DeceasedRecord,
  EstateRecord,
  EstateShare,
  GraveRecord,
  LedgerEntry,
  LedgerKind,
  OfficeFax,
  PalaceOfPeople,
  PeoplesBank,
  PrivateAd,
  ResidenceRight,
  ShareOffer,
  WardrobeOutfit,
} from './types';

export const GRAVES_PER_CEMETERY_PLOT = 30;
export const MAX_ESTATE_RECORDS = 200;
/** Inheritance majority: under this age an heir's gold is trusteed. */
export const INHERITANCE_ADULT_AGE = 18;
/** Recorded kin visits to one grave are capped per month (the registry
 *  counts mourners, it does not summon the whole city). */
export const MAX_GRAVE_VISITS_PER_MONTH = 3;

// B29: the Prompt-11 invented distribution weights (spouse 4 /
// father 3 / mother 3 / son 2 / daughter 1) are ABOLISHED — the
// sheikh's audit found them unrelated to the faraid نصاب. Shares now
// come only from the exact engine in faraid.ts.

// ---------------------------------------------------------------------------
// Slice & result
// ---------------------------------------------------------------------------

export interface InheritanceStateSlice {
  citizens: Citizen[];
  cubes: Cube[];
  privateAds: PrivateAd[];
  gold: number;
  citizenWealth: number;
  palaceOfPeople: PalaceOfPeople;
  peoplesBank: PeoplesBank;
  ledger: LedgerEntry[];
  day: number;
  eternalRecord: DeceasedRecord[];
  estates: EstateRecord[];
  cemetery: CemeteryState;
  inheritanceTrusts: Record<number, number>;
  // Chain Step 3 (B29) — optional on the slice so older callers keep
  // working; the monthly processor always supplies them. Defaults:
  // silver trusts {}, asset shares [], offers [].
  inheritanceTrustsSilver?: Record<number, number>;
  assetShares?: AssetShareRecord[];
  shareOffers?: ShareOffer[];
}

export interface InheritancePassResult<S extends InheritanceStateSlice> {
  state: S;
  settled: EstateRecord[];
  newFaxes: OfficeFax[];
  ledgerItems: { kind: LedgerKind; amount: number; labelAr: string }[];
  releasedTrusts: { citizenId: number; amount: number }[];
  totalToHeirs: number;
  totalToPalace: number;
  newGraves: number;
  visitsMade: number;
  unburied: number;
}

// ---------------------------------------------------------------------------
// Heirs & heir choice (E2)
// ---------------------------------------------------------------------------

export interface HeirCandidate {
  citizen: Citizen;
  relationAr: string;
  /** 'spouse' | 'father' | 'mother' | 'child' — construction order matters for ties. */
  kind: 'spouse' | 'father' | 'mother' | 'child';
}

/** The deceased's CLOSE living family (spouse, parents, children) —
 *  B29 keeps this only for the primary-heir display choice and the
 *  outfit distribution order. The faraid distribution itself uses
 *  deriveFaraidKinship below, which spans the full heir classes. */
export function computeHeirs(
  record: DeceasedRecord,
  livingCitizens: readonly Citizen[]
): HeirCandidate[] {
  const byId = new Map<number, Citizen>();
  for (const c of livingCitizens) byId.set(c.id, c);
  const heirs: HeirCandidate[] = [];

  if (record.spouseId !== null) {
    const spouse = byId.get(record.spouseId);
    if (spouse) {
      heirs.push({
        citizen: spouse,
        relationAr: spouse.gender === 'f' ? 'الزوجة' : 'الزوج',
        kind: 'spouse',
      });
    }
  }
  for (const pid of new Set(record.parentIds)) {
    const parent = byId.get(pid);
    if (!parent) continue;
    heirs.push({
      citizen: parent,
      relationAr: parent.gender === 'f' ? 'الأم' : 'الأب',
      kind: parent.gender === 'f' ? 'mother' : 'father',
    });
  }
  const children = livingCitizens
    .filter(
      (c) => c.parentIds !== null && c.parentIds.includes(record.citizenId)
    )
    .sort((a, b) => a.id - b.id);
  for (const child of children) {
    heirs.push({
      citizen: child,
      relationAr: child.gender === 'f' ? 'الابنة' : 'الابن',
      kind: 'child',
    });
  }
  return heirs;
}

/**
 * The manager-choice score for AssetShare وكيل selection (B29): the
 * heir-choice rule applied to ANY shareholder, from real fields
 * only. Used through assetShares.pickShareManager.
 */
export function shareManagerScore(c: Citizen, totalMonths: number): number {
  const age = ageYears(c, totalMonths);
  let score = 0;
  if (age >= INHERITANCE_ADULT_AGE) score += 1000;
  score += Math.floor(c.attrs?.intelligence ?? 0);
  score += Math.floor((c.attrs?.social ?? 0) / 2);
  score += Math.max(0, Math.floor(c.opinionOfKing ?? 0));
  if (c.jobCubeId !== null && c.jobCubeId !== undefined) score += 10;
  score += Math.floor(age / 2);
  return score;
}

/** The heir-choice score (plan §17.ثالثًا), from real fields only. */
export function heirChoiceScore(
  heir: HeirCandidate,
  totalMonths: number,
  eldestChildId: number | null
): number {
  const c = heir.citizen;
  const age = ageYears(c, totalMonths);
  let score = 0;
  if (age >= INHERITANCE_ADULT_AGE) score += 1000;
  score += Math.floor(c.attrs?.intelligence ?? 0);
  score += Math.floor((c.attrs?.social ?? 0) / 2);
  score += Math.max(0, Math.floor(c.opinionOfKing ?? 0));
  if (c.jobCubeId !== null && c.jobCubeId !== undefined) score += 10;
  score += Math.floor(age / 2);
  if (heir.kind === 'child' && eldestChildId !== null && c.id === eldestChildId) {
    score += 25;
  }
  return score;
}

function eldestChildIdOf(heirs: readonly HeirCandidate[]): number | null {
  let best: Citizen | null = null;
  for (const h of heirs) {
    if (h.kind !== 'child') continue;
    if (
      best === null ||
      h.citizen.birthMonth < best.birthMonth ||
      (h.citizen.birthMonth === best.birthMonth && h.citizen.id < best.id)
    ) {
      best = h.citizen;
    }
  }
  return best ? best.id : null;
}

/** Ranked heirs: score desc, then earlier birthMonth, then lower id. */
export function rankHeirs(
  heirs: readonly HeirCandidate[],
  totalMonths: number
): HeirCandidate[] {
  const eldest = eldestChildIdOf(heirs);
  return [...heirs].sort((a, b) => {
    const sa = heirChoiceScore(a, totalMonths, eldest);
    const sb = heirChoiceScore(b, totalMonths, eldest);
    if (sb !== sa) return sb - sa;
    if (a.citizen.birthMonth !== b.citizen.birthMonth) {
      return a.citizen.birthMonth - b.citizen.birthMonth;
    }
    return a.citizen.id - b.citizen.id;
  });
}

/**
 * The primary heir: chosen among the CHILDREN by the heir-choice rule
 * (the plan's heir selection is about the children); with no living
 * children it falls to the spouse, then the father, then the mother.
 */
export function choosePrimaryHeir(
  heirs: readonly HeirCandidate[],
  totalMonths: number
): HeirCandidate | null {
  if (heirs.length === 0) return null;
  const ranked = rankHeirs(heirs, totalMonths);
  const child = ranked.find((h) => h.kind === 'child');
  if (child) return child;
  return (
    ranked.find((h) => h.kind === 'spouse') ??
    ranked.find((h) => h.kind === 'father') ??
    ranked.find((h) => h.kind === 'mother') ??
    null
  );
}

/**
 * The classic-family manager candidate: the primary heir when adult,
 * else the highest-ranked ADULT close heir, else null. B29 note: the
 * actual وكيل of a shared asset is chosen by pickShareManager over
 * ALL shareholders; this helper remains for the outfit order and as
 * the record's fallback manager display.
 */
export function chooseCustodian(
  heirs: readonly HeirCandidate[],
  totalMonths: number
): HeirCandidate | null {
  const primary = choosePrimaryHeir(heirs, totalMonths);
  if (
    primary &&
    ageYears(primary.citizen, totalMonths) >= INHERITANCE_ADULT_AGE
  ) {
    return primary;
  }
  const ranked = rankHeirs(heirs, totalMonths);
  return (
    ranked.find(
      (h) => ageYears(h.citizen, totalMonths) >= INHERITANCE_ADULT_AGE
    ) ?? null
  );
}

// ---------------------------------------------------------------------------
// Faraid kinship derivation (B29) — the full heir classes, derived
// from recorded parentIds chains over the living registry UNION the
// eternal record. Only LIVING citizens can be heirs; lineage links
// may pass through the dead (a son's children inherit through their
// dead father). Documented approximation (faraid.ts header): a
// sibling sharing exactly one RECORDED parent is classified by that
// parent (full records make this case rare: births record both).
// ---------------------------------------------------------------------------

export function deriveFaraidKinship(
  record: DeceasedRecord,
  livingCitizens: readonly Citizen[],
  eternalRecord: readonly DeceasedRecord[]
): FaraidKinship {
  const livingById = new Map<number, Citizen>();
  for (const c of livingCitizens) livingById.set(c.id, c);
  const deadById = new Map<number, DeceasedRecord>();
  for (const r of eternalRecord) deadById.set(r.citizenId, r);

  const genderOf = (id: number): 'm' | 'f' | null =>
    livingById.get(id)?.gender ?? deadById.get(id)?.gender ?? null;
  const parentIdsOf = (id: number): readonly number[] =>
    livingById.get(id)?.parentIds ?? deadById.get(id)?.parentIds ?? [];
  const isLiving = (id: number): boolean => livingById.has(id);
  /** Living children of a (living or dead) person, by id order. */
  const livingChildrenOf = (id: number): Citizen[] =>
    livingCitizens
      .filter((c) => c.parentIds !== null && c.parentIds.includes(id))
      .sort((a, b) => a.id - b.id);
  /** Dead children of a person (from the eternal record). */
  const deadChildrenOf = (id: number): DeceasedRecord[] =>
    eternalRecord
      .filter((r) => r.parentIds.includes(id) && !livingById.has(r.citizenId))
      .sort((a, b) => a.citizenId - b.citizenId);

  const kin: FaraidKinship = {
    husbandId: null,
    wifeIds: [],
    sonIds: [],
    daughterIds: [],
    sonSonIds: [],
    sonDaughterIds: [],
    fatherId: null,
    motherId: null,
    grandfatherId: null,
    grandmothers: [],
    fullBrotherIds: [],
    fullSisterIds: [],
    paternalBrotherIds: [],
    paternalSisterIds: [],
    maternalBrotherIds: [],
    maternalSisterIds: [],
    fullNephewIds: [],
    paternalNephewIds: [],
    fullUncleIds: [],
    paternalUncleIds: [],
    fullUncleSonIds: [],
    paternalUncleSonIds: [],
  };

  // Spouse (the game records at most one).
  if (record.spouseId !== null && isLiving(record.spouseId)) {
    if (genderOf(record.spouseId) === 'm') kin.husbandId = record.spouseId;
    else kin.wifeIds.push(record.spouseId);
  }

  // Parents.
  let fatherId: number | null = null;
  let motherId: number | null = null;
  for (const pid of new Set(record.parentIds)) {
    const g = genderOf(pid);
    if (g === 'm' && fatherId === null) fatherId = pid;
    else if (g === 'f' && motherId === null) motherId = pid;
  }
  if (fatherId !== null && isLiving(fatherId)) kin.fatherId = fatherId;
  if (motherId !== null && isLiving(motherId)) kin.motherId = motherId;

  // Children, and a DEAD son's children (through him).
  for (const child of livingChildrenOf(record.citizenId)) {
    if (child.gender === 'm') kin.sonIds.push(child.id);
    else kin.daughterIds.push(child.id);
  }
  for (const deadSon of deadChildrenOf(record.citizenId)) {
    if (deadSon.gender !== 'm') continue;
    for (const gc of livingChildrenOf(deadSon.citizenId)) {
      if (gc.gender === 'm') kin.sonSonIds.push(gc.id);
      else kin.sonDaughterIds.push(gc.id);
    }
  }

  // Grandfather: nearest LIVING male up the father's male line.
  if (fatherId !== null) {
    let current: number | null = fatherId;
    for (let step = 0; step < 4 && current !== null; step++) {
      const maleParent: number | null =
        parentIdsOf(current).find((pid) => genderOf(pid) === 'm') ?? null;
      if (maleParent === null) break;
      if (isLiving(maleParent)) {
        kin.grandfatherId = maleParent;
        break;
      }
      current = maleParent;
    }
  }

  // Grandmothers: nearest living female up each line (cap 4 steps).
  const nearestLivingFemaleUp = (startId: number | null): number | null => {
    let current = startId;
    for (let step = 0; step < 4 && current !== null; step++) {
      const femaleParent =
        parentIdsOf(current).find((pid) => genderOf(pid) === 'f') ?? null;
      if (femaleParent === null) return null;
      if (isLiving(femaleParent)) return femaleParent;
      current = femaleParent;
    }
    return null;
  };
  const maternalGm = nearestLivingFemaleUp(motherId);
  if (maternalGm !== null) kin.grandmothers.push({ id: maternalGm, line: 'maternal' });
  const paternalGm = nearestLivingFemaleUp(fatherId);
  if (paternalGm !== null) kin.grandmothers.push({ id: paternalGm, line: 'paternal' });
  if (fatherId !== null) {
    const fathersFather =
      parentIdsOf(fatherId).find((pid) => genderOf(pid) === 'm') ?? null;
    const grandPaternalGm = nearestLivingFemaleUp(fathersFather);
    if (grandPaternalGm !== null) {
      kin.grandmothers.push({ id: grandPaternalGm, line: 'grandPaternal' });
    }
  }

  // Sibling classification against the deceased's recorded parents.
  const deceasedParents = new Set<number>(record.parentIds);
  type SiblingClass = 'full' | 'paternal' | 'maternal' | null;
  const classifySibling = (parentIds: readonly number[]): SiblingClass => {
    const shared = parentIds.filter((pid) => deceasedParents.has(pid));
    if (shared.length === 0) return null;
    const sharesFather = fatherId !== null && shared.includes(fatherId);
    const sharesMother = motherId !== null && shared.includes(motherId);
    if (sharesFather && sharesMother) return 'full';
    if (fatherId !== null && motherId !== null) {
      return sharesFather ? 'paternal' : 'maternal';
    }
    // Only one parent recorded for the deceased: classify by that
    // parent (documented approximation).
    if (sharesFather) return 'paternal';
    if (sharesMother) return 'maternal';
    // Shared a parent who is neither identified father nor mother
    // (gender unknown): treat as full — the closest recorded truth.
    return 'full';
  };
  const brotherIds: { id: number; cls: 'full' | 'paternal' }[] = [];
  for (const c of livingCitizens) {
    if (c.id === record.citizenId || c.parentIds === null) continue;
    const cls = classifySibling(c.parentIds);
    if (cls === null) continue;
    if (c.gender === 'm') {
      if (cls === 'full') kin.fullBrotherIds.push(c.id);
      else if (cls === 'paternal') kin.paternalBrotherIds.push(c.id);
      else kin.maternalBrotherIds.push(c.id);
      if (cls !== 'maternal') brotherIds.push({ id: c.id, cls });
    } else {
      if (cls === 'full') kin.fullSisterIds.push(c.id);
      else if (cls === 'paternal') kin.paternalSisterIds.push(c.id);
      else kin.maternalSisterIds.push(c.id);
    }
  }
  // Dead brothers count for nephews (their sons inherit behind them).
  for (const r of eternalRecord) {
    if (r.citizenId === record.citizenId || livingById.has(r.citizenId)) continue;
    if (r.gender !== 'm') continue;
    const cls = classifySibling(r.parentIds);
    if (cls === 'full' || cls === 'paternal') {
      brotherIds.push({ id: r.citizenId, cls });
    }
  }
  for (const b of brotherIds) {
    for (const nephew of livingChildrenOf(b.id)) {
      if (nephew.gender !== 'm') continue;
      if (b.cls === 'full') kin.fullNephewIds.push(nephew.id);
      else kin.paternalNephewIds.push(nephew.id);
    }
  }

  // Uncles: the father's brothers, classified against the FATHER's
  // recorded parents; then their living sons.
  if (fatherId !== null) {
    const fatherParents = new Set<number>(parentIdsOf(fatherId));
    const fgf = parentIdsOf(fatherId).find((pid) => genderOf(pid) === 'm') ?? null;
    const fgm = parentIdsOf(fatherId).find((pid) => genderOf(pid) === 'f') ?? null;
    const classifyUncle = (parentIds: readonly number[]): 'full' | 'paternal' | null => {
      const shared = parentIds.filter((pid) => fatherParents.has(pid));
      if (shared.length === 0) return null;
      const sharesF = fgf !== null && shared.includes(fgf);
      const sharesM = fgm !== null && shared.includes(fgm);
      if (sharesF && sharesM) return 'full';
      if (fgf !== null && fgm !== null) return sharesF ? 'paternal' : null;
      return sharesF ? 'paternal' : 'full';
    };
    const uncleIds: { id: number; cls: 'full' | 'paternal' }[] = [];
    for (const c of livingCitizens) {
      if (c.id === fatherId || c.parentIds === null || c.gender !== 'm') continue;
      const cls = classifyUncle(c.parentIds);
      if (cls === null) continue;
      if (cls === 'full') kin.fullUncleIds.push(c.id);
      else kin.paternalUncleIds.push(c.id);
      uncleIds.push({ id: c.id, cls });
    }
    for (const r of eternalRecord) {
      if (r.citizenId === fatherId || livingById.has(r.citizenId)) continue;
      if (r.gender !== 'm') continue;
      const cls = classifyUncle(r.parentIds);
      if (cls !== null) uncleIds.push({ id: r.citizenId, cls });
    }
    for (const u of uncleIds) {
      for (const cousin of livingChildrenOf(u.id)) {
        if (cousin.gender !== 'm') continue;
        if (u.cls === 'full') kin.fullUncleSonIds.push(cousin.id);
        else kin.paternalUncleSonIds.push(cousin.id);
      }
    }
  }

  // Deterministic id order inside every class.
  const sortIds = (arr: number[]) => arr.sort((a, b) => a - b);
  sortIds(kin.wifeIds);
  sortIds(kin.sonIds);
  sortIds(kin.daughterIds);
  sortIds(kin.sonSonIds);
  sortIds(kin.sonDaughterIds);
  sortIds(kin.fullBrotherIds);
  sortIds(kin.fullSisterIds);
  sortIds(kin.paternalBrotherIds);
  sortIds(kin.paternalSisterIds);
  sortIds(kin.maternalBrotherIds);
  sortIds(kin.maternalSisterIds);
  sortIds(kin.fullNephewIds);
  sortIds(kin.paternalNephewIds);
  sortIds(kin.fullUncleIds);
  sortIds(kin.paternalUncleIds);
  sortIds(kin.fullUncleSonIds);
  sortIds(kin.paternalUncleSonIds);
  return kin;
}

// ---------------------------------------------------------------------------
// Cemetery helpers (E4)
// ---------------------------------------------------------------------------

export function cemeteryPlotCubes(cubes: readonly Cube[]): Cube[] {
  return cubes
    .filter(
      (c) =>
        c.owner === 'player' &&
        (c.themeId === 'cemetery' || c.secondThemeId === 'cemetery')
    )
    .sort((a, b) => a.id - b.id);
}

export interface CemeteryStats {
  plots: number;
  capacity: number;
  buried: number;
  queued: number;
  totalVisits: number;
}

export function getCemeteryStats(
  cemetery: CemeteryState,
  cubes: readonly Cube[]
): CemeteryStats {
  const plots = cemeteryPlotCubes(cubes).length;
  let buried = 0;
  let totalVisits = 0;
  for (const g of cemetery.graves) {
    if (g.cubeId !== null) buried += 1;
    totalVisits += g.visits;
  }
  return {
    plots,
    capacity: plots * GRAVES_PER_CEMETERY_PLOT,
    buried,
    queued: cemetery.graves.length - buried,
    totalVisits,
  };
}

export function getGraveForCitizen(
  cemetery: CemeteryState,
  citizenId: number
): GraveRecord | null {
  return cemetery.graves.find((g) => g.citizenId === citizenId) ?? null;
}

/**
 * The grave grid inside one cemetery plot: 5 columns × 6 rows = 30
 * slots, in the building's local frame (the 3D layer renders slot N at
 * exactly this offset — data and stones can never disagree).
 */
export function graveSlotLocalOffset(slot: number): { dx: number; dz: number } {
  const s = Math.max(0, Math.min(GRAVES_PER_CEMETERY_PLOT - 1, Math.trunc(slot)));
  const col = s % 5;
  const row = Math.floor(s / 5);
  return { dx: (col - 2) * 1.45, dz: (row - 2.5) * 1.15 - 0.2 };
}

export function getEstateForCitizen(
  estates: readonly EstateRecord[],
  citizenId: number
): EstateRecord | null {
  return estates.find((e) => e.citizenId === citizenId) ?? null;
}

export interface InheritanceReceived {
  fromCitizenId: number;
  fromName: string;
  relationAr: string;
  gold: number;
  inTrust: boolean;
  cubeIds: number[];
  outfitCount: number;
  settledMonth: number;
}

/** Everything one living citizen has ever inherited (CitizenCard truth). */
export function getInheritanceReceivedBy(
  estates: readonly EstateRecord[],
  citizenId: number
): InheritanceReceived[] {
  const out: InheritanceReceived[] = [];
  for (const e of estates) {
    for (const s of e.shares) {
      if (s.heirId !== citizenId) continue;
      out.push({
        fromCitizenId: e.citizenId,
        fromName: e.name,
        relationAr: s.relationAr,
        gold: s.gold,
        inTrust: s.inTrust,
        cubeIds: [...s.cubeIds],
        outfitCount: s.outfitCount,
        settledMonth: e.settledMonth,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Hydrate sanitizers — corrupt data never invents an estate, a grave or
// a trust. An estate/grave must join to the eternal record; a trust must
// belong to a living citizen and can never exceed the palace's held
// custody in total.
// ---------------------------------------------------------------------------

function cleanInt(v: unknown, min: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v)
    ? Math.max(min, Math.floor(v))
    : fallback;
}

export function sanitizeEstatesOnHydrate(
  raw: unknown,
  eternalRecord: readonly DeceasedRecord[]
): EstateRecord[] {
  if (!Array.isArray(raw)) return [];
  const deadIds = new Set(eternalRecord.map((r) => r.citizenId));
  const seen = new Set<number>();
  const out: EstateRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<EstateRecord>;
    const citizenId = cleanInt(e.citizenId, 1, 0);
    if (citizenId < 1 || !deadIds.has(citizenId) || seen.has(citizenId)) {
      continue;
    }
    if (typeof e.name !== 'string' || e.name.trim().length === 0) continue;
    const shares: EstateShare[] = [];
    if (Array.isArray(e.shares)) {
      for (const rawShare of e.shares) {
        if (!rawShare || typeof rawShare !== 'object') continue;
        const s = rawShare as Partial<EstateShare>;
        const heirId = cleanInt(s.heirId, 1, 0);
        if (heirId < 1 || heirId === citizenId) continue;
        const shareGold = cleanAmount(s.gold);
        shares.push({
          heirId,
          relationAr:
            typeof s.relationAr === 'string' && s.relationAr.length > 0
              ? s.relationAr
              : 'وارث',
          weight: cleanInt(s.weight, 0, 0),
          // Tier 3 (E2): share gold is a gold account — capped.
          gold: shareGold,
          // B29: exact silver; a legacy (pre-faraid) record's silver
          // is exactly its gold x 100 — no fraction is invented.
          silver:
            typeof s.silver === 'number' && Number.isFinite(s.silver)
              ? Math.max(0, Math.trunc(s.silver))
              : shareGold * SILVER_PER_GOLD,
          fractionNum: cleanInt(s.fractionNum, 0, 0),
          fractionDen: Math.max(1, cleanInt(s.fractionDen, 0, 1)),
          inTrust: Boolean(s.inTrust),
          cubeIds: Array.isArray(s.cubeIds)
            ? s.cubeIds
                .filter(
                  (x): x is number =>
                    typeof x === 'number' && Number.isFinite(x) && x >= 0
                )
                .map((x) => Math.trunc(x))
            : [],
          outfitCount: cleanInt(s.outfitCount, 0, 0),
        });
      }
    }
    seen.add(citizenId);
    out.push({
      citizenId,
      name: e.name,
      deathMonth: cleanInt(e.deathMonth, 0, 0),
      settledMonth: cleanInt(e.settledMonth, 0, 0),
      goldFromWealth: cleanAmount(e.goldFromWealth),
      trustFoldedGold: cleanAmount(e.trustFoldedGold),
      liquidationGold: cleanAmount(e.liquidationGold),
      // Tier 3 (E8, RED-14): goldTotal is NEVER trusted from the save —
      // it is recomputed from its components, restoring the module's
      // own documented invariant (goldTotal = the three sources).
      goldTotal:
        cleanAmount(e.goldFromWealth) +
        cleanAmount(e.trustFoldedGold) +
        cleanAmount(e.liquidationGold),
      // B29 faraid pipeline fields (legacy records: pool = goldTotal
      // x 100 exactly; the pre-faraid stages honestly read 0).
      funeralSilver: cleanInt(e.funeralSilver, 0, 0),
      debtsSilver: cleanInt(e.debtsSilver, 0, 0),
      wasiyyaSilver: cleanInt(e.wasiyyaSilver, 0, 0),
      poolSilver:
        typeof e.poolSilver === 'number' && Number.isFinite(e.poolSilver)
          ? Math.max(0, Math.trunc(e.poolSilver))
          : (cleanAmount(e.goldFromWealth) +
              cleanAmount(e.trustFoldedGold) +
              cleanAmount(e.liquidationGold)) *
            SILVER_PER_GOLD,
      toPalaceSilver:
        typeof e.toPalaceSilver === 'number' && Number.isFinite(e.toPalaceSilver)
          ? Math.max(0, Math.trunc(e.toPalaceSilver))
          : cleanAmount(e.toPalace) * SILVER_PER_GOLD,
      awlApplied: Boolean(e.awlApplied),
      raddApplied: Boolean(e.raddApplied),
      primaryHeirId:
        typeof e.primaryHeirId === 'number' &&
        Number.isFinite(e.primaryHeirId) &&
        e.primaryHeirId >= 1
          ? Math.trunc(e.primaryHeirId)
          : null,
      custodianId:
        typeof e.custodianId === 'number' &&
        Number.isFinite(e.custodianId) &&
        e.custodianId >= 1
          ? Math.trunc(e.custodianId)
          : null,
      shares,
      toPalace: cleanAmount(e.toPalace),
      outfitsDonated: cleanInt(e.outfitsDonated, 0, 0),
      homeCubeId:
        typeof e.homeCubeId === 'number' &&
        Number.isFinite(e.homeCubeId) &&
        e.homeCubeId >= 0
          ? Math.trunc(e.homeCubeId)
          : null,
    });
  }
  return out.length > MAX_ESTATE_RECORDS
    ? out.slice(out.length - MAX_ESTATE_RECORDS)
    : out;
}

export function sanitizeCemeteryOnHydrate(
  raw: unknown,
  eternalRecord: readonly DeceasedRecord[]
): CemeteryState {
  if (!raw || typeof raw !== 'object') return { graves: [] };
  const data = raw as Partial<CemeteryState>;
  if (!Array.isArray(data.graves)) return { graves: [] };
  const deadIds = new Set(eternalRecord.map((r) => r.citizenId));
  const seen = new Set<number>();
  const graves: GraveRecord[] = [];
  for (const item of data.graves) {
    if (!item || typeof item !== 'object') continue;
    const g = item as Partial<GraveRecord>;
    const citizenId = cleanInt(g.citizenId, 1, 0);
    if (citizenId < 1 || !deadIds.has(citizenId) || seen.has(citizenId)) {
      continue;
    }
    const cubeId =
      typeof g.cubeId === 'number' && Number.isFinite(g.cubeId) && g.cubeId >= 0
        ? Math.trunc(g.cubeId)
        : null;
    // A grave without a plot has no slot and no burial month — by force,
    // so the record can never claim a burial that did not happen.
    const slot =
      cubeId !== null &&
      typeof g.slot === 'number' &&
      Number.isFinite(g.slot) &&
      g.slot >= 0 &&
      g.slot < GRAVES_PER_CEMETERY_PLOT
        ? Math.trunc(g.slot)
        : null;
    seen.add(citizenId);
    graves.push({
      citizenId,
      cubeId: slot !== null ? cubeId : null,
      slot,
      buriedMonth:
        slot !== null ? cleanInt(g.buriedMonth, 0, 0) : null,
      // Tier 3 (E8, RED-14): a display counter, capped like the rest.
      visits: Math.min(MAX_GRAVE_VISITS, cleanInt(g.visits, 0, 0)),
      lastVisitMonth:
        typeof g.lastVisitMonth === 'number' &&
        Number.isFinite(g.lastVisitMonth) &&
        g.lastVisitMonth >= 0
          ? Math.trunc(g.lastVisitMonth)
          : null,
    });
  }
  return { graves };
}

export function sanitizeTrustsOnHydrate(
  raw: unknown,
  citizens: readonly Citizen[],
  heldEstates: number,
  estates?: readonly EstateRecord[]
): Record<number, number> {
  if (!raw || typeof raw !== 'object') return {};
  const livingIds = new Set(citizens.map((c) => c.id));
  let cap = Math.max(0, Math.floor(heldEstates));
  // Mega-audit Tier 3 (E2, RED-11): heldEstates alone is forgeable
  // together with the palace gold, laundering trust backing from
  // nothing. When the hydrated estate records are available, real
  // backing is ALSO required: cumulative trusts may not exceed the
  // gold actually sitting in in-trust estate shares.
  if (estates) {
    let backed = 0;
    for (const estate of estates) {
      for (const share of estate.shares) {
        if (share.inTrust) backed += share.gold;
      }
    }
    cap = Math.min(cap, backed);
  }
  const entries: [number, number][] = [];
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 1 || !livingIds.has(id)) continue;
    const amount = cleanInt(value, 0, 0);
    if (amount > 0) entries.push([id, amount]);
  }
  entries.sort((a, b) => a[0] - b[0]);
  const out: Record<number, number> = {};
  let cumulative = 0;
  for (const [id, amount] of entries) {
    if (cumulative + amount > cap) continue; // stays legacy palace custody
    cumulative += amount;
    out[id] = amount;
  }
  return out;
}

/**
 * B29: the SILVER trust sanitizer — the canonical trust store. Same
 * discipline as the gold one (RED-11): a trust belongs to a living
 * citizen, and cumulative trusts may exceed neither the palace's
 * real custody (heldEstates x 100 + its silver purse) nor the silver
 * actually sitting in in-trust estate shares.
 */
export function sanitizeTrustsSilverOnHydrate(
  raw: unknown,
  citizens: readonly Citizen[],
  custodySilver: number,
  estates?: readonly EstateRecord[]
): Record<number, number> {
  if (!raw || typeof raw !== 'object') return {};
  const livingIds = new Set(citizens.map((c) => c.id));
  let cap = Math.max(0, Math.floor(custodySilver));
  if (estates) {
    let backed = 0;
    for (const estate of estates) {
      for (const share of estate.shares) {
        if (share.inTrust) backed += Math.max(0, Math.trunc(share.silver ?? 0));
      }
    }
    cap = Math.min(cap, backed);
  }
  const entries: [number, number][] = [];
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 1 || !livingIds.has(id)) continue;
    const amount =
      typeof value === 'number' && Number.isFinite(value)
        ? Math.max(0, Math.trunc(value))
        : 0;
    if (amount > 0) entries.push([id, amount]);
  }
  entries.sort((a, b) => a[0] - b[0]);
  const out: Record<number, number> = {};
  let cumulative = 0;
  for (const [id, amount] of entries) {
    if (cumulative + amount > cap) continue; // stays legacy palace custody
    cumulative += amount;
    out[id] = amount;
  }
  return out;
}

// ---------------------------------------------------------------------------
// The pass (E1–E6). Runs inside the monthly processor right after deaths
// (step a3) — BEFORE the emigrated-owner cleanup at (f), so an inherited
// business is never mistaken for an abandoned one.
// ---------------------------------------------------------------------------

interface MutableInheritance {
  citizens: Citizen[];
  cubes: Cube[];
  privateAds: PrivateAd[];
  palaceOfPeople: PalaceOfPeople;
  citizenWealth: number;
  gold: number;
  ledger: LedgerEntry[];
  estates: EstateRecord[];
  graves: GraveRecord[];
  trusts: Record<number, number>;
  trustsSilver: Record<number, number>;
  assetShares: AssetShareRecord[];
  shareOffers: ShareOffer[];
}

function cloneCitizenForEdit(
  m: MutableInheritance,
  byId: Map<number, Citizen>,
  id: number
): Citizen | null {
  const existing = byId.get(id);
  if (!existing) return null;
  const copy: Citizen = {
    ...existing,
    attrs: { ...existing.attrs },
    wardrobe: existing.wardrobe
      ? {
          outfits: existing.wardrobe.outfits.map((o) => ({ ...o })),
          current: existing.wardrobe.current,
        }
      : undefined,
  };
  byId.set(id, copy);
  m.citizens = m.citizens.map((c) => (c.id === id ? copy : c));
  return copy;
}

/** Release a dead/abandoned owner's workers & ads — mirrors
 *  cleanupEmigratedPrivateOwners exactly, for plots the estate reverts. */
function releaseDeadOwnerPlots(
  m: MutableInheritance,
  byId: Map<number, Citizen>,
  deceasedId: number,
  plotIds: ReadonlySet<number>,
  totalMonths: number
): void {
  m.cubes = m.cubes.map((cube) =>
    plotIds.has(cube.id)
      ? {
          ...cube,
          privateOwnerId: null,
          privateIntendedTheme: null,
          privateBuildRetries: 0,
        }
      : cube
  );
  for (const c of [...byId.values()]) {
    if (c.employerId === deceasedId) {
      const copy = cloneCitizenForEdit(m, byId, c.id);
      if (!copy) continue;
      copy.jobCubeId = null;
      copy.jobSlot = null;
      copy.jobThemeId = null;
      copy.employerId = null;
      if (ageYears(copy, totalMonths) >= 14) {
        copy.cvFiled = true;
        copy.cvFiledMonth = totalMonths;
      }
    }
  }
  m.privateAds = m.privateAds.filter((ad) => ad.ownerId !== deceasedId);
}

export function runInheritancePass<S extends InheritanceStateSlice>(
  state: S,
  deaths: readonly DeceasedRecord[],
  totalMonths: number,
  rng: () => number = Math.random
): InheritancePassResult<S> {
  const month = Math.max(0, Math.trunc(totalMonths));
  // B29 trust fold: the silver store is canonical. A slice carrying
  // only the LEGACY gold trusts (a pre-B29 state) folds them in once
  // at x100; a slice carrying silver trusts uses them as-is (its gold
  // field is then just the CitizenCard mirror and is NOT re-folded).
  const trustsSilverInit: Record<number, number> = {};
  if (state.inheritanceTrustsSilver) {
    for (const [k, v] of Object.entries(state.inheritanceTrustsSilver)) {
      const amt = Math.max(0, Math.trunc(v));
      if (amt > 0) trustsSilverInit[Number(k)] = amt;
    }
  } else {
    for (const [k, v] of Object.entries(state.inheritanceTrusts)) {
      const amt = Math.max(0, Math.floor(v)) * SILVER_PER_GOLD;
      if (amt > 0) trustsSilverInit[Number(k)] = amt;
    }
  }
  const m: MutableInheritance = {
    citizens: state.citizens,
    cubes: state.cubes,
    privateAds: state.privateAds,
    palaceOfPeople: {
      ...state.palaceOfPeople,
      gold: Math.max(0, Math.floor(state.palaceOfPeople.gold)),
      heldEstates: Math.max(0, Math.floor(state.palaceOfPeople.heldEstates ?? 0)),
      silver: Math.max(
        0,
        Math.min(99, Math.trunc(state.palaceOfPeople.silver ?? 0))
      ),
    },
    citizenWealth: state.citizenWealth,
    gold: state.gold,
    ledger: state.ledger,
    estates: [...state.estates],
    graves: state.cemetery.graves.map((g) => ({ ...g })),
    trusts: {},
    trustsSilver: trustsSilverInit,
    assetShares: (state.assetShares ?? []).map((r) => ({
      ...r,
      shares: r.shares.map((s) => ({ ...s })),
    })),
    shareOffers: [...(state.shareOffers ?? [])],
  };
  const byId = new Map<number, Citizen>();
  for (const c of m.citizens) byId.set(c.id, c);

  const settled: EstateRecord[] = [];
  const ledgerItems: InheritancePassResult<S>['ledgerItems'] = [];
  let totalToHeirs = 0;
  let totalToPalace = 0;
  let newGraves = 0;

  const settledIds = new Set(m.estates.map((e) => e.citizenId));
  const graveIds = new Set(m.graves.map((g) => g.citizenId));

  // ---- E1/E2/E3: settle each new Prompt-11 death exactly once --------
  for (const record of deaths) {
    if (record.estateOutfits === undefined) continue; // pre-11: never retroactive
    if (settledIds.has(record.citizenId)) continue; // idempotent receipt

    const livingNow = [...byId.values()];
    const classicHeirs = computeHeirs(record, livingNow);
    const primary = choosePrimaryHeir(classicHeirs, month);

    // B29: the faraid engine decides every share — exact fractions
    // over the full kinship, not the old spouse/parents/children
    // weights.
    const kin = deriveFaraidKinship(record, livingNow, state.eternalRecord);
    const faraid = computeFaraidShares(kin);
    const heirFractions = faraid.shares;
    const hasHeirs = heirFractions.length > 0;

    // The deceased's own unclaimed trust folds into his estate — in
    // silver now (his shares were silver-exact).
    const trustFoldedSilver = Math.max(
      0,
      Math.trunc(m.trustsSilver[record.citizenId] ?? 0)
    );
    if (trustFoldedSilver > 0) delete m.trustsSilver[record.citizenId];
    const trustFoldedGold = Math.floor(trustFoldedSilver / SILVER_PER_GOLD);

    const goldFromWealth = Math.max(0, Math.floor(record.estateAmount));
    const plots = m.cubes
      .filter(
        (c) => c.owner === 'player' && c.privateOwnerId === record.citizenId
      )
      .sort((a, b) => a.id - b.id);
    const plotIds = new Set(plots.map((p) => p.id));
    const homeCube =
      record.homeCubeId !== null
        ? (m.cubes.find((c) => c.id === record.homeCubeId) ?? null)
        : null;

    // The distributable pool, exact in silver. B29 abolished the
    // minors-only liquidation: indivisible assets vest as shares, so
    // no palace buyout money enters the pool (liquidationGold = 0).
    const liquidationGold = 0;
    let poolSilver = goldFromWealth * SILVER_PER_GOLD + trustFoldedSilver;
    // Defensive cap: an estate can never pay out more than the palace
    // actually holds in custody (unreachable in honest play — deaths
    // deposit exactly estateAmount before this pass runs).
    const custodySilverNow =
      m.palaceOfPeople.heldEstates * SILVER_PER_GOLD +
      (m.palaceOfPeople.silver ?? 0);
    if (poolSilver > custodySilverNow) poolSilver = custodySilverNow;
    const goldTotal = goldFromWealth + trustFoldedGold + liquidationGold;

    const { perId: silverPerHeir, baytSilver } = silverByLargestRemainder(
      poolSilver,
      heirFractions,
      faraid.baytAlMal
    );
    const toPalaceSilver = baytSilver;
    const toPalace = Math.floor(toPalaceSilver / SILVER_PER_GOLD);

    // ---- Indivisible assets -> AssetShare fractions (B29) ----------
    let managerId: number | null = null;
    const managerCubeIds: number[] = [];
    const heirFractionList = heirFractions.map((s) => ({
      id: s.id,
      num: s.num,
      den: s.den,
    }));
    if (!hasHeirs) {
      // No heir at all: plots revert (workers/ads released), and his
      // entries in co-owned assets pass to BAYT AL-MAL — the record's
      // palace fraction grows by exactly what he held (no partner is
      // enriched by his death). A record left with no citizen entry
      // is a full reversion: it dies and the asset is the palace's.
      if (plots.length > 0) {
        releaseDeadOwnerPlots(m, byId, record.citizenId, plotIds, month);
      }
      m.assetShares = m.assetShares.flatMap((rec) => {
        if (shareOf(rec, record.citizenId).n === 0) return [rec];
        const next = redistributeShareOnDeath(rec, record.citizenId, [], FRAC_ONE);
        return next ? [next] : [];
      });
      m.shareOffers = m.shareOffers.filter((o) => o.sellerId !== record.citizenId);
    } else {
      // Whole plots he operated alone: a record is born carrying the
      // estate fractions — the heirs' shares plus the Bayt al-Mal
      // fraction, summing to exactly 1.
      for (const plot of plots) {
        m.assetShares.push({
          cubeId: plot.id,
          originCitizenId: record.citizenId,
          managerId: null,
          shares: heirFractionList.map((h) => ({
            citizenId: h.id,
            num: h.num,
            den: h.den,
          })),
          palaceNum: faraid.baytAlMal.n,
          palaceDen: faraid.baytAlMal.d,
          createdMonth: month,
        });
      }
      // Co-owned assets: his entry redistributes by HIS estate —
      // heirs take their fractions of it, its Bayt al-Mal part joins
      // the record's palace fraction (exact — still sums to 1).
      m.assetShares = m.assetShares.flatMap((rec) => {
        if (shareOf(rec, record.citizenId).n === 0) return [rec];
        const next = redistributeShareOnDeath(
          rec,
          record.citizenId,
          heirFractionList,
          faraid.baytAlMal
        );
        return next ? [next] : [];
      });
      // The family home: the first death in it creates its record.
      if (homeCube && !m.assetShares.some((r) => r.cubeId === homeCube.id)) {
        m.assetShares.push({
          cubeId: homeCube.id,
          originCitizenId: record.citizenId,
          managerId: null,
          shares: heirFractionList.map((h) => ({
            citizenId: h.id,
            num: h.num,
            den: h.den,
          })),
          palaceNum: faraid.baytAlMal.n,
          palaceDen: faraid.baytAlMal.d,
          createdMonth: month,
        });
      }
      // Protected residence right (Halal Committee ruling, file 3):
      // the widow living in the home, and minor heirs living in it,
      // are recorded as holders on the cube itself.
      if (homeCube) {
        const widow = classicHeirs.find(
          (h) =>
            h.kind === 'spouse' &&
            h.citizen.gender === 'f' &&
            h.citizen.homeCubeId === homeCube.id
        );
        const minorResidents = heirFractions
          .filter((s) => {
            const heirCitizen = byId.get(s.id);
            return (
              !!heirCitizen &&
              ageYears(heirCitizen, month) < INHERITANCE_ADULT_AGE &&
              heirCitizen.homeCubeId === homeCube.id
            );
          })
          .map((s) => s.id);
        const existing = homeCube.residenceRight ?? null;
        if (widow || minorResidents.length > 0 || existing) {
          const merged: ResidenceRight = {
            deceasedId: existing?.deceasedId ?? record.citizenId,
            widowId: existing?.widowId ?? (widow ? widow.citizen.id : null),
            minorIds: [
              ...new Set([...(existing?.minorIds ?? []), ...minorResidents]),
            ],
            sinceMonth: existing?.sinceMonth ?? month,
          };
          m.cubes = m.cubes.map((c) =>
            c.id === homeCube.id ? { ...c, residenceRight: merged } : c
          );
        }
      }
      // Manager (وكيل) succession for every business asset he
      // operated or managed: the highest-scored ADULT shareholder
      // takes the operator seat (privateOwnerId), workers keep their
      // jobs under the new employer, ads follow the asset. With no
      // adult shareholder the palace administers and the business
      // pauses (workers released, shares untouched).
      const affectedCubeIds = new Set<number>([...plotIds]);
      for (const rec of m.assetShares) {
        if (rec.managerId === record.citizenId) affectedCubeIds.add(rec.cubeId);
      }
      // The family home is never "operated": nobody manages a home,
      // its record's manager seat stays empty by design. If he held
      // the home plot as a private owner, that operator seat is
      // simply vacated — the house stays the family's home (E5).
      if (record.homeCubeId !== null) {
        affectedCubeIds.delete(record.homeCubeId);
        if (plotIds.has(record.homeCubeId)) {
          m.cubes = m.cubes.map((c) =>
            c.id === record.homeCubeId ? { ...c, privateOwnerId: null } : c
          );
        }
      }
      const pausedCubeIds = new Set<number>();
      for (const cubeId of affectedCubeIds) {
        const rec = m.assetShares.find((r) => r.cubeId === cubeId);
        const cube = m.cubes.find((c) => c.id === cubeId);
        if (!rec || !cube) continue;
        // Manager choice (plan §17 + B29 design): the PRIMARY heir
        // when he is an adult shareholder — the family's own order
        // first — else the highest-scored adult shareholder.
        let mgr = pickShareManager(
          rec,
          byId,
          (c) => shareManagerScore(c, month),
          month
        );
        if (
          primary &&
          ageYears(primary.citizen, month) >= INHERITANCE_ADULT_AGE &&
          shareOf(rec, primary.citizen.id).n > 0
        ) {
          mgr = primary.citizen.id;
        }
        rec.managerId = mgr;
        if (mgr !== null) {
          if (managerId === null) managerId = mgr;
          managerCubeIds.push(cubeId);
          m.cubes = m.cubes.map((c) =>
            c.id === cubeId ? { ...c, privateOwnerId: mgr } : c
          );
          for (const c of [...byId.values()]) {
            if (c.employerId === record.citizenId && c.jobCubeId === cubeId) {
              const copy = cloneCitizenForEdit(m, byId, c.id);
              if (copy) copy.employerId = mgr;
            }
          }
          m.privateAds = m.privateAds.map((ad) =>
            ad.ownerId === record.citizenId && ad.cubeId === cubeId
              ? { ...ad, ownerId: mgr }
              : ad
          );
        } else {
          pausedCubeIds.add(cubeId);
        }
      }
      if (pausedCubeIds.size > 0) {
        releaseDeadOwnerPlots(m, byId, record.citizenId, pausedCubeIds, month);
      }
    }

    // ---- Money: silver-exact faraid shares --------------------------
    const shares: EstateShare[] = heirFractions.map((s) => {
      const silverAmt = silverPerHeir.get(s.id) ?? 0;
      const heirCitizen = byId.get(s.id);
      return {
        heirId: s.id,
        relationAr: s.relationAr,
        weight: 0,
        gold: Math.floor(silverAmt / SILVER_PER_GOLD),
        silver: silverAmt,
        fractionNum: s.num,
        fractionDen: s.den,
        inTrust: heirCitizen
          ? ageYears(heirCitizen, month) < INHERITANCE_ADULT_AGE
          : false,
        cubeIds:
          managerId !== null && s.id === managerId ? [...managerCubeIds] : [],
        outfitCount: 0,
      };
    });

    // Pay adults through the audited ledger, silver-exactly: the
    // whole-gold part moves via transferGold; the sub-gold remainder
    // lands in the heir's wageSilver purse (rolling a whole gold into
    // his wealth when the purse overflows — that gold is part of his
    // remainder and moves through the same audited transfer). Palace
    // custody drops by the EXACT silver paid: heldEstates and the
    // palace silver purse are re-split from the custody total, so no
    // fraction is minted or lost. Minors' shares stay in custody as
    // silver trusts (never part of spendable wealth).
    const custodyBeforeSilver =
      m.palaceOfPeople.heldEstates * SILVER_PER_GOLD +
      (m.palaceOfPeople.silver ?? 0);
    const palaceTotalBeforeSilver =
      m.palaceOfPeople.gold * SILVER_PER_GOLD + (m.palaceOfPeople.silver ?? 0);
    const adultShares = shares.filter((s) => !s.inTrust && s.silver > 0);
    const adultSilverTotal = adultShares.reduce((sum, s) => sum + s.silver, 0);
    let paidOut = 0;
    let paidSilver = 0;
    if (adultSilverTotal > 0) {
      const goldParts = adultShares.map((s) => {
        const heirCitizen = byId.get(s.heirId);
        const rem = s.silver % SILVER_PER_GOLD;
        const rolled = creditCitizenSilver(heirCitizen?.wageSilver ?? 0, rem).gold;
        return {
          share: s,
          rem,
          gold: Math.floor(s.silver / SILVER_PER_GOLD) + rolled,
        };
      });
      const goldTotalParts = goldParts.reduce((sum, g) => sum + g.gold, 0);
      let txOk = true;
      if (goldTotalParts > 0) {
        const slice: GoldStateSlice = {
          gold: m.gold,
          citizens: m.citizens,
          citizenWealth: sumCitizenWealth(m.citizens),
          palaceOfPeople: m.palaceOfPeople,
          peoplesBank: state.peoplesBank,
          ledger: m.ledger,
          day: state.day,
        };
        const tx = transferGold(slice, {
          from: 'palace',
          to: 'citizens',
          amount: goldTotalParts,
          citizenShares: goldParts
            .filter((g) => g.gold > 0)
            .map((g) => ({ citizenId: g.share.heirId, amount: g.gold })),
          kind: 'gift',
          labelAr: `توزيع تركة — ${record.name}`,
          exact: true,
          logNonTreasury: true,
          day: state.day,
        });
        if (tx.ok) {
          paidOut = tx.moved;
          m.citizens = tx.state.citizens ?? m.citizens;
          m.ledger = tx.state.ledger;
          // The palace balance MUST come from the audited result too —
          // adopting citizens without it would mint the payout.
          m.palaceOfPeople = tx.state.palaceOfPeople;
          // Refresh the edit index: transferGold returned new objects.
          byId.clear();
          for (const c of m.citizens) byId.set(c.id, c);
        } else {
          txOk = false;
        }
      }
      if (txOk) {
        paidSilver = adultSilverTotal;
        for (const g of goldParts) {
          if (g.rem <= 0) continue;
          const copy = cloneCitizenForEdit(m, byId, g.share.heirId);
          if (copy) {
            copy.wageSilver = creditCitizenSilver(
              copy.wageSilver ?? 0,
              g.rem
            ).fraction;
          }
        }
      } else {
        // The audited path refused (cannot happen with the custody
        // cap above): keep every adult share in custody as a silver
        // trust rather than moving a single coin off-ledger.
        for (const s of adultShares) s.inTrust = true;
      }
    }
    let trustHeldSilver = 0;
    for (const s of shares) {
      if (!s.inTrust || s.silver <= 0) continue;
      m.trustsSilver[s.heirId] = (m.trustsSilver[s.heirId] ?? 0) + s.silver;
      trustHeldSilver += s.silver;
    }
    // Custody + total accounting in silver. The palace is ONE purse
    // (gold counter + silver fraction) with a custody earmark
    // (heldEstates gold + the silver fraction). Paying an heir's
    // sub-gold remainder into his wageSilver purse is funded by the
    // palace MAKING CHANGE inside its own purse — so after the
    // audited gold transfer, all three palace fields are re-derived
    // from the exact totals: total drops by exactly paidSilver;
    // custody drops by paidSilver plus the WHOLE-GOLD part of the
    // palace remainder (its fraction stays in the silver purse —
    // palace money either way, and custody is defined everywhere as
    // heldEstates x 100 + silver). Trust silver stays held.
    const toPalaceWholeSilver =
      toPalaceSilver - (toPalaceSilver % SILVER_PER_GOLD);
    const custodyAfterSilver = Math.max(
      0,
      custodyBeforeSilver - paidSilver - toPalaceWholeSilver
    );
    const palaceTotalAfterSilver = Math.max(
      0,
      palaceTotalBeforeSilver - paidSilver
    );
    const palaceSilverAfter = palaceTotalAfterSilver % SILVER_PER_GOLD;
    m.palaceOfPeople = {
      ...m.palaceOfPeople,
      gold: Math.floor(
        (palaceTotalAfterSilver - palaceSilverAfter) / SILVER_PER_GOLD
      ),
      heldEstates: Math.floor(custodyAfterSilver / SILVER_PER_GOLD),
      silver: palaceSilverAfter,
    };
    totalToHeirs += paidOut + Math.floor(trustHeldSilver / SILVER_PER_GOLD);
    totalToPalace += toPalace;

    // Wardrobe outfits: physical goods, no gold. Custodian/primary
    // first, then heirs by gold share (descending), each up to his
    // wardrobe cap; the overflow is donated (recorded, never sold).
    let outfitsDonated = 0;
    const outfits: WardrobeOutfit[] = (record.estateOutfits ?? []).map((o) => ({
      ...o,
    }));
    if (outfits.length > 0) {
      // Order: the assets' manager first (he keeps the household
      // running), then the primary heir, then heirs by exact share.
      const orderIds: number[] = [];
      const pushId = (id: number | null | undefined) => {
        if (id !== null && id !== undefined && !orderIds.includes(id)) {
          orderIds.push(id);
        }
      };
      pushId(managerId);
      pushId(primary ? primary.citizen.id : null);
      [...shares]
        .sort((a, b) => b.silver - a.silver)
        .forEach((s) => pushId(s.heirId));
      let remaining = outfits;
      for (const heirId of orderIds) {
        if (remaining.length === 0) break;
        const heirCitizen = byId.get(heirId);
        if (!heirCitizen) continue;
        const owned = heirCitizen.wardrobe?.outfits.length ?? 0;
        const room = Math.max(0, MAX_OUTFITS_PER_CITIZEN - owned);
        const take = Math.min(room, remaining.length);
        if (take <= 0) continue;
        const copy = cloneCitizenForEdit(m, byId, heirId);
        if (!copy) continue;
        const taken = remaining.slice(0, take);
        remaining = remaining.slice(take);
        const wasEmpty = (copy.wardrobe?.outfits.length ?? 0) === 0;
        copy.wardrobe = {
          outfits: [...(copy.wardrobe?.outfits ?? []), ...taken],
          current: copy.wardrobe?.current ?? -1,
        };
        if (wasEmpty && copy.wardrobe.current < 0) {
          const firstWearable = copy.wardrobe.outfits.findIndex(
            (o) => o.wear < WEAR_MAX
          );
          if (firstWearable >= 0) copy.wardrobe.current = firstWearable;
        }
        const share = shares.find((s) => s.heirId === heirId);
        if (share) share.outfitCount += take;
      }
      outfitsDonated = remaining.length;
    }

    const estate: EstateRecord = {
      citizenId: record.citizenId,
      name: record.name,
      deathMonth: record.deathMonth,
      settledMonth: month,
      goldFromWealth,
      trustFoldedGold,
      liquidationGold,
      goldTotal,
      // B29 pipeline stages: no funeral fee, citizen debt or will
      // mechanic exists yet — the stages honestly record 0.
      funeralSilver: 0,
      debtsSilver: 0,
      wasiyyaSilver: 0,
      poolSilver,
      toPalaceSilver,
      awlApplied: faraid.awlApplied,
      raddApplied: faraid.raddApplied,
      primaryHeirId: primary ? primary.citizen.id : null,
      custodianId: managerId,
      shares,
      toPalace,
      outfitsDonated,
      homeCubeId: record.homeCubeId,
    };
    m.estates.push(estate);
    settledIds.add(record.citizenId);
    settled.push(estate);

    if (toPalaceSilver > 0) {
      ledgerItems.push({
        kind: 'gift',
        amount: 0,
        labelAr: `بقية تركة إلى قصر الشعب — ${record.name} (${toPalaceSilver} فضة)`,
      });
    }

    // E4: the grave is created with the settlement; burial below.
    if (!graveIds.has(record.citizenId)) {
      m.graves.push({
        citizenId: record.citizenId,
        cubeId: null,
        slot: null,
        buriedMonth: null,
        visits: 0,
        lastVisitMonth: null,
      });
      graveIds.add(record.citizenId);
      newGraves += 1;
    }
  }

  if (m.estates.length > MAX_ESTATE_RECORDS) {
    m.estates = m.estates.slice(m.estates.length - MAX_ESTATE_RECORDS);
  }

  // ---- B29 maintenance: residence rights lapse holder by holder,
  // and a managerless shared business gains a وكيل as soon as one of
  // its shareholders is an adult (a minor heir who grew up). --------
  const refreshed = refreshResidenceRights(m.cubes, m.citizens, month);
  m.cubes = refreshed.cubes;
  for (const rec of m.assetShares) {
    if (rec.managerId !== null) continue;
    const cube = m.cubes.find((c) => c.id === rec.cubeId);
    if (!cube || cube.owner !== 'player') continue;
    // The home is never operated; an empty plot has nothing to run.
    if (cube.themeId === 'house' || cube.secondThemeId === 'house') continue;
    if (cube.themeId === null && !cube.privateIntendedTheme) continue;
    if (cube.privateOwnerId !== null && cube.privateOwnerId !== undefined) {
      continue;
    }
    const mgr = pickShareManager(rec, byId, (c) => shareManagerScore(c, month), month);
    if (mgr === null) continue;
    rec.managerId = mgr;
    m.cubes = m.cubes.map((c) =>
      c.id === cube.id ? { ...c, privateOwnerId: mgr } : c
    );
  }

  // ---- Trust releases: majority reached (18) -------------------------
  const releasedTrusts: { citizenId: number; amount: number }[] = [];
  const trustIds = Object.keys(m.trustsSilver)
    .map((k) => Number(k))
    .sort((a, b) => a - b);
  for (const heirId of trustIds) {
    const amountSilver = Math.max(0, Math.trunc(m.trustsSilver[heirId] ?? 0));
    if (amountSilver <= 0) {
      delete m.trustsSilver[heirId];
      continue;
    }
    const heir = byId.get(heirId);
    if (!heir) {
      // Not living and not settled this month (emigrated): the value
      // stays in palace custody, visible in heldEstates — never deleted.
      continue;
    }
    if (ageYears(heir, month) < INHERITANCE_ADULT_AGE) continue;
    // Silver-exact release: whole gold via the audited transfer, the
    // remainder into his wageSilver purse (its roll-in gold is part
    // of the same transfer). Custody and total drop by the exact
    // silver; the palace fields are re-derived from the totals (the
    // palace makes change inside its own purse — see settlement).
    const custodyBeforeRelease =
      m.palaceOfPeople.heldEstates * SILVER_PER_GOLD +
      (m.palaceOfPeople.silver ?? 0);
    const palaceTotalBeforeRelease =
      m.palaceOfPeople.gold * SILVER_PER_GOLD +
      (m.palaceOfPeople.silver ?? 0);
    const goldPart = Math.floor(amountSilver / SILVER_PER_GOLD);
    const rem = amountSilver % SILVER_PER_GOLD;
    const rolled = creditCitizenSilver(heir.wageSilver ?? 0, rem).gold;
    const totalGold = goldPart + rolled;
    let released = true;
    if (totalGold > 0) {
      const slice: GoldStateSlice = {
        gold: m.gold,
        citizens: m.citizens,
        citizenWealth: sumCitizenWealth(m.citizens),
        palaceOfPeople: m.palaceOfPeople,
        peoplesBank: state.peoplesBank,
        ledger: m.ledger,
        day: state.day,
      };
      const tx = transferGold(slice, {
        from: 'palace',
        to: 'citizens',
        citizenId: heirId,
        amount: totalGold,
        kind: 'gift',
        labelAr: `صرف أمانة ميراث — ${heir.name}`,
        exact: true,
        logNonTreasury: true,
        day: state.day,
      });
      if (tx.ok && tx.moved === totalGold) {
        m.citizens = tx.state.citizens ?? m.citizens;
        m.ledger = tx.state.ledger;
        m.palaceOfPeople = tx.state.palaceOfPeople;
        byId.clear();
        for (const c of m.citizens) byId.set(c.id, c);
      } else {
        released = false;
      }
    }
    if (released) {
      if (rem > 0) {
        const copy = cloneCitizenForEdit(m, byId, heirId);
        if (copy) {
          copy.wageSilver = creditCitizenSilver(copy.wageSilver ?? 0, rem).fraction;
        }
      }
      const custodyAfterRelease = Math.max(
        0,
        custodyBeforeRelease - amountSilver
      );
      const palaceTotalAfterRelease = Math.max(
        0,
        palaceTotalBeforeRelease - amountSilver
      );
      const palaceSilverAfterRelease =
        palaceTotalAfterRelease % SILVER_PER_GOLD;
      m.palaceOfPeople = {
        ...m.palaceOfPeople,
        gold: Math.floor(
          (palaceTotalAfterRelease - palaceSilverAfterRelease) /
            SILVER_PER_GOLD
        ),
        heldEstates: Math.floor(custodyAfterRelease / SILVER_PER_GOLD),
        silver: palaceSilverAfterRelease,
      };
      delete m.trustsSilver[heirId];
      releasedTrusts.push({ citizenId: heirId, amount: totalGold });
    }
  }

  // ---- E4: burial assignment ------------------------------------------
  const plotCubes = cemeteryPlotCubes(m.cubes);
  if (plotCubes.length > 0) {
    const usedByCube = new Map<number, number>();
    for (const g of m.graves) {
      if (g.cubeId !== null) {
        usedByCube.set(g.cubeId, (usedByCube.get(g.cubeId) ?? 0) + 1);
      }
    }
    for (const grave of m.graves) {
      if (grave.cubeId !== null) continue;
      for (const plot of plotCubes) {
        const used = usedByCube.get(plot.id) ?? 0;
        if (used >= GRAVES_PER_CEMETERY_PLOT) continue;
        grave.cubeId = plot.id;
        grave.slot = used;
        grave.buriedMonth = month;
        usedByCube.set(plot.id, used + 1);
        break;
      }
    }
  }
  const unburied = m.graves.filter((g) => g.cubeId === null).length;

  // ---- E4: kin visits ---------------------------------------------------
  let visitsMade = 0;
  const eternalById = new Map<number, DeceasedRecord>();
  for (const r of state.eternalRecord) eternalById.set(r.citizenId, r);
  const cubeById = new Map<number, Cube>();
  for (const c of m.cubes) cubeById.set(c.id, c);
  const childrenOf = new Map<number, Citizen[]>();
  for (const c of m.citizens) {
    if (!c.parentIds) continue;
    for (const pid of new Set(c.parentIds)) {
      const arr = childrenOf.get(pid);
      if (arr) arr.push(c);
      else childrenOf.set(pid, [c]);
    }
  }
  for (const grave of m.graves) {
    if (grave.cubeId === null) continue;
    const rec = eternalById.get(grave.citizenId);
    if (!rec) continue;
    const graveCube = cubeById.get(grave.cubeId);
    const kin: { citizen: Citizen; base: number }[] = [];
    const pushKin = (c: Citizen | undefined, base: number) => {
      if (c && !kin.some((k) => k.citizen.id === c.id)) {
        kin.push({ citizen: c, base });
      }
    };
    if (rec.spouseId !== null) pushKin(byId.get(rec.spouseId), 0.35);
    for (const pid of new Set(rec.parentIds)) pushKin(byId.get(pid), 0.35);
    for (const child of (childrenOf.get(rec.citizenId) ?? []).sort(
      (a, b) => a.id - b.id
    )) {
      pushKin(child, 0.35);
    }
    if (rec.parentIds.length > 0) {
      const parentSet = new Set(rec.parentIds);
      const siblings = m.citizens
        .filter(
          (c) =>
            c.id !== rec.citizenId &&
            c.parentIds !== null &&
            c.parentIds.some((pid) => parentSet.has(pid))
        )
        .sort((a, b) => a.id - b.id);
      for (const sib of siblings) pushKin(sib, 0.18);
    }
    let visitsThisMonth = 0;
    for (const { citizen: visitor, base } of kin) {
      if (visitsThisMonth >= MAX_GRAVE_VISITS_PER_MONTH) break;
      const grieving = visitor.memories.some(
        (mem) =>
          mem.kind === 'death_in_family' && month - mem.month <= 6 && mem.month <= month
      );
      const griefFactor = grieving ? 1.8 : 1;
      let distFactor = 0.8;
      if (visitor.homeCubeId !== null && graveCube) {
        const homeCube = cubeById.get(visitor.homeCubeId);
        if (homeCube) {
          const dist =
            Math.abs(homeCube.row - graveCube.row) +
            Math.abs(homeCube.col - graveCube.col);
          distFactor = 1 / (1 + dist / 12);
        }
      }
      const mood = computeCitizenMood(visitor, month);
      const moodFactor = mood <= -30 ? 1.3 : mood >= 40 ? 0.7 : 1;
      const p = Math.min(0.9, Math.max(0, base * griefFactor * distFactor * moodFactor));
      const roll = rng();
      if (Number.isFinite(roll) && roll >= 0 && roll < p) {
        grave.visits += 1;
        grave.lastVisitMonth = month;
        visitsThisMonth += 1;
        visitsMade += 1;
      }
    }
  }

  // ---- Faxes ------------------------------------------------------------
  const newFaxes: OfficeFax[] = [];
  if (settled.length > 0) {
    const names = settled.slice(0, 5).map((e) => e.name);
    const extra = settled.length - names.length;
    const namesText = extra > 0 ? `${names.join('، ')} +${extra} آخرون` : names.join('، ');
    newFaxes.push({
      id: `fax-inheritance-${month}`,
      month,
      office: 'registry',
      textAr: `سُوّيت ${settled.length} تركة هذا الشهر (${namesText}): ${totalToHeirs} ذهب للورثة والأمانات، ${totalToPalace} ذهب لقصر الشعب.`,
      status: 'unread',
    });
  }
  if (unburied > 0) {
    newFaxes.push({
      id: `fax-cemetery-${month}`,
      month,
      office: 'registry',
      textAr:
        plotCubes.length === 0
          ? `لا توجد مقبرة في المملكة و${unburied} متوفى بلا قبر — ابنِ مقبرة (30 قبراً للقطعة) ليُدفن موتاك بكرامة.`
          : `المقبرة ممتلئة و${unburied} متوفى بلا قبر — ابنِ قطعة مقبرة جديدة لتوسعتها.`,
      status: 'unread',
    });
  }

  // The legacy gold trust field is kept as an exact MIRROR of the
  // silver store (whole gold only) — CitizenCard reads it; the
  // canonical value is inheritanceTrustsSilver.
  const trustsMirror: Record<number, number> = {};
  for (const [k, v] of Object.entries(m.trustsSilver)) {
    const gold = Math.floor(v / SILVER_PER_GOLD);
    if (gold > 0) trustsMirror[Number(k)] = gold;
  }
  const nextState: S = {
    ...state,
    citizens: m.citizens,
    cubes: m.cubes,
    privateAds: m.privateAds,
    citizenWealth: sumCitizenWealth(m.citizens),
    palaceOfPeople: m.palaceOfPeople,
    ledger: m.ledger,
    estates: m.estates,
    cemetery: { graves: m.graves },
    inheritanceTrusts: trustsMirror,
    inheritanceTrustsSilver: m.trustsSilver,
    assetShares: m.assetShares,
    shareOffers: m.shareOffers,
  };

  return {
    state: nextState,
    settled,
    newFaxes,
    ledgerItems,
    releasedTrusts,
    totalToHeirs,
    totalToPalace,
    newGraves,
    visitsMade,
    unburied,
  };
}

// ---------------------------------------------------------------------------
// Display helpers (E7) — pure, truthful formatting for the panels.
// ---------------------------------------------------------------------------

/** Exact silver as Arabic money text: whole gold, or gold + silver. */
export function formatSilverAmountAr(silver: number): string {
  const s = Math.max(0, Math.trunc(silver));
  const gold = Math.floor(s / SILVER_PER_GOLD);
  const rem = s % SILVER_PER_GOLD;
  if (rem === 0) return `${gold} ذهب`;
  if (gold === 0) return `${rem} فضة`;
  return `${gold} ذهب و${rem} فضة`;
}

/** One Arabic line per share of a settled estate, for the eternal tab. */
export function formatEstateDistributionAr(
  estate: EstateRecord,
  nameOf: (citizenId: number) => string | null
): string[] {
  const lines: string[] = [];
  for (const s of estate.shares) {
    const name = nameOf(s.heirId) ?? `#${s.heirId}`;
    const parts: string[] = [];
    if (s.silver > 0) {
      parts.push(
        s.inTrust
          ? `${formatSilverAmountAr(s.silver)} (أمانة لدى القصر حتى الرشد)`
          : formatSilverAmountAr(s.silver)
      );
    }
    if (s.fractionDen > 0 && s.fractionNum > 0) {
      parts.push(`النصيب الشرعي ${s.fractionNum}/${s.fractionDen} من التركة`);
    }
    if (s.cubeIds.length > 0) {
      parts.push(`يدير ${s.cubeIds.length} أرض/مشروع كوكيل للورثة`);
    }
    if (s.outfitCount > 0) {
      parts.push(`${s.outfitCount} زي`);
    }
    if (parts.length === 0) continue;
    lines.push(`${s.relationAr} ${name}: ${parts.join(' · ')}`);
  }
  if (estate.toPalaceSilver > 0) {
    lines.push(
      `قصر الشعب: ${formatSilverAmountAr(estate.toPalaceSilver)} (بقية لا وارث لها)`
    );
  }
  if (estate.liquidationGold > 0) {
    lines.push(
      `صُفّيت الأراضي والمشاريع بثمن ${estate.liquidationGold} ذهب لصالح الورثة القُصّر`
    );
  }
  return lines;
}

/** Truthful one-liner for a grave in the cemetery view. */
export function formatGraveLineAr(
  grave: GraveRecord,
  record: DeceasedRecord
): string {
  const burial =
    grave.cubeId !== null
      ? `قبر رقم ${grave.slot !== null ? grave.slot + 1 : '؟'}`
      : 'بانتظار قطعة مقبرة';
  const visits =
    grave.visits > 0 ? ` · زاره أهله ${grave.visits} مرة` : '';
  return `${record.name} — ${burial}${visits}`;
}
