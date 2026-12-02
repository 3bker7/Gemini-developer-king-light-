# Stage 1 — Reproducible Test Infrastructure

**Completed:** `2026-12-02T05:00:46-08:00`  
**Workspace Status:** Shared AI Studio workspace (`/app/applet`); zero production source files under `src/` were modified.

---

## 1. Selected Test Framework & Rationale

- **Framework:** **Vitest (`^5.1.2`)**
- **Why chosen:**
  - The workspace previously had no test framework installed and no `tests/` directory (`package.json` only contained `dev`, `build`, `preview`, `clean`, and `lint`).
  - Vitest `5.1.2` natively supports the project's installed Vite `^8.3.0`, Node `v22.23.5`, ESM (`"type": "module"`), and TypeScript `^7.0.2` without extra Babel/transpiler layers or overlapping runners.
  - Using a standalone `vitest.config.ts` keeps `vite.config.ts` untouched and isolates Node-based unit/integration tests from the browser dev server config.

---

## 2. Final Testing Directory Structure

```text
vitest.config.ts
tests/
├── README.md
├── fixtures/
│   └── deterministicInputs.ts
├── helpers/
│   └── determinism.ts
├── integration/
│   └── .gitkeep
└── unit/
    ├── cleanAmounts.test.ts
    ├── clockAndSpeed.test.ts
    ├── rng.test.ts
    └── silver.test.ts
```

---

## 3. Dependencies Added

- **Added to `devDependencies` (`package.json`):**
  - `"vitest": "^5.1.2"` (installed via AI Studio's package installer, which updated `bun.lock` cleanly; no unrelated packages were added or upgraded).

---

## 4. Package Scripts Added

All existing scripts (`dev`, `build`, `preview`, `clean`, `lint`) were preserved unchanged. Added:

- `"test": "vitest run"` — CI-style single pass of all unit & integration tests
- `"test:run": "vitest run"` — explicit CI-style alias
- `"test:watch": "vitest"` — interactive watch mode for local development
- `"test:unit": "vitest run tests/unit"` — isolated unit test pass

---

## 5. Test Files & Coverage Summary (11 Deterministic Unit Tests)

1. **`tests/unit/rng.test.ts` (2 tests)** — `src/game/rng.ts`:
   - `createSeededRng`: verifies identical seeds produce identical sequences in `[0, 1)`, finite values, and distinct sequences across distinct seeds.
   - `hashSeedString`: verifies deterministic 32-bit unsigned FNV-1a integer output (`>>> 0`), empty-string baseline (`0x811c9dc5`), and sensitivity to input changes.
2. **`tests/unit/cleanAmounts.test.ts` (5 tests)** — `src/game/cleanAmounts.ts`:
   - `cleanAmount` & `cleanSignedAmount`: verifies flooring/truncation, `[0, MAX_GOLD]` / `[-MAX_GOLD, MAX_GOLD]` clamping, and rejection of strings/non-finite/nullish inputs back to `fallback`.
   - `cleanStock` & `cleanCounter`: verifies `[0, MAX_WAREHOUSE_STOCK]` and `[0, max]` bounds and safe fallbacks.
   - `sanitizeWarehouseOnHydrate`: verifies stock cleaning, dropping unknown keys, and 1:1 legacy `'meat'` → `lamb` migration (capped at `MAX_WAREHOUSE_STOCK`).
   - `cleanDayAndMonths`: verifies day/month cross-derivation, `MAX_PLAUSIBLE_DAY` / `MAX_PLAUSIBLE_TOTAL_MONTHS` ceilings, and invalid input defaults.
   - `sanitizePricesOnHydrate`: verifies level 2 band + `SCARCITY_CEILING_CAP` clamping and `BASE_BUY_PRICES` fallback on invalid entries.
3. **`tests/unit/silver.test.ts` (2 tests)** — `src/game/silver.ts`:
   - `dailyWageSilver`: verifies 30-day cumulative-floor payments sum **exactly** to `goldToSilver(monthlyWageGold)` across multiple wages (`0, 1, 10, 12, 17, 1000`) and clamp day indices `< 1` / `> 30`.
   - `splitSilver`, `purseValueSilver`, `purseAdd`, `pursePay`, `creditCitizenSilver`: verifies exact integer silver conservation, zero negative balances, and `100`-silver rollover into whole gold.
4. **`tests/unit/clockAndSpeed.test.ts` (2 tests)** — `src/game/clock.ts` & `src/game/timeSpeed.ts`:
   - `advanceClock`, `formatClock`, `isNightMinute`: verifies 24 game-sec/tick progression, `MAX_OFFLINE_REAL_SECONDS` clamping on extreme inputs, day wrapping, and `06:00`–`18:00` day/night boundaries.
   - `sanitizeTimeSpeed` & `planIntervalTicks`: verifies only declared `[0, 1, 2, 4]` speeds pass and invalid/tampered values default to `1`.

---

## 6. Exact Commands Executed

1. `npm test && npm run test:run && npm run test:unit`
2. `npm run lint` (`tsc --noEmit`)
3. `npm run build` (`vite build`)

---

## 7. Actual Test Results

- **`npm test`:** `4` test files passed, `11` tests passed, `0` failed (`586ms`).
- **`npm run test:run` (repeat run):** `4` test files passed, `11` tests passed, `0` failed (`332ms`).
- **`npm run test:unit`:** `4` test files passed, `11` tests passed, `0` failed (`395ms`).
- Repeated executions produced identical pass/fail outcomes with zero warnings.

---

## 8. TypeScript & Production Build Results

- **`npm run lint` (`tsc --noEmit`):** Passed with exit code `0` (checks both `src/` and `tests/`).
- **`npm run build` (`vite build`):** Succeeded with zero errors.

---

## 9. Unresolved Limitations

- No `.git` metadata exists in `/app/applet`, so GitHub commit/branch synchronization cannot be verified locally.
- The historical external `tests/` suites referenced in `AI-LOG/WORKBOARD.md` (51 suites) are not present in this workspace and remain outside Stage 1 scope.
- `tests/integration/` currently contains only `.gitkeep` (reserved for Stage 2+ integration tests).
- No DOM/browser/WebGL test environment (`jsdom` / Playwright) was added in Stage 1, as Stage 1 targets pure deterministic Node-compatible units.

---

## 10. Recommendations for Next Testing Stages

- **Stage 2 (Save & Simulation Integrity):** Add integration tests under `tests/integration/` covering `saveIntegrity.ts`, `goldenSave.ts`, `save.ts` (`hydrateGameState`, `simulateOfflineProgress`), and `rng.ts` offline replay determinism.
- **Stage 3 (Production Chains & Conservation):** Add integration suites covering `chains.ts`, `foodChannel.ts`, `toolService.ts`, and `goldLedger.ts` / `silver.ts` world-value conservation.
- **Stage 4–5 (Economy & Security):** Add Mizan/economy simulation checks and tamper/boundary exploit tests without altering Muse's `priors.ts` / `traceRecorder.ts` seams.
