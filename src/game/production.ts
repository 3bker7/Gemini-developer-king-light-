import {
  pastureSpecFor,
  CUBE_DISTANCE_PRICE_STEP,
  CUBE_PRICE_ROUND_STEP,
  CUBE_PURCHASE_BASE_COST,
  getStorageHeadroom,
  GRID_SIZE,
  SEA_ADJACENCY_BONUS_MAX,
  SEA_ADJACENCY_BONUS_STEP,
  STARTING_PALACE_COL,
  TOTAL_CUBES,
  STARTING_PALACE_ROW,
  THEMES,
  WORKER_PRIORITY_ORDER,
} from './constants';
import {
  combinedPaceFactorForWorkers,
  monthsFromGameMinutes,
} from './health';
import {
  PRAYER_BONUS_POOL_MAX,
  PRAYER_EFFICIENCY_BONUS,
} from './prayer';
import type {
  Citizen,
  Cube,
  ShortageReason,
  SlotIndex,
  StaffingStatus,
  ThemeId,
  TradedResourceKey,
  Warehouse,
} from './types';

export function makeSlotKey(cubeId: number, slot: SlotIndex): string {
  return `${cubeId}:${slot}`;
}

export function getOrthogonalNeighbors(
  cubes: Cube[],
  row: number,
  col: number
): Cube[] {
  const result: Cube[] = [];
  const deltas = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  for (const [dr, dc] of deltas) {
    const nr = row + dr;
    const nc = col + dc;
    if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
      const neighbor = cubes[nr * GRID_SIZE + nc];
      if (neighbor) result.push(neighbor);
    }
  }

  return result;
}

export function isAdjacentToOwned(cubes: Cube[], cube: Cube): boolean {
  return getOrthogonalNeighbors(cubes, cube.row, cube.col).some(
    (neighbor) => neighbor.owner === 'player'
  );
}

// Neutral cells orthogonally adjacent to owned land (independent villages join free by loyalty, not bought)
export function isPurchasableNeutralCube(cubes: Cube[], cube: Cube): boolean {
  if (cube.owner === 'neutral' && !cube.isVillage) {
    return isAdjacentToOwned(cubes, cube);
  }
  return false;
}

export function findPalaceCube(cubes: Cube[]): Cube | null {
  const palace = cubes.find((c) => c.owner === 'player' && c.themeId === 'palace');
  if (palace) return palace;
  return cubes[STARTING_PALACE_ROW * GRID_SIZE + STARTING_PALACE_COL] ?? null;
}

export function getManhattanDistanceToPalace(cubes: Cube[], cube: Cube): number {
  const palace = findPalaceCube(cubes);
  if (!palace) return 1;
  return Math.abs(cube.row - palace.row) + Math.abs(cube.col - palace.col);
}

// WP3 exact distance pricing formula:
// 30 * (1 + 0.15 * manhattanDistance(cell, palaceCell)), rounded to nearest 5.
export function getCubePurchasePrice(cubes: Cube[], cube: Cube): number {
  const dist = getManhattanDistanceToPalace(cubes, cube);
  const raw = CUBE_PURCHASE_BASE_COST * (1 + CUBE_DISTANCE_PRICE_STEP * dist);
  return Math.round(raw / CUBE_PRICE_ROUND_STEP) * CUBE_PRICE_ROUND_STEP;
}

export const BULK_BUY_MAX_CUBES = 20;

export interface BulkCubePurchaseValidation {
  valid: boolean;
  empty: boolean;
  uniqueIds: number[];
  totalPrice: number;
  workingCubes: Cube[];
  invalidCubeId: number | null;
  reasonAr: string | null;
}

/**
 * Amendment B1(c): Single source of truth for sequential bulk land purchase validation.
 * - Deduplicates repeated cube IDs preserving first-seen order (bought & charged once).
 * - Rejects non-integer / out-of-range IDs, batches exceeding 20 unique cubes, or any cube
 *   that is not a purchasable neutral cube (or carries sea) at its sequential turn.
 * - Allows chaining: a later cube may become orthogonally adjacent because an earlier one
 *   in the batch was already marked player-owned in the evolving map.
 */
