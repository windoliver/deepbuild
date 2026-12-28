import { expect } from 'vitest';
import {
  arr, bakeCall, bakeOf, checkCall, isObject, obj, onHost, sha256, show, str, type Bake, type JsonObject, type JsonValue, type Program,
} from '../190/helpers.ts';
import { bytesOf } from '../416/interfaces/helpers.ts';
import { BT_EXPORTS, MEMORY_MIB, SENSE_EXPORTS, exportsOf, layoutProbe, type Offsets, type Writes } from './programs.ts';

export const AC = {
  1: '#1805.c92bd1cc', 2: '#1805.8826a87e', 3: '#1805.c3073d8d', 4: '#1805.cae3f00b',
  5: '#1805.d5ddaf12', 6: '#1805.85d065f1', 7: '#1805.37fc5268', 8: '#1805.2d06bcd5',
} as const;

export const PACK = 'behave';
export const BT = 'bt@1';
export const PERCEIVE = 'perceive.lib@1';
export const TREE_LAYOUT = 'bt.tree@1';
export const CHECKS = { reach: 'behave.reach', agree: 'sense.agree' } as const;
export const LIBS = { tree: 'behave.tree', sense: 'behave.sense', pick: 'behave.pick', claim: 'behave.claim' } as const;
export const MODULE = { tree: `lib:${BT}`, sense: `lib:${PERCEIVE}`, pick: `lib:${LIBS.pick}`, claim: `lib:${LIBS.claim}` } as const;
export const PLANTS = {
  guard: 'bt_guards_on_leaf_end', frames: 'bt_counts_frames', order: 'bt_hash_order',
  lose: 'sense_lose_is_radius', all: 'sense_asks_all', unseen: 'pick_skips_unseen', read: 'claim_read_order',
} as const;
export type Plant = keyof typeof PLANTS;
export const INTERFACE_PLANTS: Record<string, Plant[]> = { [BT]: ['guard', 'frames', 'order'], [PERCEIVE]: ['lose', 'all'] };
export const FUEL = 10_000_000;

export type Assets = Record<string, string>;
export interface Link { name: string; asset: string }
export interface Behave { assets: Assets; pack: JsonObject; links: Record<keyof typeof LIBS | Plant, Link> }

const bare = (name: string): string => name.split('@')[0]!;
let party: Behave | undefined;
export function behave(): Behave {
  if (party) return party;
  const [reply] = onHost([{ call: 'first_party' }]);
  expect(reply!['ok'], `first_party lists the build's first-party packs: ${show(reply)}`).toBe(true);
  const packs = arr(reply!['packs'], 'first_party.packs').map((p, i) => obj(p, `first_party.packs[${i}]`));
  const assets = Object.fromEntries(Object.entries(obj(reply!['assets'], 'first_party.assets')).map(([k, v]) => [k, str(v, `first_party.assets.${k}`)]));
  const pack = packs.find((p) => p['name'] === PACK);
  expect(pack, `a first-party pack named ${PACK} (packs: ${packs.map((p) => `${String(p['name'])}@${String(p['version'])}`).join(', ')})`).toBeDefined();
  expect([pack!['version'], pack!['origin']], `${PACK} is 1.0.0, first-party`).toEqual(['1.0.0', 'first_party']);
  const interfaces = obj(pack!['interfaces'], `${PACK}.interfaces`);
  expect(Object.keys(interfaces).sort(), `${PACK} declares exactly ${BT} and ${PERCEIVE}`).toEqual([BT, PERCEIVE].sort());
  const byName = (xs: JsonValue[]): JsonValue[] => [...xs].sort((a, b) => String((a as JsonObject)['name']).localeCompare(String((b as JsonObject)['name'])));
  expect(byName(arr(obj(interfaces[BT], BT)['exports'], `${BT}.exports`)), `${BT}'s exports are README: The surface's`).toEqual(byName(exportsOf(BT_EXPORTS) as unknown as JsonValue[]));
  expect(obj(interfaces[BT], BT)['layout'], `${BT}'s layout is ${TREE_LAYOUT}`).toBe(TREE_LAYOUT);
  expect(byName(arr(obj(interfaces[PERCEIVE], PERCEIVE)['exports'], `${PERCEIVE}.exports`)), `${PERCEIVE}'s exports are README: The surface's`).toEqual(byName(exportsOf(SENSE_EXPORTS) as unknown as JsonValue[]));
  for (const [iface, plants] of Object.entries(INTERFACE_PLANTS)) {
    const entry = obj(interfaces[iface], iface);
    const named = obj(entry['plants'], `${iface}.plants`);
    expect(Object.keys(named).sort(), `${iface} names its planted libraries`).toEqual(plants.map((p) => PLANTS[p]).sort());
    expect(Object.values(named).map(String).sort(), `${iface}.planted holds exactly the libraries plants names`).toEqual(arr(entry['planted'], `${iface}.planted`).map(String).sort());
  }
  const libs = obj(pack!['libs'], `${PACK}.libs`);
  const find = (name: string): Link => {
    const key = Object.keys(libs).find((k) => bare(k) === name);
    expect(key, `${PACK}.libs lists ${name}: ${Object.keys(libs).join(', ')}`).toBeDefined();
    return { name: key!, asset: str(obj(libs[key!], key!)['asset'], `${key}.asset`) };
  };
  const implementsOf = (name: string): JsonValue => obj(libs[find(name).name], name)['implements'] ?? [];
  expect(implementsOf(LIBS.tree), `${LIBS.tree} implements ${BT}`).toEqual([BT]);
  expect(implementsOf(LIBS.sense), `${LIBS.sense} implements ${PERCEIVE}`).toEqual([PERCEIVE]);
  const links = Object.fromEntries([
    ...Object.entries(LIBS).map(([k, n]) => [k, find(n)]),
    ...Object.entries(PLANTS).map(([k, n]) => [k, find(n)]),
  ]) as Behave['links'];
  party = { assets, pack: pack!, links };
  return party;
}
export const plantedModule = (p: Plant): string => `lib:${PLANTS[p]}`;
export type Use = keyof typeof LIBS | Plant;
export const moduleOf = (u: Use): string => (u in LIBS ? MODULE[u as keyof typeof LIBS] : plantedModule(u as Plant));
export const linkOf = (u: Use): Link => behave().links[u];
export const programOf = (b: Behave, id: string): Program => {
  const bytes = bytesOf(b.assets, id);
  return { name: id.slice(0, 12), bytes, b64: bytes.toString('base64'), sha: id };
};

