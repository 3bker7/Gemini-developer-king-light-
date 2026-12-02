import {
  ARREARS_PENALTY_MAX,
  ARREARS_PENALTY_PER_CAPITA,
  ENTERTAINMENT_CAFE_BONUS,
  ENTERTAINMENT_MOSQUE_BONUS,
  ENTERTAINMENT_RESTAURANT_BONUS,
  ENTERTAINMENT_SEA_BONUS,
  ENTERTAINMENT_SHOP_OR_MARKET_BONUS,
  ENTERTAINMENT_THEATER_BONUS,
  ENTERTAINMENT_VARIETY_BONUS,
  ENTERTAINMENT_VARIETY_MIN_TYPES,
  FOOD_PER_PERSON_PER_DAY,
  FOOD_RESOURCES,
  GRID_SIZE,
  GROWTH_SATISFACTION_MIN,
  HOUSE_CAPACITY,
  HUNGER_SATISFACTION_CAP,
  LEVEL_1_POPULATION_FLOOR,
  PEOPLE_PER_WATER_PER_DAY,
  POPULATION_CHANGE_STEP,
  REPUTATION_DRIFT_FACTOR,
  SCHOOL_REPUTATION_MULTIPLIER,
  SHRINK_SATISFACTION_BELOW,
  WAGE_BY_THEME,
  WEIGHT_ENTERTAINMENT,
  WEIGHT_FOOD,
  WEIGHT_HOUSING,
  WEIGHT_WATER,
} from './constants';
import { aggregateDailyFood, HUNGER_AVG_SCORE_THRESHOLD } from './needs';
import { CLASS_RANK } from './classes';
import type { Citizen, Cube, FoodResourceKey, NeedsBreakdown, ThemeId, Warehouse } from './types';

// Strictly counts Fish + Crops + Wheat + Fruit + Meat + Bread. Water NEVER counts as food.
export function getTotalFood(warehouse: Warehouse): number {
  return FOOD_RESOURCES.reduce((sum, key) => sum + Math.max(0, warehouse[key] ?? 0), 0);
}

// Bread counts double toward food variety.
export function getFoodVarietyCount(warehouse: Warehouse): number {
  let variety = 0;
  for (const key of FOOD_RESOURCES) {
    if ((warehouse[key] ?? 0) > 0) {
      variety += key === 'bread' ? 2 : 1;
    }
  }
  return variety;
}

export function getHouseCapacity(cubes: Cube[]): number {
  let houses = 0;
  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    if (cube.themeId === 'house') houses += 1;
    if (cube.secondThemeId === 'house') houses += 1;
  }
  return houses * HOUSE_CAPACITY;
}

export function hasThemeBuilt(cubes: Cube[], themeId: ThemeId): boolean {
  return cubes.some(
    (cube) =>
      cube.owner === 'player' &&
      (cube.themeId === themeId || cube.secondThemeId === themeId)
  );
}

export function hasAnyShopOrMarket(cubes: Cube[]): boolean {
  return hasThemeBuilt(cubes, 'shop') || hasThemeBuilt(cubes, 'grand_market');
}

export function hasSeaAdjacentToHouse(cubes: Cube[]): boolean {
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    const hasHouse = cube.themeId === 'house' || cube.secondThemeId === 'house';
    if (!hasHouse) continue;

    for (const [dr, dc] of dirs) {
      const nr = cube.row + dr;
      const nc = cube.col + dc;
      if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) continue;
      const neighbor = cubes[nr * GRID_SIZE + nc];
      if (neighbor && neighbor.owner === 'player' && neighbor.themeId === 'sea') {
        return true;
      }
    }
  }
  return false;
}

export function getEntertainmentBreakdown(cubes: Cube[], warehouse: Warehouse) {
  const seaAdjacent = hasSeaAdjacentToHouse(cubes);
  const shopOrMarket = hasAnyShopOrMarket(cubes);
  const theater = hasThemeBuilt(cubes, 'theater');
  const mosque = hasThemeBuilt(cubes, 'mosque');
  const foodVariety = getFoodVarietyCount(warehouse) >= ENTERTAINMENT_VARIETY_MIN_TYPES;
  const cafe = hasThemeBuilt(cubes, 'cafe');
  const restaurant = hasThemeBuilt(cubes, 'restaurant');

  // Exact WP4 formula, capped at 100
  const score = Math.min(
    100,
    (seaAdjacent ? ENTERTAINMENT_SEA_BONUS : 0) +
      (shopOrMarket ? ENTERTAINMENT_SHOP_OR_MARKET_BONUS : 0) +
      (theater ? ENTERTAINMENT_THEATER_BONUS : 0) +
      (mosque ? ENTERTAINMENT_MOSQUE_BONUS : 0) +
      (foodVariety ? ENTERTAINMENT_VARIETY_BONUS : 0) +
      (cafe ? ENTERTAINMENT_CAFE_BONUS : 0) +
      (restaurant ? ENTERTAINMENT_RESTAURANT_BONUS : 0)
  );

  return {
    seaAdjacent,
    shopOrMarket,
    theater,
    mosque,
    foodVariety,
    cafe,
    restaurant,
    score,
  };
}

