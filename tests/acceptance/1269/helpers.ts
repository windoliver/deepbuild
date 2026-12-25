import { expect } from 'vitest';
import { arr, int, isObject, num, obj, onHost, sha256, show, str, type JsonObject, type JsonValue } from '../190/helpers.ts';
import { importGeojson, shapesOf } from '../1362/helpers.ts';
import { EXPORTS, MEMORY_MIB, trafficProgram, writesOf, type Seat } from './programs.ts';
import { LENGTH, PROJECTION, RATE, approach, roadsField, roadsFile, tracksFile, type Phase, type Scene, type Xy } from './scenes.ts';

export const AC = {
  1: 'AC1 #1269.6aba5341', 2: 'AC2 #1269.a5ef0918', 3: 'AC3 #1269.2ad126d2', 4: 'AC4 #1269.fdab4251', 5: 'AC5 #1269.3ae607c2', 6: 'AC6 #1269.e466773a',
} as const;
const ROADS = 'roads@1';
export const STEP_RULES = ['roads.red', 'roads.clear', 'roads.lanes', 'roads.conserve', 'roads.stuck', 'roads.dwell'] as const;
export const COUNTS = 'roads.counts';
export const ITEM = 'traffic';
export const AT_LIGHT = 1, DWELLING = 3;

type Assets = Record<string, string>;
interface Linked { module: string; name: string; asset: string }
interface RoadsLib { assets: Assets; reference: Linked; plants: Record<string, string> }
let party: RoadsLib | undefined;
function roadsLib(): RoadsLib {
  if (party) return party;
  const [reply] = onHost([{ call: 'first_party' }]);
  expect(reply!['ok'], `first_party lists the build's first-party packs: ${show(reply)}`).toBe(true);
  const packs = arr(reply!['packs'], 'first_party.packs').map((p, i) => obj(p, `first_party.packs[${i}]`));
  const pack = packs.find((p) => isObject(p['interfaces']) && isObject((p['interfaces'] as JsonObject)[ROADS]));
  expect(pack, `a first-party pack declares ${ROADS} (packs: ${packs.map((p) => `${p['name']}@${p['version']}`).join(', ')})`).toBeDefined();
  const entry = obj((pack!['interfaces'] as JsonObject)[ROADS], ROADS);
  const byName = <T extends { name: string }>(xs: T[]): T[] => [...xs].sort((a, b) => (a.name < b.name ? -1 : 1));
  expect(byName(arr(entry['exports'], `${ROADS}.exports`) as unknown as typeof EXPORTS), `${ROADS} declares exactly README's three exports`).toEqual(byName(EXPORTS));
  const libs = Object.entries(obj(pack!['libs'], 'its libs')).filter(([, l]) => isObject(l) && Array.isArray(l['implements']) && l['implements'].includes(ROADS));
  expect(libs.length, `the pack carries one library that implements ${ROADS}: ${show(pack!['libs'])}`).toBe(1);
  party = {
    assets: obj(reply!['assets'], 'first_party.assets') as Assets,
    reference: { module: `lib:${ROADS}`, name: libs[0]![0], asset: str(obj(libs[0]![1], libs[0]![0])['asset'], 'the reference library\'s asset') },
    plants: obj(entry['plants'], `${ROADS}.plants`) as Assets,
  };
  return party;
}

const put = (assets: Assets, bytes: Buffer): string => { const sha = sha256(bytes); assets[sha] = bytes.toString('base64'); return sha; };
const imported = new Map<string, Buffer>();
function shapes(file: Buffer): Buffer {
  const key = sha256(file);
  if (!imported.has(key)) imported.set(key, shapesOf(importGeojson(file, 'id'), 'the scene\'s lines'));
  return imported.get(key)!;
}

function trafficItem(scene: Scene, lib: Linked, assets: Assets, seats: Seat[] = []): JsonObject {
  const program = trafficProgram(lib.module, seats);
  assets[lib.asset] = roadsLib().assets[lib.asset]!;
  put(assets, program.bytes);
  const tracks = tracksFile(scene);
  return {
    kind: 'logic@1',
    params: {
      program: program.sha, step_rate: RATE, writes: writesOf(scene.slots ?? 4096) as unknown as JsonObject,
      roads: roadsField(scene, put(assets, shapes(roadsFile(scene))), tracks && put(assets, shapes(tracks))),
      budget: { fuel: 10_000_000, memory: MEMORY_MIB }, checkpoint: { every: 6000 }, links: [{ name: lib.name, asset: lib.asset }],
    },
  };
}
export function piece(scene: Scene, seats: Seat[] = []): JsonObject {
  const assets: Assets = {};
  return { seed: 0, packs: [], items: { map: PROJECTION, [ITEM]: trafficItem(scene, roadsLib().reference, assets, seats) }, assets };
}
export function plantedPiece(scene: Scene, plant: string): JsonObject {
  const assets: Assets = {};
  const lib: Linked = { module: `lib:${plant}`, name: `${plant}@1`, asset: str(roadsLib().plants[plant], `${ROADS}.plants.${plant}`) };
  const fixture = put(assets, Buffer.from(JSON.stringify({ item: trafficItem(approach(), lib, assets), items: { map: PROJECTION }, track: [], steps: 1, expect: { arrays: { '0': { entered: [0], left: [0] } } } })));
  const packs = [{ name: 'plants', version: '1.0.0', origin: 'installed', libs: { [lib.name]: { asset: lib.asset, exports: EXPORTS.map((e) => e.name), fixtures: [fixture] } } }];
  return { seed: 0, packs, items: { map: PROJECTION, [ITEM]: trafficItem(scene, lib, assets) }, assets };
}

