# Handoff — current verified state

> **عيب مراجعة DEF-02 — أُغلق (المدقق 2026-12-01 13:54 EET):** أُصلح في الكوميت المُسلَّم `b1cd8bd` (تنظيف الهدم يكرر على CHAIN_RESOURCE_KEYS الـ19 كاملة؛ meal/drink مُتلِفان مقيَّدان في الدفتر) ومتحقق منه مستقلًا (food-channel ‏78/78 متضمنة انحدار K2؛ مسح كامل 2,143 فحصًا 0 فشل، مرساة 85). الوسم الأصلي (12:40 EET) أُزيل هنا لأن الإصلاح مُسلَّم ومتحقق — لا عيب معلّق في HANDOFF الآن.

- **Round 3 update 2026-12-01 (بيرو):** elements 7 (B23 food
  channel + م3/م7, `5ed1f05`), 8 (similarity mission + م5/م6 panel)
  and 9 (shares panel, herd picker, tool-service voice) DONE +
  gated locally. **Element 8 verdict: DECLARED FAILURE** — the
  pre-declared criteria fail (economyQuintiles max 1.0000, wealth
  shape [0,0,0,0,1] standing in 2/5 kingdoms, four dimensions >
  0.90); **P-02 REOPENED** with the diagnosis «الملكية نفسها لا
  تكفي» + the structural diagnosis in LOG (the harness never
  approves a business request, so private ownership never fired in
  167 months; the binding constraint is job seats). Suites:
  mizan-panel 18/18, ux-element9 17/17. DEF-02 FIXED (b1cd8bd).
  Elements 10–11 DONE: م8 constants FROZEN (reversion 0.10 — the
  0.05 proof run failed on measured bands; living-allowance cap
  15%), battery infrastructure + partial results in LOG.
  **CHAIN STEP 3 IS COMPLETE (2026-12-01).** Battery COMPLETION
  is DEFERRED to post-Chain-5 per owner ruling B54 (re-run with
  the linked real citizen model as driver); OBS-04 (FIRM surplus
  wobble) is OPEN; P-02 REOPENED (element 8). م4 wage pressure
  remains UNBUILT — flagged for the parent/board. Gates at close:
  41/41 suites, 2,143 checks, 0 failures, tsc 0, anchor 85.
  Chain 4 starts from this clean tree.

