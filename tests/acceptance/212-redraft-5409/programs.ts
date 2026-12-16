import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BURNS, FUEL, burnWat, sha256, type Burn, type Program } from '../212/programs.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

export const ADR_0096_UNITS = { integerMultiply: 2 } as const;
const INTEGER_MULTIPLIES_IN = { aTurn: 1, stepOrJoinApart: 0, blockApart: 1 } as const;
const atAdr0096 = (oneUnitEach: number, multiplies: number): number => oneUnitEach + multiplies * (ADR_0096_UNITS.integerMultiply - 1);
export const FUEL_AT_ADR_0096 = {
  aTurn: atAdr0096(FUEL.aTurn, INTEGER_MULTIPLIES_IN.aTurn),
  stepOrJoinApart: atAdr0096(FUEL.stepOrJoinApart, INTEGER_MULTIPLIES_IN.stepOrJoinApart),
  blockApart: atAdr0096(FUEL.blockApart, INTEGER_MULTIPLIES_IN.blockApart),
} as const;
export const stepOrJoinFuelAtAdr0096 = (turns: number): number => FUEL_AT_ADR_0096.stepOrJoinApart + FUEL_AT_ADR_0096.aTurn * turns;
export const blockFuelAtAdr0096 = (burn: Burn): number => FUEL_AT_ADR_0096.blockApart + FUEL_AT_ADR_0096.aTurn * burn.blockTurns;

const turnsFor = (fuel: number, apart: number): number => Math.round((fuel - apart) / FUEL_AT_ADR_0096.aTurn);
export const BURNS_AT_ADR_0096 = {
  fourHundred: { ...BURNS.fourHundred, blockTurns: turnsFor(400_000, FUEL_AT_ADR_0096.blockApart) },
  heavy: {
    ...BURNS.heavy,
    stepTurns: turnsFor(800_000, FUEL_AT_ADR_0096.stepOrJoinApart),
    joinTurns: turnsFor(100_000, FUEL_AT_ADR_0096.stepOrJoinApart),
    blockTurns: turnsFor(800_000, FUEL_AT_ADR_0096.blockApart),
  },
} as const satisfies Record<string, Burn>;

export const SOURCES = {
  burn_400_at_adr_0096: (): string => burnWat(BURNS_AT_ADR_0096.fourHundred),
  burn_heavy_at_adr_0096: (): string => burnWat(BURNS_AT_ADR_0096.heavy),
} as const;
export type ProgramName = keyof typeof SOURCES;

interface Assembled { wat_sha256: string; wasm_base64: string }
let assembled: Record<string, Assembled> | undefined;
export function programOf(name: ProgramName): Program {
  assembled ??= JSON.parse(readFileSync(join(HERE, 'programs.json'), 'utf8')) as Record<string, Assembled>;
  const wat = SOURCES[name]();
  const held = assembled[name];
  if (!held || held.wat_sha256 !== sha256(wat)) throw Error(`INVALID: programs.json holds no bytes assembled from ${name}'s text as it stands; run node tests/acceptance/212-redraft-5409/assemble.mjs; this is not a pass`);
  const bytes = Buffer.from(held.wasm_base64, 'base64');
  return { name, wat, bytes, b64: held.wasm_base64, sha: sha256(bytes) };
}