export function validateBulkCubePurchase(
  cubes: Cube[],
  cubeIds: readonly number[]
): BulkCubePurchaseValidation {
  if (!Array.isArray(cubeIds) || cubeIds.length === 0) {
    return {
      valid: false,
      empty: true,
      uniqueIds: [],
      totalPrice: 0,
      workingCubes: cubes,
      invalidCubeId: null,
      reasonAr: null,
    };
  }

  const seen = new Set<number>();
  const uniqueIds: number[] = [];
  for (let i = 0; i < cubeIds.length; i++) {
    const rawId = cubeIds[i];
    if (
      typeof rawId !== 'number' ||
      !Number.isInteger(rawId) ||
      rawId < 0 ||
      rawId >= cubes.length
    ) {
      return {
        valid: false,
        empty: false,
        uniqueIds: [],
        totalPrice: 0,
        workingCubes: cubes,
        invalidCubeId: typeof rawId === 'number' ? rawId : null,
        reasonAr: 'تعذّر الشراء المتعدد: إحدى الأراضي المختارة غير صالحة.',
      };
    }
    if (!seen.has(rawId)) {
      seen.add(rawId);
      uniqueIds.push(rawId);
    }
  }

  if (uniqueIds.length > BULK_BUY_MAX_CUBES) {
    return {
      valid: false,
      empty: false,
      uniqueIds,
      totalPrice: 0,
      workingCubes: cubes,
      invalidCubeId: uniqueIds[BULK_BUY_MAX_CUBES],
      reasonAr: `الحد الأقصى للشراء المتعدد هو ${BULK_BUY_MAX_CUBES} أرضاً في المرة الواحدة.`,
    };
  }

  const workingCubes = cubes.slice();
  let totalPrice = 0;

  for (let i = 0; i < uniqueIds.length; i++) {
    const id = uniqueIds[i];
    const cube = workingCubes[id];
    const hasSea = cube ? cube.themeId === 'sea' || cube.secondThemeId === 'sea' : false;
    if (!cube || hasSea || !isPurchasableNeutralCube(workingCubes, cube)) {
      return {
        valid: false,
        empty: false,
        uniqueIds,
        totalPrice: 0,
        workingCubes: cubes,
        invalidCubeId: id,
        reasonAr:
          'تعذّر الشراء المتعدد: إحدى الأراضي المختارة غير متاحة للشراء أو غير مجاورة لمملكتك.',
      };
    }
    totalPrice += getCubePurchasePrice(workingCubes, cube);
    workingCubes[id] = { ...cube, owner: 'player' as const };
  }

  return {
    valid: true,
    empty: false,
    uniqueIds,
    totalPrice,
    workingCubes,
    invalidCubeId: null,
    reasonAr: null,
  };
}

export function countAdjacentSeas(cubes: Cube[], cube: Cube): number {
  return getOrthogonalNeighbors(cubes, cube.row, cube.col).filter(
    (neighbor) => neighbor.owner === 'player' && neighbor.themeId === 'sea'
  ).length;
}

export function getSeaFishOutput(cubes: Cube[], cube: Cube): {
  amount: number;
  bonusPercent: number;
  adjacentSeas: number;
} {
  const adjacentSeas = countAdjacentSeas(cubes, cube);
  const bonusRatio = Math.min(
    SEA_ADJACENCY_BONUS_MAX,
    adjacentSeas * SEA_ADJACENCY_BONUS_STEP
  );
  const baseOutput = THEMES.sea.outputAmount ?? 2;
  return {
    amount: Math.floor(baseOutput * (1 + bonusRatio)),
    bonusPercent: Math.round(bonusRatio * 100),
    adjacentSeas,
  };
}

// V5 Prompt 3: Per-cycle service gold mints and gold aura multipliers are removed.
// Income for shops/restaurants/cafes/hotels comes exclusively from citizen spending.

export function checkMaterialCosts(
  warehouse: Warehouse,
  themeId: ThemeId,
  level: 1 | 2 = 2
): { ok: boolean; missing: Array<{ resource: TradedResourceKey; needed: number; have: number }> } {
  if (level < 2) {
    return { ok: true, missing: [] };
  }
  const costs = THEMES[themeId].materialCosts;
  if (!costs) return { ok: true, missing: [] };

  const missing: Array<{ resource: TradedResourceKey; needed: number; have: number }> = [];
  for (const [res, amt] of Object.entries(costs) as Array<[TradedResourceKey, number]>) {
    if (amt <= 0) continue;
    const have = warehouse[res] ?? 0;
    if (have < amt) {
      missing.push({ resource: res, needed: amt, have });
    }
  }
  return { ok: missing.length === 0, missing };
}