- **Chain Step 3 (logic build) COMPLETE 2026-12-01** (was IN PROGRESS 2026-11-30) (بيرو,
  workboard claimed): Element 0 DONE — graphics-design merged into
  main (88eb3cc; door conflict resolved for main's Tier-1 1.72;
  chain-graphics audit 85/85; sweep 1,355). Element 1 DONE —
  **B29 faraid** (fbadd2b): exact-rational faraid engine
  (faraid.ts), silver-exact settlement with palace change-making
  accounting, AssetShare ledger incl. Bayt al-Mal co-ownership
  fraction, residence right per the Halal Committee ruling (file
  3), shuf'a share trading + 3 reducer actions; inheritance suite
  rewritten 195/195. **Step-5 hooks DONE** (b601c56, committee §4):
  decision log single write point wired at both mood sites, priors
  interface, culture vector+ledger (descriptive only), calibration
  switch, rebuild gate; priors suite 33/33. Current gates: tsc 0,
  build OK, **32/32 suites green — 1,516 checks**, anchor 85.
  REMAINING in Step 3: chain-plan elements 4–10 (leather→shoes,
  iron/tools + TOOL_RECIPES, B23 food channel + shelf stock,
  similarity element 8 re-measurement, UX/UI element 9, B27
  gate 10, self-review 11) with the Mizan weave
  (م2→م1-أ→م4→م3→م5→م6→م7→م8) and ThemeId wiring for the
  five chain buildings. Chain-plan element 0 (meat split) DONE
  2026-12-01 (see LOG): WIP 1d9a181 repaired (ChainTotals lamb/beef
  fields, stale `meat` test refs), conversion action SET_PASTURE_ANIMAL
  + 3D herd wiring + Inspector herd card + B9 `pasture_meat` card added
  (hardening find: beef was unreachable and the herd visual unwired);
  gates tsc 0, build OK, 32/32 suites — 1,539 checks, anchor 85.
  Chain-plan element 1 (B22 price law) DONE 2026-12-01 (`8307bcd`):
  pricing.ts single price law, clinic/build/clothing derived prices,
  B9 `price_law` card; gates 33/33 suites — 1,600 checks, anchor 85.
  Chain-plan element 2 (M2 business-requests engine) DONE 2026-12-01
  (`4c3b4ef`): businessSignals.ts six signal sources, eligibility +
  flood limits, per-theme 3-month denial cooldown; gates 34/34 —
  1,697 checks, anchor 85. Chain-plan element 3 (M4/M5 private
  ownership + purchase orders) DONE 2026-12-01 (`5084086` + docs
  `0a50ee4`): frozen wholesale orders, private profit books, upkeep
  split, 12-gold wage floor, wage debts + closure sale, no-sales
  rule, owner-requested closure; gates 34/34 — 1,796 checks, anchor
  85. Chain-plan element 4 (flax) DONE 2026-12-01 (`fa4a952` + fix
  `60c439d`): second fiber, weaver's cheaper-fiber choice, fiber
  prices move (fixing the frozen outfit price), CHAIN_MANAGED_THEMES
  water-leak fix + two-tick regression test; gates 35/35 — 1,882
  checks, anchor 85. Chain-plan element 5 (leather → shoes) DONE
  2026-12-01 (see LOG): the hide is the pasture's byproduct bound to
  the slaughter-cycle counters (forged hides cut at hydrate, warehouse
  + legs + stores), tannery + shoe workshop, the clothing shop's
  second shelf, citizens buy shoes at the live bourse price and go
  barefoot until they do, the 3D feet wear the bought leather;
  hardening finds fixed: the hide-cap store/leg hole, the outfit
  purchase deleting the shoes, the wear pass skipping shoed-but-
  outfitless citizens, the test's hardcoded 5000 palace injecting
  4000 gold. Honest residual: the hide's price is pinned at 3 by the
  rollover's integer rounding (goes to element 10). Gates: tsc 0,
  build OK, 36/36 suites — 1,976 checks, 0 failures (new leather
  suite 92/92), anchor 85, gold conserved.
  Residual: animal choice at BUILD time deferred to the Element 9 UX
  pass (conversion after build covers both kinds now). Chain-plan
  element 6 (iron/tools + TOOL_RECIPES) DONE 2026-12-01 (see LOG):
  blacksmith (1 iron → 2 tools/120s, wage 16) + carpenter (2 wood →
  1 tool/100s, wage 12) as chain themes; TOOL_RECIPES = the
  reference's full 134 tools (static code table); the repair law in
  pricing.ts (fee = live tool price × 0.1 × stress [0.8, 1.25]); the
  monthly tool service in toolService.ts (repairs + consumables,
  gold conserved exactly, unmet recorded); ThemeId wiring COMPLETED
  — createBuildingVisual now dispatches all five chain themes to
  createChainBuildingVisual (tannery/shoe_workshop/flax_farm had
  been rendering as houses); PLACE_THEME stamps pastureAnimal at
  build time (picker UI still rides element 9). Gates: tsc 0, build
  OK, 37/37 suites + market-check — 2,030 checks, 0 failures (new
  tools suite 54/54), anchor 85. NEXT: chain-plan element 7 (B23
  food channel + Mizan م3/م7). Chain-plan
  element 1 (B22 price law) DONE 2026-12-01 (see LOG): new
  src/game/pricing.ts — derived clinic fees, material-indexed build
  costs, live outfit price (fixed 15 abolished), §7.4 trade signal as
  the internal law, B9 `price_law` card; gates tsc 0, build OK, 33/33
  suites — 1,600 checks, anchor 85. Chain-plan element 2
  (B20 business-requests engine) DONE 2026-12-01 (see LOG): new
  src/game/businessSignals.ts — every request born from a named real
  shortage signal (unemployment / stalled chain / unmet food /
  missing link / missing service / leisure), 50% self-contribution
  vs the DERIVED build cost, skill-first ordering, per-theme denial
  cooldown with a recorded reason, B9 `business_requests` card; the
  old wealth-x-intelligence motive is deleted; hardening find fixed
  (hydrateGameState dropped the stall snapshot — now preserved);
  gates tsc 0, build OK, 34/34 suites — 1,697 checks, anchor 85.
  Chain-plan element 2 (M4/M5 half: private ownership + purchase
  orders) DONE 2026-12-01 (see LOG): every cross-owner chain leg
  is a purchase order (price frozen at dispatch = amount x
  wholesale, settled at delivery through the treasury as clearing
  house, exact — an unpaid delivery returns its cargo); profit
  books on the business cube (sales − purchases − wages − upkeep
  = net, month-end snapshot); upkeep split (a private building's
  upkeep is the owner's cost, the palace valve covers crown only);
  the 12-gold wage floor enforced on every ad; closure sale at
  wholesale (crown, then the palace as the world market), debts
  paid FIRST, remainder to the owner; third closure rule (no sales
  3 months + zero stock) and owner-requested closure
  (CLOSE_PRIVATE_PROJECT); B9 `private_ownership` card; new
  private-orders suite 97/97; gates tsc 0, build OK, 34/34 suites
  — 1,796 checks, anchor 85. Residuals: monthly private payroll
  kept (daily rhythm deferred), no payroll debt-repayment (closure
  only), returned cargo re-dispatched same tick. Chain-plan element
  3 (flax, chain-plan element 4) DONE 2026-12-01 (see LOG): the
  second fiber is a real chain — flax_farm (1 water → 3 flax / 75s,
  anchor 7), the weaver weaves the cheaper STOCKED fiber per cycle
  (never mixed, one cloth, no flax cloth); fiber prices now MOVE on
  the bourse (TRADED_RESOURCES widened — fixing element 1's frozen
  outfit price); the weaver's stall names the cheaper fiber's farm;
  B9 `flax` card; new flax suite 85/85; gates tsc 0, build OK, 35/35
  suites — 1,882 checks, anchor 85. Honest finding recorded: on
  static numbers flax dominates cotton (margin 14 vs 12 per weaver
  cycle) — the balance, if any, is dynamic and goes to the element-8
  measurement. ALL Step-3 commits are LOCAL — push parks
  for the owner's one-batch approval (deputy rule).
- **Board queue #2 (Unfreeze construction, V3 winner) DONE
  2026-11-30** (see LOG): the palace valve now funds construction
  (reserve floor 500 + 600/month cap, payroll senior), land/builds
  fund treasury → valve → **استصناع البناء** (Sheikh's binding form:
  the bank commissions, bears delivery risk, owns at delivery,
  sells at the declared deferred price; the price NEVER grows with
  delay; «interest»/«فائدة»/«ائتمان» naming is a truth defect pinned
  at zero), and the offline production window is capped at 12h
  (fish flood dead). **Eligibility gate (owner decision
  2026-11-30):** six conditions before any draw — 25%
  self-contribution, clean record (no arrears/overdue/frozen),
  proven coverage (income ≥ 1.5× installment), subsistence or
  productive themes only (land never), graduated principal ceiling
  [200/500/1200/3000] by settled contracts, and a market-value
  pledge for principal > 500 that is SOLD at market price on
  default with the surplus returned to the king. Every refusal
  names its condition with its number (build toast, advisor,
  BankOverlay checklist). Sim (60 months): owned cubes 45/38/144/
  44/144 vs 11 everywhere before, silver-exact drift 0 in all
  five, no kingdom broke; istisna' drawn by HONEST (personas
  mostly live off valve recycling — the gate refuses casual draws
  by design). Gates: tsc 0, build OK, 30 suites / 1,267 checks /
  0 failures, anchor 85. Committed LOCALLY; push parks for the
  owner's one-batch approval (queue #1 + #2 together). Next per
  the board queue: #3 graphics completion, #4 full conversations,
  #5 B20 + re-measurement. Open follow-ups: B29 faraid shares.
