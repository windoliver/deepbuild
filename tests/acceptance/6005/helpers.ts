import { expect } from 'vitest';
import { arr, bakeOf, int, obj, onHost, show, str, type Bake, type JsonObject, type JsonValue } from '../190/helpers.ts';
import { offsets, piece, type Item } from '../1805/helpers.ts';
import { levelAssets, type Level } from './levels.ts';
import { LIFE_EXPORTS, STATE_AT, driveWrites, exportsOf, lifeProgram, type Drive } from './programs.ts';

export const PACK = 'life';
export const IFACE = 'life.lib@1';
export const STATE_LAYOUT = 'life.state@1';
export const TABLE_LAYOUT = 'life.table@1';
export const REF = 'life.ref';
export const CLAIM = 'behave.claim';
export const CHECKS = { reach: 'life.reach', bound: 'life.bound', apart: 'life.apart' } as const;
export const PLANTS = { steps: 'life_drifts_by_steps', weights: 'life_drops_weights', clamp: 'life_no_clamp', order: 'life_hash_order' } as const;
export type Plant = keyof typeof PLANTS;
export type Use = 'ref' | Plant;
export const ITEM = 'residents';

export interface Link { name: string; asset: string }
export interface Life { assets: Record<string, string>; pack: JsonObject; links: Record<Use, Link> }

const bare = (name: string): string => name.split('@')[0]!;
const byName = (xs: JsonValue[]): JsonValue[] => [...xs].sort((a, b) => String((a as JsonObject)['name']).localeCompare(String((b as JsonObject)['name'])));
let party: Life | undefined;
export function life(): Life {
  if (party) return party;
  const [reply] = onHost([{ call: 'first_party' }]);
  expect(reply!['ok'], `first_party lists the build's first-party packs: ${show(reply)}`).toBe(true);
  const packs = arr(reply!['packs'], 'first_party.packs').map((p, i) => obj(p, `first_party.packs[${i}]`));
  const assets = Object.fromEntries(Object.entries(obj(reply!['assets'], 'first_party.assets')).map(([k, v]) => [k, str(v, `first_party.assets.${k}`)]));
  const pack = packs.find((p) => p['name'] === PACK);
  expect(pack, `a first-party pack named ${PACK} (packs: ${packs.map((p) => `${String(p['name'])}@${String(p['version'])}`).join(', ')})`).toBeDefined();
  expect([pack!['version'], pack!['origin']], `${PACK} is 1.0.0, first-party`).toEqual(['1.0.0', 'first_party']);
  const interfaces = obj(pack!['interfaces'], `${PACK}.interfaces`);
  expect(Object.keys(interfaces), `${PACK} declares exactly ${IFACE}`).toEqual([IFACE]);
  const entry = obj(interfaces[IFACE], IFACE);
  expect(byName(arr(entry['exports'], `${IFACE}.exports`)), `${IFACE}'s exports are README: The surface's`).toEqual(byName(exportsOf(LIFE_EXPORTS) as unknown as JsonValue[]));
  expect(entry['layout'], `${IFACE}'s layout is ${STATE_LAYOUT}`).toBe(STATE_LAYOUT);
  const plants = obj(entry['plants'], `${IFACE}.plants`);
  expect(Object.keys(plants).sort(), `${IFACE} names its planted libraries`).toEqual(Object.values(PLANTS).sort());
  expect(Object.values(plants).map(String).sort(), `${IFACE}.planted holds exactly the libraries plants names`).toEqual(arr(entry['planted'], `${IFACE}.planted`).map(String).sort());
  expect(Object.keys(obj(pack!['layouts'], `${PACK}.layouts`)), `${PACK} declares the layout ${TABLE_LAYOUT}`).toContain(TABLE_LAYOUT);
  const libs = obj(pack!['libs'], `${PACK}.libs`);
  const find = (name: string): Link => {
    const key = Object.keys(libs).find((k) => bare(k) === name);
    expect(key, `${PACK}.libs lists ${name}: ${Object.keys(libs).join(', ')}`).toBeDefined();
    return { name: key!, asset: str(obj(libs[key!], key!)['asset'], `${key}.asset`) };
  };
  const ref = obj(libs[find(REF).name], REF);
  expect(ref['implements'], `${REF} implements ${IFACE}`).toEqual([IFACE]);
  expect(arr(ref['needs'] ?? [], `${REF}.needs`).map((n) => bare(String(obj(n, 'a need')['name']))), `${REF} needs ${CLAIM}`).toContain(CLAIM);
  const links = { ref: find(REF), ...Object.fromEntries(Object.entries(PLANTS).map(([k, n]) => [k, find(n)])) } as Life['links'];
  party = { assets, pack: pack!, links };
  return party;
}
export const moduleOf = (u: Use): string => (u === 'ref' ? `lib:${IFACE}` : `lib:${PLANTS[u]}`);

