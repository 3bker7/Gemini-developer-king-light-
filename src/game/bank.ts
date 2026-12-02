import {
  BASE_BUY_PRICES,
  MAX_PLAUSIBLE_TOTAL_MONTHS,
  TOTAL_CUBES,
  TRADED_RESOURCES,
} from './constants';
import { cleanAmount, cleanCounter, cleanStock } from './cleanAmounts';
import {
  formatTransferLabelAr,
  transferGold,
  type GoldStateSlice,
} from './goldLedger';
import { findPalaceCube, getCubePurchasePrice } from './production';
import { STRINGS, nameOrFallbackAr } from './strings';
import type {
  BankLoan,
  Cube,
  GameState,
  LedgerEntry,
  OfficeFax,
  PalaceOfPeople,
  PeoplesBank,
  ThemeId,
  TradedResourceKey,
} from './types';

// ============================================================================
// B1. CONSTANTS (Exact values from B1 specification)
// ============================================================================
//
// SHEIKH FIX (audit item 3, 2026-11-30) — the palace facility is a
// QARD HASAN (benevolent loan), replacing the retired cash financing
// that charged a stipulated increase over the principal. The sheikh's
// ruling: a cash loan repaid with any stipulated increase is the
// prohibited increase whatever it is labelled; the lawful forms are
// a true sale (the bank buys, owns, bears risk, then sells — that is
// the construction Istisna' in construction.ts) or a benevolent loan
// repaid at exactly its principal. This facility lends CASH for
// general liquidity — no asset passes through the lender — so the
// benevolent loan is the only form that fits it: `repayable` always
// equals `principal`, and no increase is added for the term, for
// delay, or for any other reason, ever.
export const LOAN_TERMS = [3, 6, 12] as const;
export type LoanTermMonths = (typeof LOAN_TERMS)[number];
export const MIN_LOAN = 100;
export const TRUST_START = 70;
export const TRUST_DELTA_REPAID = 10;
export const TRUST_DELTA_MISSED = -5;
export const TRUST_DELTA_DEFAULT = -40;
export const MISSES_TO_DEFAULT = 3;
export const PALACE_START_GOLD = 1000;
export const BANK_START_GOLD = 5000;
export const BANK_RESERVE_FLOOR = 1000;
export const BANK_TRADE_UNITS = 10;
export const BANK_PORTFOLIO_CAP = 50;
export const BANK_BUY_AT = 0.85;
export const BANK_SELL_AT = 1.20;
export const BUYBACK_START_MULT = 1.2;

export function getMaxLoan(trust: number): number {
  const clampedTrust = Math.max(0, Math.min(100, Math.floor(trust)));
  return 100 + clampedTrust * 19;
}

/**
 * The total obligation of a qard hasan is its principal — exactly,
 * always. (Kept as a named function so every caller states the rule
 * instead of re-deriving it.)
 */
export function computeRepayable(principal: number): number {
  return Math.max(0, Math.floor(principal));
}

/**
 * The retired facility's increase rate, retained ONLY as the bound
 * for the hydrate migration below: an old contract could never have
 * collected more than this fraction above its principal, so the
 * migration refunds at most that much per contract.
 */
const RETIRED_LOAN_INCREASE_RATE = 0.1;

/**
 * Sheikh fix — migration of live old-style contracts. For every
 * stored contract whose written obligation exceeded its principal
 * (an old-style contract), the increase ALREADY COLLECTED above the
 * principal is due back to the debtor: min(paid, the old ceiling) −
 * principal, summed over contracts. Honest new contracts (obligation
 * == principal, paid ≤ principal) contribute exactly 0. The hydrate
 * callers apply the total as one palace → treasury transfer capped
 * by the palace's actual gold; any part the palace cannot return is
 * simply never collected — the debtor owes nothing of it either way.
 */
export function bankLoanMigrationRefundDue(raw: unknown): number {
  if (!Array.isArray(raw)) return 0;
  let total = 0;
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const loan = item as Partial<BankLoan> & { profit?: unknown };
    const principal = cleanAmount(loan.principal);
    const storedRepayable = cleanAmount(loan.repayable);
    if (principal <= 0 || storedRepayable <= principal) continue;
    const paid = cleanAmount(loan.paidSoFar);
    const oldCeiling = Math.round(principal * (1 + RETIRED_LOAN_INCREASE_RATE));
    const collected = Math.min(paid, oldCeiling);
    if (collected > principal) total += collected - principal;
  }
  return total;
}

export function getScheduledInstallment(
  repayable: number,
  termMonths: LoanTermMonths,
  monthsElapsed: number,
  paidSoFar: number
): number {
  if (monthsElapsed + 1 >= termMonths) {
    return Math.max(0, repayable - paidSoFar);
  }
  return Math.min(repayable - paidSoFar, Math.ceil(repayable / termMonths));
}