export function canPlaceThemeOnCube(
  cube: Cube,
  themeId: ThemeId,
  level: 1 | 2
): { valid: boolean; targetSlot: SlotIndex | null; reason?: 'rocky_required' | 'invalid' } {
  if (cube.owner !== 'player' || cube.privateOwnerId != null || cube.collateralLoanId != null) {
    return { valid: false, targetSlot: null, reason: 'invalid' };
  }
  const theme = THEMES[themeId];
  if (theme.unlockLevel > level || themeId === 'palace') {
    return { valid: false, targetSlot: null, reason: 'invalid' };
  }
  if (theme.rockyOnly && !cube.isRocky) {
    return { valid: false, targetSlot: null, reason: 'rocky_required' };
  }

  if (theme.footprint === 'full') {
    if (cube.themeId === null && cube.secondThemeId === null) {
      return { valid: true, targetSlot: 0 };
    }
    return { valid: false, targetSlot: null, reason: 'invalid' };
  }

  // Half-size theme
  if (cube.themeId === null) {
    return { valid: true, targetSlot: 0 };
  }
  if (THEMES[cube.themeId].footprint === 'half' && cube.secondThemeId === null) {
    return { valid: true, targetSlot: 1 };
  }
  return { valid: false, targetSlot: null, reason: 'invalid' };
}

interface WorkerCandidate {
  cubeId: number;
  slot: SlotIndex;
  themeId: ThemeId;
  workersNeeded: number;
  builtAt: number;
  priorityIndex: number;
}

export function computeStaffing(
  cubes: Cube[],
  population: number,
  citizens?: Citizen[]
): StaffingStatus {
  const candidates: WorkerCandidate[] = [];
  const staffedSlots = new Set<string>();
  let totalWorkersNeeded = 0;
  let totalWorkersEmployed = 0;

  // Element 4.4: Pre-count living private workers per cube+owner for O(N) lookup
  const privateWorkersByCube = new Map<string, number>();
  if (citizens && citizens.length > 0) {
    for (const c of citizens) {
      if (c.jobCubeId !== null && typeof c.employerId === 'number') {
        const key = `${c.jobCubeId}:${c.employerId}`;
        privateWorkersByCube.set(key, (privateWorkersByCube.get(key) ?? 0) + 1);
      }
    }
  }

  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    const isPrivate = typeof cube.privateOwnerId === 'number';

    const slots: Array<{ slot: SlotIndex; themeId: ThemeId | null; builtAt: number | null }> = [
      { slot: 0, themeId: cube.themeId, builtAt: cube.builtAt },
      { slot: 1, themeId: cube.secondThemeId, builtAt: cube.secondBuiltAt },
    ];

    for (const entry of slots) {
      if (!entry.themeId) continue;
      const def = THEMES[entry.themeId];
      if (def.workers === 0) {
        staffedSlots.add(makeSlotKey(cube.id, entry.slot));
        continue;
      }

      totalWorkersNeeded += def.workers;

      if (isPrivate) {
        // Permitted amendment (Element 4.4): private buildings are staffed ONLY by living ad-filled holders
        const filled =
          privateWorkersByCube.get(`${cube.id}:${cube.privateOwnerId}`) ?? 0;
        totalWorkersEmployed += Math.min(def.workers, filled);
        if (filled >= def.workers) {
          staffedSlots.add(makeSlotKey(cube.id, entry.slot));
        }
      } else {
        // Frozen crown priority staffing
        const idx = WORKER_PRIORITY_ORDER.indexOf(entry.themeId);
        candidates.push({
          cubeId: cube.id,
          slot: entry.slot,
          themeId: entry.themeId,
          workersNeeded: def.workers,
          builtAt: entry.builtAt ?? 0,
          priorityIndex: idx === -1 ? 999 : idx,
        });
      }
    }
  }

  candidates.sort((a, b) => {
    if (a.priorityIndex !== b.priorityIndex) return a.priorityIndex - b.priorityIndex;
    if (a.builtAt !== b.builtAt) return a.builtAt - b.builtAt;
    if (a.cubeId !== b.cubeId) return a.cubeId - b.cubeId;
    return a.slot - b.slot;
  });

  let remainingWorkers = Math.max(0, population);

  for (const c of candidates) {
    if (remainingWorkers >= c.workersNeeded) {
      remainingWorkers -= c.workersNeeded;
      totalWorkersEmployed += c.workersNeeded;
      staffedSlots.add(makeSlotKey(c.cubeId, c.slot));
    }
  }

  return {
    totalWorkersNeeded,
    totalWorkersEmployed,
    staffedSlots,
  };
}

/**
 * V5 Prompt 7: these themes are produced EXCLUSIVELY by the chain engine
 * (src/game/chains.ts) with per-building stores and physical transport.
 * advanceProductionTick must never touch them — otherwise goods would be
 * created/teleported through the old global-warehouse path.
 */