export interface Lane { line: string; to: string | null; start: Xy; end: Xy }
export interface Signal { junction: string; certainty: string | null; phases: Phase[] }
export interface Roads { lanes: Lane[]; signals: Signal[] }
export function roadsOf(reply: JsonObject): Roads {
  expect(reply['ok'], `check admits the piece: ${show(reply)}`).toBe(true);
  const roads = obj(obj(obj(reply['items'], 'check.items')[ITEM], `check.items.${ITEM}`)['roads'], 'the item\'s checked roads');
  const signals = arr(roads['signals'], 'roads.signals').map((s) => { const o = obj(s, 'a signal'); return { ...o, certainty: o['certainty'] ?? null } as unknown as Signal; });
  return { lanes: arr(roads['lanes'], 'roads.lanes') as unknown as Lane[], signals };
}
export const signalOf = (roads: Roads, junction: string): Signal => {
  const found = roads.signals.filter((s) => s.junction === junction);
  expect(found.length, `check lists ${junction}'s signal once: ${show(roads.signals as unknown as JsonValue)}`).toBe(1);
  return found[0]!;
};

export interface Frame { pos: Xy[]; heading: number[]; speed: number[]; class: number[]; state: number[]; lane: number[]; alive: boolean[]; entered: number; left: number }
export const playbackCall = (p: JsonObject, steps: number, at: number[]): JsonObject => ({ call: 'playback', piece: p, track: [], steps, at });
export function framesOf(reply: JsonObject): Map<number, Frame> {
  expect(reply['ok'], `playback ran the piece: ${show(reply)}`).toBe(true);
  return new Map(arr(reply['arrays'], 'playback.arrays').map((x) => {
    const o = obj(x, 'a step');
    const a = Object.fromEntries(Object.entries(obj(o['arrays'], 'its arrays')).map(([k, v]) => [k.slice(ITEM.length + 1), v as JsonValue[]]));
    return [int(o['step'], 'its step'), { ...a, entered: int(a['entered']?.[0], 'entered'), left: int(a['left']?.[0], 'left') } as unknown as Frame];
  }));
}
export const alive = (f: Frame): number[] => f.alive.flatMap((on, v) => (on ? [v] : []));
export const uncounted = (f: Frame): number => f.entered - f.left - alive(f).length;
export const between = (a: Xy, b: Xy): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const nose = (f: Frame, v: number, reach = 0.5): Xy => [f.pos[v]![0] + reach * LENGTH[f.class[v]!]! * Math.cos(f.heading[v]!), f.pos[v]![1] + reach * LENGTH[f.class[v]!]! * Math.sin(f.heading[v]!)];
export const tail = (f: Frame, v: number): Xy => nose(f, v, -0.5);
export function alongLane(l: Lane, from: Xy, to: Xy): number {
  return ((to[0] - from[0]) * (l.end[0] - l.start[0]) + (to[1] - from[1]) * (l.end[1] - l.start[1])) / between(l.start, l.end);
}
export const crossedLine = (roads: Roads, before: Frame, now: Frame, v: number): Lane | null => {
  const l = before.alive[v] && now.alive[v] ? roads.lanes[before.lane[v]!] : undefined;
  return l?.to && alongLane(l, l.end, nose(before, v)) <= 0 && alongLane(l, l.end, nose(now, v)) > 0 ? l : null;
};

export const judgeCall = (p: JsonObject, steps: number): JsonObject => ({ call: 'judge', piece: p, track: [], steps });
export interface CountedEdge { edge: string; given: number; counted: number; geh: number }
export interface Rule { verdict: string; steps: number; fails: JsonObject[]; edges: CountedEdge[] }
export function ruleOf(reply: JsonObject, code: string): Rule {
  expect(reply['ok'], `judge ran the piece: ${show(reply)}`).toBe(true);
  const r = obj(obj(obj(obj(reply['items'], 'judge.items')[ITEM], `judge.items.${ITEM}`)['rules'], 'its rules')[code], code);
  return { verdict: str(r['verdict'], `${code}.verdict`), steps: int(r['steps'], `${code}.steps`), fails: arr(r['fails'], `${code}.fails`).map((f) => obj(f, `a fail of ${code}`)), edges: (r['edges'] ?? []) as unknown as CountedEdge[] };
}
export function passes(reply: JsonObject, codes: readonly string[], steps: number): void {
  for (const code of codes) {
    const r = ruleOf(reply, code);
    expect([r.verdict, r.steps, r.fails], `${code} passes at every one of ${steps} steps`).toEqual(['PASS', steps, []]);
  }
}
export const geh = (m: number, c: number): number => (m + c === 0 ? 0 : Math.sqrt((2 * (m - c) ** 2) / (m + c)));
export const countOf = (r: Rule, edge: string): number => num(r.edges.find((e) => e.edge === edge)?.counted, `${COUNTS}'s count at ${edge}`);