export function isEligibleCollateralCube(
  cubes: Cube[],
  cube: Cube,
  palaceCubeId: number | null,
  campCubeId: number | null = null,
  embassyCubeIds?: ReadonlySet<number>
): boolean {
  if (cube.owner !== 'player') return false;
  if (cube.themeId !== null || cube.secondThemeId !== null) return false;
  if (cube.isRocky) return false;
  if (palaceCubeId !== null && cube.id === palaceCubeId) return false;
  if (campCubeId !== null && cube.id === campCubeId) return false;
  if (embassyCubeIds && embassyCubeIds.has(cube.id)) return false;
  if (cube.privateOwnerId != null) return false;
  if (cube.collateralLoanId != null) return false;
  return true;
}

export function getBankCubeAskPrice(
  cubes: Cube[],
  cube: Cube,
  currentMonth: number
): number {
  const plainPrice = getCubePurchasePrice(cubes, cube);
  const seizedMonth = cube.bankSeizedMonth ?? currentMonth;
  const heldMonths = Math.max(0, currentMonth - seizedMonth);
  const clampedHeld = Math.min(12, heldMonths);
  // Linearly decays from 1.2 at 0 months to 1.0 at 12 months held
  const mult = BUYBACK_START_MULT - 0.2 * (clampedHeld / 12);
  return Math.max(plainPrice, Math.round(plainPrice * mult));
}

export function computePeoplesBankNetWorth(
  peoplesBank: PeoplesBank,
  cubes: Cube[],
  prices: Record<string, number>,
  currentMonth: number
): number {
  let total = peoplesBank.gold;
  for (const [res, count] of Object.entries(peoplesBank.portfolio)) {
    if (typeof count === 'number' && count > 0) {
      const price = prices[res] ?? BASE_BUY_PRICES[res as TradedResourceKey] ?? 1;
      total += count * price;
    }
  }
  for (const cube of cubes) {
    if (cube.owner === 'bank') {
      total += getBankCubeAskPrice(cubes, cube, currentMonth);
    }
  }
  return total;
}

export function sanitizeBankCubesOnHydrate(
  cubes: Cube[],
  currentMonth: number
): Cube[] {
  return cubes.map((cube) => {
    if (cube.owner === 'bank') {
      // Mega-audit Tier 3 (E3): the stored ask used to survive at ANY
      // positive value — a forged price of 1 made bank-held land
      // nearly free. The honest ask always lives in [plainPrice, plainPrice x
      // BUYBACK_START_MULT] (getBankCubeAskPrice decays 1.2 -> 1.0 over
      // 12 held months), so clamp into that band; non-finite -> the
      // freshly computed ask.
      const plainPrice = getCubePurchasePrice(cubes, cube);
      const maxAsk = Math.max(
        plainPrice,
        Math.round(plainPrice * BUYBACK_START_MULT)
      );
      const rawAsk = cube.bankAskPrice;
      const ask =
        typeof rawAsk === 'number' && Number.isFinite(rawAsk)
          ? Math.max(plainPrice, Math.min(maxAsk, Math.floor(rawAsk)))
          : maxAsk;
      return {
        ...cube,
        owner: 'bank' as const,
        collateralLoanId: null,
        bankSeizedMonth:
          typeof cube.bankSeizedMonth === 'number' &&
          Number.isFinite(cube.bankSeizedMonth)
            ? Math.max(
                0,
                Math.min(MAX_PLAUSIBLE_TOTAL_MONTHS, Math.trunc(cube.bankSeizedMonth))
              )
            : currentMonth,
        bankAskPrice: ask,
      };
    }
    return {
      ...cube,
      collateralLoanId: cube.collateralLoanId ?? null,
    };
  });
}

/**
 * Mega-audit Tier 3 (E2, RED-14): bankLoans used to pass hydrate
 * completely verbatim — a forged record (principal 1e12, negative
 * paidSoFar, a 10,000-month term) fed the monthly processor unchecked.
 * Every field is now rebuilt: known status only, money cleaned like
 * every gold account, term within the game's real 1..36-month span,
 * counters non-negative, collateral restricted to real cube ids.
 * Records without a usable id are dropped (they can never be acted on).
 *
 * Sheikh fix (audit item 3) — MIGRATION: the stored obligation is
 * NEVER trusted. A qard hasan's obligation is its principal, so
 * `repayable` is recomputed as exactly `principal` (the same
 * never-trust-the-stored-total rule the Istisna' sanitizer applies),
 * the retired `profit` field is dropped, and `paidSoFar` is clamped
 * to the principal: a live old-style contract therefore converts
 * with the increase cancelled on everything not yet paid — the
 * debtor never owes it. The increase an old contract already
 * collected above the principal is refunded separately by the
 * hydrate callers (bankLoanMigrationRefundDue), and a contract whose
 * payments already cover the principal settles as 'repaid' here.
 */
