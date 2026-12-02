# Repository Audit — King of Light (`نور الشعب`)

## 1. Inspection Metadata & Evidence Classification

- **Inspection Date & Time:** `2026-12-02T03:18:40-08:00`
- **Workspace Mode:** Shared AI Studio workspace (`/app/applet`) used jointly by Gemini and Muse.
- **Git Availability:** No `.git` directory exists in `/app/applet` (`git status` returns `fatal: not a git repository (or any of the parent directories): .git`). All Git branch, commit, and cross-branch diff checks are explicitly marked `UNVERIFIED — Git metadata unavailable`.
- **Stage Scope:** Prompt 0/8 (inspection and documentation only). **Zero source-code files, architectural decisions, handoff files, or configuration files were modified during this stage.**

Every finding in this document is categorized by evidence source:
- **[SOURCE-VERIFIED]** — Confirmed directly by inspecting files in `/app/applet`.
- **[DOC-ONLY]** — Supported only by documentation (`AI-LOG/*`, `traces/README.md`, `FIRESTORE_RULES.md`) and not independently executed or cross-checked against external branches.
- **[RUNTIME-NEEDED]** — Requires executing tests, builds, or live simulation runs to confirm behavior.
- **`UNVERIFIED — Git metadata unavailable`** — Requires `.git` history, refs, or remote branches not present in `/app/applet`.

---

## 2. Current HEAD Commit for Important Branches

| Branch | Current HEAD Commit | Status / Notes |
| :--- | :--- | :--- |
| `main` | `UNVERIFIED — Git metadata unavailable` | Historical prompt snapshot cited `c404b5fee7897cea460dec9ad24ad02cb9c5c0ff`; `[DOC-ONLY]` `AI-LOG/HANDOFF.md` & `AI-LOG/LOG.md` reference later merges through `381b369` (`sandbox/m4-wage-pressure`). Neither hash can be verified locally without `.git`. |
| `recovery/pre-muse-stabilization` | Not created | Local Git branch creation is unavailable in `/app/applet` (`UNVERIFIED — Git metadata unavailable`). |
| `sandbox/ai-local-model` | `UNVERIFIED — Git metadata unavailable` | Referenced in prompt snapshot and `[DOC-ONLY]` `traces/README.md` (`~/workspace/king-of-light-sandbox-ai/training-data/INDEX.json`). |
| Other `sandbox/*` branches | `UNVERIFIED — Git metadata unavailable` | Several past sandboxes are referenced in `AI-LOG/HANDOFF.md` as already merged (`b13-speed`, `qw3-treasury-alert`, `qw4-golden-save`, `honest-text`, `causes-ui`, `market-bites`, `gold-meter-fix`, `trace-recorder`, `m4-wage-pressure`). Any unmerged branches cannot be listed or inspected here. |

---

## 3. Working Tree Status

- **Git Working Tree Status:** `UNVERIFIED — Git metadata unavailable` (no `.git` directory in `/app/applet`).
- **Workspace File State `[SOURCE-VERIFIED]`:**
  - Core directories present: `AI-LOG/`, `src/components/`, `src/game/`, `src/net/`, `src/world3d/`, `traces/`, `node_modules/`.
  - Root files present: `.env.example`, `.gitignore`, `FIRESTORE_RULES.md`, `bun.lock`, `index.html`, `metadata.json`, `package.json`, `tsconfig.json`, `vite.config.ts`.
  - No `tests/` directory exists inside `/app/applet` (`[DOC-ONLY]` `AI-LOG/WORKBOARD.md` line 12 notes `tests/ (outside repo)`).
  - During Prompt 0/8, **no source files were modified, deleted, renamed, or refactored**; only `RECOVERY/REPOSITORY_AUDIT.md` and `RECOVERY/PROGRESS.md` were created.

---

## 4. Existing Branches & Relationship to `main`

- **All local and remote branches:** `UNVERIFIED — Git metadata unavailable`.
- **Ahead / behind / diverged counts:** `UNVERIFIED — Git metadata unavailable`.
- **Cross-branch file diffs:** `UNVERIFIED — Git metadata unavailable`.

---

## 5. Summary of Purpose & Contents of Important Branches

Because `.git` is absent, branch contents cannot be inspected directly; what follows separates historical/doc references from workspace inspection:

