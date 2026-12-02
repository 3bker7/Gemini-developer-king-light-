# King of Light — Test Suite

Automated test suite for **King of Light (`نور الشعب`)**, running via **Vitest** in a deterministic Node environment.

## Directory Layout

- `tests/unit/` — Isolated unit tests for pure, deterministic game utilities (`rng.ts`, `cleanAmounts.ts`, `silver.ts`, `clock.ts`, `timeSpeed.ts`, etc.).
- `tests/integration/` — Reserved for Stage 2+ multi-module simulation, save/hydrate, and conservation integration suites.
- `tests/fixtures/` — Minimal, deterministic input fixtures shared across tests.
- `tests/helpers/` — Small shared test utilities (only when genuinely needed).

## Running Tests

```bash
# Run the complete test suite once (CI-style)
npm test
# or:
npm run test:run

# Run only unit tests
npm run test:unit

# Run in interactive watch mode during development
npm run test:watch
```

## Using Fixtures & Helpers

- Put small, deterministic inputs in `tests/fixtures/` and import them explicitly from test files.
- Keep fixtures free of network calls, `Date.now()`, and unseeded `Math.random()`.
- Do not copy large production trace corpora into `tests/fixtures/` unless a dedicated integration harness requires it.

## Adding New Tests

1. Create a `*.test.ts` file under `tests/unit/` (for pure single-module logic) or `tests/integration/` (for cross-module flows).
2. Import `{ describe, it, expect }` explicitly from `'vitest'` so tests remain compatible with `tsconfig.json`.
3. Import directly from `src/` using relative paths or the `@/` alias; keep all tests offline and deterministic (no live Firebase, Gemini, or browser globals unless an isolated DOM suite is explicitly introduced later).
4. Verify both `npm test` and `npm run lint` (`tsc --noEmit`) pass.
