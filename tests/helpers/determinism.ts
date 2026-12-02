/**
 * Collect `count` consecutive outputs from a deterministic PRNG function.
 */
export function sampleRngSequence(rng: () => number, count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    out.push(rng());
  }
  return out;
}
