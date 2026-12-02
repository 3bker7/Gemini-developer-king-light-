import { describe, expect, it } from 'vitest';
import {
  creditCitizenSilver,
  dailyWageSilver,
  goldToSilver,
  purseAdd,
  pursePay,
  purseValueSilver,
  splitSilver,
  WAGE_MONTH_DAYS,
} from '../../src/game/silver';

describe('silver', () => {
  it('dailyWageSilver distributes monthly wages across 30 days with exact cumulative-floor conservation', () => {
    for (const monthlyWageGold of [0, 1, 10, 12, 17, 1000]) {
      let sum = 0;
      for (let d = 1; d <= WAGE_MONTH_DAYS; d++) {
        const pay = dailyWageSilver(monthlyWageGold, d);
        expect(Number.isInteger(pay)).toBe(true);
        expect(pay).toBeGreaterThanOrEqual(0);
        sum += pay;
      }
      expect(sum).toBe(goldToSilver(monthlyWageGold));
    }

    expect(dailyWageSilver(1000, 1)).toBe(3333);
    expect(dailyWageSilver(1000, 0)).toBe(dailyWageSilver(1000, 1));
    expect(dailyWageSilver(1000, 99)).toBe(dailyWageSilver(1000, 30));
  });

  it('purse arithmetic and citizen silver credits conserve integer silver values without negative balances', () => {
    expect(splitSilver(3333)).toEqual({ gold: 33, silver: 33 });

    const start = { gold: 10, silver: 25 };
    expect(purseValueSilver(start)).toBe(1025);

    const added = purseAdd(start, 190);
    expect(added).toEqual({ gold: 12, silver: 15 });

    const partial = pursePay(added, 5000);
    expect(partial.paidSilver).toBe(1215);
    expect(partial.purse).toEqual({ gold: 0, silver: 0 });

    const credit = creditCitizenSilver(75, 260);
    expect(credit).toEqual({ gold: 3, fraction: 35 });
  });
});
