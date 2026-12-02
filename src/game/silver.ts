// Mega-audit Tier 4 — SILVER (فضة), the sub-gold denomination
// (owner spec 2026-11-30). 1 gold = 100 silver.
//
// REPRESENTATION CHOICE (recorded per the owner's instruction):
// silver amounts are INTEGERS counting single silver coins — the
// atomic unit. No floats anywhere in money math, so there is no
// drift and no rounding mint/burn: every division that must stay
// exact uses the cumulative-floor method below, whose parts always
// sum EXACTLY to the whole. Since board repair V1, wages SETTLE in
// silver too (wageSettlement.ts): the treasury carries a silver
// purse (GameState.treasurySilver, 0-99) beside its gold, and every
// citizen carries his fractional silver (Citizen.wageSilver, 0-99)
// beside his gold wealth. An account's value is gold x 100 + silver
// at all times, and every settlement moves value exactly — the
// treasury loses precisely what citizens gain, to the coin.

export const SILVER_PER_GOLD = 100;

/** Days in the wage month (mirrors MONTH_DAYS in constants). */
export const WAGE_MONTH_DAYS = 30;

export function goldToSilver(gold: number): number {
  return Math.floor(gold) * SILVER_PER_GOLD;
}

/** Split an integer silver amount into its gold and silver parts. */
export function splitSilver(totalSilver: number): {
  gold: number;
  silver: number;
} {
  const t = Math.max(0, Math.floor(totalSilver));
  return { gold: Math.floor(t / SILVER_PER_GOLD), silver: t % SILVER_PER_GOLD };
}

/** Player-facing split: "33 ذهب و33 فضة" / "1250 ذهب" / "40 فضة". */
export function formatSilverAr(totalSilver: number): string {
  const { gold, silver } = splitSilver(totalSilver);
  if (gold > 0 && silver > 0) return `${gold} ذهب و${silver} فضة`;
  if (gold > 0) return `${gold} ذهب`;
  return `${silver} فضة`;
}

/**
 * The monthly system's advance for a wage, in exact silver:
 * 125% of the monthly wage (100% + the 25% monthly-system premium,
 * علاوة النظام الشهري). Computed per worker in silver, where it is
 * always exact — the crew total is then exact too (a farm crew of 2
 * at wage 10 advances 2 x 1,250 = 2,500 silver = 25 gold, never the
 * old per-worker gold rounding's 26).
 * Owner's anchor example: a 1,000-gold salary advances 1,250 gold
 * = 125,000 silver.
 */
export function monthlyAdvanceSilver(monthlyWageGold: number): number {
  return Math.floor(monthlyWageGold) * 125;
}

/**
 * The daily system's pay for one day of a monthly wage, in exact
 * silver — cumulative-floor division: the pay for day d is
 * floor(total x d / 30) - floor(total x (d-1) / 30), so the 30 daily
 * payments sum EXACTLY to the monthly wage in silver. Nothing is
 * minted on good days or burned on bad ones; the fraction simply
 * lands on the day the cumulative floor crosses it.
 * Owner's anchor example: 1,000 gold/month -> day 1 pays 3,333
 * silver = 33 gold + 33 silver (the remaining third of a silver
 * carries into later days).
 */
export function dailyWageSilver(
  monthlyWageGold: number,
  dayOfMonth: number
): number {
  const total = goldToSilver(monthlyWageGold);
  const d = Math.min(WAGE_MONTH_DAYS, Math.max(1, Math.floor(dayOfMonth)));
  return (
    Math.floor((total * d) / WAGE_MONTH_DAYS) -
    Math.floor((total * (d - 1)) / WAGE_MONTH_DAYS)
  );
}

// ---------------------------------------------------------------------------
// Board repair V1 — purse arithmetic for silver-exact settlement.
// A purse is { gold, silver } with silver in [0, 99]; its VALUE is
// gold x 100 + silver. Every helper below preserves value exactly:
// gold is only ever the whole-gold part of a silver-denominated
// move, and the fraction rides in the purse. Because a full month
// of cumulative-floor daily dues sums to a whole number of gold,
// a citizen paid daily for a full month ends with the same gold
// and the same fraction he started with — the cycle is carry-
// neutral, which the payroll suite proves to the coin.
// ---------------------------------------------------------------------------

export interface SilverPurse {
  gold: number;
  silver: number;
}

export function purseValueSilver(purse: SilverPurse): number {
  return Math.max(0, Math.floor(purse.gold)) * SILVER_PER_GOLD +
    Math.min(SILVER_PER_GOLD - 1, Math.max(0, Math.floor(purse.silver)));
}

/** Add (or remove, when negative) silver value to a purse, exactly. */
export function purseAdd(purse: SilverPurse, deltaSilver: number): SilverPurse {
  const value = Math.max(0, purseValueSilver(purse) + Math.floor(deltaSilver));
  return {
    gold: Math.floor(value / SILVER_PER_GOLD),
    silver: value % SILVER_PER_GOLD,
  };
}

/**
 * Pay up to `amountSilver` out of a purse. Returns the purse after
 * payment and the silver actually paid (less than requested only
 * when the purse cannot cover it — the caller books the rest as
 * arrears; nothing is invented to make up the difference).
 */
export function pursePay(
  purse: SilverPurse,
  amountSilver: number
): { purse: SilverPurse; paidSilver: number } {
  const want = Math.max(0, Math.floor(amountSilver));
  const paidSilver = Math.min(want, purseValueSilver(purse));
  return { purse: purseAdd(purse, -paidSilver), paidSilver };
}

/**
 * Credit silver to a citizen's held fraction: returns the whole
 * gold that rolls into his wealth and his new fraction (0-99).
 */
export function creditCitizenSilver(
  currentFraction: number,
  amountSilver: number
): { gold: number; fraction: number } {
  const total =
    Math.min(SILVER_PER_GOLD - 1, Math.max(0, Math.floor(currentFraction))) +
    Math.max(0, Math.floor(amountSilver));
  return {
    gold: Math.floor(total / SILVER_PER_GOLD),
    fraction: total % SILVER_PER_GOLD,
  };
}
