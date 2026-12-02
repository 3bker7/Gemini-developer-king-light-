import { GENESIS_MINIMUM_WAGE_GOLD, THEMES, WAGE_BY_THEME } from './constants';
import { ageYears, createPoliceRecord, sumCitizenWealth } from './citizens';
import { scoreCitizenForTheme } from './laborOffice';
import { wageFactorFor } from './wagePressure';
import { applyWageTaxTransform, DEFAULT_TAX_POLICY } from './taxPolicy';
import type {
  Citizen,
  Cube,
  PoliceRecord,
  PrivateAd,
  TaxPolicy,
  ThemeId,
} from './types';

export const PRIVATE_WAGE_MULTIPLIER = 1.15;

let privateAdSeq = 1;

/**
 * Mega-audit Tier 6 (F4): deterministic reseed for the offline path —
 * sets the counter to EXACTLY the highest suffix among the ads being
 * restored, so a replayed restore mints identical ids.
 */
export function reseedPrivateAdSeq(ads: readonly PrivateAd[] | undefined): void {
  let max = 1;
  if (Array.isArray(ads)) {
    for (const ad of ads) {
      if (ad && typeof ad.id === 'string') {
        const match = /^pad-\d+-\d+-(\d+)$/.exec(ad.id);
        if (match) {
          const seq = Number(match[1]);
          if (Number.isFinite(seq) && seq > max) max = seq;
        }
      }
    }
  }
  privateAdSeq = max;
}

/**
 * Chain Step 3 (element 2 M4/M5): the private ad wage is the theme
 * wage × 1.15, FLOORED at the live minimum wage (12 at genesis, more
 * when the king raises it by decree). A private owner may never pay
 * below the crown floor — the old formula paid a farm hand 12 only by
 * rounding luck (10 × 1.15 = 11.5 → 12) and a well keeper 9 outright.
 * The floor is the law, not the arithmetic.
 *
 * Mizan م4 (sandbox/m4-wage-pressure): the market factor enters in
 * the plan's own order — table × factor × 1.15, floor outermost:
 * one law for the kingdom's labour market, the private premium
 * riding above the MARKET wage, not above the raw table. Factor 1
 * (or absent) reproduces the pre-م4 formula exactly.
 */
export function getPrivateAdWage(
  themeId: ThemeId,
  minimumWageGold: number = GENESIS_MINIMUM_WAGE_GOLD,
  factor = 1
): number {
  const base = WAGE_BY_THEME[themeId] ?? 0;
  const floor = Math.max(
    0,
    Math.floor(Number.isFinite(minimumWageGold) ? minimumWageGold : GENESIS_MINIMUM_WAGE_GOLD)
  );
  if (factor === 1) {
    return Math.max(floor, Math.round(base * PRIVATE_WAGE_MULTIPLIER));
  }
  return Math.max(floor, Math.round(base * factor * PRIVATE_WAGE_MULTIPLIER));
}

