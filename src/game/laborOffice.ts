import { THEMES, WAGE_BY_THEME } from './constants';
import { ageYears, getTopAttribute } from './citizens';
import { computeStaffing, makeSlotKey } from './production';
import { applyWageTaxTransform, DEFAULT_TAX_POLICY } from './taxPolicy';
import type {
  Citizen,
  CitizenAttrKey,
  Cube,
  SlotIndex,
  TaxPolicy,
  ThemeId,
} from './types';

export type MatchWeightRow = Partial<Record<CitizenAttrKey, number>>;

// Element 3.2: Exact competence weights (every row sums to 1.0)
export const MATCH_WEIGHTS: Partial<Record<ThemeId, MatchWeightRow>> = {
  // Mines & extraction
  iron_mine: { physical: 0.55, professional: 0.3, health: 0.15 },
  copper_mine: { physical: 0.55, professional: 0.3, health: 0.15 },
  gold_mine: { physical: 0.55, professional: 0.3, health: 0.15 },
  gem_mine: { physical: 0.55, professional: 0.3, health: 0.15 },
  oil_well: { physical: 0.55, professional: 0.3, health: 0.15 },
  quarry: { physical: 0.55, professional: 0.3, health: 0.15 },
  // Farming, forestry & sea
  farm: { physical: 0.45, professional: 0.35, health: 0.2 },
  wheat_farm: { physical: 0.45, professional: 0.35, health: 0.2 },
  orchard: { physical: 0.45, professional: 0.35, health: 0.2 },
  pasture: { physical: 0.45, professional: 0.35, health: 0.2 },
  forest: { physical: 0.45, professional: 0.35, health: 0.2 },
  sea: { physical: 0.45, professional: 0.35, health: 0.2 },
  // Crafts & baking
  workshop: { professional: 0.55, intelligence: 0.25, physical: 0.2 },
  jeweler: { professional: 0.55, intelligence: 0.25, physical: 0.2 },
  bakery: { professional: 0.55, intelligence: 0.25, physical: 0.2 },
  // Trade, hospitality & culture
  shop: { social: 0.5, professional: 0.3, intelligence: 0.2 },
  grand_market: { social: 0.5, professional: 0.3, intelligence: 0.2 },
  trade_office: { social: 0.5, professional: 0.3, intelligence: 0.2 },
  restaurant: { social: 0.5, professional: 0.3, intelligence: 0.2 },
  cafe: { social: 0.5, professional: 0.3, intelligence: 0.2 },
  theater: { social: 0.5, professional: 0.3, intelligence: 0.2 },
  hotel: { social: 0.5, professional: 0.3, intelligence: 0.2 },
  // Knowledge & health
  school: { intelligence: 0.55, professional: 0.3, social: 0.15 },
  clinic: { intelligence: 0.55, professional: 0.3, social: 0.15 },
  // Logistics & water
  warehouse_bldg: { physical: 0.4, professional: 0.4, health: 0.2 },
  well: { physical: 0.4, professional: 0.4, health: 0.2 },
};

export const LABOR_WAITING_BONUS_PER_MONTH = 2;
export const LABOR_REPLACEMENT_THRESHOLD = 15;
// Mega-audit Tier 2 (S5): tenure credit for incumbents in displacement
// checks. The audit measured citizens flipping farm<->none at nearly
// every sample for 14 years: an unemployed challenger's score grows
// +2/month from the waiting bonus while the incumbent's score is his
// static competence, so EVERY incumbent was displaced on a timer and
// the cycle then reversed. Displacement now compares competence to
// competence and adds the incumbent's tenure (1/month, capped) — a
// challenger must be genuinely better, and since attributes are fixed,
// a failed challenge can never ripen into a successful one by waiting.
export const LABOR_TENURE_BONUS_PER_MONTH = 1;
export const LABOR_TENURE_BONUS_MAX = 15;

export interface CitizenCV {
  citizenId: number;
  filedMonth: number;
  waitingMonths: number;
  topAttribute: CitizenAttrKey;
}