- **`main` (`UNVERIFIED — Git metadata unavailable`):**
  - `[DOC-ONLY]` According to `AI-LOG/HANDOFF.md` (lines 1–25, 395–515) and `AI-LOG/LOG.md`, `main` carries the v4 online/shared-world foundation (8/8) plus v5 Prompts 1–12, Graphics Rounds 1–3, Mega-audit Tiers 1–6, Board Queue #1–#3 (Payroll V1, Istisna/Construction, Qard Hasan), Chain Step 3 (elements 0–11, Mizan م1–م8), and linked sandbox features (`b13-speed`, `qw3-treasury-alert`, `qw4-golden-save`, `honest-text`, `causes-ui`, `market-bites`, `gold-meter-fix`, `trace-recorder`, `m4-wage-pressure`).
- **`sandbox/ai-local-model` (`UNVERIFIED — Git metadata unavailable`):**
  - `[DOC-ONLY]` Prompt snapshot states this branch contained a local AI implementation and related tests not present in the earlier `main` snapshot. `traces/README.md` (lines 13–16) and `AI-LOG/HANDOFF.md` (lines 491–492) reference an AI team workspace (`~/workspace/king-of-light-sandbox-ai/training-data/INDEX.json`) consuming `traces/personas-60m.jsonl`.
  - `[SOURCE-VERIFIED]` The current `/app/applet` workspace contains the **seam hooks** for Chain Step 5 (`src/game/priors.ts`, `src/game/traceRecorder.ts`, `traces/personas-60m.jsonl`), **not** a local AI inference model or Prompt 16 AI minister runtime.
- **Other experimental `sandbox/*` branches (`UNVERIFIED — Git metadata unavailable`):**
  - `[DOC-ONLY]` `AI-LOG/HANDOFF.md` documents several sandboxes already merged into `main` (`0eaf07d`..`381b369`). Any still-open sandboxes (economy, saves, UI, Shadow Kingdoms, or `graphics-design` follow-ups) exist only outside this workspace snapshot and remain `UNVERIFIED — Git metadata unavailable`.

---

## 6. Systems Actually Implemented in the Current Workspace `[SOURCE-VERIFIED]`

The following modules and systems were directly verified in `src/` and `traces/`:

### 6.1 Simulation Core, Economy & Finance (`src/game/`)
- **State, Clock & Persistence:** `gameState.ts`, `clock.ts`, `timeSpeed.ts` (pause / 1x / 2x / 4x session speed), `save.ts`, `cleanAmounts.ts`, `saveIntegrity.ts` (sync SHA-256 + HMAC-SHA256), `goldenSave.ts` (QW4 manual/auto protected rollback slot), `rng.ts` (seeded PRNG).
- **Economy, Pricing & Ledgers:** `economy.ts` (bourse rollover, `REVERSION_RATE = 0.1`, inflation index), `pricing.ts` (single price law, derived build/clinic/clothing/repair costs), `goldLedger.ts`, `silver.ts` (fractional silver accounting), `taxPolicy.ts`, `marketStory.ts`.
- **Banking, Construction & Insolvency:** `bank.ts` (Qard Hasan and pledge liquidation), `construction.ts` (istisna building financing + 6-condition eligibility gate), `closureSale.ts`, `insolvency.ts` (3-state private solvency: solvent / illiquid / insolvent forced liquidation).
- **Production Chains & Tools:** `production.ts`, `chains.ts` (multi-stage food, cotton/flax clothing, hide/leather/shoes, iron/wood tools with carried transport legs), `foodChannel.ts` (retail shelves, causality walk `explainFoodShortage`), `toolRecipes.ts` (134 static tool recipes), `toolService.ts` (monthly repairs & consumables).

### 6.2 Labor, Private Sector & Mizan (`src/game/`)
- **Labor & Wages:** `laborOffice.ts` (crew seating, competence + tenure displacement), `payroll.ts`, `wageSettlement.ts` (daily silver wage settlement), `wagePressure.ts` (Mizan م4: 3-month vacancy ratio ring, `WAGE_PRESSURE_K = 0.6`, `WAGE_PRESSURE_P = 0.35`, `WAGE_PRESSURE_MAX_MONTHLY_STEP = 0.1`), `livingAllowance.ts` (Mizan م3: `LIVING_ALLOWANCE_CAP_PCT = 15`).
- **Private Ownership:** `privateLand.ts`, `privateJobs.ts`, `privateBooks.ts`, `businessSignals.ts`.
- **Mizan Monitoring:** `mizanDetectors.ts` (6 read-only detectors: inflation, deflation, class inflation, unreachable access, profession unemployment, treasury stress), `mizanGauges.ts` (read-only gauges for `BoursePanel.tsx`).

