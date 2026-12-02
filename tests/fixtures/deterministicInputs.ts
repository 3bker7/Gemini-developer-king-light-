export const DETERMINISTIC_SEEDS = [0, 1, 42, 20261201, 0xffffffff] as const;

export const INVALID_NUMERIC_INPUTS: readonly unknown[] = [
  '5000',
  '0',
  '',
  NaN,
  Infinity,
  -Infinity,
  null,
  undefined,
  {},
  [],
  true,
];

export const SAMPLE_LEGACY_WAREHOUSE_RAW = {
  crops: 12.9,
  water: 8,
  fish: -15,
  wheat: '999',
  bread: Infinity,
  meat: 7,
  lamb: 3,
  unknownCheatGood: 99_999,
} as const;