export function sanitizeBankLoansOnHydrate(raw: unknown): BankLoan[] {
  if (!Array.isArray(raw)) return [];
  const out: BankLoan[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const loan = item as Partial<BankLoan>;
    if (typeof loan.id !== 'string' || loan.id.length === 0) continue;
    const principal = cleanAmount(loan.principal);
    const paidSoFar = Math.min(cleanAmount(loan.paidSoFar), principal);
    let status: BankLoan['status'] =
      loan.status === 'repaid' || loan.status === 'defaulted'
        ? loan.status
        : 'active';
    if (status === 'active' && principal > 0 && paidSoFar >= principal) {
      status = 'repaid';
    }
    if (principal <= 0 && status === 'active') {
      status = 'repaid';
    }
    const collateral = Array.isArray(loan.collateralCubeIds)
      ? loan.collateralCubeIds
          .filter(
            (v): v is number =>
              typeof v === 'number' && Number.isFinite(v)
          )
          .map((v) => Math.trunc(v))
          .filter((v) => v >= 0 && v < TOTAL_CUBES)
      : [];
    out.push({
      id: loan.id,
      principal,
      repayable: principal,
      // Honest loans only ever carry a term from LOAN_TERMS (3/6/12);
      // anything else snaps to the longest honest term.
      termMonths: (LOAN_TERMS as readonly number[]).includes(
        typeof loan.termMonths === 'number' ? loan.termMonths : -1
      )
        ? (loan.termMonths as number)
        : 12,
      startMonth: cleanCounter(loan.startMonth, MAX_PLAUSIBLE_TOTAL_MONTHS),
      monthsElapsed: cleanCounter(
        loan.monthsElapsed,
        MAX_PLAUSIBLE_TOTAL_MONTHS
      ),
      collateralCubeIds: [...new Set(collateral)],
      missedCount: cleanCounter(loan.missedCount, 1000),
      deferredDue: Math.min(
        cleanAmount(loan.deferredDue),
        Math.max(0, principal - paidSoFar)
      ),
      paidSoFar,
      status,
    });
  }
  return out;
}

/**
 * Mega-audit Tier 3 (E2): the People's Bank gold account and portfolio
 * used to pass hydrate verbatim (gold uncapped, portfolio quantities
 * unbounded). Cleaned like every other account/stock.
 */
