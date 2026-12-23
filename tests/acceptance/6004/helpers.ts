import { expect } from 'vitest';
import { arr, bakeOf, checkCall, obj, onHost, show, str, type Bake, type JsonObject, type JsonValue, type Program } from '../190/helpers.ts';
import { layoutProbe, type Offsets, type Writes } from '../1805/programs.ts';
import { itemParams, series, type Assets, type Link } from '../1805/helpers.ts';
import { bytesOf } from '../416/interfaces/helpers.ts';
import { encode, type Graph } from './graph.ts';
import { HEAD, STATE_AT, scriptProgram, storyExports, storyWrites, type Act, type Regions } from './programs.ts';

export const AC = {
  1: '#6004.0dfb00a1', 2: '#6004.16191870', 3: '#6004.9bf5680f', 4: '#6004.ead2e6d6',
  5: '#6004.d6c86cbb', 6: '#6004.1452ed3f', 7: '#6004.5c3d0387',
} as const;

export const PACK = 'story', INTERFACE = 'story.lib@1', REFERENCE = 'story.ref', GRAPH_LAYOUT = 'story.graph@1', STATE_LAYOUT = 'story.state@1';
export const PLANTS = { readsAtStart: 'story_reads_at_start', cutsLine: 'story_cuts_line', picksByStep: 'story_picks_by_step', keepsNoLast: 'story_keeps_no_last' } as const;
export type Use = 'reference' | keyof typeof PLANTS;
export const moduleOf = (use: Use): string => (use === 'reference' ? `lib:${INTERFACE}` : `lib:${PLANTS[use]}`);

export interface Story { pack: JsonObject; assets: Assets; links: Record<Use, Link>; layout: { validator: Buffer; maxBytes: number } }
const sorted = (xs: JsonValue[]): JsonValue[] => [...xs].sort((a, b) => String((a as JsonObject)['name']).localeCompare(String((b as JsonObject)['name'])));
let party: Story | undefined;
export function story(): Story {
  if (party) return party;
  const [reply] = onHost([{ call: 'first_party' }]);
  expect(reply!['ok'], `first_party lists the build's first-party packs: ${show(reply)}`).toBe(true);
  const packs = arr(reply!['packs'], 'first_party.packs').map((p, i) => obj(p, `first_party.packs[${i}]`));
  const pack = packs.find((p) => p['name'] === PACK);
  expect(pack, `a first-party pack named ${PACK} (packs: ${packs.map((p) => `${String(p['name'])}@${String(p['version'])}`).join(', ')})`).toBeDefined();
  const assets = Object.fromEntries(Object.entries(obj(reply!['assets'], 'first_party.assets')).map(([k, v]) => [k, str(v, `first_party.assets.${k}`)]));
  const lib = obj(obj(pack!['interfaces'], `${PACK}.interfaces`)[INTERFACE], `${PACK}.interfaces.${INTERFACE}`);
  expect(sorted(arr(lib['exports'], `${INTERFACE}.exports`)), `${INTERFACE}'s exports are README: The exports'`).toEqual(sorted(storyExports() as unknown as JsonValue[]));
  expect(lib['layout'], `${INTERFACE}'s layout`).toBe(STATE_LAYOUT);
  const libs = obj(pack!['libs'], `${PACK}.libs`);
  const find = (name: string): Link => {
    const key = Object.keys(libs).find((k) => k.split('@')[0] === name);
    expect(key, `${PACK}.libs lists ${name}: ${Object.keys(libs).join(', ')}`).toBeDefined();
    return { name: key!, asset: str(obj(libs[key!], key!)['asset'], `${key}.asset`) };
  };
  const layout = obj(obj(pack!['layouts'], `${PACK}.layouts`)[GRAPH_LAYOUT], `${PACK}.layouts.${GRAPH_LAYOUT}`);
  party = {
    pack: pack!, assets,
    links: { reference: find(REFERENCE), readsAtStart: find(PLANTS.readsAtStart), cutsLine: find(PLANTS.cutsLine), picksByStep: find(PLANTS.picksByStep), keepsNoLast: find(PLANTS.keepsNoLast) },
    layout: { validator: bytesOf(assets, str(layout['validator'], `${GRAPH_LAYOUT}.validator`)), maxBytes: Number(layout['max_bytes']) },
  };
  return party;
}