export interface StaffedWorkplaceSlot {
  cubeId: number;
  slot: SlotIndex;
  themeId: ThemeId;
  slotKey: string;
  slotWage: number;
  // Mega-audit Tier 2-B: a staffed slot is a CREW position. crewSize is
  // the building's own staffing model (THEMES[themeId].workers) and
  // wagePerWorker is what ONE crew member earns — slotWage ===
  // wagePerWorker * crewSize by construction. Themes declaring
  // workers === 1 are solo posts by design and keep a crew of one.
  crewSize: number;
  wagePerWorker: number;
}

export function getStaffedWorkplaceSlots(
  cubes: Cube[],
  population: number
): StaffedWorkplaceSlot[] {
  const staffing = computeStaffing(cubes, population);
  const result: StaffedWorkplaceSlot[] = [];

  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    // Element 4.4: Crown staffing & payroll skip private plots
    if (typeof cube.privateOwnerId === 'number') continue;
    const entries: Array<{ slot: SlotIndex; themeId: ThemeId | null }> = [
      { slot: 0, themeId: cube.themeId },
      { slot: 1, themeId: cube.secondThemeId },
    ];
    for (const entry of entries) {
      if (!entry.themeId) continue;
      const def = THEMES[entry.themeId];
      if (def.workers <= 0) continue;
      const slotKey = makeSlotKey(cube.id, entry.slot);
      if (!staffing.staffedSlots.has(slotKey)) continue;
      result.push({
        cubeId: cube.id,
        slot: entry.slot,
        themeId: entry.themeId,
        slotKey,
        slotWage: (WAGE_BY_THEME[entry.themeId] ?? 0) * def.workers,
        crewSize: def.workers,
        wagePerWorker: WAGE_BY_THEME[entry.themeId] ?? 0,
      });
    }
  }

  result.sort((a, b) =>
    a.cubeId !== b.cubeId ? a.cubeId - b.cubeId : a.slot - b.slot
  );
  return result;
}

export interface CrownCrewMember {
  citizen: Citizen;
  /** Base monthly wage of the member's post (before floor/premium). */
  wagePerWorker: number;
  themeId: ThemeId;
}

export interface CrownCrewAssignments {
  /** Seated crown workers, in citizen-id order. */
  crew: CrownCrewMember[];
  /** Staffed crown slots with NO seated citizen (temporary labor):
   * their wages settle to the palace, as the payroll always did. */
  unheldSlots: StaffedWorkplaceSlot[];
  workers: number;
}

/**
 * Board repair V1 — the one crew extraction every wage settlement
 * shares (the monthly advance and the daily cadence both pay
 * exactly this crew): citizens seated in crown slots (not private
 * employees), mapped through the staffed-slot table. Mirrors the
 * grouping distributePayrollToCitizens has always used.
 */
export function getCrownCrewAssignments(
  citizens: Citizen[],
  cubes: Cube[],
  population: number
): CrownCrewAssignments {
  const slots = getStaffedWorkplaceSlots(cubes, population);
  const crewByKey = new Map<string, Citizen[]>();
  for (const c of citizens) {
    if (c.jobCubeId === null || c.jobThemeId === null || c.employerId != null) continue;
    const key = makeSlotKey(c.jobCubeId, c.jobSlot === 1 ? 1 : 0);
    const crew = crewByKey.get(key) ?? [];
    crew.push(c);
    crewByKey.set(key, crew);
  }
  const crew: CrownCrewMember[] = [];
  const unheldSlots: StaffedWorkplaceSlot[] = [];
  for (const s of slots) {
    const members = crewByKey.get(s.slotKey) ?? [];
    if (members.length === 0) {
      unheldSlots.push(s);
      continue;
    }
    for (const member of members) {
      crew.push({
        citizen: member,
        wagePerWorker: s.wagePerWorker,
        themeId: s.themeId,
      });
    }
  }
  crew.sort((a, b) => a.citizen.id - b.citizen.id);
  return { crew, unheldSlots, workers: crew.length };
}