export function computeNeedsAndSatisfaction(
  cubes: Cube[],
  warehouse: Warehouse,
  population: number,
  hungerFlag: boolean,
  taxMoodDelta = 0,
  citizens?: readonly Citizen[],
  totalMonths = 0
): { needs: NeedsBreakdown; satisfaction: number } {
  const denom = Math.max(1, population);
  const houseCapacity = getHouseCapacity(cubes);

  // V5 Prompt 6 Element 2: Food component is aggregated from each living citizen's daily need, access & variety.
  const foodScore = aggregateDailyFood({
    warehouse,
    population,
    citizens,
    totalMonths,
  }).avgScore;
  const waterScore = Math.min(100, (Math.max(0, warehouse.water) / denom) * 100);
  const housingScore = Math.min(100, (houseCapacity / denom) * 100);
  const entertainmentScore = getEntertainmentBreakdown(cubes, warehouse).score;

  const weighted =
    WEIGHT_FOOD * foodScore +
    WEIGHT_WATER * waterScore +
    WEIGHT_HOUSING * housingScore +
    WEIGHT_ENTERTAINMENT * entertainmentScore;

  const baseFormula = Math.round(Math.max(0, Math.min(100, weighted)));
  const withMood = Math.max(0, Math.min(100, baseFormula + taxMoodDelta));
  // Active hunger cap: triggers when hungerFlag is set OR avg food score < 25 (caps satisfaction at 30).
  const effectiveHunger =
    hungerFlag || (population > 0 && foodScore < HUNGER_AVG_SCORE_THRESHOLD);
  const capped = effectiveHunger
    ? Math.min(HUNGER_SATISFACTION_CAP, withMood)
    : withMood;

  return {
    needs: {
      food: Math.round(foodScore),
      water: Math.round(waterScore),
      housing: Math.round(housingScore),
      entertainment: Math.round(entertainmentScore),
    },
    satisfaction: capped,
  };
}

/**
 * Mega-audit Tier 2 (S3): the satisfaction cost of unpaid obligations.
 * Pure and shared by EVERY satisfaction path (live reducer, monthly
 * processor, offline restore) so the number a player sees can never
 * depend on which code path computed it. 0 when there are no arrears;
 * otherwise proportional to arrears per citizen, capped.
 */
export function arrearsSatisfactionPenalty(
  arrears: number,
  population: number
): number {
  const a =
    typeof arrears === 'number' && Number.isFinite(arrears)
      ? Math.max(0, Math.floor(arrears))
      : 0;
  if (a <= 0) return 0;
  const pop =
    typeof population === 'number' && Number.isFinite(population)
      ? Math.max(1, Math.floor(population))
      : 1;
  return Math.min(
    ARREARS_PENALTY_MAX,
    Math.round((a / pop) * ARREARS_PENALTY_PER_CAPITA)
  );
}

/** Applies the arrears penalty to a satisfaction score (clamped 0..100). */
export function applyArrearsPenalty(
  satisfaction: number,
  arrears: number,
  population: number
): number {
  const next = satisfaction - arrearsSatisfactionPenalty(arrears, population);
  return Math.max(0, Math.min(100, next));
}

// ── Mega-audit Tier 6 (F2): INFLUENCE → KINGDOM REPUTATION ─────────────
// The audit (§C.5): reputation "does not read any citizen's
// opinionOfKing, memories, class, or standing — a kingdom of furious
// notables and a kingdom of furious nobodies drift identically if
// satisfaction matches." This is the missing substrate:
//
// - Every citizen carries a derived INFLUENCE (0..100) — never stored,
//   computed from what he IS: his derived class, the wage weight of
//   the office he holds, his wealth, the size of his family, and the
//   notable events of his recorded life (land bought, a child born, a
//   job gained, housing granted, an illness survived).
// - The kingdom's STANDING is the influence-weighted mean of its
//   citizens' real opinions of the king, mapped onto the reputation
//   scale. A notable's fury weighs more than a nobody's — because in
//   every real kingdom, it does.
// - Reputation keeps its satisfaction drift (the people's daily
//   bread) and gains a second, slower pull toward standing (what the
//   people who matter SAY about the king). With every opinion at 0 —
//   a fresh kingdom — standing is exactly 50 and the pull moves
//   nothing that the old drift would not have moved anyway at the
//   starting reputation; the gates that read reputation (village
//   joins, visas) were tuned against the satisfaction drift and this
//   pull is deliberately the smaller force (5% of the gap per day).