export const CHAIN_MANAGED_THEMES: ReadonlySet<ThemeId> = new Set<ThemeId>([
  'wheat_farm',
  'mill',
  'bakery',
  // V5 Prompt 8: chains 2 + clothing run through the same engine.
  'cotton_farm',
  // Chain Step 3, chain-plan element 4 (flax): the flax farm is a
  // chain theme — WITHOUT this entry production.ts ALSO ran its cycle
  // (burning 1 water and producing nothing, since the THEMES entry
  // carries no outputResource) while the chain tick produced the
  // flax — a silent 2-water-per-3-flax leak in live play. Every chain
  // theme must be listed here, exactly once, when its recipe lands.
  'flax_farm',
  'weaver',
  'clothing_factory',
  // Chain Step 3, chain-plan element 5 (leather → shoes): the tannery
  // and the shoe workshop are chain themes — their recipes live in
  // CHAIN_RECIPES and their inputs/outputs are chain stores.
  'tannery',
  'shoe_workshop',
  // Chain Step 3, chain-plan element 6 (iron/tools): the smith and the
  // carpenter joined this set in the SAME commit as their recipes —
  // the flax lesson above is why this line is not optional.
  'blacksmith',
  'carpenter',
  'cafe',
  'restaurant',
]);

function getShortageForTheme(themeId: ThemeId): ShortageReason {
  switch (themeId) {
    case 'farm':
    case 'wheat_farm':
    case 'cafe':
      return 'no_water';
    case 'pasture':
      return 'no_crops';
    case 'bakery':
      return 'no_flour';
    case 'restaurant':
      return 'no_bread_protein';
    case 'workshop':
      return 'no_iron_wood';
    case 'jeweler':
      return 'no_gold_gem';
    case 'shop':
      return 'no_surplus_food';
    default:
      return null;
  }
}

function hasInputsForTheme(
  themeId: ThemeId,
  warehouse: Warehouse,
  cube?: Cube
): boolean {
  if (themeId === 'pasture') {
    return (warehouse.crops ?? 0) >= pastureSpecFor(cube).inputCrops;
  }
  const inputs = THEMES[themeId].inputs;
  if (!inputs || inputs.length === 0) return true;
  return inputs.every((inp) => (warehouse[inp.resource] ?? 0) >= inp.amount);
}

export function resolveCycleOutput(
  themeId: ThemeId,
  cube: Cube,
  allCubes: Cube[],
  warehouse: Warehouse,
  gold: number,
  _population: number
): {
  gold: number;
  shortage: ShortageReason;
  resourceProduced?: { resource: TradedResourceKey; amount: number } | null;
  /** Chain Step 3, chain-plan element 5 (leather → shoes): the animal
   * kind of a completed pasture cycle — the TICK reducer counts it
   * into the chain ledger's slaughter-cycle counters, the sole source
   * for creating hide. Null for every non-pasture theme. */
  pastureCycle?: 'sheep' | 'cattle' | null;
} {
  const def = THEMES[themeId];
  // Chain element 0: a pasture's real spec comes from its animal kind.
  const pastureSpec = themeId === 'pasture' ? pastureSpecFor(cube) : null;
  const effInputs = pastureSpec
    ? [{ resource: 'crops' as TradedResourceKey, amount: pastureSpec.inputCrops }]
    : def.inputs;
  const effOutputResource = pastureSpec ? pastureSpec.outputResource : def.outputResource;
  const effOutputAmount = pastureSpec ? pastureSpec.outputAmount : def.outputAmount;

  if (themeId === 'sea') {
    const seaOut = getSeaFishOutput(allCubes, cube);
    // Tier 4 (D3): a full batch that does not fit in storage is not
    // produced at all — the fish stay in the sea. Production pauses
    // at the storage cap instead of overflowing it.
    const amount =
      seaOut.amount > 0 &&
      getStorageHeadroom(allCubes, warehouse, 'fish') >= seaOut.amount
        ? seaOut.amount
        : 0;
    warehouse.fish += amount;
    return {
      gold,
      shortage: null,
      resourceProduced:
        amount > 0 ? { resource: 'fish', amount } : null,
    };
  }

  // Tier 4 (D3): same all-or-nothing storage rule for produced
  // goods — when the store cannot take a full batch the cycle
  // produces nothing and consumes nothing (inputs are not burned
  // for goods that would have nowhere to go).
  // Chain Step 3, chain-plan element 5 (leather → shoes): the hide is
  // part of the SAME pasture cycle as the meat — if the warehouse
  // cannot take the hide batch, the whole cycle waits (the meat stays
  // in the pasture too). The two products of one animal never desync.
  if (
    effOutputResource &&
    effOutputAmount &&
    getStorageHeadroom(allCubes, warehouse, effOutputResource) <
      effOutputAmount
  ) {
    return { gold, shortage: null, resourceProduced: null, pastureCycle: null };
  }
  if (
    pastureSpec &&
    pastureSpec.hidePerCycle > 0 &&
    getStorageHeadroom(allCubes, warehouse, 'hide') < pastureSpec.hidePerCycle
  ) {
    return { gold, shortage: null, resourceProduced: null, pastureCycle: null };
  }

  // Check required inputs
  if (effInputs && effInputs.length > 0) {
    const canPay = effInputs.every((inp) => (warehouse[inp.resource] ?? 0) >= inp.amount);
    if (!canPay) {
      return {
        gold,
        shortage: getShortageForTheme(themeId),
        resourceProduced: null,
      };
    }
    for (const inp of effInputs) {
      warehouse[inp.resource] = Math.max(0, (warehouse[inp.resource] ?? 0) - inp.amount);
    }
  }

  let resourceProduced: { resource: TradedResourceKey; amount: number } | null = null;
  if (effOutputResource && effOutputAmount) {
    warehouse[effOutputResource] = (warehouse[effOutputResource] ?? 0) + effOutputAmount;
    if (effOutputAmount > 0) {
      resourceProduced = {
        resource: effOutputResource as TradedResourceKey,
        amount: effOutputAmount,
      };
    }
  }

  // Chain Step 3, chain-plan element 5 (leather → shoes): the hide is
  // the slaughter byproduct of THIS cycle — it lands in the warehouse
  // beside the meat, in the same atomic deposit. No prayer bonus on
  // the hide: the bonus blesses the meat (the resourceProduced the
  // caller feeds to applyPrayerResourceBonus); the hide is a fixed
  // count per animal, not a yield to bless.
  let pastureCycle: 'sheep' | 'cattle' | null = null;
  if (pastureSpec && resourceProduced) {
    warehouse.hide = (warehouse.hide ?? 0) + pastureSpec.hidePerCycle;
    pastureCycle = cube.pastureAnimal === 'cattle' ? 'cattle' : 'sheep';
  }

  return { gold, shortage: null, resourceProduced, pastureCycle };
}

