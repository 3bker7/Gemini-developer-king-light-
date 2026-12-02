// Chain Step 3, chain-plan element 6 (iron/tools): the monthly TOOL
// SERVICE — the demand engine the plan's points 3–4 require. Two real
// flows settle at every month boundary, both under the price law
// (pricing.ts), both moving real gold through the audited ledger
// (transferGold), both conserving world gold exactly:
//
// (1) REPAIRS. Every staffed workplace whose profession kit
//     (PROFESSION_TOOL_SLOTS) holds non-consumable tools owes one
//     sharpening/repair service per kit tool per month — the periodic
//     dressing the job-tools reference describes (millstone grooves,
//     saw teeth, chisel edges). The kingdom's staffed blacksmiths and
//     carpenters provide the service; the fee per tool is the B22 law
//     (derivedRepairFee: a tenth of the live tool price × the stress
//     index of pending demand over available craftsmen, banded
//     [0.8, 1.25]). Crown workplaces pay from the treasury, private
//     workplaces from their owner's wallet; a payer who cannot pay is
//     recorded UNMET — no debt is invented and no service is faked.
//     The collected fees are split among the provider slots by their
//     craftsmen count (largest remainder to the biggest crew, ties to
//     the lowest cube id — declared, deterministic); a private
//     provider's share lands in his owner's wallet and in his books'
//     sales line, a crown provider's share simply stays in the
//     treasury. Repair consumes craftsman time only — it never creates
//     a tool, and no tool is printed anywhere in this module.
//
// (2) CONSUMABLES. Every staffed workplace whose kit holds a
//     consumable (thread, soap, ink, sacks, chalk…) draws ONE unit of
//     the warehouse's fungible tools stock per month — the consumable
//     tools are part of that stock, produced by the same recipes
//     (toolRecipes.ts). A crown workplace draws freely (its stock is
//     the kingdom's), a private workplace BUYS its unit at the
//     wholesale price (pricing.wholesalePrice) from its owner's
//     wallet, booked as a purchase. An empty warehouse or an empty
//     wallet records the draw UNMET — the workplace works short that
//     month and the record says so.
//
// The service is deliberately STATELESS: demand is recomputed each
// month from the live staffing and kits, so there is no service state
// a forged save could inflate. Provider slots also demand service for
// their own kits (a smith's bellows is the carpenter's work) — the
// fee circulates and the books show both sides.
import { PROFESSION_TOOL_SLOTS, slotTheme } from './chains';
import { transferGold } from './goldLedger';
import { addToPrivateBooks } from './privateBooks';
import { derivedRepairFee, wholesalePrice } from './pricing';
import { makeSlotKey } from './production';
import type {
  Citizen,
  Cube,
  LedgerEntry,
  LedgerKind,
  PalaceOfPeople,
  PeoplesBank,
  PriceMap,
  Warehouse,
} from './types';

export interface ToolServiceLedgerItem {
  kind: LedgerKind;
  amount: number;
  labelAr: string;
}

export interface ToolServiceStats {
  /** Staffed smiths + carpenters on duty this month. */
  craftsmen: number;
  /** Kit tools that owed a repair service this month. */
  repairsDemanded: number;
  repairsServed: number;
  repairsUnmet: number;
  /** The per-tool fee the price law set (0 when no craftsman exists). */
  repairFee: number;
  /** Gold that actually moved for repairs (private dues + crown dues). */
  repairCollected: number;
  /** Consumable units actually drawn from the warehouse stock. */
  consumablesUsed: number;
  consumablesUnmet: number;
}

export interface ToolServiceInput {
  cubes: Cube[];
  citizens: Citizen[];
  staffedSlots: ReadonlySet<string>;
  prices: PriceMap;
  warehouse: Warehouse;
  gold: number;
  citizenWealth: number;
  palaceOfPeople: PalaceOfPeople;
  peoplesBank: PeoplesBank;
  day: number;
}