### 6.3 Citizens, Society, Health & Inheritance (`src/game/`)
- **Population & Households:** `citizens.ts`, `people.ts`, `family.ts`, `marriageOffice.ts`, `housingOffice.ts`, `arrivalCamp.ts`, `aging.ts`, `mortality.ts`, `names.ts`, `provinces.ts`, `visas.ts`.
- **Needs, Classes & Health:** `needs.ts`, `spending.ts`, `classes.ts` (5 derived wealth classes + A2 upkeep), `wardrobe.ts` (outfits + shoes), `health.ts` (7 diseases, clinic treatment, contagion), `prayer.ts`, `schedules.ts`.
- **Personality, Decisions & AI Step-5 Seams:** `personality.ts`, `decisions.ts` (mood & drive explanation), `conversations.ts`, `skills.ts`, `priors.ts` (decision log `appendDecisionLog`, `applyPriorEvidence`, descriptive `CultureEvidenceLedger`, `setLearningEnabled` calibration switch).
- **Inheritance & Estates:** `inheritance.ts`, `faraid.ts` (exact-rational shares + Bayt al-Mal), `assetShares.ts` (co-ownership + shuf'a trading).
- **Governance, Advisor & Traces:** `advisor.ts`, `decrees.ts`, `institutions.ts`, `themePackages.ts`, `audio.ts`, `strings.ts`, `constants.ts`, `types.ts`, `traceRecorder.ts` (+ `traces/personas-60m.jsonl`, `traces/personas-60m.summary.json`).

### 6.4 3D Rendering (`src/world3d/`) & UI (`src/components/`)
- **3D Engine:** `WorldEngine.ts` (Three.js scene, `dispose()` lifecycle cleanup across geometries/materials/textures/subsystems), `buildings.ts` (dispatches chain themes + theme packages + shelf fill), `peopleAgents.ts`, `cemeteryVisuals.ts`, `provinceVisuals.ts`, `skyCycle.ts`, `weather.ts`, `streetLamps.ts`, `streetPathing.ts`, `transportVisuals.ts`, `wilderness.ts`, `anchors.ts`, `textures.ts`, `worldMath.ts`.
- **UI Panels & Overlays:** `App.tsx`, `TopBar.tsx`, `BuildDock.tsx`, `Inspector.tsx`, `CitizenCard.tsx`, `AdvisorOverlay.tsx`, `BankOverlay.tsx`, `BoursePanel.tsx`, `SharesPanel.tsx`, `PalaceOfficesOverlay.tsx`, `MarketOverlay.tsx`, `EmbassyOverlay.tsx`, `WorldMapOverlay.tsx`, `SharedWorldOverlay.tsx`, `ProvincePanel.tsx`, `Objectives.tsx`, `AwayReport.tsx`, `Modals.tsx`, `PrayerBanner.tsx`, `Ticker.tsx`, `Toasts.tsx`, `WorldCanvas.tsx`.

### 6.5 Online / Shared World (`src/net/`, `FIRESTORE_RULES.md`)
- `[SOURCE-VERIFIED]` `src/net/firebaseConfig.ts` has `firebaseConfig = null` by design (100% local mode active; zero network initialization occurs when `isOnlineWorldEnabled()` is false in `src/net/firebase.ts`).
- Full client modules exist for opt-in Shared World (`worldAuth.ts`, `cloudSync.ts`, `worldBourse.ts`, `worldMarket.ts`, `worldEmbassies.ts`, `worldMap.ts`, `worldNewsletter.ts`, `worldSpawn.ts`, `worldVisas.ts`, `worldTypes.ts`) alongside `FIRESTORE_RULES.md`.

---

## 7. Systems & Changes Existing Only in Unmerged Branches

- **`UNVERIFIED — Git metadata unavailable`:** Without `.git`, no unmerged branch diffs can be inspected.
- **`[DOC-ONLY]` Documented external / unmerged items:**
  - `sandbox/ai-local-model` (local AI implementation & tests noted in prompt snapshot; absent from `src/`).
  - External test suites (`tests/` noted as `(outside repo)` in `AI-LOG/WORKBOARD.md` line 12; absent from `/app/applet`).
  - Future roadmap items explicitly deferred in `AI-LOG/HANDOFF.md` / `AI-LOG/LOG.md`: v5 Prompts 13–20 (e.g., refugees & hotel, Prompt 16 AI minister, post-20 map expansion, Chain Step 4 shopper walk animations, Chain Step 5 AI model linking & B54 battery completion, B10 Mizan warning deep-link buttons, B7 province-specialization writer).

---

## 8. Inconsistencies Between Documentation & Implementation

1. **M4 Wage Pressure Status (`[SOURCE-VERIFIED]` vs `[DOC-ONLY]`):**
   - **Contradiction in docs:** `AI-LOG/HANDOFF.md` lines 22–23 state `"م4 wage pressure remains UNBUILT — flagged for the parent/board"`, and `AI-LOG/LOG.md` lines 691, 726, 733, 736 repeat `"م4 NOT BUILT"` / `"never built"`.
   - **Actual implementation `[SOURCE-VERIFIED]`:** `AI-LOG/HANDOFF.md` lines 496–514 record `"LINK m4 wage-pressure ... merged to main at 381b369"`, and `src/game/wagePressure.ts` **exists** and is actively wired into `src/game/monthlyProcessor.ts`, `src/game/payroll.ts`, `src/game/wageSettlement.ts`, `src/game/livingAllowance.ts`, `src/game/advisor.ts`, and `src/game/types.ts`.
   - **Root cause:** The Round 3 close summary at the top of `AI-LOG/HANDOFF.md` and the `elements 10–11` entry in `AI-LOG/LOG.md` were written before `sandbox/m4-wage-pressure` was linked, and those earlier prose paragraphs were not updated after `381b369` landed.
2. **Test Suite Location (`[SOURCE-VERIFIED]` vs `[DOC-ONLY]`):**
   - `AI-LOG/LOG.md` and `AI-LOG/HANDOFF.md` cite 51 test suites / 2,516 checks under `tests/`, but `/app/applet` contains **no `tests/` directory** and `package.json` defines no test script (`AI-LOG/WORKBOARD.md` line 12 explains `tests/ (outside repo)`).
3. **Minister / AI Agent Status (`[SOURCE-VERIFIED]` vs `[DOC-ONLY]`):**
   - `AI-LOG/DECISIONS.md` item 2 defines rules for the Prompt 16 intelligent minister, and `src/game/priors.ts` plants Step-5 learning seams, while the Prompt 16 minister itself is not yet built in `src/`.
4. **Firebase / Environment Configuration (`[SOURCE-VERIFIED]`):**
   - `.env.example` contains only `GEMINI_API_KEY=`, and `src/net/firebaseConfig.ts` keeps `firebaseConfig = null` by design. Online/multiplayer features are intentionally inactive.

---

## 9. Known Issues Requiring Further Investigation

1. **P-02 Wealth Distribution & Similarity Cap (`[DOC-ONLY]` / `[RUNTIME-NEEDED]`):**
   - `AI-LOG/HANDOFF.md` lines 8–15 and `AI-LOG/LOG.md` lines 693–702 report 5-kingdom similarity failed the `≤ 0.69` target (`0.7323–0.9291`, mean `0.8301`), with bottom-80% wealth near zero in 4/5 kingdoms. Needs runtime verification after `381b369` (M4 wage pressure) and with business-request approval behavior.
2. **OBS-04 FIRM Surplus Instability & Provisional M4 Constants (`[SOURCE-VERIFIED]` + `[DOC-ONLY]` / `[RUNTIME-NEEDED]`):**
   - `src/game/wagePressure.ts` lines 39–42 keep `WAGE_PRESSURE_K = 0.6` and `WAGE_PRESSURE_P = 0.35` marked provisional (`C3`), and `AI-LOG/HANDOFF.md` lines 21, 509 record `OBS-04` (FIRM worker surplus dipping to `8.3–12.5%` during expansion) as **OPEN**, with B54 calibration deferred post-Chain-5.
3. **Fractional Price Precision (`ع-2`) & Low-Anchor Price Pinning (`[SOURCE-VERIFIED]` + `[DOC-ONLY]` / `[RUNTIME-NEEDED]`):**
   - `AI-LOG/HANDOFF.md` lines 456–459 and `AI-LOG/LOG.md` line 661 report integer rollover rounding pins low-anchor goods (e.g., `hide` at `3`) and leaves scarcity bands inactive on pinned goods. Requires inspecting/testing `src/game/economy.ts` rollover math at runtime.
4. **Save Integrity Client-Key Threat Model (`[SOURCE-VERIFIED]`):**
   - `src/game/saveIntegrity.ts` (line 25: `INTEGRITY_KEY = 'noor-alshaab|save-integrity|v1|king-of-light'`) and `src/game/goldenSave.ts` (line 47: `GOLDEN_INTEGRITY_KEY = 'noor-alshaab|golden-save|v1|king-of-light'`) use static keys shipped in the client bundle. As documented in `saveIntegrity.ts` lines 15–21, this detects casual hand-editing only and is **not** strong cryptographic protection against a device owner.
5. **Golden Save vs. Cloud Sync Reconciliation (`[SOURCE-VERIFIED]` + `[DOC-ONLY]`):**
   - `AI-LOG/HANDOFF.md` lines 422–423 note Golden Save (`src/game/goldenSave.ts`) and Cloud Sync (`src/net/cloudSync.ts`) reconciliation is not yet implemented for multiplayer.
6. **Reproducibility / Unseeded Randomness & Runtime Verification (`[DOC-ONLY]` / `[RUNTIME-NEEDED]`):**
   - `traces/README.md` lines 41–49 note stock genesis and some engine paths use `Math.random` / `Date.now()` unless pinned by the harness. Offline determinism (`src/game/rng.ts`), gold/silver conservation, 3D disposal under extended play, and UI state transitions all require Stage 1+ runtime verification.
7. **Missing Test Infrastructure in Repo (`[SOURCE-VERIFIED]`):**
   - Because `tests/` sits outside `/app/applet`, none of the historical 51 suites can be executed here until Stage 1 establishes reproducible in-workspace tests.

---

## 10. Risks That Could Interfere With Muse's Future Work

1. **Breaking Chain Step 5 / AI Integration Seams (`src/game/priors.ts`, `src/game/traceRecorder.ts`):**
   - Modifying `Citizen.priors`, `appendDecisionLog`, `CultureEvidenceLedger`, `setLearningEnabled`, or `KingDecisionRecord` v1 schema would break Muse's planned Chain Step 5 citizen-intelligence wiring and `sandbox/ai-local-model` dataset compatibility.
2. **Violating Locked Owner Rulings (`AI-LOG/DECISIONS.md`):**
   - Altering the 1-real-hour game day, reintroducing military/war concepts, replacing living-world interactions with SaaS-style dashboards, or changing offline survival-only rules would violate `AI-LOG/DECISIONS.md`.
3. **M4 / Mizan Calibration Drift:**
   - Prematurely freezing or altering `WAGE_PRESSURE_K`, `WAGE_PRESSURE_P`, `REVERSION_RATE`, or `LIVING_ALLOWANCE_CAP_PCT` before the B54 post-Chain-5 calibration run risks invalidating Muse's economic balance baseline.
4. **Accidental Online Activation or Schema Drift (`src/net/firebaseConfig.ts`, `FIRESTORE_RULES.md`):**
   - Populating `firebaseConfig` or modifying `src/net/*` / `FIRESTORE_RULES.md` during stabilization would violate local-first design and introduce security/schema mismatches.
5. **No Local Git Safety Net in `/app/applet`:**
   - Without `.git` in the shared workspace, large unguarded refactors cannot be cleanly diffed or rolled back via Git.

---

## 11. Recommendations for Preserving Compatibility

1. **Respect `AI-LOG/` Protocol:** Keep `AI-LOG/DECISIONS.md`, `AI-LOG/HANDOFF.md`, and `AI-LOG/LOG.md` authoritative and append-only unless explicitly instructed; track recovery progress exclusively in `RECOVERY/PROGRESS.md`.
2. **Preserve Extension Seams:** Leave `src/game/priors.ts` interfaces, `src/game/traceRecorder.ts` v1 record format, `src/game/wagePressure.ts` calibration hooks, and `src/net/firebaseConfig.ts` (`null`) intact.
3. **Keep Fixes Surgical & Additive:** In Stages 1–7, prefer adding self-contained test harnesses (`Stage 1`) and targeted, conservation-checked fixes over rewriting core modules (`chains.ts`, `monthlyProcessor.ts`, `WorldEngine.ts`).
4. **Distinguish Observed vs. Inferred Behavior:** Never mark any stage complete or claim conservation/UI/3D stability without executing reproducible tests or TypeScript/build checks in the workspace.
5. **Maintain Git Discipline Outside AI Studio:** When syncing `/app/applet` back to the origin Git repository, review diffs against `main` carefully and avoid overwriting unmerged `sandbox/*` work (especially `sandbox/ai-local-model`).