/**
 * Shared prayer-bonus accounting (V5 Prompt 2, single math site): +28%
 * efficiency on RESOURCE outputs only, proportional to the share of the
 * building's workers carrying an active prayer buff, with the fractional
 * remainder pooled per cube. Used by advanceProductionTick and by the
 * Prompt 7 chain engine so chain buildings keep the exact same bonus —
 * and every bonus unit is returned explicitly so callers can ledger it.
 */
export function accumulatePrayerBonus(
  pool: Record<number, number>,
  cubeId: number,
  slot: SlotIndex,
  citizens: Citizen[] | undefined,
  producedAmount: number,
  nowTotalGameMinutes: number | undefined
): { extraUnits: number; pool: Record<number, number> } {
  const nextPool: Record<number, number> = { ...pool };
  const canApply =
    typeof nowTotalGameMinutes === 'number' &&
    Number.isFinite(nowTotalGameMinutes) &&
    Array.isArray(citizens) &&
    citizens.length > 0;
  if (!canApply || producedAmount <= 0) return { extraUnits: 0, pool: nextPool };

  let totalWorkers = 0;
  let buffedWorkers = 0;
  for (let i = 0; i < citizens!.length; i++) {
    const c = citizens![i];
    if (c.jobCubeId !== cubeId) continue;
    if (c.jobSlot !== undefined && c.jobSlot !== null && c.jobSlot !== slot) {
      continue;
    }
    totalWorkers += 1;
    if (
      typeof c.prayerBuffUntil === 'number' &&
      Number.isFinite(c.prayerBuffUntil) &&
      c.prayerBuffUntil > nowTotalGameMinutes!
    ) {
      buffedWorkers += 1;
    }
  }
  if (totalWorkers === 0 || buffedWorkers === 0) return { extraUnits: 0, pool: nextPool };

  const buffedRatio = buffedWorkers / totalWorkers;
  const bonus = producedAmount * PRAYER_EFFICIENCY_BONUS * buffedRatio;
  if (!Number.isFinite(bonus) || bonus <= 0) return { extraUnits: 0, pool: nextPool };

  const prevRaw = nextPool[cubeId];
  const prevPool =
    typeof prevRaw === 'number' && Number.isFinite(prevRaw) && prevRaw > 0
      ? prevRaw
      : 0;
  const accumulated = Math.round((prevPool + bonus) * 1e6) / 1e6;
  const extraUnits = Math.floor(accumulated);
  const remainder = Math.min(
    PRAYER_BONUS_POOL_MAX,
    Math.max(0, Math.round((accumulated - extraUnits) * 1e6) / 1e6)
  );
  if (remainder > 0) {
    nextPool[cubeId] = remainder;
  } else {
    delete nextPool[cubeId];
  }
  return { extraUnits, pool: nextPool };
}

