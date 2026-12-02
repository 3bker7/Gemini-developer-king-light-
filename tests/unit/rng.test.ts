import { describe, expect, it } from 'vitest';
import { createSeededRng, hashSeedString } from '../../src/game/rng';
import { DETERMINISTIC_SEEDS } from '../fixtures/deterministicInputs';
import { sampleRngSequence } from '../helpers/determinism';

describe('rng', () => {
  it('createSeededRng produces repeatable sequences in [0, 1) per seed and diverges across distinct seeds', () => {
    const firstSequences = new Map<number, number[]>();

    for (const seed of DETERMINISTIC_SEEDS) {
      const seqA = sampleRngSequence(createSeededRng(seed), 16);
      const seqB = sampleRngSequence(createSeededRng(seed), 16);

      expect(seqA).toEqual(seqB);
      for (const value of seqA) {
        expect(Number.isFinite(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(1);
      }
      firstSequences.set(seed, seqA);
    }

    expect(firstSequences.get(0)).not.toEqual(firstSequences.get(1));
    expect(firstSequences.get(42)).not.toEqual(firstSequences.get(20261201));
  });

  it('hashSeedString returns a stable unsigned 32-bit FNV-1a integer', () => {
    expect(hashSeedString('')).toBe(0x811c9dc5);

    const a1 = hashSeedString('kingdom-save-1|month=12');
    const a2 = hashSeedString('kingdom-save-1|month=12');
    const b = hashSeedString('kingdom-save-1|month=13');

    expect(a1).toBe(a2);
    expect(a1).not.toBe(b);
    expect(Number.isInteger(a1)).toBe(true);
    expect(a1).toBeGreaterThanOrEqual(0);
    expect(a1).toBeLessThanOrEqual(0xffffffff);
  });
});