export const INFLUENCE_REPUTATION_PULL = 0.05;

const NOTABLE_MEMORY_KINDS: ReadonlySet<string> = new Set([
  'land_bought',
  'child_born',
  'job_gained',
  'got_housing',
  'recovered',
  'married',
]);

/** Family reach per citizen id: household mates + children, counted once. */
function buildFamilySizeById(
  citizens: readonly Citizen[]
): Map<number, number> {
  const householdCounts = new Map<number, number>();
  const childrenCounts = new Map<number, number>();
  for (const c of citizens) {
    householdCounts.set(
      c.householdId,
      (householdCounts.get(c.householdId) ?? 0) + 1
    );
    if (c.parentIds) {
      for (const parentId of c.parentIds) {
        childrenCounts.set(parentId, (childrenCounts.get(parentId) ?? 0) + 1);
      }
    }
  }
  const out = new Map<number, number>();
  for (const c of citizens) {
    out.set(
      c.id,
      (householdCounts.get(c.householdId) ?? 0) +
        (childrenCounts.get(c.id) ?? 0)
    );
  }
  return out;
}

function influenceWithFamilySize(
  citizen: Citizen,
  familySize: number
): number {
  const classScore = (CLASS_RANK[citizen.wealthClass ?? 'unemployed'] ?? 0) * 10;
  const officeScore = citizen.jobThemeId
    ? Math.min(15, Math.max(0, Math.floor(WAGE_BY_THEME[citizen.jobThemeId] ?? 0)))
    : 0;
  const wealthScore = Math.min(
    15,
    Math.floor(Math.sqrt(Math.max(0, citizen.wealth)))
  );
  const familyScore = Math.min(15, familySize * 2);
  let notable = 0;
  for (const m of citizen.memories ?? []) {
    if (NOTABLE_MEMORY_KINDS.has(m.kind)) notable += 1;
  }
  const memoryScore = Math.min(15, notable * 3);
  return Math.max(
    0,
    Math.min(100, classScore + officeScore + wealthScore + familyScore + memoryScore)
  );
}

/**
 * One citizen's standing in the kingdom, 0..100, from real components
 * only: class (0..40) + office wage weight (0..15) + wealth (0..15) +
 * family size (0..15) + notable memories (0..15).
 */
export function computeCitizenInfluence(
  citizen: Citizen,
  citizens: readonly Citizen[]
): number {
  const familySize = buildFamilySizeById(citizens).get(citizen.id) ?? 0;
  return influenceWithFamilySize(citizen, familySize);
}

/**
 * The kingdom's standing on the reputation scale (0..100): the
 * influence-weighted mean opinion of the king, mapped from
 * [-100, 100] onto [0, 100]. Returns null when no citizen carries any
 * influence weight (an empty registry) — reputation then follows the
 * satisfaction drift alone, exactly as before F2.
 */
export function computeKingdomStanding(
  citizens: readonly Citizen[]
): number | null {
  const familySizeById = buildFamilySizeById(citizens);
  let weightSum = 0;
  let opinionSum = 0;
  for (const c of citizens) {
    const influence = influenceWithFamilySize(c, familySizeById.get(c.id) ?? 0);
    if (influence <= 0) continue;
    weightSum += influence;
    opinionSum += influence * Math.max(-100, Math.min(100, c.opinionOfKing));
  }
  if (weightSum <= 0) return null;
  return 50 + opinionSum / weightSum / 2;
}

export interface DayRolloverPeopleResult {
  warehouse: Warehouse;
  population: number;
  popDelta: number;
  popEvent: 'grow' | 'shrink' | 'none';
  hungerFlag: boolean;
  satisfaction: number;
  needs: NeedsBreakdown;
  reputation: number;
}