export interface ProductionTickResult {
  cubes: Cube[];
  warehouse: Warehouse;
  gold: number;
  prayerBonusPool: Record<number, number>;
  /** Chain Step 3, chain-plan element 5 (leather → shoes): the pasture
   * cycles completed on this tick, by animal — the TICK reducer counts
   * them into the chain ledger's slaughter-cycle counters. */
  pastureCycles: { sheep: number; cattle: number };
}

export function advanceProductionTick(
  cubes: Cube[],
  warehouse: Warehouse,
  gold: number,
  population: number,
  citizens?: Citizen[],
  prayerBonusPool?: Record<number, number>,
  nowTotalGameMinutes?: number,
  totalMonths?: number
): ProductionTickResult {
  const staffing = computeStaffing(cubes, population, citizens);
  const nextWarehouse: Warehouse = { ...warehouse };
  let nextPrayerBonusPool: Record<number, number> = prayerBonusPool
    ? { ...prayerBonusPool }
    : {};
  // Chain Step 3, chain-plan element 5 (leather → shoes): the pasture
  // cycles completed on this tick, by animal — counted here (both
  // slots) and adopted into the chain ledger by the TICK reducer.
  const pastureCycles = { sheep: 0, cattle: 0 };

  // V5 Prompt 2 Element 3 (Single buff application site): +28% efficiency on resource outputs ONLY
  // Never touches gold. Accumulates fractional remainder per cube.
  // Prompt 7: the math lives in accumulatePrayerBonus so the chain engine
  // applies the identical bonus to chain buildings.
  const applyPrayerResourceBonus = (
    cubeId: number,
    slot: SlotIndex,
    produced: { resource: TradedResourceKey; amount: number } | null | undefined
  ) => {
    if (!produced || produced.amount <= 0) return;
    const res = accumulatePrayerBonus(
      nextPrayerBonusPool,
      cubeId,
      slot,
      citizens,
      produced.amount,
      nowTotalGameMinutes
    );
    nextPrayerBonusPool = res.pool;
    if (res.extraUnits > 0) {
      nextWarehouse[produced.resource] =
        (nextWarehouse[produced.resource] ?? 0) + res.extraUnits;
    }
  };

  // V5 Prompt 9 (plan §3: productivity ↔ living standard): a slot's pace
  // is bent by its own workers' recent lived food history. Exactly 1
  // when no worker has history — legacy scenarios are bit-for-bit kept.
  // V5 Prompt 12: the SAME factor now also carries the workers' illness
  // (combinedPaceFactorForWorkers = living x sickness; a healthy crew
  // keeps the Prompt 9 pace bit-for-bit).
  const paceMonths =
    typeof totalMonths === 'number' && Number.isFinite(totalMonths)
      ? Math.max(0, Math.trunc(totalMonths))
      : monthsFromGameMinutes(nowTotalGameMinutes ?? 0);
  const livingFactor = (cubeId: number, slot: SlotIndex): number => {
    if (!citizens || citizens.length === 0) return 1;
    const workers = citizens.filter(
      (c) => c.jobCubeId === cubeId && (c.jobSlot ?? 0) === slot
    );
    if (workers.length === 0) return 1;
    // Mega-audit Tier 6 (F1): the slot's own theme names the trade the
    // crew's earned skill is measured in.
    const cube = cubes[cubeId];
    const themeId = cube
      ? slot === 0
        ? cube.themeId
        : cube.secondThemeId
      : null;
    return combinedPaceFactorForWorkers(workers, paceMonths, themeId);
  };

  // Mega-audit Tier 2-C: fish is caught by people, not by water. A sea
  // slot's pace is scaled by the share of its crew actually seated —
  // full crew fishes at full pace, half a crew at half pace, and an
  // uncrewed sea produces NOTHING (livingFactor alone returns 1 for an
  // empty slot, which is the legacy convention for abstract-staffed
  // buildings; the sea is the first theme whose output is bound to its
  // real crew). Callers that pass no citizens (legacy/test paths) keep
  // the abstract behaviour: computeStaffing already gated the slot on
  // the population budget, so the factor is 1 there.
  // One convention is inherited from the rest of the engine: labor
  // matching runs ONLY at month boundaries, so before the labor office
  // has EVER seated a crown worker (a new kingdom's first month), no
  // building's output is bound to real seats — chain buildings fish
  // their fields abstractly too, and their pace factor is likewise 1
  // with no workers seated. The sea follows the same rule: while no
  // citizen holds any crown job, the abstract staffing gate alone
  // decides; from the first matching onward, the boat's real crew —
  // or its absence — decides. (Without this, a kingdom's first month
  // would starve on a technicality: its fishermen cannot be seated
  // before the first month-end matching exists.)
  const seaCrewPaceFactor = (cubeId: number, slot: SlotIndex): number => {
    if (!citizens || citizens.length === 0) return 1;
    const crewSize = THEMES.sea.workers;
    if (crewSize <= 0) return 1;
    let seated = 0;
    let anyCrownJob = false;
    for (const c of citizens) {
      if (c.jobCubeId !== null && c.employerId == null) anyCrownJob = true;
      if (
        c.jobCubeId === cubeId &&
        (c.jobSlot ?? 0) === slot &&
        c.jobThemeId === 'sea'
      ) {
        seated += 1;
      }
    }
    if (!anyCrownJob) return 1;
    return Math.min(1, seated / crewSize);
  };

  const nextCubes = cubes.map((cube) => {
    if (cube.owner !== 'player') return cube;
    // V5 Prompt 9 (A2): a degraded building (unpaid upkeep) produces
    // nothing at all until maintenance is paid again.
    if (cube.degraded) return cube;
    if (!cube.themeId && !cube.secondThemeId) return cube;

    let progress = cube.progress;
    let secondProgress = cube.secondProgress;
    let shortage = cube.shortage;
    let secondShortage = cube.secondShortage;
    let mutated = false;

    if (cube.themeId && !CHAIN_MANAGED_THEMES.has(cube.themeId)) {
      const def = THEMES[cube.themeId];
      const cycleSeconds =
        cube.themeId === 'pasture'
          ? pastureSpecFor(cube).cycleSeconds
          : def.cycleSeconds;
      if (cycleSeconds !== null) {
        const isStaffed = staffing.staffedSlots.has(makeSlotKey(cube.id, 0));
        if (isStaffed) {
          mutated = true;
          progress +=
            livingFactor(cube.id, 0) *
            (cube.themeId === 'sea' ? seaCrewPaceFactor(cube.id, 0) : 1);
          if (progress >= cycleSeconds) {
            progress = 0;
            const res = resolveCycleOutput(
              cube.themeId,
              cube,
              cubes,
              nextWarehouse,
              0,
              population
            );
            if (res.pastureCycle) pastureCycles[res.pastureCycle] += 1;
            applyPrayerResourceBonus(cube.id, 0, res.resourceProduced);
            shortage = res.shortage;
          } else if (shortage && hasInputsForTheme(cube.themeId, nextWarehouse, cube)) {
            shortage = null;
          }
        }
      }
    }

    if (cube.secondThemeId && !CHAIN_MANAGED_THEMES.has(cube.secondThemeId)) {
      const def = THEMES[cube.secondThemeId];
      const cycleSeconds2 =
        cube.secondThemeId === 'pasture'
          ? pastureSpecFor(cube).cycleSeconds
          : def.cycleSeconds;
      if (cycleSeconds2 !== null) {
        const isStaffed = staffing.staffedSlots.has(makeSlotKey(cube.id, 1));
        if (isStaffed) {
          mutated = true;
          secondProgress +=
            livingFactor(cube.id, 1) *
            (cube.secondThemeId === 'sea' ? seaCrewPaceFactor(cube.id, 1) : 1);
          if (secondProgress >= cycleSeconds2) {
            secondProgress = 0;
            const res = resolveCycleOutput(
              cube.secondThemeId,
              cube,
              cubes,
              nextWarehouse,
              0,
              population
            );
            if (res.pastureCycle) pastureCycles[res.pastureCycle] += 1;
            applyPrayerResourceBonus(cube.id, 1, res.resourceProduced);
            secondShortage = res.shortage;
          } else if (
            secondShortage &&
            hasInputsForTheme(cube.secondThemeId, nextWarehouse, cube)
          ) {
            secondShortage = null;
          }
        }
      }
    }

    if (!mutated) return cube;
    return {
      ...cube,
      progress,
      secondProgress,
      shortage,
      secondShortage,
    };
  });

  return {
    cubes: nextCubes,
    warehouse: nextWarehouse,
    gold,
    prayerBonusPool: nextPrayerBonusPool,
    pastureCycles,
  };
}

