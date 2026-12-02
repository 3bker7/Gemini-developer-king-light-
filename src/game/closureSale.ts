// Chain Step 3 (element 2 M4/M5): the closure sale.
//
// When a private business closes — by the wage rule, by the no-sales
// rule, or at the owner's request — its remaining stock is SOLD at the
// wholesale price, never seized and never destroyed:
//   1) the crown buys what fits in the warehouse and what the treasury
//      can afford (the goods enter the warehouse);
//   2) the Palace of the People buys the rest as the world market
//      (the goods leave the kingdom — an export, settled against the
//      palace fund exactly like a bourse sale);
//   3) whatever neither can buy stays in the store, and the next
//      chain tick's demolition cleanup salvages it to the warehouse
//      free (the existing salvage rule — reachable only when the
//      treasury AND the palace are both broke AND the warehouse is
//      full, a kingdom in collapse).
// The proceeds pay the business's unpaid wages FIRST (through the
// treasury as clearing house — the audited transfer moves one citizen
// endpoint per call), and the remainder stays with the owner. A debt
// whose worker is gone (dead or emigrated) is forgiven: there is no
// one left to pay. A debt the proceeds and the owner's own wallet
// together cannot cover is forgiven the same way: bankruptcy ends the
// claim with the business.
// Prepared food (meal/drink) cannot be sold — no bourse price, and it
// spoils — so it is ledgered as discarded, exactly as the demolition
// cleanup already treats it.
import { getStorageHeadroom } from './constants';
import { CHAIN_RESOURCE_KEYS } from './chains';
import { transferGold } from './goldLedger';
import type { GoldStateSlice } from './goldLedger';
import { wholesalePrice } from './pricing';
import { makeSlotKey } from './production';
import type {
  BuildingStore,
  ChainResourceKey,
  ChainState,
  ChainTotals,
  Cube,
  PriceMap,
  Warehouse,
} from './types';

const CLOSURE_RESOURCE_AR: Record<ChainResourceKey, string> = {
  wheat: 'قمح',
  flour: 'دقيق',
  bread: 'خبز',
  cotton: 'قطن',
  flax: 'كتان',
  cloth: 'قماش',
  clothes: 'ملابس',
  hide: 'جلد خام',
  leather: 'جلد مدبوغ',
  shoes: 'حذاء',
  tools: 'أدوات',
  meal: 'وجبة',
  drink: 'مشروب',
  fish: 'سمك',
  crops: 'خضروات',
  fruit: 'فاكهة',
  lamb: 'لحم ضأن',
  beef: 'لحم بقر',
};

export interface ClosureDebt {
  workerId: number;
  amount: number;
}

export interface ClosureSaleInput {
  cubeId: number;
  ownerId: number;
  chains: ChainState;
  warehouse: Warehouse;
  cubes: readonly Cube[];
  prices?: PriceMap;
  gold: GoldStateSlice;
  /** The closing business's unpaid wages, snapshotted BEFORE the ads
   * are deleted (the wage rule deletes them in the class pass). */
  debts: ClosureDebt[];
}

export interface ClosureSaleResult {
  chains: ChainState;
  warehouse: Warehouse;
  gold: GoldStateSlice;
  saleTotal: number;
  crownBoughtValue: number;
  exportedValue: number;
  debtsPaid: number;
  /** What stays with the owner after the debts: saleTotal − debtsPaid. */
  ownerReceived: number;
  sold: Array<{
    resource: ChainResourceKey;
    amount: number;
    toWarehouse: number;
    exported: number;
  }>;
  unsold: Array<{ resource: ChainResourceKey; amount: number }>;
  spoiledMeal: number;
  spoiledDrink: number;
}

function emptySaleResult(input: ClosureSaleInput): ClosureSaleResult {
  const unsold: Array<{ resource: ChainResourceKey; amount: number }> = [];
  for (const slot of [0, 1] as const) {
    const store = input.chains.stores[makeSlotKey(input.cubeId, slot)];
    if (!store) continue;
    for (const resource of CHAIN_RESOURCE_KEYS) {
      const amount = store[resource] ?? 0;
      if (amount > 0) unsold.push({ resource, amount });
    }
  }
  return {
    chains: input.chains,
    warehouse: input.warehouse,
    gold: input.gold,
    saleTotal: 0,
    crownBoughtValue: 0,
    exportedValue: 0,
    debtsPaid: 0,
    ownerReceived: 0,
    sold: [],
    unsold,
    spoiledMeal: 0,
    spoiledDrink: 0,
  };
}