export interface StoryItem { id: string; program: Program; writes: Writes; use: Use; graph: Buffer; rate: number; seed: number; reads?: string[]; controls?: JsonObject; checkpoint?: JsonObject }
export function storyPiece(i: StoryItem): JsonObject {
  const s = story();
  const assets: Assets = { ...s.assets };
  const extra: JsonObject = {
    story: { graphs: [{ asset: 0, state: STATE_AT }] },
    ...(i.reads ? { reads: i.reads } : {}),
    ...(i.checkpoint ? { checkpoint: i.checkpoint } : {}),
  };
  const params = itemParams({ program: i.program, writes: i.writes, links: [s.links[i.use]], assets: [i.graph], stepRate: i.rate, extra }, assets);
  return { seed: i.seed, packs: [], ...(i.controls ? { controls: i.controls } : {}), items: { [i.id]: { kind: 'logic@1', params } }, assets };
}

const known = new Map<string, Regions>();
export function regionsOf(writes: Writes, reads: string[] = [], controls: JsonObject = {}): Regions {
  const key = JSON.stringify([writes, reads, controls]);
  const had = known.get(key);
  if (had) return had;
  const assets: Assets = {};
  const params = itemParams({ program: layoutProbe(), writes, links: [], extra: reads.length ? { reads } : {} }, assets);
  const [reply] = onHost([checkCall({ seed: 6004, packs: [], ...(reads.length ? { controls } : {}), items: { probe: { kind: 'logic@1', params } }, assets } as JsonObject)]);
  expect(reply!['ok'], `check gives the probe of these arrays a layout: ${show(reply)}`).toBe(true);
  const entries = arr(obj(obj(obj(reply!['items'], 'items')['probe'], 'items.probe')['layout'], 'layout')['entries'], 'layout.entries').map((e) => obj(e, 'an entry'));
  const of = (region: string): Offsets => Object.fromEntries(entries.filter((e) => e['region'] === region).map((e) => [str(e['name'], 'name'), Number(e['offset'])]));
  const found = { reads: of('reads'), writes: of('writes') };
  known.set(key, found);
  return found;
}

export const DRIVER = 'driver';
export interface Script { graph: Graph; acts: Act[]; steps: number; rate?: number; seed?: number; use?: Use; checkpoint?: JsonObject }
export function scriptPiece(s: Script): JsonObject {
  const use = s.use ?? 'reference', rate = s.rate ?? 60, writes = storyWrites(), graph = encode(s.graph);
  story();
  return storyPiece({
    id: DRIVER, program: scriptProgram(moduleOf(use), s.acts, graph.length, rate, regionsOf(writes).writes), writes, use, graph, rate, seed: s.seed ?? 6004,
    ...(s.checkpoint ? { checkpoint: s.checkpoint } : {}),
  });
}

export interface Trace { head: number[][]; saying: number[][]; said: number[][]; values: number[][]; objectives: number[][]; journal: number[][] }
const TRACED = ['head', 'saying', 'said', 'values', 'objectives', 'journal'] as const;
type Traced = (typeof TRACED)[number];
function traceOf<T extends Traced>(b: Bake, names: readonly T[]): Pick<Trace, T> {
  expect(series(b, `${DRIVER}.ret`)[0], 'story_init took the graph').toEqual([0]);
  return Object.fromEntries(names.map((name) => [name, series(b, `${DRIVER}.${name}`)])) as unknown as Pick<Trace, T>;
}
export function play<T extends Traced = Traced>(scripts: Script[], what: string, names: readonly T[] = TRACED as unknown as readonly T[]): Pick<Trace, T>[] {
  const arrays = [...names, 'ret'].map((n) => `${DRIVER}.${n}`);
  return onHost(scripts.map((s) => ({ call: 'bake', piece: scriptPiece(s), track: [], steps: s.steps, arrays }))).map((reply, i) => {
    const b = bakeOf(reply, `${what}, run ${i}`);
    expect(b.traps, `${what}, run ${i}: no trap`).toEqual([]);
    return traceOf(b, names);
  });
}

export const nodeAt = (t: Trace, step: number): number => t.head[step]![HEAD.node]!;
export const listedAt = (t: Trace, step: number): number[] => t.head[step]!.slice(HEAD.choices, HEAD.choices + t.head[step]![HEAD.listed]!);
export const droppedAt = (t: Trace, step: number): number => t.head[step]![HEAD.dropped]!;

export interface Start { speaker: number; step: number; line: number; end: number }
export function startsOf(t: Pick<Trace, 'saying' | 'said'>, speaker = 0): Start[] {
  const out: Start[] = [];
  t.said.forEach((ends, step) => {
    const before = step === 0 ? -1 : t.said[step - 1]![speaker]!;
    if (ends[speaker] !== before) out.push({ speaker, step, line: t.saying[step]![speaker]!, end: ends[speaker]! });
  });
  return out;
}