/**
 * Mega-audit Tier 3 (E3, RED-04 High): the board itself used to pass
 * hydrate completely unvalidated — a forged save returned 144/144
 * cubes player-owned with grand markets built, and every downstream
 * system (citizens' homes/jobs, provinces, production) trusted it.
 * This sanitizer rebuilds the board's identity from its structure:
 *  - id/row/col are FORCED from the array index (the board is a fixed
 *    GRID_SIZE x GRID_SIZE grid; position is not the save's to claim);
 *  - owner must be one of player/neutral/bank, else neutral;
 *  - theme ids must exist in THEMES, else the slot is empty;
 *  - at most ONE palace, on a player cube (the first carrier keeps it);
 *  - build timestamps must be finite and not in the future;
 *  - CONNECTIVITY: owned territory (player + bank cubes) must form a
 *    single connected region containing the palace. The founding
 *    layout is a connected block and land is only ever bought adjacent
 *    to owned land, so honest saves always satisfy this; cubes in any
 *    other component revert to neutral wilderness with their buildings
 *    cleared. (A forged FULL-map save is trivially connected — the
 *    save-integrity stamp is the defense there; this stops partial
 *    forgery and scattered-land claims.)
 */
export function sanitizeCubesOnHydrate(rawCubes: unknown, now: number): Cube[] {
  const list = Array.isArray(rawCubes) ? rawCubes : [];
  const out: Cube[] = [];
  let palaceClaimed = false;

  for (let i = 0; i < TOTAL_CUBES; i++) {
    const raw =
      list[i] && typeof list[i] === 'object'
        ? (list[i] as Partial<Cube>)
        : {};
    const owner: Cube['owner'] =
      raw.owner === 'player' || raw.owner === 'bank' ? raw.owner : 'neutral';
    let themeId: Cube['themeId'] =
      typeof raw.themeId === 'string' &&
      (raw.themeId as string) in THEMES
        ? (raw.themeId as ThemeId)
        : null;
    let secondThemeId: Cube['secondThemeId'] =
      typeof raw.secondThemeId === 'string' &&
      (raw.secondThemeId as string) in THEMES
        ? (raw.secondThemeId as ThemeId)
        : null;

    // Single palace, player-owned only.
    const carriesPalace = themeId === 'palace' || secondThemeId === 'palace';
    if (carriesPalace) {
      if (owner !== 'player' || palaceClaimed) {
        if (themeId === 'palace') themeId = null;
        if (secondThemeId === 'palace') secondThemeId = null;
      } else {
        palaceClaimed = true;
      }
    }

    const cleanBuiltAt = (v: unknown, theme: ThemeId | null): number | null => {
      if (theme === null) return null;
      return typeof v === 'number' && Number.isFinite(v)
        ? Math.max(0, Math.min(now + 300_000, v))
        : now;
    };

    out.push({
      ...(raw as Cube),
      id: i,
      row: Math.floor(i / GRID_SIZE),
      col: i % GRID_SIZE,
      owner,
      themeId,
      secondThemeId,
      builtAt: cleanBuiltAt(raw.builtAt, themeId),
      secondBuiltAt: cleanBuiltAt(raw.secondBuiltAt, secondThemeId),
      // Chain element 0: the pasture's animal kind is the save's to
      // claim only within its two honest values; anything else is a
      // sheep pasture (the legacy default).
      pastureAnimal:
        raw.pastureAnimal === 'cattle'
          ? 'cattle'
          : raw.pastureAnimal === 'sheep'
            ? 'sheep'
            : undefined,
    });
  }

  // Connectivity over owned territory (player + bank), orthogonal.
  const owned = out.map((c) => c.owner === 'player' || c.owner === 'bank');
  const visited = new Array<boolean>(TOTAL_CUBES).fill(false);
  const components: number[][] = [];
  for (let i = 0; i < TOTAL_CUBES; i++) {
    if (!owned[i] || visited[i]) continue;
    const comp: number[] = [];
    const stack = [i];
    visited[i] = true;
    while (stack.length > 0) {
      const cur = stack.pop() as number;
      comp.push(cur);
      const r = Math.floor(cur / GRID_SIZE);
      const c = cur % GRID_SIZE;
      const neighbors = [
        r > 0 ? cur - GRID_SIZE : -1,
        r < GRID_SIZE - 1 ? cur + GRID_SIZE : -1,
        c > 0 ? cur - 1 : -1,
        c < GRID_SIZE - 1 ? cur + 1 : -1,
      ];
      for (const n of neighbors) {
        if (n >= 0 && owned[n] && !visited[n]) {
          visited[n] = true;
          stack.push(n);
        }
      }
    }
    components.push(comp);
  }
  if (components.length > 1) {
    const palaceIdx = out.findIndex(
      (c) => c.themeId === 'palace' || c.secondThemeId === 'palace'
    );
    let keep = components.find((comp) => comp.includes(palaceIdx));
    if (!keep) {
      keep = components.reduce((a, b) => (b.length > a.length ? b : a));
    }
    const keepSet = new Set(keep);
    for (const cube of out) {
      if ((cube.owner === 'player' || cube.owner === 'bank') && !keepSet.has(cube.id)) {
        cube.owner = 'neutral';
        cube.themeId = null;
        cube.secondThemeId = null;
        cube.builtAt = null;
        cube.secondBuiltAt = null;
        cube.privateOwnerId = null;
        cube.collateralLoanId = null;
        cube.bankAskPrice = null;
        cube.bankSeizedMonth = null;
      }
    }
  }
  return out;
}
