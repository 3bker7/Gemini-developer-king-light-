/**
 * Mizan م3 — «معونة المعيشة», the living allowance (Chain Step 3,
 * chain-plan element 7). The honest replacement for the interim
 * dual-price basics layer, which the Mizan plan cancelled: there is
 * ONE price for bread in the kingdom — the live shelf price, paid in
 * full by rich and poor alike — and the state's help is a TRANSFER,
 * never a price.
 *
 * Rule (Mizan plan, م3 as ratified):
 *  - A household whose MEASURED monthly income is below the cost of
 *    its basics basket receives exactly the difference — a slope, not
 *    a cliff: every extra gold of income removes one gold of
 *    allowance, so work always pays.
 *  - The basket is MEASURED with the living-cost index
 *    (computeFoodUnitCost — «مؤشر كلفة معيشة», a measuring rod only;
 *    it prices nothing at any till).
 *  - Income is measured, never declared: an employed adult's income
 *    is the wage table's floored wage for his real job slot; a
 *    business owner's income adds his books' last completed month's
 *    net (privateBooksLastMonth — one auditable month, never a live
 *    guess). A forged save cannot inflate eligibility away: the
 *    inputs are the wage table and the sealed books, not a stored
 *    "income" field.
 *  - The month's total is capped at a declared share of LAST month's
 *    recorded treasury operating revenue — an uncapped allowance is
 *    a permanent money-side hole (م3 anti-leak rule). The candidate
 *    share below is declared in code and is FIXED by the م8 gate run
 *    (element 10): the smallest share keeping the poor worker's
 *    surplus at or above the §3-1 band's floor.
 *  - Payment reuses the existing grant transform (transferGold,
 *    treasury → the household head's wallet) and is recorded under
 *    its own name in both ledgers: «معونة معيشة». No new payment
 *    system exists here — an eligibility + cap layer only.
 *  - No double-dip with the tax-policy grant: that grant is a wage
 *    tool paid to workers; this allowance is measured basics support
 *    paid to households. They are different lines with different
 *    causes, and both print their names.
 *  - When B32 (zakat) is built and the king routes it so, the zakat
 *    budget may fund this line under the same records — the funding
 *    source is a field on the payment, not a second mechanism.
 */
import { WAGE_BY_THEME } from './constants';
import { transferGold, type GoldStateSlice } from './goldLedger';
import { privateBooksNet } from './privateBooks';
import { flooredWage } from './payroll';
import { getPrivateAdWage } from './privateJobs';
import { wageFactorFor } from './wagePressure';
import { computeFoodUnitCost } from './spending';
import { ageYears } from './citizens';
import type { Citizen, Cube, PalaceOfPeople, PrivateAd, ThemeId } from './types';

/**
 * Cap share of last month's treasury operating revenue — FIXED by the
 * م8 calibration gate (2026-12-01, tests/audit/sim-mizan-battery.ts,
 * grid {10, 15, 20} × 5 personas × 60 months; data in
 * ~/workspace/sim-battery/). At 10 the tightest reasonable persona
 * (FIRM) held a median worker surplus of only 16.7% — one bad month
 * from the §3-1 floor of 15% — and DECEITFUL's treasury cover left
 * its band in 6 months; at 20, KIND's basket volatility broke the
 * ≤ 8-point band (10) with no surplus gain over 15 for any reasonable
 * persona. 15 is the smallest share at which every reasonable
 * persona's median surplus and cover hold their bands with margin
 * (HONEST 33.3%, FIRM 20.8%). The calibration hook that varied this
 * value during the gate run was removed at the freeze.
 */
export const LIVING_ALLOWANCE_CAP_PCT = 15;

export interface LivingAllowanceRecipient {
  householdId: number;
  headId: number;
  householdSize: number;
  /** Measured monthly income (wage table + sealed books). */
  incomeGold: number;
  /** The measured basics basket cost for this household. */
  basketGold: number;
  /** basket − income, before the cap. */
  dueGold: number;
  /** What was actually paid after the cap and the treasury's gold. */
  paidGold: number;
}