export function processDayRolloverPeople(
  cubes: Cube[],
  warehouse: Warehouse,
  population: number,
  reputation: number,
  level: 1 | 2,
  taxMoodDelta = 0,
  citizens?: readonly Citizen[],
  totalMonths = 0
): DayRolloverPeopleResult {
  const nextWarehouse: Warehouse = { ...warehouse };
  // V5 Prompt 6 Element 2: Hunger triggers when aggregated citizen daily food score < 25
  const preConsumeFood = aggregateDailyFood({
    warehouse: nextWarehouse,
    population,
    citizens,
    totalMonths,
  });
  const hungerFlag =
    population > 0 && preConsumeFood.avgScore < HUNGER_AVG_SCORE_THRESHOLD;

  // Consume 1 food unit per person evenly from available food types.
  let remainingFoodToEat = Math.max(0, population * FOOD_PER_PERSON_PER_DAY);
  while (remainingFoodToEat > 0) {
    const availableKeys: FoodResourceKey[] = FOOD_RESOURCES.filter(
      (k) => (nextWarehouse[k] ?? 0) > 0
    );
    if (availableKeys.length === 0) break;

    const perTypeShare = Math.max(
      1,
      Math.floor(remainingFoodToEat / availableKeys.length)
    );
    for (const key of availableKeys) {
      if (remainingFoodToEat <= 0) break;
      const take = Math.min(nextWarehouse[key], perTypeShare, remainingFoodToEat);
      nextWarehouse[key] = Math.max(0, nextWarehouse[key] - take);
      remainingFoodToEat -= take;
    }
  }

  // Consume 1 Water per 2 people at day rollover.
  const waterNeeded = Math.floor(population / PEOPLE_PER_WATER_PER_DAY);
  nextWarehouse.water = Math.max(0, nextWarehouse.water - waterNeeded);

  const preGrowthEval = computeNeedsAndSatisfaction(
    cubes,
    nextWarehouse,
    population,
    hungerFlag,
    taxMoodDelta,
    citizens,
    totalMonths
  );

  const capacity = getHouseCapacity(cubes);
  const clinicExists = hasThemeBuilt(cubes, 'clinic');
  const schoolExists = hasThemeBuilt(cubes, 'school');

  let nextPopulation = population;
  let popEvent: 'grow' | 'shrink' | 'none' = 'none';

  if (
    preGrowthEval.satisfaction >= GROWTH_SATISFACTION_MIN &&
    capacity > population
  ) {
    nextPopulation = population + POPULATION_CHANGE_STEP;
    popEvent = 'grow';
  } else if (preGrowthEval.satisfaction < SHRINK_SATISFACTION_BELOW) {
    const popFloor = level === 1 ? LEVEL_1_POPULATION_FLOOR : 0;
    // Clinic halves population decline (rounded down)
    const loss = clinicExists
      ? Math.floor(POPULATION_CHANGE_STEP / 2)
      : POPULATION_CHANGE_STEP;
    const candidate = Math.max(popFloor, population - loss);
    if (candidate < population) {
      nextPopulation = candidate;
      popEvent = 'shrink';
    }
  }

  const popDelta = nextPopulation - population;

  // Reputation moves 10% toward Satisfaction; School speeds up positive Reputation gain x1.5
  const repDelta = preGrowthEval.satisfaction - reputation;
  const repFactor =
    repDelta > 0 && schoolExists
      ? REPUTATION_DRIFT_FACTOR * SCHOOL_REPUTATION_MULTIPLIER
      : REPUTATION_DRIFT_FACTOR;

  let nextReputation = Math.max(
    0,
    Math.min(100, reputation + repDelta * repFactor)
  );

  // Mega-audit Tier 6 (F2): the citizens' aggregated standing pulls
  // reputation too — slower than the satisfaction drift, and weighted
  // by each citizen's real influence, so a kingdom of furious notables
  // no longer drifts like a kingdom of furious nobodies. No citizens
  // (legacy callers) or zero total influence => the drift above is
  // the whole story, bit-for-bit the pre-F2 behaviour.
  if (citizens && citizens.length > 0) {
    const standing = computeKingdomStanding(citizens);
    if (standing !== null) {
      nextReputation = Math.max(
        0,
        Math.min(
          100,
          nextReputation + (standing - nextReputation) * INFLUENCE_REPUTATION_PULL
        )
      );
    }
  }

  const finalEval = computeNeedsAndSatisfaction(
    cubes,
    nextWarehouse,
    nextPopulation,
    hungerFlag,
    taxMoodDelta,
    citizens,
    totalMonths
  );

  return {
    warehouse: nextWarehouse,
    population: nextPopulation,
    popDelta,
    popEvent,
    hungerFlag,
    satisfaction: finalEval.satisfaction,
    needs: finalEval.needs,
    reputation: nextReputation,
  };
}