export interface LifeDecl { table: number; graph: number; units: number; state?: number }
export const DECL: LifeDecl = { table: 0, graph: 1, units: 2, state: STATE_AT };
export interface Scene { level: Level; rate: number; use: Use; drive?: Omit<Drive, 'units' | 'rate' | 'lengths'>; seed?: number; extra?: JsonObject }

export function lifeItem(s: Scene): Item {
  const assets = levelAssets(s.level);
  const d: Drive = { ...(s.drive ?? {}), units: s.level.units.length, rate: s.rate, lengths: [assets[0].length, assets[1].length, assets[2].length] };
  const writes = driveWrites(d);
  return { program: lifeProgram(d, moduleOf(s.use), offsets(writes)), writes, links: [life().links[s.use]], assets, stepRate: s.rate, extra: { life: DECL as unknown as JsonObject, ...(s.extra ?? {}) } };
}
export const lifePiece = (s: Scene): JsonObject => piece({ [ITEM]: lifeItem(s) }, life().assets, s.seed ?? 6005);

export const bakeLife = (p: JsonObject, steps: number, arrays: string[]): JsonObject => ({ call: 'bake', piece: p, track: [], steps, arrays: arrays.map((a) => `${ITEM}.${a}`) });
export function baked(reply: JsonObject | undefined, steps: number, what: string, web = false): Bake {
  const b = bakeOf(reply!, what, web);
  expect(b.traps, `${what}: no trap: ${show(b.traps as unknown as JsonValue)}`).toEqual([]);
  expect(b.steps.length, `${what}: ran ${steps} steps`).toBe(steps);
  const ret = b.steps[0]!.arrays[`${ITEM}.ret`];
  if (ret) expect(ret.map(Number), `${what}: life_init accepts the level`).toEqual([0]);
  return b;
}
export function bakeScene(s: Scene, steps: number, arrays: string[], what: string): Bake {
  const [reply] = onHost([bakeLife(lifePiece(s), steps, ['ret', ...arrays])]);
  return baked(reply, steps, what);
}
export function column(b: Bake, name: string): number[][] {
  return b.steps.map((s) => {
    const v = s.arrays[`${ITEM}.${name}`];
    expect(v, `step ${s.step} holds ${ITEM}.${name}`).toBeDefined();
    return v!.flat(3).map(Number);
  });
}

export interface Rule { verdict: string; fails: JsonObject[]; raw: JsonObject }
export function judge(p: JsonObject, steps: number, rules: Record<string, JsonObject>, item = ITEM): Record<string, Rule> {
  const [reply] = onHost([{ call: 'judge', piece: p, track: [], steps, rules }]);
  expect(reply!['ok'], `judge answers ${Object.keys(rules).join(', ')}: ${show(reply)}`).toBe(true);
  const got = obj(obj(obj(reply!['items'], 'judge.items')[item], `judge.items.${item}`)['rules'], `judge.items.${item}.rules`);
  return Object.fromEntries(Object.keys(rules).map((name) => {
    const r = obj(got[name], `judge.items.${item}.rules.${name}`);
    return [name, { verdict: str(r['verdict'], `${name}.verdict`), fails: arr(r['fails'], `${name}.fails`).map((f, i) => obj(f, `${name}.fails[${i}]`)), raw: r }];
  }));
}
export const fieldOf = (f: JsonObject, k: string): number => int(f[k], k);

export function firstStepThatDiffers(a: readonly string[], b: readonly string[]): number | null {
  const stepOf = (l: string | undefined): number => Number((l ?? '').split(' ')[0]);
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return Math.min(stepOf(a[i] ?? b[i]), stepOf(b[i] ?? a[i]));
  return null;
}
export const stepLines = (b: Bake): string[] => b.steps.map((s) => `${s.step} ${String(s.items[ITEM]?.hash)}`);