export function sellClosedBusinessStock(
  input: ClosureSaleInput
): ClosureSaleResult {
  const { cubeId, ownerId } = input;
  // No living owner: nothing can be paid to anyone — leave the stock
  // for the salvage rule (the cube should already have been reverted
  // by the emigration cleanup; this is the defensive branch).
  const ownerAlive =
    input.gold.citizens?.some((c) => c.id === ownerId) ?? false;
  if (!ownerAlive) return emptySaleResult(input);

  let goldSlice = input.gold;
  let warehouse: Warehouse = { ...input.warehouse };
  const stores: Record<string, BuildingStore> = {};
  for (const [k, v] of Object.entries(input.chains.stores)) {
    stores[k] = { ...v };
  }
  let totals: ChainTotals = { ...input.chains.totals };
  let saleTotal = 0;
  let crownBoughtValue = 0;
  let exportedValue = 0;
  const sold: ClosureSaleResult['sold'] = [];
  const unsold: ClosureSaleResult['unsold'] = [];
  let spoiledMeal = 0;
  let spoiledDrink = 0;

  for (const slot of [0, 1] as const) {
    const key = makeSlotKey(cubeId, slot);
    const store = stores[key];
    if (!store) continue;
    for (const resource of CHAIN_RESOURCE_KEYS) {
      const amount = store[resource] ?? 0;
      if (amount <= 0) continue;
      // Prepared food spoils: no price, no sale, ledgered loss.
      if (resource === 'meal') {
        spoiledMeal += amount;
        store.meal = 0;
        continue;
      }
      if (resource === 'drink') {
        spoiledDrink += amount;
        store.drink = 0;
        continue;
      }
      const unit = wholesalePrice(resource, input.prices);
      const nameAr = CLOSURE_RESOURCE_AR[resource] ?? resource;
      let left = amount;
      let crownSold = 0;
      let palaceSold = 0;
      // 1) The crown buys what fits and what the treasury can afford.
      const headroom = getStorageHeadroom(input.cubes, warehouse, resource);
      const crownQty = Math.max(
        0,
        Math.min(left, headroom, Math.floor(goldSlice.gold / unit))
      );
      if (crownQty > 0) {
        const price = crownQty * unit;
        const tx = transferGold(goldSlice, {
          from: 'treasury',
          to: 'citizens',
          amount: price,
          kind: 'private_sale',
          labelAr: `بيع تصفية — ${crownQty} ${nameAr} بسعر الجملة`,
          citizenId: ownerId,
          exact: true,
        });
        if (tx.ok) {
          goldSlice = tx.state;
          warehouse = {
            ...warehouse,
            [resource]: warehouse[resource] + crownQty,
          };
          crownBoughtValue += price;
          saleTotal += price;
          crownSold = crownQty;
          left -= crownQty;
        }
      }
      // 2) The palace buys the rest as the world market.
      const palaceQty = Math.max(
        0,
        Math.min(left, Math.floor(goldSlice.palaceOfPeople.gold / unit))
      );
      if (palaceQty > 0) {
        const price = palaceQty * unit;
        const tx = transferGold(goldSlice, {
          from: 'palace',
          to: 'citizens',
          amount: price,
          kind: 'private_sale',
          labelAr: `تصدير تصفية — ${palaceQty} ${nameAr} بسعر الجملة`,
          citizenId: ownerId,
          exact: true,
          // The palace leg never touches the treasury, so the audited
          // transfer would not ledger it — log it treasury-neutrally
          // (amount 0, the sum in the label), like every other
          // non-treasury move. No transfer without its ledger entry.
          logNonTreasury: true,
        });
        if (tx.ok) {
          goldSlice = tx.state;
          exportedValue += price;
          saleTotal += price;
          palaceSold = palaceQty;
          left -= palaceQty;
        }
      }
      // 3) The rest stays in the store for the salvage rule.
      store[resource] = left;
      if (left > 0) unsold.push({ resource, amount: left });
      if (amount - left > 0) {
        sold.push({
          resource,
          amount: amount - left,
          toWarehouse: crownSold,
          exported: palaceSold,
        });
      }
    }
    // Drop the slot record once it holds nothing (lean saves).
    if (CHAIN_RESOURCE_KEYS.every((k) => (store[k] ?? 0) === 0)) {
      delete stores[key];
    }
  }
  if (spoiledMeal > 0) totals.mealsDiscarded += spoiledMeal;
  if (spoiledDrink > 0) totals.drinksDiscarded += spoiledDrink;

  // Wages first: the owner pays his overdue debts from the proceeds
  // (and his own wallet when the proceeds fall short), oldest first
  // in the snapshot's order. A partial payment is paid, the rest
  // forgiven — bankruptcy ends the claim with the business.
  let debtsPaid = 0;
  for (const debt of input.debts) {
    if (debt.amount <= 0) continue;
    const worker = goldSlice.citizens?.find((c) => c.id === debt.workerId);
    if (!worker) continue;
    const ownerNow = goldSlice.citizens?.find((c) => c.id === ownerId);
    const ownerWealth = ownerNow
      ? Math.max(0, Math.floor(Number.isFinite(ownerNow.wealth) ? ownerNow.wealth : 0))
      : 0;
    if (ownerWealth <= 0) break;
    const pay = Math.min(debt.amount, ownerWealth);
    const txIn = transferGold(goldSlice, {
      from: 'citizens',
      to: 'treasury',
      amount: pay,
      kind: 'private_wage',
      labelAr: 'سداد أجر متأخر — تصفية مشروع',
      citizenId: ownerId,
      exact: false,
    });
    if (!txIn.ok || txIn.moved <= 0) continue;
    const txOut = transferGold(txIn.state, {
      from: 'treasury',
      to: 'citizens',
      amount: txIn.moved,
      kind: 'private_wage',
      labelAr: 'سداد أجر متأخر — تصفية مشروع',
      citizenId: debt.workerId,
      exact: true,
    });
    if (!txOut.ok) continue;
    goldSlice = txOut.state;
    debtsPaid += txOut.moved;
  }

  return {
    chains: { ...input.chains, stores, totals },
    warehouse,
    gold: goldSlice,
    saleTotal,
    crownBoughtValue,
    exportedValue,
    debtsPaid,
    ownerReceived: Math.max(0, saleTotal - debtsPaid),
    sold,
    unsold,
    spoiledMeal,
    spoiledDrink,
  };
}