// Element 4.2: Sync private ads with live private businesses (post missing slots, close invalid/orphaned ads)
export function syncPrivateAds(input: {
  cubes: Cube[];
  citizens: Citizen[];
  privateAds: PrivateAd[];
  totalMonths: number;
  /** The live minimum wage (default: the genesis floor, 12) — every
   * ad's wage is refreshed against it on each sync. */
  minimumWageGold?: number;
  /** Mizan م4: the market factor map — every ad's wage is refreshed
   * against its theme's factor on each sync, in the same pass that
   * refreshes it against the floor. Absent ⇒ every factor 1. */
  wagePressure?: Partial<Record<ThemeId, number>>;
}): {
  privateAds: PrivateAd[];
  citizens: Citizen[];
} {
  const currentMonth = Math.max(0, Math.trunc(input.totalMonths));
  const minimumWageGold = input.minimumWageGold ?? GENESIS_MINIMUM_WAGE_GOLD;
  const nextCitizens: Citizen[] = input.citizens.map((c) => ({
    ...c,
    attrs: { ...c.attrs },
    parentIds: c.parentIds ? ([c.parentIds[0], c.parentIds[1]] as [number, number]) : null,
  }));
  const citizenById = new Map<number, Citizen>();
  for (const c of nextCitizens) {
    citizenById.set(c.id, c);
  }

  // Build map of live private workplaces (cubeId -> { ownerId, themeId, workers })
  const livePrivateWorkplaces = new Map<
    number,
    { ownerId: number; themeId: ThemeId; workers: number }
  >();
  for (const cube of input.cubes) {
    if (cube.owner !== 'player') continue;
    if (typeof cube.privateOwnerId !== 'number') continue;
    if (!citizenById.has(cube.privateOwnerId)) continue;
    if (!cube.themeId) continue;
    const def = THEMES[cube.themeId];
    if (def.workers <= 0) continue;
    livePrivateWorkplaces.set(cube.id, {
      ownerId: cube.privateOwnerId,
      themeId: cube.themeId,
      workers: def.workers,
    });
  }

  // Release any citizen whose private employment no longer matches a live private workplace
  for (const c of nextCitizens) {
    if (c.employerId == null) continue;
    const wp = c.jobCubeId !== null ? livePrivateWorkplaces.get(c.jobCubeId) : null;
    if (!wp || wp.ownerId !== c.employerId || c.jobThemeId !== wp.themeId) {
      c.jobCubeId = null;
      c.jobSlot = null;
      c.jobThemeId = null;
      c.employerId = null;
      c.jobSinceMonth = null;
      if (ageYears(c, currentMonth) >= 14) {
        c.cvFiled = true;
        c.cvFiledMonth = currentMonth;
      }
    }
  }

  // Keep valid existing ads up to each workplace's required worker count
  const adsByCube = new Map<number, PrivateAd[]>();
  const claimedWorkers = new Set<number>();

  for (const ad of input.privateAds) {
    const wp = livePrivateWorkplaces.get(ad.cubeId);
    if (!wp || wp.ownerId !== ad.ownerId || wp.themeId !== ad.themeId) {
      continue;
    }
    const list = adsByCube.get(ad.cubeId) ?? [];
    if (list.length >= wp.workers) continue;

    let filledBy: number | null = null;
    if (ad.filledBy !== null && !claimedWorkers.has(ad.filledBy)) {
      const worker = citizenById.get(ad.filledBy);
      const owner = citizenById.get(wp.ownerId);
      const isSelfOrSpouse =
        !worker ||
        worker.id === wp.ownerId ||
        worker.spouseId === wp.ownerId ||
        owner?.spouseId === worker.id;
      if (
        worker &&
        !isSelfOrSpouse &&
        worker.jobCubeId === ad.cubeId &&
        worker.employerId === wp.ownerId &&
        worker.jobThemeId === wp.themeId
      ) {
        filledBy = worker.id;
        claimedWorkers.add(worker.id);
      }
    }

    list.push({
      ...ad,
      wage: getPrivateAdWage(
        wp.themeId,
        minimumWageGold,
        wageFactorFor(input.wagePressure, wp.themeId)
      ),
      filledBy,
    });
    adsByCube.set(ad.cubeId, list);
  }

  // Post missing ads automatically for any unfilled worker slots
  const finalAds: PrivateAd[] = [];
  const sortedCubeIds = Array.from(livePrivateWorkplaces.keys()).sort((a, b) => a - b);

  for (const cubeId of sortedCubeIds) {
    const wp = livePrivateWorkplaces.get(cubeId)!;
    const list = adsByCube.get(cubeId) ?? [];

    // Re-attach any living private worker on this cube not yet bound to an ad
    const owner = citizenById.get(wp.ownerId);
    const unboundWorkers = nextCitizens
      .filter(
        (c) =>
          c.jobCubeId === cubeId &&
          c.employerId === wp.ownerId &&
          c.id !== wp.ownerId &&
          c.spouseId !== wp.ownerId &&
          owner?.spouseId !== c.id &&
          !claimedWorkers.has(c.id)
      )
      .sort((a, b) => a.id - b.id);

    while (list.length < wp.workers) {
      privateAdSeq += 1;
      const attach = unboundWorkers.shift() ?? null;
      if (attach) claimedWorkers.add(attach.id);
      list.push({
        id: `pad-${cubeId}-${list.length}-${privateAdSeq}`,
        ownerId: wp.ownerId,
        cubeId,
        themeId: wp.themeId,
        wage: getPrivateAdWage(
          wp.themeId,
          minimumWageGold,
          wageFactorFor(input.wagePressure, wp.themeId)
        ),
        filledBy: attach ? attach.id : null,
      });
    }

    finalAds.push(...list);
  }

  return {
    privateAds: finalAds,
    citizens: nextCitizens,
  };
}

