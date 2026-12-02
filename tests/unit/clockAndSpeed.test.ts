import { describe, expect, it } from 'vitest';
import {
  advanceClock,
  CLOCK_CONSTANTS,
  createInitialClock,
  formatClock,
  isNightMinute,
} from '../../src/game/clock';
import {
  DEFAULT_TIME_SPEED,
  planIntervalTicks,
  sanitizeTimeSpeed,
  TIME_SPEED_OPTIONS,
} from '../../src/game/timeSpeed';

describe('clock and timeSpeed', () => {
  it('advanceClock wraps days accurately, caps elapsed seconds at MAX_OFFLINE_REAL_SECONDS, and formats wrapped minutes', () => {
    const start = createInitialClock();
    const oneSec = advanceClock(start, 1);
    expect(oneSec.daysWrapped).toBe(0);
    expect(oneSec.clock.secondsOfDay).toBe(
      CLOCK_CONSTANTS.DEFAULT_START_SECONDS_OF_DAY + CLOCK_CONSTANTS.GAME_SECONDS_PER_TICK
    );
    expect(oneSec.clock.totalGameSeconds).toBe(CLOCK_CONSTANTS.GAME_SECONDS_PER_TICK);

    const capped = advanceClock(start, 1e12);
    const maxDelta =
      CLOCK_CONSTANTS.MAX_OFFLINE_REAL_SECONDS * CLOCK_CONSTANTS.GAME_SECONDS_PER_TICK;
    expect(capped.clock.totalGameSeconds).toBe(maxDelta);
    expect(capped.daysWrapped).toBe(
      Math.floor(
        (CLOCK_CONSTANTS.DEFAULT_START_SECONDS_OF_DAY + maxDelta) /
          CLOCK_CONSTANTS.GAME_SECONDS_PER_DAY
      )
    );

    expect(formatClock(8 * 60)).toBe('08:00');
    expect(formatClock(-1)).toBe('23:59');
    expect(isNightMinute(5 * 60 + 59)).toBe(true);
    expect(isNightMinute(6 * 60)).toBe(false);
    expect(isNightMinute(18 * 60)).toBe(true);
  });

  it('sanitizeTimeSpeed and planIntervalTicks allow only declared speeds and fall back to 1x', () => {
    for (const speed of TIME_SPEED_OPTIONS) {
      expect(sanitizeTimeSpeed(speed)).toBe(speed);
      expect(planIntervalTicks(speed)).toBe(speed);
    }

    for (const invalid of [3, 8, -1, 100, '4', NaN, Infinity, null, undefined]) {
      expect(sanitizeTimeSpeed(invalid)).toBe(DEFAULT_TIME_SPEED);
      expect(planIntervalTicks(invalid)).toBe(DEFAULT_TIME_SPEED);
    }
  });
});