export interface LivingAllowanceResult {
  gold: number;
  citizens: Citizen[];
  citizenWealth: number;
  palaceOfPeople: PalaceOfPeople;
  recipients: LivingAllowanceRecipient[];
  totalPaid: number;
  /** The cap that bound this month (0 when last month had no revenue). */
  capGold: number;
  ledgerItems: Array<{ kind: 'gift'; amount: number; labelAr: string }>;
}

/** A citizen's job theme from his real job slot, or null. */
function jobThemeOf(citizen: Citizen, cubeById: Map<number, Cube>): string | null {
  if (typeof citizen.jobCubeId !== 'number') return null;
  const cube = cubeById.get(citizen.jobCubeId);
  if (!cube) return null;
  return citizen.jobSlot === 1 ? cube.secondThemeId : cube.themeId;
}

/**
 * Measured monthly income of one household: Σ employed adults'
 * wages + Σ owners' sealed last-month book nets. Pure measurement.
 *
 * Mizan م4 (board decision D5, condition C6): the wage measured is
 * the wage ACTUALLY PAID for that member's own job — for a crown
 * worker, the market-effective wage (table × his theme's factor,
 * floored); for a private employee, his own ad's stamped wage (the
 * exact number his owner pays him), falling back to the ad formula
 * (table × factor × 1.15, floored) when no live ad names him.
 * Declared approximation (C6): the ad wage is the figure the ad
 * sync last stamped at a month boundary — a floor decree or factor
 * move mid-month reaches it at the next sync, so the measurement
 * can lag the live market by at most one boundary, never more.
 * Before م4 (no factor map passed) every factor is 1 and the
 * measurement is the pre-م4 floored table wage, exactly.
 */
export function measureHouseholdIncome(input: {
  members: readonly Citizen[];
  cubes: readonly Cube[];
  minimumWageGold: number;
  totalMonths: number;
  /** Mizan م4: the market factor map + the live private ads. */
  wagePressure?: Partial<Record<ThemeId, number>>;
  privateAds?: readonly PrivateAd[];
}): number {
  const cubeById = new Map(input.cubes.map((c) => [c.id, c]));
  let income = 0;
  for (const m of input.members) {
    if (ageYears(m, input.totalMonths) < 14) continue;
    const theme = jobThemeOf(m, cubeById);
    if (theme) {
      const themeId = theme as ThemeId;
      const base = (WAGE_BY_THEME as Record<string, number>)[theme] ?? 0;
      if (m.employerId != null) {
        const ad = input.privateAds?.find((a) => a.filledBy === m.id);
        income += ad
          ? Math.max(0, Math.floor(ad.wage))
          : getPrivateAdWage(
              themeId,
              input.minimumWageGold,
              wageFactorFor(input.wagePressure, themeId)
            );
      } else {
        income += flooredWage(
          base,
          input.minimumWageGold,
          wageFactorFor(input.wagePressure, themeId)
        );
      }
    }
  }
  const ownerIds = new Set(input.members.map((m) => m.id));
  for (const cube of input.cubes) {
    if (
      typeof cube.privateOwnerId === 'number' &&
      ownerIds.has(cube.privateOwnerId) &&
      cube.privateBooksLastMonth
    ) {
      income += Math.max(0, privateBooksNet(cube.privateBooksLastMonth));
    }
  }
  return income;
}