export interface Item { program: Program; writes: Writes; links: Link[]; assets?: Buffer[]; stepRate?: number; extra?: JsonObject }
const put = (assets: Assets, bytes: Buffer): string => { const s = sha256(bytes); assets[s] = bytes.toString('base64'); return s; };
export function itemParams(i: Item, assets: Assets): JsonObject {
  put(assets, i.program.bytes);
  return {
    program: i.program.sha, writes: i.writes as unknown as JsonObject, links: i.links as unknown as JsonValue,
    ...(i.assets ? { assets: i.assets.map((b) => put(assets, b)) } : {}),
    step_rate: i.stepRate ?? 60, budget: { fuel: FUEL, memory: MEMORY_MIB }, ...(i.extra ?? {}),
  };
}
export function piece(items: Record<string, Item>, carried: Assets = {}, seed = 1805): JsonObject {
  const assets: Assets = { ...carried };
  const its: JsonObject = {};
  for (const [id, i] of Object.entries(items)) its[id] = { kind: 'logic@1', params: itemParams(i, assets) };
  return { seed, packs: [], items: its, assets };
}

const layouts = new Map<string, Offsets>();
export function offsets(writes: Writes): Offsets {
  const key = JSON.stringify(writes);
  const known = layouts.get(key);
  if (known) return known;
  const [reply] = onHost([checkCall(piece({ probe: { program: layoutProbe(), writes, links: [] } }))]);
  expect(reply!['ok'], `check gives the probe of these arrays a layout: ${show(reply)}`).toBe(true);
  const entries = arr(obj(obj(obj(reply!['items'], 'items')['probe'], 'items.probe')['layout'], 'layout')['entries'], 'layout.entries').map((e) => obj(e, 'an entry'));
  const at = Object.fromEntries(entries.filter((e) => e['region'] === 'writes').map((e) => [str(e['name'], 'name'), Number(e['offset'])]));
  layouts.set(key, at);
  return at;
}

export function bakeOne(p: JsonObject, steps: number, what: string): Bake {
  const [reply] = onHost([bakeCall(p, steps)]);
  const b = bakeOf(reply!, what);
  expect(b.traps, `${what}: no trap`).toEqual([]);
  return b;
}
export function series(b: Bake, path: string): number[][] {
  return b.steps.map((s) => {
    const v = s.arrays[path];
    expect(v, `step ${s.step} holds ${path}`).toBeDefined();
    return v!.flat(3).map(Number);
  });
}

export interface Rule { verdict: string; fails: JsonObject[]; raw: JsonObject }
export function judgeRule(p: JsonObject, steps: number, rule: string, params: JsonObject, item: string): Rule {
  const [reply] = onHost([{ call: 'judge', piece: p, track: [], steps, rules: { [rule]: params } }]);
  expect(reply!['ok'], `judge answers ${rule} for the piece: ${show(reply)}`).toBe(true);
  const rules = obj(obj(obj(reply!['items'], 'judge.items')[item], `judge.items.${item}`)['rules'], `judge.items.${item}.rules`);
  const r = obj(rules[rule], `judge.items.${item}.rules.${rule}`);
  return { verdict: str(r['verdict'], `${rule}.verdict`), fails: arr(r['fails'], `${rule}.fails`).map((f, i) => obj(f, `${rule}.fails[${i}]`)), raw: r };
}

export const firstDifference = (a: readonly string[], b: readonly string[]): number => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return i;
  return -1;
};
export const names = (fails: JsonObject[], field: string): JsonValue[] => fails.map((f) => f[field] ?? null);
export { isObject };