// Element 4.3: Match open private ads AFTER crown matching, drawing ONLY from unemployed CV pool.
// Hardening 4: Owner cannot employ himself or his spouse.
export function runPrivateLaborMatching(input: {
  cubes: Cube[];
  citizens: Citizen[];
  privateAds: PrivateAd[];
  totalMonths: number;
  /** Passed through to the ad sync: the live minimum wage floor. */
  minimumWageGold?: number;
  /** Passed through to the ad sync: the م4 market factor map. */
  wagePressure?: Partial<Record<ThemeId, number>>;
}): {
  privateAds: PrivateAd[];
  citizens: Citizen[];
  filledCount: number;
} {
  const currentMonth = Math.max(0, Math.trunc(input.totalMonths));
  const synced = syncPrivateAds(input);
  const nextCitizens = synced.citizens;
  const nextAds = synced.privateAds.map((a) => ({ ...a }));

  const citizenById = new Map<number, Citizen>();
  for (const c of nextCitizens) {
    citizenById.set(c.id, c);
  }

  let filledCount = 0;

  // Fill open ads in deterministic cubeId/id order
  for (const ad of nextAds) {
    if (ad.filledBy !== null) continue;
    const owner = citizenById.get(ad.ownerId);
    if (!owner) continue;

    let bestCandidate: Citizen | null = null;
    let bestScore = -Infinity;

    for (const c of nextCitizens) {
      // Only unemployed citizens with active CVs (no poaching from crown or other private jobs)
      if (c.jobCubeId !== null) continue;
      if (!c.cvFiled || ageYears(c, currentMonth) < 14) continue;
      // Hardening 4: Owner cannot employ himself or his spouse
      if (
        c.id === ad.ownerId ||
        c.spouseId === ad.ownerId ||
        owner.spouseId === c.id
      ) {
        continue;
      }

      const score = scoreCitizenForTheme(c, ad.themeId, currentMonth);
      if (
        bestCandidate === null ||
        score > bestScore ||
        (score === bestScore && c.id < bestCandidate.id)
      ) {
        bestCandidate = c;
        bestScore = score;
      }
    }

    if (bestCandidate) {
      bestCandidate.jobCubeId = ad.cubeId;
      bestCandidate.jobSlot = 0;
      bestCandidate.jobThemeId = ad.themeId;
      bestCandidate.employerId = ad.ownerId;
      bestCandidate.jobSinceMonth = currentMonth;
      bestCandidate.cvFiledMonth = null;
      ad.filledBy = bestCandidate.id;
      filledCount += 1;
    }
  }

  return {
    privateAds: nextAds,
    citizens: nextCitizens,
    filledCount,
  };
}

// Element 4.5 & Prompt 6 Element 2.2: Private payroll — owners pay exact gross wage w from personal wealth;
// tax/grant transform redistributes worker credit & treasury delta without owner ever paying extra or going negative.
export function runPrivatePayroll(input: {
  citizens: Citizen[];
  privateAds: PrivateAd[];
  totalMonths: number;
  taxPolicy?: TaxPolicy;
  availableGrantGold?: number;
}): {
  citizens: Citizen[];
  privateAds: PrivateAd[];
  citizenWealth: number;
  privateWagesPaid: number;
  releasedWorkers: number;
  taxWithheld: number;
  grantsPaid: number;
  /** Chain Step 3 (element 2 M4/M5): wages paid per business cube —
   * the books' wages line, recorded at the moment the money moves. */
  wagesByCube: Record<number, number>;
} {
  const currentMonth = Math.max(0, Math.trunc(input.totalMonths));
  const policy = input.taxPolicy ?? DEFAULT_TAX_POLICY;
  let remainingGrantGold =
    typeof input.availableGrantGold === 'number'
      ? Math.max(0, Math.floor(input.availableGrantGold))
      : Infinity;

  const nextCitizens: Citizen[] = input.citizens.map((c) => ({
    ...c,
    wealth: Math.max(0, Math.floor(c.wealth)),
    attrs: { ...c.attrs },
    parentIds: c.parentIds ? ([c.parentIds[0], c.parentIds[1]] as [number, number]) : null,
  }));
  const nextAds: PrivateAd[] = input.privateAds.map((a) => ({ ...a }));

  const citizenById = new Map<number, Citizen>();
  for (const c of nextCitizens) {
    citizenById.set(c.id, c);
  }

  let privateWagesPaid = 0;
  let releasedWorkers = 0;
  let taxWithheld = 0;
  let grantsPaid = 0;
  const wagesByCube: Record<number, number> = {};

  for (const ad of nextAds) {
    if (ad.filledBy === null) continue;
    const owner = citizenById.get(ad.ownerId);
    const worker = citizenById.get(ad.filledBy);

    if (
      !owner ||
      !worker ||
      worker.jobCubeId !== ad.cubeId ||
      worker.employerId !== ad.ownerId
    ) {
      ad.filledBy = null;
      if (worker && worker.employerId === ad.ownerId && worker.jobCubeId === ad.cubeId) {
        worker.jobCubeId = null;
        worker.jobSlot = null;
        worker.jobThemeId = null;
        worker.employerId = null;
        worker.jobSinceMonth = null;
        if (ageYears(worker, currentMonth) >= 14) {
          worker.cvFiled = true;
          worker.cvFiledMonth = currentMonth;
        }
      }
      continue;
    }

    const wage = Math.max(0, Math.floor(ad.wage));
    if (owner.wealth >= wage) {
      owner.wealth -= wage;
      const tr = applyWageTaxTransform(wage, policy, remainingGrantGold);
      worker.wealth += tr.credit;
      taxWithheld += tr.withheld;
      grantsPaid += tr.bonus;
      if (Number.isFinite(remainingGrantGold)) {
        remainingGrantGold = Math.max(0, remainingGrantGold - tr.bonus);
      }
      privateWagesPaid += wage;
      wagesByCube[ad.cubeId] = (wagesByCube[ad.cubeId] ?? 0) + wage;
    } else {
      // Insolvent owner: pay nothing, RECORD the debt on the ad (one
      // ad = one crew seat, so the creditor is one worker), release
      // the worker, reopen the ad. The debt is paid FIRST from a
      // closure sale — before any profit distribution and before the
      // owner sees a dinar of it (the closure sale settles it). It is
      // not repaid by later payrolls: the plan's rule settles overdue
      // wages at closure, and the worker has already left the seat.
      ad.unpaidWage = (ad.unpaidWage ?? 0) + wage;
      ad.unpaidWorkerId = worker.id;
      worker.jobCubeId = null;
      worker.jobSlot = null;
      worker.jobThemeId = null;
      worker.employerId = null;
      worker.jobSinceMonth = null;
      if (ageYears(worker, currentMonth) >= 14) {
        worker.cvFiled = true;
        worker.cvFiledMonth = currentMonth;
      }
      ad.filledBy = null;
      releasedWorkers += 1;
    }
  }

  return {
    citizens: nextCitizens,
    privateAds: nextAds,
    citizenWealth: sumCitizenWealth(nextCitizens),
    privateWagesPaid,
    releasedWorkers,
    taxWithheld,
    grantsPaid,
    wagesByCube,
  };
}