export interface ToolServiceResult {
  cubes: Cube[];
  citizens: Citizen[];
  warehouse: Warehouse;
  gold: number;
  citizenWealth: number;
  ledgerItems: ToolServiceLedgerItem[];
  stats: ToolServiceStats;
}

interface WorkplaceDemand {
  cube: Cube;
  slot: number;
  wearingTools: number;
  needsConsumable: boolean;
}

interface ProviderSlot {
  cube: Cube;
  slot: number;
  craftsmen: number;
}

const PROVIDER_THEMES: ReadonlySet<string> = new Set(['blacksmith', 'carpenter']);

export function runMonthlyToolService(input: ToolServiceInput): ToolServiceResult {
  const stats: ToolServiceStats = {
    craftsmen: 0,
    repairsDemanded: 0,
    repairsServed: 0,
    repairsUnmet: 0,
    repairFee: 0,
    repairCollected: 0,
    consumablesUsed: 0,
    consumablesUnmet: 0,
  };
  const ledgerItems: ToolServiceLedgerItem[] = [];
  let cubes = input.cubes;
  let warehouse: Warehouse = { ...input.warehouse };
  let slice = {
    gold: input.gold,
    citizenWealth: input.citizenWealth,
    palaceOfPeople: input.palaceOfPeople,
    peoplesBank: input.peoplesBank,
    ledger: [] as LedgerEntry[],
    day: input.day,
    citizens: input.citizens,
  };

  // ── Census: staffed workplaces, their kits, and the providers. ──
  const demands: WorkplaceDemand[] = [];
  const providers: ProviderSlot[] = [];
  for (const cube of cubes) {
    if (cube.owner !== 'player') continue;
    for (const slot of [0, 1] as const) {
      const themeId = slotTheme(cube, slot);
      if (!themeId) continue;
      if (!input.staffedSlots.has(makeSlotKey(cube.id, slot))) continue;
      const kit = PROFESSION_TOOL_SLOTS[themeId];
      if (kit && kit.length > 0) {
        demands.push({
          cube,
          slot,
          wearingTools: kit.filter((t) => !t.consumable).length,
          needsConsumable: kit.some((t) => t.consumable),
        });
      }
      if (PROVIDER_THEMES.has(themeId)) {
        const craftsmen = input.citizens.filter(
          (c) => c.jobCubeId === cube.id && (c.jobSlot ?? 0) === slot
        ).length;
        if (craftsmen > 0) providers.push({ cube, slot, craftsmen });
      }
    }
  }
  stats.craftsmen = providers.reduce((s, p) => s + p.craftsmen, 0);
  stats.repairsDemanded = demands.reduce((s, d) => s + d.wearingTools, 0);

  const ownerWealth = (ownerId: number): number => {
    const c = (slice.citizens ?? input.citizens).find((x) => x.id === ownerId);
    return c ? Math.max(0, Math.floor(c.wealth)) : 0;
  };

  // ── (1) Repairs. ──
  const fee = derivedRepairFee(input.prices, stats.repairsDemanded, stats.craftsmen);
  if (fee === null || stats.craftsmen === 0) {
    stats.repairsUnmet = stats.repairsDemanded;
  } else {
    stats.repairFee = fee;
    // Phase A: who is served. Private owners are checked against
    // their real wallets; crown workplaces against the treasury the
    // kingdom actually holds (plus the private dues flowing in).
    const privateDueByOwner = new Map<number, number>();
    const privateDueByCube = new Map<number, number>();
    let privateCollected = 0;
    const served: WorkplaceDemand[] = [];
    for (const d of demands) {
      if (d.wearingTools <= 0) continue;
      const due = fee * d.wearingTools;
      const ownerId = d.cube.privateOwnerId;
      if (typeof ownerId === 'number') {
        const already = privateDueByOwner.get(ownerId) ?? 0;
        if (ownerWealth(ownerId) >= already + due) {
          privateDueByOwner.set(ownerId, already + due);
          privateDueByCube.set(d.cube.id, (privateDueByCube.get(d.cube.id) ?? 0) + due);
          served.push(d);
        } else {
          stats.repairsUnmet += d.wearingTools;
        }
      }
    }
    // Crown workplaces, in cube order, while the treasury (its gold
    // plus the private dues about to flow in) can carry them.
    let crownBudget = input.gold + [...privateDueByOwner.values()].reduce((s, v) => s + v, 0);
    let crownCollected = 0;
    for (const d of demands) {
      if (d.wearingTools <= 0) continue;
      if (typeof d.cube.privateOwnerId === 'number') continue;
      const due = fee * d.wearingTools;
      if (crownBudget >= due) {
        crownBudget -= due;
        crownCollected += due;
        served.push(d);
      } else {
        stats.repairsUnmet += d.wearingTools;
      }
    }
    stats.repairsServed = served.reduce((s, d) => s + d.wearingTools, 0);
    privateCollected = [...privateDueByOwner.values()].reduce((s, v) => s + v, 0);
    const collected = privateCollected + crownCollected;
    stats.repairCollected = collected;

    // Phase B: the money moves. Private dues land in the treasury in
    // one audited multi-citizen transfer; provider shares leave it
    // the same way. Crown providers' shares never leave (they are the
    // treasury paying itself), crown dues never move at all — the
    // budget check above is what makes them real.
    if (privateCollected > 0) {
      const tx = transferGold(slice, {
        from: 'citizens',
        to: 'treasury',
        amount: privateCollected,
        kind: 'materials',
        labelAr: 'رسوم صيانة عدّة أماكن العمل الخاصة',
        citizenShares: [...privateDueByOwner.entries()].map(([citizenId, amount]) => ({
          citizenId,
          amount,
        })),
        exact: true,
      });
      if (tx.ok) slice = tx.state;
    }
    let privateProviderPaid = 0;
    if (collected > 0 && providers.length > 0) {
      const totalWeight = stats.craftsmen;
      const shares = providers.map((p) => ({
        provider: p,
        share: Math.floor((collected * p.craftsmen) / totalWeight),
      }));
      const residual = collected - shares.reduce((s, x) => s + x.share, 0);
      // Largest remainder to the biggest crew; ties to the lowest cube
      // id, then the lowest slot — deterministic, declared.
      const ranked = [...shares].sort(
        (a, b) =>
          b.provider.craftsmen - a.provider.craftsmen ||
          a.provider.cube.id - b.provider.cube.id ||
          a.provider.slot - b.provider.slot
      );
      if (ranked.length > 0 && residual > 0) ranked[0].share += residual;
      const payByOwner = new Map<number, number>();
      const salesByCube = new Map<number, number>();
      for (const { provider, share } of shares) {
        if (share <= 0) continue;
        const ownerId = provider.cube.privateOwnerId;
        if (typeof ownerId === 'number') {
          payByOwner.set(ownerId, (payByOwner.get(ownerId) ?? 0) + share);
          salesByCube.set(provider.cube.id, (salesByCube.get(provider.cube.id) ?? 0) + share);
        }
      }
      privateProviderPaid = [...payByOwner.values()].reduce((s, v) => s + v, 0);
      if (privateProviderPaid > 0) {
        const tx = transferGold(slice, {
          from: 'treasury',
          to: 'citizens',
          amount: privateProviderPaid,
          kind: 'materials',
          labelAr: 'أجور صيانة العدد للحرفيين',
          citizenShares: [...payByOwner.entries()].map(([citizenId, amount]) => ({
            citizenId,
            amount,
          })),
          exact: true,
        });
        if (tx.ok) {
          slice = tx.state;
          // The books follow the money that ACTUALLY moved.
          cubes = cubes.map((c) => {
            const sales = salesByCube.get(c.id);
            return sales ? addToPrivateBooks(c, { sales }) : c;
          });
        } else {
          privateProviderPaid = 0;
        }
      }
    }
    // Private workplaces' repair fees are their maintenance cost —
    // booked on the upkeep line of the business that paid them.
    if (privateDueByCube.size > 0) {
      cubes = cubes.map((c) => {
        const upkeep = privateDueByCube.get(c.id);
        return upkeep ? addToPrivateBooks(c, { upkeep }) : c;
      });
    }
    if (collected > 0) {
      ledgerItems.push({
        kind: 'materials',
        amount: privateCollected - privateProviderPaid,
        labelAr: `صيانة عدد أماكن العمل: جُمع ${collected} ذهب (خاص ${privateCollected} + تاج ${crownCollected}) ووصل الحرفيين الخواص ${privateProviderPaid}`,
      });
    }
  }

  // ── (2) Consumables: one warehouse tools unit per staffed kit that
  // holds a consumable. Crown draws free; private owners buy at the
  // wholesale price. Empty stock or empty wallet -> unmet, recorded. ──
  const wholesale = wholesalePrice('tools', input.prices);
  const purchaseByOwner = new Map<number, number>();
  const purchaseByCube = new Map<number, number>();
  let consumablePaid = 0;
  for (const d of demands) {
    if (!d.needsConsumable) continue;
    if ((warehouse.tools ?? 0) < 1) {
      stats.consumablesUnmet += 1;
      continue;
    }
    const ownerId = d.cube.privateOwnerId;
    if (typeof ownerId === 'number') {
      const already = purchaseByOwner.get(ownerId) ?? 0;
      // The owner's wallet is read AFTER his repair dues were taken
      // (slice.citizens already carries those transfers).
      if (ownerWealth(ownerId) - already >= wholesale) {
        purchaseByOwner.set(ownerId, already + wholesale);
        purchaseByCube.set(d.cube.id, (purchaseByCube.get(d.cube.id) ?? 0) + wholesale);
        warehouse = { ...warehouse, tools: (warehouse.tools ?? 0) - 1 };
        stats.consumablesUsed += 1;
      } else {
        stats.consumablesUnmet += 1;
      }
    } else {
      warehouse = { ...warehouse, tools: (warehouse.tools ?? 0) - 1 };
      stats.consumablesUsed += 1;
    }
  }
  consumablePaid = [...purchaseByOwner.values()].reduce((s, v) => s + v, 0);
  if (consumablePaid > 0) {
    const tx = transferGold(slice, {
      from: 'citizens',
      to: 'treasury',
      amount: consumablePaid,
      // 'materials', not the purchase-order kinds: those kinds are
      // fenced to the order engine's owning modules (private-orders
      // fence) — this is a materials settlement, and it says so.
      kind: 'materials',
      labelAr: 'مواد مستهلكة لعدّة أماكن العمل (شراء بالجملة)',
      citizenShares: [...purchaseByOwner.entries()].map(([citizenId, amount]) => ({
        citizenId,
        amount,
      })),
      exact: true,
    });
    if (tx.ok) {
      slice = tx.state;
      cubes = cubes.map((c) => {
        const purchases = purchaseByCube.get(c.id);
        return purchases ? addToPrivateBooks(c, { purchases }) : c;
      });
      ledgerItems.push({
        kind: 'materials',
        amount: consumablePaid,
        labelAr: `مواد مستهلكة لعدّة العمل اشتراها الملاك (${consumablePaid} ذهب)`,
      });
    } else {
      // The transfer failed after the stock was drawn (unreachable by
      // the wallet checks above) — return the units rather than let a
      // draw stand unpaid.
      warehouse = { ...warehouse, tools: (warehouse.tools ?? 0) + stats.consumablesUsed };
      stats.consumablesUnmet += stats.consumablesUsed;
      stats.consumablesUsed = 0;
    }
  }

  return {
    cubes,
    citizens: slice.citizens ?? input.citizens,
    warehouse,
    gold: slice.gold,
    citizenWealth: slice.citizenWealth,
    ledgerItems,
    stats,
  };
}