export function sanitizePeoplesBankOnHydrate(raw: unknown): PeoplesBank {
  const fallback: PeoplesBank = {
    gold: 0,
    portfolio: {},
    totalTrades: 0,
    lastTradeMonth: null,
    lastTradeAr: null,
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback;
  const bank = raw as Partial<PeoplesBank>;
  const portfolio: Partial<Record<TradedResourceKey, number>> = {};
  if (
    bank.portfolio &&
    typeof bank.portfolio === 'object' &&
    !Array.isArray(bank.portfolio)
  ) {
    for (const res of TRADED_RESOURCES) {
      const qty = cleanStock(
        (bank.portfolio as Record<string, unknown>)[res]
      );
      if (qty > 0) portfolio[res] = qty;
    }
  }
  return {
    gold: cleanAmount(bank.gold),
    portfolio,
    totalTrades: cleanCounter(bank.totalTrades, MAX_PLAUSIBLE_TOTAL_MONTHS * 64),
    lastTradeMonth:
      typeof bank.lastTradeMonth === 'number' &&
      Number.isFinite(bank.lastTradeMonth)
        ? Math.max(0, Math.trunc(bank.lastTradeMonth))
        : null,
    lastTradeAr: typeof bank.lastTradeAr === 'string' ? bank.lastTradeAr : null,
  };
}

// ============================================================================
// B2 & B3. MONTHLY PROCESSOR BANK HOOK
// ============================================================================
export interface ProcessBankMonthInput {
  cubes: Cube[];
  gold: number;
  palaceOfPeople: PalaceOfPeople;
  bankTrust: number;
  bankLoans: BankLoan[];
  peoplesBank: PeoplesBank;
  prices: Record<string, number>;
  dailyBought: Record<string, number>;
  dailySold: Record<string, number>;
  totalMonths: number;
  day: number;
  lastBankNetWorthWarnMonth: number;
  isOffline?: boolean;
}

export interface ProcessBankMonthResult {
  cubes: Cube[];
  gold: number;
  palaceOfPeople: PalaceOfPeople;
  bankTrust: number;
  bankLoans: BankLoan[];
  peoplesBank: PeoplesBank;
  dailyBought: Record<string, number>;
  dailySold: Record<string, number>;
  lastBankNetWorthWarnMonth: number;
  ledgerItems: Array<{ kind: 'trade' | 'land'; amount: number; labelAr: string }>;
  officeFaxes: OfficeFax[];
  toastMsg?: { message: string; tone: 'info' | 'success' | 'warning' };
  offlineStats?: {
    loanInstallmentsPaid: number;
    loanDeferredAdded: number;
    bankTradesCount: number;
  };
}

export function processBankMonth(
  input: ProcessBankMonthInput
): ProcessBankMonthResult {
  let cubes = input.cubes.map((c) => ({ ...c }));
  let gold = Math.max(0, Math.floor(input.gold));
  let palaceOfPeople: PalaceOfPeople = {
    ...input.palaceOfPeople,
    gold: Math.max(0, Math.floor(input.palaceOfPeople.gold)),
    heldEstates: Math.max(0, Math.floor(input.palaceOfPeople.heldEstates ?? 0)),
  };
  let bankTrust = Math.max(0, Math.min(100, Math.floor(input.bankTrust)));
  let bankLoans: BankLoan[] = input.bankLoans.map((l) => ({ ...l }));
  let peoplesBank: PeoplesBank = {
    gold: Math.max(0, Math.floor(input.peoplesBank.gold)),
    portfolio: { ...input.peoplesBank.portfolio },
    totalTrades: input.peoplesBank.totalTrades ?? 0,
    lastTradeMonth: input.peoplesBank.lastTradeMonth ?? null,
    lastTradeAr: input.peoplesBank.lastTradeAr,
  };
  const dailyBought = { ...input.dailyBought };
  const dailySold = { ...input.dailySold };
  let lastBankNetWorthWarnMonth = input.lastBankNetWorthWarnMonth;
  const ledgerItems: Array<{ kind: 'trade' | 'land'; amount: number; labelAr: string }> = [];
  const officeFaxes: OfficeFax[] = [];
  let toastMsg: { message: string; tone: 'info' | 'success' | 'warning' } | undefined;
  const offlineStats = {
    loanInstallmentsPaid: 0,
    loanDeferredAdded: 0,
    bankTradesCount: 0,
  };

  let goldSlice: GoldStateSlice = {
    gold,
    citizenWealth: 0,
    palaceOfPeople,
    peoplesBank,
    ledger: [],
    day: input.day,
  };

  // 1. Process active loan installments
  const activeLoanIndex = bankLoans.findIndex((l) => l.status === 'active');
  if (activeLoanIndex !== -1) {
    const loan = bankLoans[activeLoanIndex];
    const scheduled = getScheduledInstallment(
      loan.repayable,
      loan.termMonths as LoanTermMonths,
      loan.monthsElapsed,
      loan.paidSoFar
    );
    const due = Math.min(loan.repayable - loan.paidSoFar, loan.deferredDue + scheduled);

    if (input.isOffline) {
      if (goldSlice.gold >= due) {
        if (due > 0) {
          const tx = transferGold(goldSlice, {
            from: 'treasury',
            to: 'palace',
            amount: due,
            kind: 'trade',
            labelAr: 'قسط القرض الحسن لقصر الشعب',
            exact: true,
          });
          if (tx.ok) {
            goldSlice = tx.state;
          }
        }
        loan.paidSoFar += due;
        loan.deferredDue = 0;
        loan.monthsElapsed += 1;
        offlineStats.loanInstallmentsPaid += due;
        if (due > 0) {
          ledgerItems.push({
            kind: 'trade',
            amount: -due,
            labelAr: formatTransferLabelAr('treasury', 'palace', 'قسط القرض الحسن لقصر الشعب'),
          });
        }
        if (loan.paidSoFar >= loan.repayable) {
          loan.status = 'repaid';
          bankTrust = Math.min(100, bankTrust + TRUST_DELTA_REPAID);
          for (const cid of loan.collateralCubeIds) {
            const cube = cubes[cid];
            if (cube && cube.collateralLoanId === loan.id) {
              cube.collateralLoanId = null;
            }
          }
        }
      } else {
        // Broke offline: defer, no missedCount increment, NO seizure offline
        loan.deferredDue = Math.min(
          loan.repayable - loan.paidSoFar,
          loan.deferredDue + scheduled
        );
        loan.monthsElapsed += 1;
        offlineStats.loanDeferredAdded += scheduled;
      }
    } else {
      // Active play month
      if (goldSlice.gold >= due) {
        if (due > 0) {
          const tx = transferGold(goldSlice, {
            from: 'treasury',
            to: 'palace',
            amount: due,
            kind: 'trade',
            labelAr: 'قسط القرض الحسن لقصر الشعب',
            exact: true,
          });
          if (tx.ok) {
            goldSlice = tx.state;
          }
        }
        loan.paidSoFar += due;
        loan.deferredDue = 0;
        loan.monthsElapsed += 1;
        if (due > 0) {
          ledgerItems.push({
            kind: 'trade',
            amount: -due,
            labelAr: formatTransferLabelAr('treasury', 'palace', 'قسط القرض الحسن لقصر الشعب'),
          });
        }
        if (loan.paidSoFar >= loan.repayable) {
          loan.status = 'repaid';
          bankTrust = Math.min(100, bankTrust + TRUST_DELTA_REPAID);
          for (const cid of loan.collateralCubeIds) {
            const cube = cubes[cid];
            if (cube && cube.collateralLoanId === loan.id) {
              cube.collateralLoanId = null;
            }
          }
          toastMsg = {
            message: 'تم سداد القرض الحسن بالكامل وارتفعت ثقة قصر الشعب',
            tone: 'success',
          };
        }
      } else {
        // Active miss
        loan.missedCount += 1;
        loan.deferredDue = Math.min(
          loan.repayable - loan.paidSoFar,
          loan.deferredDue + scheduled
        );
        loan.monthsElapsed += 1;
        bankTrust = Math.max(0, bankTrust + TRUST_DELTA_MISSED);
        if (loan.missedCount === MISSES_TO_DEFAULT) {
          // The default trust penalty applies ONCE, at the crossing:
          // the market sale below may need later months to complete
          // (the bank buys only what its gold covers), and a retry
          // must never charge the default twice.
          bankTrust = Math.max(0, bankTrust + TRUST_DELTA_DEFAULT);
        }
        officeFaxes.push({
          id: `fax-bank-${input.totalMonths}-${loan.missedCount}`,
          month: input.totalMonths,
          office: 'bank',
          textAr: `قصر الشعب: تعذّر سداد قسط القرض الحسن هذا الشهر (${Math.min(loan.missedCount, MISSES_TO_DEFAULT)}/${MISSES_TO_DEFAULT}) — عند التعثر الثالث تُباع الأراضي المرهونة بسعر السوق ويُسدَّد الدين من ثمنها ويعود الفائض إليك`,
          status: 'unread',
        });

        if (loan.missedCount >= MISSES_TO_DEFAULT) {
          // Sheikh fix (audit item 3) — DEFAULT SALE, replacing the
          // old confiscation (pledged land taken for nothing, then
          // resold to its owner at a markup: profit from default).
          // The sheikh's rule, mirroring the Istisna' pledge sale in
          // construction.ts: the pledged land is SOLD at its real
          // market price — the People's Bank BUYS it and pays the
          // price into the treasury; the debt is settled from the
          // price; any SURPLUS stays with the debtor. Only as much
          // land is sold as the debt needs. Every leg is a ledgered
          // transfer, so world gold is conserved exactly.
          const remainingDebt = loan.repayable - loan.paidSoFar;
          let proceeds = 0;
          let soldCount = 0;
          if (remainingDebt > 0) {
            for (const cid of loan.collateralCubeIds) {
              if (proceeds >= remainingDebt) break;
              const cube = cubes[cid];
              if (
                !cube ||
                cube.owner !== 'player' ||
                cube.collateralLoanId !== loan.id
              ) {
                continue;
              }
              const price = getCubePurchasePrice(cubes, cube);
              if (price <= 0) continue;
              if (goldSlice.peoplesBank.gold < price) continue;
              const saleTx = transferGold(goldSlice, {
                from: 'bank',
                to: 'treasury',
                amount: price,
                kind: 'land',
                labelAr: 'بيع أرض مرهونة لبنك الشعب بسعر السوق',
                exact: true,
              });
              if (!saleTx.ok) continue;
              goldSlice = saleTx.state;
              cube.owner = 'bank';
              cube.collateralLoanId = null;
              cube.bankSeizedMonth = input.totalMonths;
              cube.bankAskPrice = Math.round(price * BUYBACK_START_MULT);
              proceeds += price;
              soldCount += 1;
            }
          }
          let settledFromSale = 0;
          if (proceeds > 0) {
            settledFromSale = Math.min(proceeds, remainingDebt);
            const settleTx = transferGold(goldSlice, {
              from: 'treasury',
              to: 'palace',
              amount: settledFromSale,
              kind: 'trade',
              labelAr: 'سداد من ثمن الأراضي المرهونة للقرض الحسن',
              exact: true,
            });
            if (settleTx.ok) {
              goldSlice = settleTx.state;
              loan.paidSoFar += settledFromSale;
            } else {
              // Unreachable by construction (the sale legs just
              // credited this same treasury with >= the settled
              // amount); kept so a failed leg can never be reported
              // as settled.
              settledFromSale = 0;
            }
            ledgerItems.push({
              kind: 'land',
              amount: proceeds,
              labelAr: formatTransferLabelAr(
                'bank',
                'treasury',
                'بيع أراضٍ مرهونة بسعر السوق'
              ),
            });
            if (settledFromSale > 0) {
              ledgerItems.push({
                kind: 'trade',
                amount: -settledFromSale,
                labelAr: formatTransferLabelAr(
                  'treasury',
                  'palace',
                  'سداد من ثمن الأراضي المرهونة للقرض الحسن'
                ),
              });
            }
          }
          const surplus = Math.max(0, proceeds - settledFromSale);
          const shortfall = Math.max(0, loan.repayable - loan.paidSoFar);
          const anyPledgeLeft = loan.collateralCubeIds.some((cid) => {
            const c = cubes[cid];
            return c && c.collateralLoanId === loan.id;
          });
          if (loan.paidSoFar >= loan.repayable || !anyPledgeLeft) {
            // The debt is settled from the sale, or nothing is left
            // to sell: the contract closes as defaulted. Any
            // shortfall is borne by the Palace of the People (the
            // creditor) — it is never added back onto the debtor, and
            // unsold pledged land is released back to the king.
            loan.status = 'defaulted';
            loan.deferredDue = 0;
            for (const cid of loan.collateralCubeIds) {
              const cube = cubes[cid];
              if (cube && cube.collateralLoanId === loan.id) {
                cube.collateralLoanId = null;
              }
            }
            if (soldCount > 0) {
              officeFaxes.push({
                id: `fax-sale-${input.totalMonths}`,
                month: input.totalMonths,
                office: 'bank',
                textAr:
                  shortfall > 0
                    ? `قصر الشعب: بيعت ${soldCount} أرض مرهونة لبنك الشعب بسعر السوق (${proceeds} ذهب) وسُدّد منها ${settledFromSale} ذهب من القرض الحسن، وتحمّل قصر الشعب باقي الدين ${shortfall} ذهب`
                    : `قصر الشعب: بيعت ${soldCount} أرض مرهونة لبنك الشعب بسعر السوق (${proceeds} ذهب) وسُدّد منها كامل القرض الحسن وبقي لك فائض ${surplus} ذهب في خزنتك`,
                status: 'unread',
              });
              toastMsg = {
                message:
                  shortfall > 0
                    ? `بيعت ${soldCount} أرض مرهونة بسعر السوق ${proceeds} ذهب وسُدّد الدين من ثمنها`
                    : `بيعت ${soldCount} أرض مرهونة بسعر السوق ${proceeds} ذهب: سُدّد القرض الحسن وبقي لك فائض ${surplus} ذهب`,
                tone: 'warning',
              };
            }
          }
          // Otherwise: pledged land remains but the bank's gold could
          // not cover its price this month — the loan stays active at
          // the default threshold and the sale retries next month.
          // No confiscation ever happens in the meantime.
        }
      }
    }
  }

  // 2. People's Bank monthly bourse trading (B3) — settled against Palace of the People via transferGold
  const trades: string[] = [];
  for (const res of TRADED_RESOURCES) {
    const base = BASE_BUY_PRICES[res];
    if (typeof base !== 'number') continue;
    const price = input.prices[res] ?? base;
    const currentPortfolio = goldSlice.peoplesBank.portfolio[res] ?? 0;
    const buyThreshold = 0.85 * base;
    const sellThreshold = 1.20 * base;

    if (
      price <= buyThreshold &&
      goldSlice.peoplesBank.gold - BANK_TRADE_UNITS * price > BANK_RESERVE_FLOOR &&
      currentPortfolio < BANK_PORTFOLIO_CAP
    ) {
      const cost = BANK_TRADE_UNITS * price;
      const tx = transferGold(goldSlice, {
        from: 'bank',
        to: 'palace',
        amount: cost,
        kind: 'trade',
        labelAr: `شراء بنك الشعب ${BANK_TRADE_UNITS} ${nameOrFallbackAr(STRINGS.resources[res], 'resource')}`,
        exact: true,
      });
      if (tx.ok) {
        goldSlice = {
          ...tx.state,
          peoplesBank: {
            ...tx.state.peoplesBank,
            portfolio: {
              ...tx.state.peoplesBank.portfolio,
              [res]: currentPortfolio + BANK_TRADE_UNITS,
            },
          },
        };
        dailyBought[res] = (dailyBought[res] ?? 0) + BANK_TRADE_UNITS;
        trades.push(`اشترى ${BANK_TRADE_UNITS} ${nameOrFallbackAr(STRINGS.resources[res], 'resource')}`);
      }
    } else if (price >= sellThreshold && currentPortfolio >= BANK_TRADE_UNITS) {
      const unitSell = Math.round(price * 0.7);
      const maxUnitsByPalace =
        unitSell > 0
          ? Math.floor(goldSlice.palaceOfPeople.gold / unitSell)
          : BANK_TRADE_UNITS;
      const unitsToSell = Math.min(
        BANK_TRADE_UNITS,
        currentPortfolio,
        maxUnitsByPalace
      );
      if (unitsToSell > 0) {
        const proceeds = unitsToSell * unitSell;
        let settledOk = true;
        if (proceeds > 0) {
          const tx = transferGold(goldSlice, {
            from: 'palace',
            to: 'bank',
            amount: proceeds,
            kind: 'trade',
            labelAr: `بيع بنك الشعب ${unitsToSell} ${nameOrFallbackAr(STRINGS.resources[res], 'resource')}`,
            exact: true,
          });
          settledOk = tx.ok;
          if (tx.ok) {
            goldSlice = tx.state;
          }
        }
        if (settledOk) {
          goldSlice = {
            ...goldSlice,
            peoplesBank: {
              ...goldSlice.peoplesBank,
              portfolio: {
                ...goldSlice.peoplesBank.portfolio,
                [res]: currentPortfolio - unitsToSell,
              },
            },
          };
          dailySold[res] = (dailySold[res] ?? 0) + unitsToSell;
          trades.push(`باع ${unitsToSell} ${nameOrFallbackAr(STRINGS.resources[res], 'resource')}`);
        }
      }
    }
  }

  gold = goldSlice.gold;
  palaceOfPeople = goldSlice.palaceOfPeople;
  peoplesBank = { ...goldSlice.peoplesBank };

  if (trades.length > 0) {
    peoplesBank.lastTradeAr = trades.join('، ');
    if (input.isOffline) {
      offlineStats.bankTradesCount += trades.length;
    }
  } else {
    peoplesBank.lastTradeAr = 'لم يتداول هذا الشهر';
  }

  // 3. People's Bank scoreboard check (B3)
  const netWorth = computePeoplesBankNetWorth(
    peoplesBank,
    cubes,
    input.prices,
    input.totalMonths
  );
  if (netWorth > 3 * Math.max(1, gold)) {
    if (
      lastBankNetWorthWarnMonth === 0 ||
      input.totalMonths - lastBankNetWorthWarnMonth >= 3
    ) {
      officeFaxes.push({
        id: `fax-bankwarn-${input.totalMonths}`,
        month: input.totalMonths,
        office: 'bank',
        textAr: `تحذير: ثروة بنك الشعب (${netWorth}) تجاوزت 3 أضعاف خزنتك — بنك الشعب يتفوّق عليك`,
        status: 'unread',
      });
      lastBankNetWorthWarnMonth = input.totalMonths;
    }
  }

  return {
    cubes,
    gold,
    palaceOfPeople,
    bankTrust,
    bankLoans,
    peoplesBank,
    dailyBought,
    dailySold,
    lastBankNetWorthWarnMonth,
    ledgerItems,
    officeFaxes,
    toastMsg,
    offlineStats,
  };
}

// ============================================================================
// B2 & B3. REDUCER ACTIONS: TAKE_LOAN, REPAY_LOAN_FULL, BUYBACK_CUBE
// ============================================================================
export function executeTakeLoan(
  state: GameState,
  action: {
    principal: number;
    termMonths: 3 | 6 | 12;
    collateralCubeIds: number[];
  }
): { state: GameState; success: boolean; errorAr?: string } {
  const principal = Math.floor(action.principal);
  const maxLoanVal = getMaxLoan(state.bankTrust);

  if (principal < MIN_LOAN || principal > maxLoanVal) {
    return { state, success: false, errorAr: 'مبلغ القرض الحسن خارج الحدود المسموحة' };
  }
  if (!LOAN_TERMS.includes(action.termMonths as any)) {
    return { state, success: false, errorAr: 'مدة القرض الحسن غير صالحة' };
  }
  if (state.bankLoans.some((l) => l.status === 'active')) {
    return { state, success: false, errorAr: 'يوجد قرض حسن قائم بالفعل' };
  }
  if (!Array.isArray(action.collateralCubeIds) || action.collateralCubeIds.length === 0) {
    return { state, success: false, errorAr: 'يجب اختيار أراضٍ مرهونة' };
  }
  const uniqueIds = new Set(action.collateralCubeIds);
  if (uniqueIds.size !== action.collateralCubeIds.length) {
    return { state, success: false, errorAr: 'تكرار في اختيار الأراضي المرهونة' };
  }

  const palace = findPalaceCube(state.cubes);
  const palaceCubeId = palace ? palace.id : null;

  const campCubeId = state.camp?.cubeId ?? null;
  const embassyCubeIds =
    state.embassyPlots && state.embassyPlots.length > 0
      ? new Set(state.embassyPlots.map((p) => p.cubeId))
      : undefined;
  let collateralTotalValue = 0;
  for (const cid of action.collateralCubeIds) {
    const cube = state.cubes[cid];
    if (
      !cube ||
      !isEligibleCollateralCube(
        state.cubes,
        cube,
        palaceCubeId,
        campCubeId,
        embassyCubeIds
      )
    ) {
      return { state, success: false, errorAr: 'أحد الأراضي المختارة غير مؤهلة للرهن' };
    }
    collateralTotalValue += getCubePurchasePrice(state.cubes, cube);
  }

  if (collateralTotalValue < principal) {
    return { state, success: false, errorAr: 'قيمة الأراضي المرهونة أقل من مبلغ القرض الحسن' };
  }
  if (state.palaceOfPeople.gold < principal) {
    return { state, success: false, errorAr: 'سيولة قصر الشعب غير كافية لتقديم هذا القرض الحسن' };
  }

  const loanId = `loan-${state.totalMonths}-${Date.now()}`;
  // Qard hasan: the obligation is the principal itself — no
  // increase is written into the contract at signing or ever after.
  const repayable = computeRepayable(principal);
  const newLoan: BankLoan = {
    id: loanId,
    principal,
    repayable,
    paidSoFar: 0,
    termMonths: action.termMonths,
    monthsElapsed: 0,
    missedCount: 0,
    deferredDue: 0,
    collateralCubeIds: [...action.collateralCubeIds],
    status: 'active',
    startMonth: state.totalMonths,
  };

  const nextCubes = state.cubes.map((c) =>
    uniqueIds.has(c.id) ? { ...c, collateralLoanId: loanId } : c
  );

  const tx = transferGold(state, {
    from: 'palace',
    to: 'treasury',
    amount: principal,
    kind: 'trade',
    labelAr: 'قرض حسن من قصر الشعب',
    exact: true,
  });
  if (!tx.ok) {
    return { state, success: false, errorAr: 'سيولة قصر الشعب غير كافية لتقديم هذا القرض الحسن' };
  }

  return {
    state: {
      ...tx.state,
      cubes: nextCubes,
      bankLoans: [...state.bankLoans, newLoan],
    },
    success: true,
  };
}

export function executeRepayLoanFull(state: GameState): {
  state: GameState;
  success: boolean;
  errorAr?: string;
} {
  const activeLoan = state.bankLoans.find((l) => l.status === 'active');
  if (!activeLoan) {
    return { state, success: false, errorAr: 'لا يوجد قرض حسن قائم للسداد' };
  }

  const remaining = activeLoan.repayable - activeLoan.paidSoFar;
  if (state.gold < remaining) {
    return { state, success: false, errorAr: 'الذهب غير كافٍ لسداد كامل القرض الحسن' };
  }

  const collateralSet = new Set(activeLoan.collateralCubeIds);
  const nextCubes = state.cubes.map((c) =>
    collateralSet.has(c.id) && c.collateralLoanId === activeLoan.id
      ? { ...c, collateralLoanId: null }
      : c
  );

  const updatedLoans = state.bankLoans.map((l) =>
    l.id === activeLoan.id
      ? {
          ...l,
          paidSoFar: l.repayable,
          status: 'repaid' as const,
          deferredDue: 0,
        }
      : l
  );

  let nextState = state;
  if (remaining > 0) {
    const tx = transferGold(state, {
      from: 'treasury',
      to: 'palace',
      amount: remaining,
      kind: 'trade',
      labelAr: 'سداد كامل مبكر للقرض الحسن',
      exact: true,
    });
    if (!tx.ok) {
      return { state, success: false, errorAr: 'الذهب غير كافٍ لسداد كامل القرض الحسن' };
    }
    nextState = tx.state;
  }

  return {
    state: {
      ...nextState,
      cubes: nextCubes,
      bankTrust: Math.min(100, state.bankTrust + TRUST_DELTA_REPAID),
      bankLoans: updatedLoans,
    },
    success: true,
  };
}

export function executeBuybackCube(
  state: GameState,
  cubeId: number
): { state: GameState; success: boolean; errorAr?: string } {
  const cube = state.cubes[cubeId];
  if (!cube || cube.owner !== 'bank') {
    return { state, success: false, errorAr: 'هذه الأرض ليست بحوزة بنك الشعب' };
  }

  const askPrice = getBankCubeAskPrice(state.cubes, cube, state.totalMonths);
  if (state.gold < askPrice) {
    return { state, success: false, errorAr: 'الذهب غير كافٍ لاسترداد الأرض' };
  }

  const nextCubes = state.cubes.map((c) =>
    c.id === cubeId
      ? {
          ...c,
          owner: 'player' as const,
          collateralLoanId: null,
          bankSeizedMonth: null,
          bankAskPrice: null,
        }
      : c
  );

  const tx = transferGold(state, {
    from: 'treasury',
    to: 'bank',
    amount: askPrice,
    kind: 'land',
    labelAr: 'استرداد أرض من بنك الشعب',
    exact: true,
  });
  if (!tx.ok) {
    return { state, success: false, errorAr: 'الذهب غير كافٍ لاسترداد الأرض' };
  }

  return {
    state: {
      ...tx.state,
      cubes: nextCubes,
    },
    success: true,
  };
}