export function getActiveCVs(
  citizens: Citizen[],
  totalMonths: number
): CitizenCV[] {
  const cvs: CitizenCV[] = [];
  for (const c of citizens) {
    if (c.jobCubeId !== null) continue;
    if (!c.cvFiled || ageYears(c, totalMonths) < 14) continue;
    const filedMonth = c.cvFiledMonth ?? totalMonths;
    cvs.push({
      citizenId: c.id,
      filedMonth,
      waitingMonths: Math.max(0, totalMonths - filedMonth),
      topAttribute: getTopAttribute(c.attrs),
    });
  }
  cvs.sort((a, b) =>
    b.waitingMonths !== a.waitingMonths
      ? b.waitingMonths - a.waitingMonths
      : a.citizenId - b.citizenId
  );
  return cvs;
}

/**
 * The labour queue's one definition (Mizan م7 snapshot + م4 signal):
 * every active CV citizen counted once, under his best-fit theme by
 * scoreCitizenForTheme across all employable themes. Extracted from
 * the month-boundary snapshot's inline computation so the snapshot
 * and the wage-pressure loop can never fork into two queue truths.
 */
export function computeWaitingByTheme(
  citizens: Citizen[],
  totalMonths: number
): Record<string, number> {
  const waitingByTheme: Record<string, number> = {};
  const cvs = getActiveCVs(citizens, totalMonths);
  const employableThemes = (Object.keys(THEMES) as ThemeId[]).filter(
    (t) => (THEMES[t].workers ?? 0) > 0
  );
  for (const cv of cvs) {
    const citizen = citizens.find((c) => c.id === cv.citizenId);
    if (!citizen) continue;
    let bestTheme: string | null = null;
    let bestScore = -1;
    for (const t of employableThemes) {
      const sc = scoreCitizenForTheme(citizen, t, totalMonths);
      if (sc > bestScore) {
        bestScore = sc;
        bestTheme = t;
      }
    }
    if (bestTheme) waitingByTheme[bestTheme] = (waitingByTheme[bestTheme] ?? 0) + 1;
  }
  return waitingByTheme;
}

/** Pure competence for a theme: the weighted attribute base, nothing else. */
export function scoreCitizenCompetence(
  citizen: Citizen,
  themeId: ThemeId
): number {
  const weights = MATCH_WEIGHTS[themeId] ?? {
    physical: 0.4,
    professional: 0.4,
    health: 0.2,
  };
  let base = 0;
  for (const [attr, w] of Object.entries(weights) as Array<
    [CitizenAttrKey, number]
  >) {
    base += w * citizen.attrs[attr];
  }
  return base;
}

/** Months the citizen has held their current job (0 when unknown/new). */
export function jobTenureMonths(citizen: Citizen, totalMonths: number): number {
  if (citizen.jobCubeId === null) return 0;
  const since = citizen.jobSinceMonth;
  if (typeof since !== 'number' || !Number.isFinite(since)) return 0;
  return Math.max(0, totalMonths - Math.trunc(since));
}

export function scoreCitizenForTheme(
  citizen: Citizen,
  themeId: ThemeId,
  totalMonths: number
): number {
  const base = scoreCitizenCompetence(citizen, themeId);
  const waitingMonths =
    citizen.jobCubeId === null && citizen.cvFiled
      ? Math.max(0, totalMonths - (citizen.cvFiledMonth ?? totalMonths))
      : 0;
  return base + waitingMonths * LABOR_WAITING_BONUS_PER_MONTH;
}

export interface LaborMatchResult {
  citizens: Citizen[];
  assignedCount: number;
  reactivatedCvs: number;
}