- **Board queue #3 (Sheikh fix) DONE 2026-11-30**: the EXISTING
  bank.ts palace financing («تمويل البنك الشرعي», flat +10% cash
  loan = riba per the Sheikh's audit item 3) is REPLACED by QARD
  HASAN — obligation exactly the principal, `BankLoan.profit`
  deleted, «شرعي» now zero across src. Default no longer
  confiscates: pledged land is SOLD to the bank at market price,
  debt settled from the proceeds, SURPLUS stays with the debtor,
  unsold pledges released, shortfall borne by the palace (mirrors
  the istisna' pledge sale in construction.ts). Live contracts
  migrate at hydrate on both paths: obligation recomputed to the
  principal and any increase already collected above it REFUNDED
  palace → treasury (capped by real palace gold). Gates: bank
  suite 128/128, full sweep 31 suites / 1,355 checks / 0 failures,
  tsc 0, build OK, anchor 85. Committed LOCALLY; push parks for
  the owner's one-batch approval (queue #1 + #2 + #3 together).
- **FINAL five-kingdom similarity re-measurement DONE 2026-11-30 on
  this tree (c224732)** (see LOG, closing entry): the audit harness
  (sim-mega, unmodified), 5 personas × 167 months, nothing broke,
  gold drift 0 and population identity residual 0 in all five.
  **VERDICT, PLAINLY: the 69% cap STILL FAILS — 0/10 pairs ≤ 0.69.**
  Composite 0.698–0.904, mean 0.826 (baseline 0.752–0.910/0.826;
  Tier 2-B 0.766–0.891/0.841; Tier 2-C 0.763–0.938/0.833); closest
  pair DECEITFUL–KIND 0.698. What moved: housingOcc (mean 0.560) and
  satisfactionTraj (0.730; endpoints 62/83/30/100/72 vs flat 50),
  classMix off its pin (middle in 5/5, rich in 4/5). What never
  moved: economyQuintiles (0.962 — bottom 80% hold ~0 in every
  kingdom), buildingMix (0.885 — owned cubes 11 in all five,
  treasuries 0, construction frozen), traitMeans (0.927 —
  immigration dilution ~3.5:1 over kingdom-born). The remaining
  gap is structural and sits in already-designed future work:
  B20 business economy, the redenomination pass, post-20 map
  expansion + culture/learning. Full data:
  ~/workspace/sim-final-measurement/. The fix program's build +
  measurement phases are COMPLETE (6/6 tiers). Next per the freeze
  order: the batch push + fixes-done report.
- **Mega-audit Tier 6 (FOUNDATIONS F1–F5) + conversation SEED +
  offline deterministic RNG built & verified 2026-11-30** (see LOG):
  earned skills multiply real pace (exactly 1 at zero practice),
  per-citizen influence aggregates into a kingdom standing that pulls
  reputation daily, peer bonds grow from shared crews/venues/prayer
  through one symmetric write path, the bourse remembers 7 days and
  the advisor speaks the §7.4 rule only on a full memory (with its
  honesty note), co-located citizens hold conversations composed from
  real state with the APPLIED bond delta recorded in both books, and
  the offline path replays bit-for-bit from a seeded stream (id
  counters reseeded at the offline entry). Gates: tsc 0, build, FULL
  sweep 28 suites / 1,118 checks 0 failures, anchor exactly 85, gold
  conserved exactly. **The fix program's build phase is COMPLETE
  (6/6 tiers).** Next per the freeze order: the final five-kingdom
  similarity re-measurement vs the 69% cap on this tree, then the
  batch push + fixes-done report.
- **Last verified commit:** Prompt 12 build (this commit, بيرو as
  builder) — tsc 0, build passes, ALL 19 suites green incl. the new
  health harness 56/56 (health view pure from real state, deprivation
  raises incidence measurably 88 vs 62 with malnutrition ONLY under
  deprivation, clinic treatment 51 recoveries/5 deaths vs 30/25
  untreated, gold conserved delta-0 across fees + restock, deaths
  only via mortality with cause 'disease' and the disease named,
  forged illness/stock rejected on hydrate, anchor 85). Previous:
  Prompt 11 (inheritance & cemetery). Also in this commit: the
  father-age gate (≤45) in findEligibleBirthCouple — root-cause fix
  for the previously logged intermittent family-test parent-gap tail
  event (family 88/88 × 4 consecutive runs).
- **Progress:** v4 plan complete (8/8). v5 plan: 12/20 built & verified
  + patch 6-B verified. 8 prompts remain (13–20).
- **Mega-audit Tier 1 (VISIBILITY V1–V8) built & verified 2026-11-29**
  (see LOG): sick bodies go to the clinic / rest at home, per-citizen
  mood on card + body, current class worn on the body, children play
  at their own home and join parents' evenings, inheritance gatherings
  at the deceased's doorstep, eternal records carry a readable life
  summary («كتاب حياته»), an advisor figure + decree pennant at the
  palace, and house doors raised to adult measure (1.72).
- **Mega-audit Tier 2 (DISSIMILARITY S1–S7) built & verified
  2026-11-29** (see LOG): family names (54-pool, inherited), 5-step
  traits (243 -> 3125 vectors), the arrears cap-at-50 replaced by a
  proportional penalty (satisfaction endpoints in the audit re-run:
  51–100 across the five personas, was 50 for all), the palace
  release valve (ledgered palace->treasury cover for payroll/upkeep
  shortfalls; citizen gold 281–5748 in the re-run, was 0–30),
  competence+tenure job stability, MAX_PROVINCES 6 -> 12 (50 still
  needs the post-20 map expansion), seeded genesis endowment bands
  with the fresh anchor exactly 85 for every seed. Gates: 20 suites
  / 806 checks, 0 failures. PLAINLY: the audit composite similarity
  still exceeds the 69% cap on all pairs (0.80–0.92) — remaining
  drivers sit outside Tier 2's prescriptions (one-holder-per-slot
  labor model concentrating wealth, housing-capped population in
  persona play, culture identity, harness traitMeans mapping) and
  are itemised in the LOG entry for the parent to scope. Tiers 3–6
  of the audit fix list remain for their own passes (freeze order:
  tiers before Prompt 13).
- **Mega-audit Tier 2-B (CREW PAYROLL) built & verified
  2026-11-29** (see LOG): slot wages are now distributed across the
  actual crew — StaffedWorkplaceSlot carries crewSize (the theme's
  own `workers` definition) + wagePerWorker; matching seats full
  crews, S5 displacement challenges only a full crew's weakest
  member, and distributePayrollToCitizens pays every crew member
  (totals leaving the payer identical; gold conserved exactly).
  Hydrate cap fixed so crews survive loads. Population headroom
  probed: DRIVER-bound, not a game stall (free units = 0 at 24/25
  samples; queue 10–16 households; no game rule changed). Gates:
  21 suites / 826 checks, 0 failures; anchor exactly 85. Tier
  proof: similarity improved to 0.766–0.891 (mean 0.870 -> 0.841)
  but STILL fails the 69% cap on all pairs — the binding driver is
  now workplace scarcity in persona play (only 2 crewed farms per
  kingdom; sea/well are workers:0 unmanned by design), plus
  treasury-0 construction freeze and policy-independent culture.
  Next in the freeze order: Tier 3 (exploits E1–E8).
- **Mega-audit Tier 3 (EXPLOITS E1–E8 + anti-cheat save integrity)
  built & verified 2026-11-30** (see LOG): all 15 red-team findings
  closed. Every save now carries an HMAC-SHA256 integrity stamp
  (saveIntegrity.ts) — hand-edited saves are quarantined and rejected
  with a plain-language player notice; legacy unstamped saves load
  and restamp. One shared cleaning pass (cleanAmounts.ts) guards
  hydrate, the offline restore and cloud-sync actions alike: gold
  accounts capped at 2^31-1, visa wealth capped at 100,000 (client +
  Firestore rule), market returns bounded by recorded escrow
  (reservedByResource), purchases must actually pay, claims capped
  at 1,000,000 with finite monotonic timestamps, cubes rebuilt by
  sanitizeCubesOnHydrate (forced identity, one palace, connectivity),
  population finite + housing-capped with an O(n) birth-couple index,
  citizen clones keep no wealth and totals conserve to the declared
  figure, unowned packages never apply, prices band-clamped with the
  inflation index always recomputed. Gates: 22 suites / 892 checks,
  0 failures; anchor exactly 85; audit red-team scripts re-run (see
  LOG for per-script results and the two honest residuals: distinct-
  timestamp claim batches are a server-accounting matter, and a
  forged full-map save passes connectivity — the stamp covers it).
  Next in the freeze order: Tier 4 (difficulty).
- **Mega-audit Tier 5 (TEXT & NAMES T1–T8) built & verified
  2026-11-30** (see LOG): all 36 findings-text defects closed
  (A 5/5 · B 9/9 · C 11/11 · D 7/7 · E 4/4) plus two stale strings
  the later tiers created (new-game «500 ذهب» -> 1,500; the advisor
  arrears line's dead "capped at 50" claim). Developer text is off
  the player surface (Firebase setup instructions live only in a
  code comment; auth errors map through playerAuthErrorAr, never
  err.message); one canonical name per thing across registry and
  citizen speech (سوق المدينة, بئر البترول, خضروات, مخزن المدينة,
  خزينة المملكة, «حزم المظهر» — «الأسكنات» deleted); labels match
  their computed values (food 45%, mode-aware bourse subtitle,
  «يوم حقيقي», ticker without invented causes); speech/why-line/
  advisor monotony now varies by real state bands. Text and naming
  only — no logic or balance touched. Gates: 25 suites / 1,048
  checks, 0 failures (new tests/text-audit-test.ts 55/55 pins every
  fix); anchor exactly 85. Next in the freeze order: Tier 6
  (foundations + conversation seed).
- **Tier 2-C (crewed sea + generational culture drift) MERGED into
  main 2026-11-30** (see LOG): the dissimilarity solution branch
  (2ddd796, based on pre-Tier-3/4 811aa07) merged on top of Tier 4
  with zero textual conflicts; semantic composition verified —
  sea crews (workers 0 -> 2) seat and are paid through the Tier 2-B
  crew payroll, fish output stays bound by Tier 4 storage caps live
  and offline, culture drift (computeKingdomCulturePressure) feeds
  every in-kingdom birth via reconcile without disturbing Tier 4's
  month-boundary salary advance, and the offline sea convention sits
  downstream of Tier 3's hydrate sanitization + integrity stamp.
  Gates on the merged tree: 24 suites / 993 checks, 0 failures;
  anchor exactly 85. Remaining for the similarity closing act: the
  final five-kingdom re-measurement vs the 69% cap on this tree.
- **NEW ARRANGEMENT (احمد, 2026-11-29):** بيرو is now the BUILDER — he
  writes each prompt to himself and builds it in this repo, then pushes.
  Plan: goals/noor-al-shaab-game-design/files/self-build-plan-2026-11-29.md.
- **Next step (freeze order):** audit fix tier 6 runs BEFORE
  Prompt 13 (tiers 1, 2, 2-B, 3, 4 and 5 are done and verified). After the fix program closes: Prompt 13 (refugees &
  hotel). Dependencies satisfied:
  family/households (10), health (12 — refugee health screening can
  read computeHealthView), classes (9).
- **Tier 4 residuals (recorded, not hidden):** (1) RESOLVED by
  board repair V1 (2026-11-30, مجلس الإدارة vote V1): the daily
  cadence is REAL — wages settle day by day at the day rollover in
  silver (cumulative-floor exact; a full month returns every purse
  and fraction to its start, gold conserved exactly), offline
  months compress the same 30 pays at the boundary, and the choice
  + lock + sanitizer from Tier 4 now govern a live mechanism.
  (2) RESOLVED by V1, superseding the original framing: the royal
  wage floor is ISSUED at genesis at 12 gold — the owner's 1,000
  redenominated by the panel's measured 83⅓ scale factor — and the
  decree is raise-only up to 1,000,000. Legacy saves storing 0 or
  no floor migrate to 12 (panel-verified safe: month-1 advance ≈ 60
  vs 56). Reaching a true 1,000 floor remains conditional on the
  atomic redenomination (wages + prices + classes + the 1,500 →
  125,000 founding grant together); that condition is stated in
  constants.ts AND in the advisor's decree card (accountant's
  binding board amendment). (3) Dynamic wage
  pressure (computeWagePressure) is a tested foundation, not yet
  multiplied into dues — same redenomination pass. (4) Cloud-market
  settlement actions still use the Tier-3 1e6 ceiling, not the
  gameplay storage capacity — needs the multiplayer contract.
  (5) Fixed prices that ignore the universal supply/demand law,
  flagged for the Prompt 18 bourse deepening: clinic feeGold table
  (health.ts), theme build costs (THEMES.cost/materialCosts);
  bourse prices move with volume but stay banded around
  BASE_BUY_PRICES anchors.
  NOTE: GitHub write access was FIXED 2026-11-29 (remote main already
  carries the tree through Prompt 10); local commits for Prompt 11,
  the graphics merge and Prompt 12 are NOT yet pushed — the parent
  pushes them in one batch.
- **Graphics track (merged into main):** Round 1 (950c1a5) + Round 2
  theme packages — base + Pharaonic packages with in-Palace selection
  panel, ground skin and complete-package citizen outfits; tsc 0 +
  build pass at the Round 2 commit. **Graphics Round 3 (skins store +
  «ممتلكاتي» + recorded ownership model, free-testing claims,
  non-persisted previews) is now integrated into main as well**
  (merge on top of Prompt 12, 2026-11-29). Awaiting احمد's visual
  verdict per package/building (losers get pruned later). The graphics
  line was merged with the logic line (first at Prompt 10, 0459485, on
  graphics-design; then into main on top of Prompt 11, 2026-11-29) so
  the preview build carries both lines in one tree.
- **Graphics track — CHAIN STEP 2 DONE (2026-11-30, branch
  graphics-design, commits 01888e8 / aa2f886 / 1c94f48 / fb062f9, push
  parked for احمد):** graphics designed FROM the B20+B23 chain plan —
  the five new chain themes as complete models (blacksmith, carpenter,
  tannery, shoe_workshop, flax_farm; THEMES registration is Step 3),
  pasture split sheep/cattle, functional signs on all chain buildings,
  base variants registered for all 36 themes, shop/bakery shelf units
  (honest-empty until Step 3 fills them via applyShelfFillVisual),
  bakery queueSpots anchors, and the weather round (pure
  (gameDay, secondsOfDay) schedule, atmosphere only). Gates: tsc 0,
  build pass, chain-graphics-audit 85/85, suite sweep byte-identical
  to baseline. FLAGGED for Chain Step 4: house doors (both variants)
  top at 1.40 = 66% of the 2.13 adult height — main's Tier 1 owns a
  fix on the same lines (1.72); do not diverge here. Full detail:
  LOG.md 2026-11-30 entry.
- **Pending amendments (from plan-amendments log, 2026-11-27):** A2 expense
  scaling LANDED at Prompt 9. B12 citizen decision layer: FOUNDATION
  landed at Prompt 10 (mood layer + why-line in CitizenCard); life goals
  + initiative stay at Prompt 15, relationship graph at 19, full depth
  post-20. Still pending: B3 tools foundation + realistic staffing (7/8),
  B8 UX coherence (feature lives in its building; advisor deep-links;
  teaching environment to level 3), B9 advisor intro system + '?' replay,
  B10 top-bar reorganization + mobile parity.
- **LINK B13 (2026-12-01, linker session):** sandbox/b13-speed
  (28482b9) rebased clean onto b6075e3 and merged to main at 0eaf07d —
  player time-speed (pause/1x/2x/4x), session-only by construction.
  Suite adopted into tests/time-speed-test.ts (56 checks). Gates on the
  merged tree: tsc 0, build OK, sweep 42/42, 2,199 checks 0 failures,
  anchor 85, gold green. Deferred (tracked, non-blocking): P-12 mobile
  verification (4x CPU on a weak device + touch targets) before
  advertising 4x on mobile. SANDBOX-REPORT.md stays on the sandbox
  branch (preserved), not carried to main root.
- **LINK QW3 (2026-12-01, linker session):** sandbox/qw3-treasury-alert
  (51d3678) rebased clean onto 0eaf07d and merged to main at 1b04c31 —
  treasury stress alert, the sixth read-only Mizan detector. Suite
  adopted into tests/treasury-alert-test.ts (36 checks); food-channel
  check L updated detectors.length 5 -> 6 (still 78/78). Gates on the
  merged tree: tsc 0, build OK, sweep 43/43, 2,235 checks 0 failures,
  anchor 85, gold green. Tracked non-blocking debt: a dedicated B9
  first-appearance card for the alert ships with fun-plan item 5-أ
  (UX shell). SANDBOX-REPORT.md stays on the sandbox branch.
- **LINK QW4 (2026-12-01, linker session):** sandbox/qw4-golden-save
  (c7d4a8e) rebased onto 1b04c31 — ONE conflict, in App.tsx imports
  only: B13's timeSpeed import and QW4's goldenSave import added at
  the same spot; resolved by keeping both (features compose: the
  month-boundary effect is idempotent under batched ticks). Merged to
  main at 6c98c7f. Suite adopted into tests/golden-save-test.ts (50
  checks); NEW_GAME honesty line added (strings only: the new-game
  confirmation now states the golden save is KEPT). Gates on the
  merged tree: tsc 0, build OK, sweep 44/44, 2,285 checks 0 failures,
  anchor 85, gold green. Tracked non-blocking: golden/cloud
  reconciliation travels with the multiplayer work. SANDBOX-REPORT.md
  stays on the sandbox branch.
- **LINK honest-text (2026-12-01, linker session):** sandbox/honest-text
  (1882f59) rebased clean onto 7045a89 (already its base) and merged to
  main at 96274be — Chain-4 follow-up #1: inheritance card rewritten
  from B29 faraid, mizan card counts six detectors, price-law card
  states the real bands, live wage floor, upkeep truth (strings only).
  Suite adopted into tests/honest-text-test.ts (36 checks). Gates on
  the merged tree: tsc 0, build OK, sweep 45 suites, 2,321 checks 0
  failures, anchor 85, gold green. SANDBOX-REPORT.md stays on the
  sandbox branch. Deferred (tracked): ع-3/ع-4/ع-8 remainders owned by
  the causes-ui sandbox (linked next the same night).
- **LINK causes-ui (2026-12-01, linker session):** sandbox/causes-ui
  (86b6d07) rebased clean onto 96274be and merged to main at dbcb3fc —
  Chain-4 follow-up #2: advisor renders recorded food-shortage causes
  with root deep-links; land-request rejection-reason picker +
  CitizenCard readback; detector theme-id translation at the display
  layer. Suite adopted into tests/causes-ui-test.ts (40 checks).
  Gates on the merged tree: tsc 0, build OK, sweep 46 suites, 2,361
  checks 0 failures, anchor 85, gold green. Step-5 note recorded in
  the link log: stored detailAr stays raw, translated at
  generation/consumption on wiring. SANDBOX-REPORT.md stays on the
  sandbox branch.
- **LINK market-bites (2026-12-01, linker session):**
  sandbox/market-bites (d3aa32c) rebased onto dbcb3fc — ONE conflict,
  in BoursePanel.tsx imports only: causes-ui's translateQuotedThemeIds
  import and the package's PRICE_BANDS/scarcityCeilingMultiplier
  imports added at the same spot; resolved by keeping both. Merged to
  main at f59b861. Suites adopted into tests/market-bites-test.ts (32)
  + tests/market-bites-insolvency-test.ts (25); three superseded
  hydrate-ceiling expectations updated (exploits RED-10 fish<=12,
  leather shoes 32, flax 14). Gates on the merged tree: tsc 0, build
  OK, sweep 48 suites, 2,418 checks 0 failures, anchor 85, gold
  green. Declared partial carried verbatim in the link log: fractional
  price precision (ع-2) — the band is structurally idle for the five
  pinned goods until it lands after the deferred m8 battery; owned by
  the rest of this package, gated by the battery.
- **LINK gold-meter fix B64 (2026-12-01, linker session):**
  sandbox/gold-meter-fix (98d3130, 4 commits) rebased clean onto
  f59b861 and merged to main at 0fe27cd — totalWorldSilver meter beside
  gold, conservation re-based on the one-value purse, genesis rng
  pinned for fixtures, class-test pinned (seed 4242) + ramp checks.
  Suites adopted per the adoption README: 5 replaced in tests/
  (class/gold/difficulty/offline-determinism/dissimilarity2c),
  gold-meter-test.ts (33) + probe-offline-year.ts new in tests/,
  probe-meter-drift.ts new in tests/audit/. Gates on the merged tree:
  tsc 0 (source tree), build OK, sweep 49 suites, 2,454 checks 0
  failures, anchor 85, gold green; D-2 probe: two runs byte-identical,
  41 bases x 12 months, 0 non-conserved months. Carried verbatim in
  the link log: the D-4 limit (sim-mega worldGoldDrift over 167 months
  never fully re-run — the proven law is zero VALUE) and the P-16
  synthetic-half closure. Directed remainder: probe-drift.ts:28
  double-count to the analysts team (B65).
- **LINK trace-recorder (2026-12-01, linker session):**
  sandbox/trace-recorder (f959e8c) — TWO attempts, both documented in
  the link log. Attempt 1 rebased clean onto f59b861, tsc 0, build OK,
  recorder suite 32/32, but the sweep went RED in class-test only
  (75+5, offline-year months 8-12 gold ghost delta -1); the item was
  STOPPED at once with no merge, and class-test re-ran 80/80 twice in
  isolation on the same tree (timing flake in the unpinned fixture).
  Attempt 2, after the gold-meter link cured the fixture, rebased
  clean onto 0fe27cd and merged to main at 28052e1. Suite adopted into
  tests/trace-recorder-test.ts (32) + the battery harness as
  tests/trace-recorder-battery.ts (it does NOT replace
  tests/audit/sim-mizan-battery.ts); the trace corpus enters main as
  traces/personas-60m.jsonl (395 records, sha256 verified, not
  regenerated) with README + summary. Gates on the merged tree: tsc 0,
  build OK, sweep 50 suites, 2,486 checks 0 failures, anchor 85, gold
  green. AI team ingestion recorded (training-data/INDEX.json entry +
  missingBeforeHumanLikeBot[0] CLOSED as first-existing-corpus).
  Directed remainders: battery defects (a) bit-reproducibility and (b)
  rotten shelfFood line to the one battery-infrastructure visit, after
  the gold fix and before the B54 battery.
- **LINK m4 wage-pressure (2026-12-01, linker session):**
  sandbox/m4-wage-pressure (7541a91) rebased clean onto 28052e1 and
  merged to main at 381b369 — monthly labor-market signal, 3-month
  loop, floored-wage pricing, arrears never repriced, aid on paid
  wage, Tier-4 computeWagePressure retired (D6). Suite adopted into
  tests/wage-pressure-test.ts (29); battery copy adopted as
  tests/audit/sim-mizan-battery.ts (adds C4 seat-side measurements +
  K/P hooks); difficulty-test migrated per §10 (2 checks -> 3, suite
  70 -> 71). Gates on the merged tree: tsc 0 (source tree), build OK,
  sweep 51 suites, 2,516 checks 0 failures, anchor 85, gold green.
  Carried verbatim in the link log: K=0.6/P=0.35 provisional (final
  freeze at the m8 gate after Chain Step 5, C3); P-08 closed in its
  dues-linking part only, vacancy-6 verdict + §8 criterion open and
  deferred per B54 (C7); OBS-04 honesty line «damping NOT proven on
  this instrument»; silver-deviation ruling (b) — battery measuring-
  stick artifact. Directed remainder: the one battery-infrastructure
  visit for sim-mizan-battery.ts (harness pinning, rotten shelfFood
  line now :242, worldSilverValue double-count now :95) — after the
  gold fix (done tonight) and before the B54 battery.