// Element 7.2: Cleanup when any private plot owner emigrates (called right after reconcileCitizens)
export function cleanupEmigratedPrivateOwners(input: {
  cubes: Cube[];
  previousCitizens: Citizen[];
  citizens: Citizen[];
  privateAds: PrivateAd[];
  policeRecords: PoliceRecord[];
  totalMonths: number;
}): {
  cubes: Cube[];
  citizens: Citizen[];
  privateAds: PrivateAd[];
  policeRecords: PoliceRecord[];
  revertedPlots: number;
} {
  const currentMonth = Math.max(0, Math.trunc(input.totalMonths));
  const livingIds = new Set<number>(input.citizens.map((c) => c.id));
  const prevById = new Map<number, Citizen>();
  for (const c of input.previousCitizens) {
    prevById.set(c.id, c);
  }

  const emigratedOwnerIds = new Set<number>();
  for (const cube of input.cubes) {
    if (
      cube.owner === 'player' &&
      typeof cube.privateOwnerId === 'number' &&
      !livingIds.has(cube.privateOwnerId)
    ) {
      emigratedOwnerIds.add(cube.privateOwnerId);
    }
  }

  if (emigratedOwnerIds.size === 0) {
    return {
      cubes: input.cubes,
      citizens: input.citizens,
      privateAds: input.privateAds,
      policeRecords: input.policeRecords,
      revertedPlots: 0,
    };
  }

  let revertedPlots = 0;
  const nextPoliceRecords = [...input.policeRecords];

  const nextCubes = input.cubes.map((cube) => {
    if (
      cube.owner === 'player' &&
      typeof cube.privateOwnerId === 'number' &&
      emigratedOwnerIds.has(cube.privateOwnerId)
    ) {
      revertedPlots += 1;
      const ownerName = prevById.get(cube.privateOwnerId)?.name ?? 'مواطن';
      nextPoliceRecords.push(
        createPoliceRecord(
          currentMonth,
          'housing',
          `عادت أرض ${ownerName} للتاج لهجرته`,
          [cube.privateOwnerId]
        )
      );
      return {
        ...cube,
        privateOwnerId: null,
        privateIntendedTheme: null,
        privateBuildRetries: 0,
      };
    }
    return cube;
  });

  // Release employees of emigrated owners & close their ads
  const nextCitizens = input.citizens.map((c) => {
    if (c.employerId != null && emigratedOwnerIds.has(c.employerId)) {
      return {
        ...c,
        jobCubeId: null,
        jobSlot: null,
        jobThemeId: null,
        employerId: null,
        cvFiled: ageYears(c, currentMonth) >= 14 ? true : c.cvFiled,
        cvFiledMonth:
          ageYears(c, currentMonth) >= 14 ? currentMonth : c.cvFiledMonth,
      };
    }
    return c;
  });

  const nextAds = input.privateAds.filter(
    (ad) => !emigratedOwnerIds.has(ad.ownerId)
  );

  return {
    cubes: nextCubes,
    citizens: nextCitizens,
    privateAds: nextAds,
    policeRecords: nextPoliceRecords,
    revertedPlots,
  };
}