export function runLivingAllowance(input: {
  citizens: Citizen[];
  cubes: Cube[];
  gold: number;
  palaceOfPeople?: PalaceOfPeople;
  inflationIndex: number;
  minimumWageGold: number;
  totalMonths: number;
  /** Last month's recorded treasury operating revenue (the cap base):
   * the previous LastMonthStats revenue lines, summed by the caller. */
  lastMonthRevenueGold: number;
  /** Mizan م4: the market factor map + live ads, for measuring
   * income at the wage actually paid (D5/C6). */
  wagePressure?: Partial<Record<ThemeId, number>>;
  privateAds?: readonly PrivateAd[];
}): LivingAllowanceResult {
  const unitCost = computeFoodUnitCost(input.inflationIndex);
  const capGold = Math.floor(
    (Math.max(0, input.lastMonthRevenueGold) * LIVING_ALLOWANCE_CAP_PCT) / 100
  );
  let goldSlice: GoldStateSlice = {
    gold: input.gold,
    citizens: input.citizens,
    citizenWealth: input.citizens.reduce((s, c) => s + Math.max(0, c.wealth), 0),
    palaceOfPeople: input.palaceOfPeople ?? { gold: 0, heldEstates: 0 },
    // The allowance moves treasury ↔ citizens only; the bank seat is
    // the inert stub every audited slice carries (as in spending).
    peoplesBank: {
      gold: 0,
      portfolio: {},
      totalTrades: 0,
      lastTradeMonth: null,
      lastTradeAr: null,
    },
    ledger: [],
    day: 0,
  };

  // Households in deterministic id order (the same order spending
  // uses), each measured on its own real members.
  const byHousehold = new Map<number, Citizen[]>();
  for (const c of input.citizens) {
    const arr = byHousehold.get(c.householdId);
    if (arr) arr.push(c);
    else byHousehold.set(c.householdId, [c]);
  }
  const householdIds = [...byHousehold.keys()].sort((a, b) => a - b);

  const recipients: LivingAllowanceRecipient[] = [];
  const ledgerItems: LivingAllowanceResult['ledgerItems'] = [];
  let remainingCap = capGold;
  let totalPaid = 0;

  for (const householdId of householdIds) {
    const members = byHousehold.get(householdId) ?? [];
    if (members.length === 0) continue;
    const basketGold = members.length * unitCost;
    const incomeGold = measureHouseholdIncome({
      members,
      cubes: input.cubes,
      minimumWageGold: input.minimumWageGold,
      totalMonths: input.totalMonths,
      wagePressure: input.wagePressure,
      privateAds: input.privateAds,
    });
    const dueGold = Math.max(0, basketGold - incomeGold);
    if (dueGold <= 0) continue;
    // The head receives: the eldest adult (age, then id — the family's
    // own seniority order).
    const adults = members
      .filter((c) => ageYears(c, input.totalMonths) >= 14)
      .sort(
        (a, b) =>
          ageYears(b, input.totalMonths) - ageYears(a, input.totalMonths) ||
          a.id - b.id
      );
    const head = adults[0] ?? members.slice().sort((a, b) => a.id - b.id)[0];
    if (!head) continue;
    const record: LivingAllowanceRecipient = {
      householdId,
      headId: head.id,
      householdSize: members.length,
      incomeGold,
      basketGold,
      dueGold,
      paidGold: 0,
    };
    recipients.push(record);
    const payable = Math.min(dueGold, remainingCap, Math.max(0, goldSlice.gold));
    if (payable <= 0) continue;
    const tx = transferGold(goldSlice, {
      from: 'treasury',
      to: 'citizens',
      citizenId: head.id,
      amount: payable,
      kind: 'gift',
      labelAr: 'معونة معيشة',
    });
    if (!tx.ok) continue;
    goldSlice = tx.state;
    remainingCap -= payable;
    totalPaid += payable;
    record.paidGold = payable;
    ledgerItems.push({ kind: 'gift', amount: payable, labelAr: 'معونة معيشة' });
  }

  return {
    gold: goldSlice.gold,
    citizens: goldSlice.citizens ?? input.citizens,
    citizenWealth: goldSlice.citizenWealth,
    palaceOfPeople: goldSlice.palaceOfPeople,
    recipients,
    totalPaid,
    capGold,
    ledgerItems,
  };
}
