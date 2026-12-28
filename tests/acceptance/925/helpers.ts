import { expect } from 'vitest';
import {
  arr, bakeCall, bakeOf, checkCall, isObject, obj, onHost, refusedOf, sha256, show, str, type Bake, type JsonObject, type JsonValue, type Program,
} from '../190/helpers.ts';
import { bytesOf } from '../416/interfaces/helpers.ts';
import { strip, type Graph, type V3 } from './graphs.ts';
import { EXPORTS, MEMORY_MIB, clampProgram, clampWrites, layoutProbe, type Offsets, type Writes } from './programs.ts';

export const AC = {
  1: '#925.a35997bb', 2: '#925.ff141af3', 3: '#925.14f6d35c', 4: '#925.fa52b980', 5: '#925.e5a9d2ee',
  6: '#925.f59bc9ff', 7: '#925.6dd9b75f', 8: '#925.cd7ef161', 9: '#925.ff577eb1',
} as const;

export const NAV = 'nav.lib@1';
export const INTERFACE = `lib:${NAV}`;
export const FUEL = 10_000_000;
export const PLANTS = {
  heuristic: 'nav_heuristic_1_5',
  corner: 'nav_funnel_skips_corner',
  slow: 'nav_follow_never_slows',
  budget: 'nav_ignores_budget',
  report: 'nav_follow_never_reports',
  stray: 'nav_follow_to_next_waypoint',
  passed: 'nav_follow_waits_for_arrival',
  clamp: 'nav_clamp_end_only',
} as const;
export type Plant = keyof typeof PLANTS;

export type Assets = Record<string, string>;
export interface Link { name: string; asset: string }
export interface NavLib {
  assets: Assets; pack: JsonObject; entry: JsonObject; fixtures: string[]; planted: string[];
  plants: Record<string, string>; ref: Link; program(id: string): Program;
}

const byName = <T extends { name: string }>(xs: T[]): T[] => [...xs].sort((a, b) => a.name.localeCompare(b.name));
let party: NavLib | undefined;
export function navlib(): NavLib {
  if (party) return party;
  const [reply] = onHost([{ call: 'first_party' }]);
  expect(reply!['ok'], `first_party lists the build's first-party packs: ${show(reply)}`).toBe(true);
  const packs = arr(reply!['packs'], 'first_party.packs').map((p, i) => obj(p, `first_party.packs[${i}]`));
  const assets = Object.fromEntries(Object.entries(obj(reply!['assets'], 'first_party.assets')).map(([k, v]) => [k, str(v, `first_party.assets.${k}`)]));
  const pack = packs.find((p) => isObject(p['interfaces']) && isObject((p['interfaces'] as JsonObject)[NAV]));
  expect(pack, `a first-party pack declares ${NAV} (packs: ${packs.map((p) => `${p['name']}@${p['version']}`).join(', ')})`).toBeDefined();
  expect([pack!['name'], pack!['origin']], `the pack declaring ${NAV} is navlib, first-party`).toEqual(['navlib', 'first_party']);
  const entry = obj((pack!['interfaces'] as JsonObject)[NAV], NAV);
  const ids = (k: string): string[] => arr(entry[k], `${NAV}.${k}`).map((x, j) => str(x, `${NAV}.${k}[${j}]`));
  const exports = arr(entry['exports'], `${NAV}.exports`).map((e) => obj(e, 'an export')) as unknown as typeof EXPORTS;
  expect(byName(exports), `${NAV} declares exactly path, funnel, follow and clamp with README: Exports' signatures`).toEqual(byName(EXPORTS));
  const plants = Object.fromEntries(Object.entries(obj(entry['plants'], `${NAV}.plants`)).map(([k, v]) => [k, str(v, `${NAV}.plants.${k}`)]));
  expect(Object.keys(plants).sort(), `${NAV} names its planted libraries README: Planted libraries' eight names`).toEqual(Object.values(PLANTS).sort());
  expect(Object.values(plants).sort(), `${NAV}.planted holds exactly the libraries plants names`).toEqual(ids('planted').sort());
  expect(ids('fixtures').length, `${NAV} ships fixtures`).toBeGreaterThan(0);
  const libs = Object.entries(obj(pack!['libs'] ?? {}, 'navlib.libs')).filter(([, e]) => isObject(e) && Array.isArray(e['implements']) && (e['implements'] as JsonValue[]).includes(NAV));
  expect(libs.map(([n]) => n.split('@')[0]), `navlib carries one library that implements ${NAV}, nav.astar: ${show(pack!['libs'])}`).toEqual(['nav.astar']);
  const [refName, refEntry] = libs[0]!;
  party = {
    assets, pack: pack!, entry, fixtures: ids('fixtures'), planted: ids('planted'), plants,
    ref: { name: refName, asset: str(obj(refEntry, refName)['asset'], `${refName}.asset`) },
    program(id) { const bytes = bytesOf(assets, id); return { name: id.slice(0, 12), bytes, b64: bytes.toString('base64'), sha: id }; },
  };
  return party;
}