// Element 3.2 & 3.3: Pure, deterministic competence matching (no Math.random).
// Never changes HOW MANY slots are staffed — decides WHO holds each staffed slot.
export function runLaborMatching(
  citizens: Citizen[],
  cubes: Cube[],
  population: number,
  totalMonths: number
): LaborMatchResult {
  const slots = getStaffedWorkplaceSlots(cubes, population);
  const slotByKey = new Map<string, StaffedWorkplaceSlot>();
  for (const s of slots) slotByKey.set(s.slotKey, s);

  const next: Citizen[] = citizens.map((c) => ({
    ...c,
    attrs: { ...c.attrs },
    parentIds: c.parentIds
      ? ([c.parentIds[0], c.parentIds[1]] as [number, number])
      : null,
  }));

  // Map currently valid CREWS (Tier 2-B: at most crewSize citizens per
  // slot — the building's own staffing model — seated in citizen-id
  // order, the same first-come rule the hydrate sanitizer applies).
  const crewBySlot = new Map<string, Citizen[]>();
  const sortedById = [...next].sort((a, b) => a.id - b.id);
  let reactivatedCvs = 0;

  // Track which citizens have been assigned in this pass (at most 1 job per citizen)
  const assignedCitizenIds = new Set<number>();

  for (const c of sortedById) {
    // Element 4.3: Private employees belong to the private sector — crown matching never poaches them
    if (c.employerId != null) {
      assignedCitizenIds.add(c.id);
      continue;
    }
    if (c.jobCubeId === null || c.jobThemeId === null) continue;
    const slotIdx: SlotIndex = c.jobSlot === 1 ? 1 : 0;
    const key = makeSlotKey(c.jobCubeId, slotIdx);
    const activeSlot = slotByKey.get(key);
    const crew = crewBySlot.get(key) ?? [];
    const stillValid =
      activeSlot !== undefined &&
      activeSlot.themeId === c.jobThemeId &&
      ageYears(c, totalMonths) >= 14 &&
      crew.length < activeSlot.crewSize;

    if (stillValid) {
      c.jobSlot = slotIdx;
      c.employerId = null;
      // S5: a holder whose tenure was never recorded (pre-S5 save) starts
      // accruing it from the first matching run that observes him.
      if (typeof c.jobSinceMonth !== 'number') c.jobSinceMonth = totalMonths;
      crew.push(c);
      crewBySlot.set(key, crew);
    } else {
      // Element 3.3: Building demolished or became unstaffed -> reactivate CV immediately
      c.jobCubeId = null;
      c.jobSlot = null;
      c.jobThemeId = null;
      c.employerId = null;
      c.jobSinceMonth = null;
      if (ageYears(c, totalMonths) >= 14) {
        c.cvFiled = true;
        c.cvFiledMonth = totalMonths;
        reactivatedCvs += 1;
      }
    }
  }

  for (const crew of crewBySlot.values()) {
    for (const member of crew) {
      assignedCitizenIds.add(member.id);
    }
  }

  const pickBestUnemployed = (themeId: ThemeId): { citizen: Citizen; score: number } | null => {
    let best: Citizen | null = null;
    let bestScore = -Infinity;
    for (const c of sortedById) {
      if (assignedCitizenIds.has(c.id)) continue;
      if (c.jobCubeId !== null || c.employerId != null) continue;
      if (!c.cvFiled || ageYears(c, totalMonths) < 14) continue;
      const sc = scoreCitizenForTheme(c, themeId, totalMonths);
      if (
        sc > bestScore + 1e-9 ||
        (Math.abs(sc - bestScore) <= 1e-9 && best !== null && c.id < best.id)
      ) {
        best = c;
        bestScore = sc;
      }
    }
    return best ? { citizen: best, score: bestScore } : null;
  };

  let assignedCount = 0;

  const seatCitizen = (citizen: Citizen, s: StaffedWorkplaceSlot): void => {
    citizen.jobCubeId = s.cubeId;
    citizen.jobSlot = s.slot;
    citizen.jobThemeId = s.themeId;
    citizen.employerId = null;
    citizen.jobSinceMonth = totalMonths;
    citizen.cvFiledMonth = null;
    assignedCitizenIds.add(citizen.id);
    const crew = crewBySlot.get(s.slotKey) ?? [];
    crew.push(citizen);
    crewBySlot.set(s.slotKey, crew);
    assignedCount += 1;
  };

  // Pass 1: Fill open crew seats greedily by best score (tie-break lower id)
  for (const s of slots) {
    let crew = crewBySlot.get(s.slotKey) ?? [];
    while (crew.length < s.crewSize) {
      const picked = pickBestUnemployed(s.themeId);
      if (!picked) break;
      seatCitizen(picked.citizen, s);
      crew = crewBySlot.get(s.slotKey) ?? [];
    }
  }

  // S5: the displacement challenger is the most COMPETENT unemployed
  // candidate — not the longest-waiting. (Picking by queue score would
  // let a mediocre long-waiter "use up" the challenge and shield the
  // incumbent from the genuinely better candidate behind him.)
  const pickBestChallenger = (themeId: ThemeId): Citizen | null => {
    let best: Citizen | null = null;
    let bestCompetence = -Infinity;
    for (const c of sortedById) {
      if (assignedCitizenIds.has(c.id)) continue;
      if (c.jobCubeId !== null || c.employerId != null) continue;
      if (!c.cvFiled || ageYears(c, totalMonths) < 14) continue;
      const comp = scoreCitizenCompetence(c, themeId);
      if (comp > bestCompetence + 1e-9) {
        best = c;
        bestCompetence = comp;
      }
    }
    return best;
  };

  // Pass 2: Stability check — replace a crew member ONLY if an unemployed
  // candidate is GENUINELY better. S5: the comparison is competence to
  // competence (the challenger's queue-waiting bonus does NOT count —
  // waiting must never evict a worker), plus the incumbent's tenure
  // credit. Attributes never change, so a challenger who cannot clear
  // the bar today can never clear it by waiting: no oscillation.
  // Tier 2-B: only a FULL crew can be challenged (an open seat was
  // already offered to the best unemployed in Pass 1), and the
  // challenger must clear the bar of the crew's WEAKEST member — the
  // seat he would actually take.
  for (const s of slots) {
    const crew = crewBySlot.get(s.slotKey);
    if (!crew || crew.length < s.crewSize) continue;
    const challenger = pickBestChallenger(s.themeId);
    if (!challenger) continue;
    const challengerCompetence = scoreCitizenCompetence(challenger, s.themeId);
    let weakest: Citizen | null = null;
    let weakestScore = Infinity;
    for (const member of crew) {
      const memberScore =
        scoreCitizenCompetence(member, s.themeId) +
        Math.min(
          LABOR_TENURE_BONUS_MAX,
          jobTenureMonths(member, totalMonths) * LABOR_TENURE_BONUS_PER_MONTH
        );
      if (memberScore < weakestScore) {
        weakestScore = memberScore;
        weakest = member;
      }
    }
    if (!weakest) continue;
    if (challengerCompetence >= weakestScore + LABOR_REPLACEMENT_THRESHOLD) {
      // Displace the weakest member -> reactivate his CV cleanly
      weakest.jobCubeId = null;
      weakest.jobSlot = null;
      weakest.jobThemeId = null;
      weakest.employerId = null;
      weakest.jobSinceMonth = null;
      weakest.cvFiled = true;
      weakest.cvFiledMonth = totalMonths;
      assignedCitizenIds.delete(weakest.id);
      reactivatedCvs += 1;
      crewBySlot.set(
        s.slotKey,
        crew.filter((m) => m.id !== weakest.id)
      );

      // Seat better candidate
      seatCitizen(challenger, s);
    }
  }

  return {
    citizens: next,
    assignedCount,
    reactivatedCvs,
  };
}

