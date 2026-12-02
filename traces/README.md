# King-Decision Traces — personas-60m

The first king-decision traces in the project: every reducer dispatch
the five Mizan-battery persona policies apply between months, recorded
as (state → action → why → outcome) triples by the Decision-Trace
Recorder (`src/game/traceRecorder.ts`, sandbox `sandbox/trace-recorder`).

**Honesty label (read first):** these are SCRIPT-persona decisions —
the five hand-written battery policies (GREEDY, HONEST, DECEITFUL,
KIND, FIRM) — not human play data, and not the local model's decisions.
They exist so every future battery/bot run is born as training data
instead of evaporating, per B56/B60 and the AI team's sim-data review
(2026-12-01), whose `training-data/INDEX.json`
(`~/workspace/king-of-light-sandbox-ai/training-data/INDEX.json`,
dataset gap `missingBeforeHumanLikeBot[0]`) names this exact corpus
as the first missing ingredient for a human-like king bot.

## Files

| File | Contents |
|---|---|
| `personas-60m.jsonl` | One JSON object per recorded dispatch, in execution order per kingdom (kingdoms concatenated in battery order: GREEDY, HONEST, DECEITFUL, KIND, FIRM). |
| `personas-60m.summary.json` | The battery's own output for the same run: per-kingdom headline metrics (surplus, cover, basket, drift…), the canonical final-state hash, and the recorder's executed/recorded/dropped counters + totals. |
| `README.md` | This schema document. |

## How produced

Per persona (battery defaults: cap 15%, reversion 0.10, 60 months —
the frozen Mizan constants; engine base: main `06bed01`):

```
BATTERY_ONLY=<persona> TRACE=on \
TRACE_RUN_ID=mizan-personas-60m-2026-12-01 \
TRACE_OUT=traces/parts/<persona>.jsonl \
BATTERY_OUT=parts/<persona>.json \
bun sandbox-tests/trace-recorder-battery.ts
```
then concatenated in battery order (GREEDY, HONEST, DECEITFUL, KIND,
FIRM) into `personas-60m.jsonl` + `personas-60m.summary.json`.

**Reproducibility (measurement pinning):** the stock battery is not
bit-reproducible across processes — genesis rolls its citizens from
the global `Math.random` default and several engine paths read
`Date.now()`. The recorder's harness pins both streams (seeded
mulberry32, seed 20261201; a deterministic advancing clock) before
the game modules load, so this corpus is regenerable bit-for-bit:
re-running the commands above reproduces every record and every
final-state hash exactly. Pinning is a property of the measurement,
not of the game, and the recorder consumes neither stream.

## Record schema (v1)

| Field | Meaning |
|---|---|
| `v` | Schema version (1). |
| `runId` | The run's id (`mizan-personas-60m-2026-12-01`). |
| `persona` | GREEDY / HONEST / DECEITFUL / KIND / FIRM. |
| `month` | Game month the decision belongs to (1–60). |
| `seq` | 1-based sequence within the kingdom's run; consecutive, no gaps. |
| `action` | The exact reducer action dispatched: `SET_TAX_POLICY` {mode, percent} · `BUY_MATERIALS` {items} · `BUY_CUBES_BULK` {cubeIds} · `PLACE_THEME` {cubeId, themeId} · `TRADE_RESOURCE` {resource, side, quantity}. |
| `reason` | Why the policy fired, in its own terms — the condition that triggered it, with the numbers it saw (e.g. `sell surplus: food 132 > sellAbove 40 and crops 44 > 10`). |
| `before` | The king-view state summary the decision was made from (below). |
| `after` | Outcome: `accepted` (the dispatch changed the kingdom — decided by an outcome fingerprint, not by assumption), plus treasury/world gold, food total and built count right after. |

### `before` — KingStateSummary

Only quantities a real king could see from the game's own surfaces,
computed with the battery's own definitions: `treasuryGold`,
`treasurySilver`, `palaceGold`, `bankGold`, `citizenWealth`,
`worldGold` (treasury + citizens + palace + bank), `cover` (months of
outflow covered by treasury + reachable palace valve; null when last
month's outflow was 0), `basket` (bourse inflation index, 100 =
genesis), `satisfaction` (the stored score), `population`,
`foodTotal` (the battery's foodOf sum), `stocks` (fish/crops/wheat/
fruit/bread/lamb/beef/water/wood/stone), `prices` (the eight watched
basics), `minimumWageGold`, `taxMode`, `taxPercent`, `level`,
`reputation`, `ownedCubes`, `builtCount`.

## Guarantees (proven in `sandbox-tests/trace-recorder-test.ts` + the
## build's gate evidence, cited in `SANDBOX-REPORT.md`)

1. **Recording changes nothing.** Under the pinned measurement path,
   the same battery run with the recorder OFF vs ON yields identical
   headline summaries and an identical canonical final-state hash
   (SHA-256 of the sorted-key JSON of the final GameState), per
   persona. (Unpinned, the battery itself is not reproducible across
   processes — see Reproducibility — so the comparison is only
   meaningful pinned; that entropy is a pre-existing battery property,
   documented in the build's SANDBOX-REPORT, not a recorder effect.)
2. **Reconciliation is arithmetic.** Per kingdom:
   `traceRecorded + traceDropped == traceExecuted`; JSONL lines for a
   kingdom == its `traceRecorded`; exactly one `SET_TAX_POLICY`
   record per month per persona; `seq` runs 1..N with no gaps.
3. **A trace can never alter a run.** The recorder never reads its
   records; a throwing record sink drops records (counted), never the
   run; pre-poisoned record lists do not change dispatch results.

## What is NOT in the JSONL

The month itself (the offline world step — production, mortality,
migration, the monthly processor) is not a king decision and is not
recorded here; its measured outcomes are the per-month series inside
`personas-60m.summary.json` (the battery's MonthRec data is summarised
there per kingdom). Read the two files together: JSONL = what the
king did and why; summary = what the world answered, month by month.