export const bare = (name: string): string => name.split('@')[0]!;
export const plantName = (p: Plant): string => `${PLANTS[p]}@1`;

export interface Item { program: Program; writes: Writes; links: Link[]; assets?: Buffer[]; stepRate?: number }
const put = (assets: Assets, bytes: Buffer): string => { const s = sha256(bytes); assets[s] = bytes.toString('base64'); return s; };
export function itemParams(i: Item, assets: Assets): JsonObject {
  put(assets, i.program.bytes);
  return {
    program: i.program.sha, writes: i.writes as unknown as JsonObject, links: i.links as unknown as JsonValue,
    ...(i.assets ? { assets: i.assets.map((b) => put(assets, b)) } : {}),
    step_rate: i.stepRate ?? 60, budget: { fuel: FUEL, memory: MEMORY_MIB },
  };
}
export function piece(items: Record<string, Item>, packs: JsonObject[] = [], carried: Assets = {}): JsonObject {
  const assets: Assets = { ...carried };
  const its: JsonObject = {};
  for (const [id, i] of Object.entries(items)) its[id] = { kind: 'logic@1', params: itemParams(i, assets) };
  return { seed: 925, packs, items: its, assets };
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

export const INSIDE = { from: [0.6, 0, 5.0] as V3, to: [1.0, 0, 7.3] as V3 };
export function ownFixture(name: string, asset: string, assets: Assets): string {
  const g: Graph = strip(false);
  const writes = clampWrites(1);
  const program = clampProgram('own', `lib:${bare(name)}`, [INSIDE], offsets(writes));
  const item = { kind: 'logic@1', params: itemParams({ program, writes, links: [{ name, asset }], assets: [g.bytes] }, assets) };
  return put(assets, Buffer.from(JSON.stringify({ item, track: [], steps: 1, expect: { arrays: { '0': { out: [...INSIDE.to], ret: [0] } } } })));
}
export function libPack(packName: string, name: string, asset: string, carried: Assets, claims: boolean): { pack: JsonObject; assets: Assets } {
  const assets: Assets = { ...carried };
  const fixture = ownFixture(name, asset, assets);
  const lib: JsonObject = { asset, exports: EXPORTS.map((e) => e.name), fixtures: [fixture], ...(claims ? { implements: [NAV] } : {}) };
  return { pack: { name: packName, version: '1.0.0', origin: 'installed', libs: { [name]: lib } }, assets };
}

export function plantedLink(n: NavLib, p: Plant, claims = false): { link: Link; pack: JsonObject; assets: Assets } {
  const asset = n.plants[PLANTS[p]]!;
  const name = plantName(p);
  const { pack, assets } = libPack('plants', name, asset, n.assets, claims);
  return { link: { name, asset }, pack, assets };
}

export function claimRefusal(n: NavLib, p: Plant): JsonObject {
  const { link, pack, assets } = plantedLink(n, p, true);
  const g = strip(false);
  const writes = clampWrites(1);
  const program = clampProgram('claimed', INTERFACE, [INSIDE], offsets(writes));
  const [reply] = onHost([checkCall(piece({ walker: { program, writes, links: [link], assets: [g.bytes] } }, [pack], assets))]);
  const r = refusedOf(reply!, `check of a piece linking ${link.name}, which claims ${NAV}`);
  expect([r.code, r.item], `${link.name} is refused at link, naming the item`).toEqual(['link_refused', 'walker']);
  const named = r.refusals.find((x) => x['interface'] === NAV && typeof x['fixture'] === 'string' && n.fixtures.includes(x['fixture'] as string));
  expect(named, `a refusal names ${NAV} and one of its fixtures: ${show(r.refusals as never)}`).toBeDefined();
  expect(named!['library'], 'it names the planted library').toBe(link.name);
  return named!;
}

export function bakeOne(p: JsonObject, steps: number, what: string): Bake {
  const [reply] = onHost([bakeCall(p, steps)]);
  const b = bakeOf(reply!, what);
  expect(b.traps, `${what}: no trap`).toEqual([]);
  return b;
}
export const at = (b: Bake, id: string, k: number): Record<string, JsonValue[]> => {
  const s = b.steps.find((x) => x.step === k);
  expect(s, `the bake has step ${k}`).toBeDefined();
  return Object.fromEntries(Object.entries(s!.arrays).filter(([key]) => key.startsWith(`${id}.`)).map(([key, v]) => [key.slice(id.length + 1), v]));
};
export const nums = (v: JsonValue[] | undefined): number[] => (v ?? []).flat(3).map(Number);
