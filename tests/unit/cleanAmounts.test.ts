import { describe, expect, it } from 'vitest';
import {
  cleanAmount,
  cleanCounter,
  cleanDayAndMonths,
  cleanSignedAmount,
  cleanStock,
  MAX_PLAUSIBLE_DAY,
  sanitizePricesOnHydrate,
  sanitizeWarehouseOnHydrate,
} from '../../src/game/cleanAmounts';
import {
  BASE_BUY_PRICES,
  MAX_GOLD,
  MAX_PLAUSIBLE_TOTAL_MONTHS,
  MAX_WAREHOUSE_STOCK,
  MONTH_DAYS,
  PRICE_BANDS,
  SCARCITY_CEILING_CAP,
} from '../../src/game/constants';
import {
  INVALID_NUMERIC_INPUTS,
  SAMPLE_LEGACY_WAREHOUSE_RAW,
} from '../fixtures/deterministicInputs';

describe('cleanAmounts', () => {
  it('cleanAmount and cleanSignedAmount floor/truncate finite values, clamp to MAX_GOLD, and reject non-numbers', () => {
    expect(cleanAmount(150.95)).toBe(150);
    expect(cleanAmount(-40)).toBe(0);
    expect(cleanAmount(MAX_GOLD + 5000)).toBe(MAX_GOLD);

    expect(cleanSignedAmount(-42.9)).toBe(-42);
    expect(cleanSignedAmount(42.9)).toBe(42);
    expect(cleanSignedAmount(-MAX_GOLD - 999)).toBe(-MAX_GOLD);
    expect(cleanSignedAmount(MAX_GOLD + 999)).toBe(MAX_GOLD);

    for (const invalid of INVALID_NUMERIC_INPUTS) {
      expect(cleanAmount(invalid, 77)).toBe(77);
      expect(cleanSignedAmount(invalid, -12)).toBe(-12);
    }
  });

  it('cleanStock and cleanCounter enforce integer bounds and safe fallbacks', () => {
    expect(cleanStock(19.99)).toBe(19);
    expect(cleanStock(-5)).toBe(0);
    expect(cleanStock(MAX_WAREHOUSE_STOCK + 500)).toBe(MAX_WAREHOUSE_STOCK);

    expect(cleanCounter(7.8, 10)).toBe(7);
    expect(cleanCounter(-3, 10)).toBe(0);
    expect(cleanCounter(99, 10)).toBe(10);

    for (const invalid of INVALID_NUMERIC_INPUTS) {
      expect(cleanStock(invalid)).toBe(0);
      expect(cleanCounter(invalid, 10, 3)).toBe(3);
    }
  });

  it('sanitizeWarehouseOnHydrate cleans known stocks, drops unknown keys, and migrates legacy meat into lamb', () => {
    const sanitized = sanitizeWarehouseOnHydrate(SAMPLE_LEGACY_WAREHOUSE_RAW);

    expect(sanitized.crops).toBe(12);
    expect(sanitized.water).toBe(8);
    expect(sanitized.fish).toBe(0);
    expect(sanitized.wheat).toBe(0);
    expect(sanitized.bread).toBe(0);
    expect(sanitized.lamb).toBe(10); // existing lamb (3) + legacy meat (7)
    expect('meat' in sanitized).toBe(false);
    expect('unknownCheatGood' in sanitized).toBe(false);

    const overflow = sanitizeWarehouseOnHydrate({
      lamb: MAX_WAREHOUSE_STOCK - 2,
      meat: 10,
    });
    expect(overflow.lamb).toBe(MAX_WAREHOUSE_STOCK);
  });

  it('cleanDayAndMonths derives consistent months, enforces plausibility ceilings, and handles invalid inputs', () => {
    expect(cleanDayAndMonths(undefined, undefined)).toEqual({
      day: 1,
      totalMonths: 0,
    });

    expect(cleanDayAndMonths(65, 0)).toEqual({
      day: 65,
      totalMonths: 2,
    });

    expect(cleanDayAndMonths(999_999_999, 999_999_999)).toEqual({
      day: MAX_PLAUSIBLE_DAY,
      totalMonths: MAX_PLAUSIBLE_TOTAL_MONTHS,
    });

    expect(cleanDayAndMonths(10, 5)).toEqual({
      day: 10,
      totalMonths: 5,
    });
    expect(MAX_PLAUSIBLE_DAY).toBe((MAX_PLAUSIBLE_TOTAL_MONTHS + 1) * MONTH_DAYS);
  });

  it('sanitizePricesOnHydrate clamps out-of-band prices and falls back to base prices for invalid entries', () => {
    const raw = {
      bread: 1, // below floor
      fish: 9999, // above ceiling
      crops: '50', // invalid string -> fallback to base
      wheat: NaN, // invalid -> fallback to base
      water: 3, // inside level 2 band + scarcity cap
    };

    const cleaned = sanitizePricesOnHydrate(raw, 2);
    const breadMin = Math.max(1, Math.floor(BASE_BUY_PRICES.bread * PRICE_BANDS.level2.lo));
    const fishMax = Math.ceil(
      BASE_BUY_PRICES.fish * Math.max(PRICE_BANDS.level2.hi, SCARCITY_CEILING_CAP)
    );

    expect(cleaned.bread).toBe(breadMin);
    expect(cleaned.fish).toBe(fishMax);
    expect(cleaned.crops).toBe(BASE_BUY_PRICES.crops);
    expect(cleaned.wheat).toBe(BASE_BUY_PRICES.wheat);
    expect(cleaned.water).toBe(3);
  });
});