export interface PayrollDistributionResult {
  citizens: Citizen[];
  distributed: number;
  unheldSlots: number;
  taxWithheld: number;
  grantsPaid: number;
}

// Element 3.4 & Prompt 6 Element 2.2: Credit wages directly to named workers through the
// per-worker tax/grant transform so sum(citizen.wealth) === citizenWealth and conservation is exact.
// Mega-audit Tier 2-B: EVERY crew member of a staffed slot is a payee at
// the slot's per-worker wage — the old model paid one "holder" the whole
// slotWage (wage x crewSize), which concentrated a workplace's entire
// payroll in a single citizen while the abstract staffing model counted
// the full crew as employed. The treasury's total obligation is
// unchanged (computeMonthlyPayroll still sums wage x workers); only the
// distribution across the real workers changed.
export function distributePayrollToCitizens(
  citizens: Citizen[],
  cubes: Cube[],
  population: number,
  paidGold: number,
  taxPolicy: TaxPolicy = DEFAULT_TAX_POLICY,
  availableGrantGold: number = Infinity
): PayrollDistributionResult {
  const next: Citizen[] = citizens.map((c) => ({
    ...c,
    attrs: { ...c.attrs },
    parentIds: c.parentIds
      ? ([c.parentIds[0], c.parentIds[1]] as [number, number])
      : null,
  }));

  const slots = getStaffedWorkplaceSlots(cubes, population);
  const crewByKey = new Map<string, Citizen[]>();
  for (const c of next) {
    if (c.jobCubeId === null || c.jobThemeId === null || c.employerId != null) continue;
    const key = makeSlotKey(c.jobCubeId, c.jobSlot === 1 ? 1 : 0);
    const crew = crewByKey.get(key) ?? [];
    crew.push(c);
    crewByKey.set(key, crew);
  }

  const heldEntries: Array<{ citizen: Citizen; wage: number }> = [];
  let unheldSlots = 0;
  let totalHeldWage = 0;

  for (const s of slots) {
    const crew = crewByKey.get(s.slotKey) ?? [];
    if (crew.length === 0) {
      unheldSlots += 1;
      continue;
    }
    for (const member of crew) {
      heldEntries.push({ citizen: member, wage: s.wagePerWorker });
      totalHeldWage += s.wagePerWorker;
    }
  }

  const toDistribute = Math.max(0, Math.floor(paidGold));
  if (toDistribute <= 0 || heldEntries.length === 0 || totalHeldWage <= 0) {
    return {
      citizens: next,
      distributed: 0,
      unheldSlots,
      taxWithheld: 0,
      grantsPaid: 0,
    };
  }

  // Compute each holder's exact gross share first (exact match or largest-remainder integer split)
  const grossAllocations: Array<{ citizen: Citizen; gross: number }> = [];
  if (toDistribute === totalHeldWage) {
    for (const h of heldEntries) {
      grossAllocations.push({ citizen: h.citizen, gross: h.wage });
    }
  } else {
    const shares = heldEntries.map((h) => {
      const exact = (toDistribute * h.wage) / totalHeldWage;
      const floor = Math.floor(exact);
      return { citizen: h.citizen, gross: floor, rem: exact - floor };
    });

    let allocated = 0;
    for (const sh of shares) {
      allocated += sh.gross;
    }

    let leftover = toDistribute - allocated;
    shares.sort((a, b) => {
      if (Math.abs(b.rem - a.rem) > 1e-12) return b.rem - a.rem;
      return a.citizen.id - b.citizen.id;
    });

    for (let i = 0; i < shares.length && leftover > 0; i++) {
      shares[i].gross += 1;
      leftover -= 1;
    }
    // Restore deterministic citizen-id order before applying grant cap
    shares.sort((a, b) => a.citizen.id - b.citizen.id);
    for (const sh of shares) {
      grossAllocations.push({ citizen: sh.citizen, gross: sh.gross });
    }
  }

  let totalCredited = 0;
  let taxWithheld = 0;
  let grantsPaid = 0;
  let remainingGrantGold = availableGrantGold;

  for (const alloc of grossAllocations) {
    const tr = applyWageTaxTransform(alloc.gross, taxPolicy, remainingGrantGold);
    alloc.citizen.wealth += tr.credit;
    totalCredited += tr.credit;
    taxWithheld += tr.withheld;
    grantsPaid += tr.bonus;
    if (Number.isFinite(remainingGrantGold)) {
      remainingGrantGold = Math.max(0, remainingGrantGold - tr.bonus);
    }
  }

  return {
    citizens: next,
    distributed: totalCredited,
    unheldSlots,
    taxWithheld,
    grantsPaid,
  };
}
