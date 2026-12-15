/**
 * SAC ski-touring scale, easiest first. Swisstopo localizes it: German letters in
 * `_de`, the French (alpine) letters in `_en`/`_fr`/`_it`. The two sets don't
 * collide, so both resolve to the same step.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- kata: the scale to grade by; drop this line once solved
const SKI_SCALE = [
  ['L', 'F'],
  ['WS', 'PD'],
  ['ZS', 'AD'],
  ['S', 'D'],
  ['SS', 'TD'],
  ['AS', 'ED'],
  ['EX', 'EX'],
] as const;

/**
 * SAC difficulty ("ZS+", "S-", "PD") as one ordinal, modifiers included:
 * L- = 0, L = 1, L+ = 2, WS- = 3 … EX+ = 20. null for missing or unknown values.
 */
export function skiDifficultyGrade(difficulty: string | null): number | null {
  // TODO(me): kata: grade a SAC difficulty label on the 0–20 scale. See the PR description.
  throw new Error('TODO(me): kata');
}
