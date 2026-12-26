import { expect } from 'vitest';
import { arr, bakeOf, obj, onHost, show, str, type Bake, type JsonObject, type JsonValue } from '../190/helpers.ts';
import { itemParams, offsets, series, type Assets, type Link } from '../1805/helpers.ts';
import { framesBytes, framesProgram, teamExports, teamWrites, type Frame } from './programs.ts';
import { rulesBytes, type Rules } from './rules.ts';

export const AC = {
  1: '#6007.1822e2d2', 2: '#6007.3f712e5f', 3: '#6007.6ddf1137', 4: '#6007.7de9150c', 5: '#6007.41399130', 6: '#6007.b2e13cb6', 7: '#6007.0bc3d681',
} as const;
export const PACK = 'team', INTERFACE = 'team.lib@1', REFERENCE = 'team.ref', STATE_LAYOUT = 'team.state@1';
export const PLANTS = {
  keepsAttackHomes: 'team_keeps_attack_homes', marksGreedy: 'team_marks_greedy', testsDistance: 'team_tests_distance',
  drawsByStep: 'team_draws_by_step', testsCentre: 'team_tests_centre', offsideAtReception: 'team_offside_at_reception',
} as const;
export type Use = 'reference' | keyof typeof PLANTS;
const moduleOf = (use: Use): string => (use === 'reference' ? `lib:${INTERFACE}` : `lib:${PLANTS[use]}`);

export interface Team { assets: Assets; link: (use: Use) => Link }
let party: Team | undefined;
export function team(): Team {
  if (party) return party;
  const [reply] = onHost([{ call: 'first_party' }]);
  expect(reply!['ok'], `first_party lists the build's first-party packs: ${show(reply)}`).toBe(true);
  const packs = arr(reply!['packs'], 'first_party.packs').map((p, i) => obj(p, `first_party.packs[${i}]`));
  const pack = packs.find((p) => p['name'] === PACK);
  expect(pack, `a first-party pack named ${PACK} (packs: ${packs.map((p) => String(p['name'])).join(', ')})`).toBeDefined();
  const lib = obj(obj(pack!['interfaces'], `${PACK}.interfaces`)[INTERFACE], `${PACK}.interfaces.${INTERFACE}`);
  const byName = (xs: JsonValue[]): JsonValue[] => [...xs].sort((a, b) => String((a as JsonObject)['name']).localeCompare(String((b as JsonObject)['name'])));
  expect(byName(arr(lib['exports'], `${INTERFACE}.exports`)), `${INTERFACE}'s exports are README: The exports'`).toEqual(byName(teamExports() as unknown as JsonValue[]));
  expect(lib['layout'], `${INTERFACE}'s layout`).toBe(STATE_LAYOUT);
  const libs = obj(pack!['libs'], `${PACK}.libs`);
  party = {
    assets: Object.fromEntries(Object.entries(obj(reply!['assets'], 'first_party.assets')).map(([k, v]) => [k, str(v, `first_party.assets.${k}`)])),
    link: (use) => {
      const name = use === 'reference' ? REFERENCE : PLANTS[use];
      const key = Object.keys(libs).find((k) => k.split('@')[0] === name);
      expect(key, `${PACK}.libs lists ${name}: ${Object.keys(libs).join(', ')}`).toBeDefined();
      return { name: key!, asset: str(obj(libs[key!], key!)['asset'], `${key}.asset`) };
    },
  };
  return party;
}

export const DRIVER = 'driver', RATE = 60;
export interface Script { rules: Rules; frames: Frame[]; use?: Use; seed?: number; checkpoint?: JsonObject }
export function scriptPiece(s: Script): JsonObject {
  const use = s.use ?? 'reference', writes = teamWrites(), rules = rulesBytes(s.rules), assets: Assets = { ...team().assets };
  const program = framesProgram(moduleOf(use), rules.length, s.frames.length, RATE, offsets(writes));
  const params = itemParams({ program, writes, links: [team().link(use)], assets: [rules, framesBytes(s.frames)], stepRate: RATE, extra: s.checkpoint ? { checkpoint: s.checkpoint } : {} }, assets);
  return { seed: s.seed ?? 6007, packs: [], items: { [DRIVER]: { kind: 'logic@1', params } }, assets };
}

export type Array6007 = 'targets' | 'total' | 'marks' | 'open' | 'head';
export function runScripts<T extends Array6007>(scripts: Script[], what: string, names: readonly T[]): Record<T, number[][]>[] {
  const arrays = [...names, 'ret'].map((n) => `${DRIVER}.${n}`);
  return onHost(scripts.map((s) => ({ call: 'bake', piece: scriptPiece(s), track: [], steps: s.frames.length, arrays }))).map((reply, i) => {
    const b: Bake = bakeOf(reply, `${what}, script ${i}`);
    expect(b.traps, `${what}, script ${i}: no trap`).toEqual([]);
    expect(series(b, `${DRIVER}.ret`)[0], 'team.init took the rules').toEqual([0]);
    return Object.fromEntries(names.map((n) => [n, series(b, `${DRIVER}.${n}`)])) as Record<T, number[][]>;
  });
}
export function runScript<T extends Array6007>(script: Script, what: string, names: readonly T[]): Record<T, number[][]> {
  return runScripts([script], what, names)[0]!;
}
