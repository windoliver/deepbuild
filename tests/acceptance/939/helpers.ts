import { expect } from 'vitest';
import {
  arr, bakeOf, checkCall, int, isObject, num, obj, onHost, sha256, show, str,
  type Bake, type JsonObject, type JsonValue, type Program,
} from '../190/helpers.ts';
import { firstParty, pack, piece, type Assets, type Interface, type InterfaceFixture, type ItemSpec, type Lib, type PackSpec } from '../416/interfaces/helpers.ts';
import { CONTROLS, FLICKS, FORM, HERO, IFACE, LEVEL, LEVEL_BYTES, PAD, SEED, entriesOf, type Entry } from './fixtures.ts';
import {
  CLIMB_WRITES, EXPORT_NAMES, LAUNCH_WRITES, REST_WRITES, climbProgram, launchProgram, probeProgram, restProgram, side2d, sideProgram, sideWrites,
  type Controller, type Launch, type Offsets,
} from './programs.ts';
import type { Put } from './rules.ts';

export { TIMEOUT, admitted, bakeCall, checkCall, logicBin, num, onHost, prebuild, refusedOf, show } from '../190/helpers.ts';
export { byName, expectedAt, firstParty, fixturePiece, interfaceRuns, pack, refusalWhere } from '../416/interfaces/helpers.ts';
export type { Bake, JsonObject, JsonValue, Program } from '../190/helpers.ts';
export type { Interface, InterfaceFixture, Lib, PackSpec } from '../416/interfaces/helpers.ts';

export const AC = { 1: '#939.9ba7b849', 2: '#939.ce272605', 3: '#939.06b7eeb1', 4: '#939.dce7ca86', 5: '#939.fec0c9ce', 6: '#939.6c301ddf' } as const;
export const BASE = {
  slide: 'a6f6e7af9478067f1d0b5996649cc4ccd25a5335b64d462b8ebb99578ee062c0',
  fall: '2debaa37a4b66b88257cef2907829e2e8039217c5c4844d03b91713b877b0a9f',
  planted: 'ada0ca199c8a177c6da253465d7959b4ed74e1ae52720957008c2e8dffe03a59',
  digest: '51f6d8d9b1eb44371566c5e3fd0a65de1698243dcad43451e6132fcdf9d6d0f7',
} as const;

export const word = (text: string): RegExp => new RegExp(`(^|[^0-9A-Za-z_])${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^0-9A-Za-z_])`);
export const within = (a: number, b: number, tolerance: number): boolean => Math.abs(a - b) <= tolerance;
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 30).join('\n  ')}`).toEqual([]);
}
export function some(failures: readonly string[], what: string): string {
  expect(failures.length, `${what}: the judge finds a failure`).toBeGreaterThan(0);
  return failures.join(' | ');
}

type Writes = Record<string, { type: string; count?: number }>;
interface Region { region: string; name: string; offset: number; size: number }
const layouts = new Map<string, Region[]>();
function regionsOf(writes: Writes, reads: string[]): Region[] {
  const key = JSON.stringify([writes, reads]);
  const known = layouts.get(key);
  if (known) return known;
  const probe = probeProgram();
  const p: JsonObject = {
    seed: SEED, controls: reads.length ? CONTROLS : {},
    items: { probe: { kind: 'logic@1', params: { program: probe.sha, writes: writes as unknown as JsonObject, ...(reads.length ? { reads } : {}) } } },
    assets: { [probe.sha]: probe.b64 },
  };
  const [reply] = onHost([checkCall(p)]);
  expect(reply!['ok'], `deep-logic check takes this suite's layout probe: ${show(reply)}`).toBe(true);
  const layout = obj(obj(obj(reply!['items'], 'items')['probe'], 'items.probe')['layout'], 'the probe\'s layout');
  const entries = arr(layout['entries'], 'layout.entries').map((e, i) => {
    const x = obj(e, `layout.entries[${i}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  layouts.set(key, entries);
  return entries;
}
export function writeOffsets(writes: Writes, reads: string[] = []): Offsets {
  return Object.fromEntries(regionsOf(writes, reads).filter((e) => e.region === 'writes').map((e) => [e.name, e.offset]));
}
export function readOffset(writes: Writes, name: string): number {
  const e = regionsOf(writes, [name]).find((x) => x.region === 'reads' && x.name === name);
  if (!e) throw Error(`the layout has no reads entry ${name}`);
  return e.offset;
}

const bare = (label: string): string => label.split('@')[0]!;
const restFixture = (label: string): Lib['fixtures'][number] =>
  ({ program: restProgram(writeOffsets(REST_WRITES), `lib:${bare(label)}`), writes: REST_WRITES, steps: 2, expect: { '1': { y: [0.5] } } });
export function sideLib(controller: Controller = 'none', claims = controller === 'none'): Lib {
  const name = controller === 'none' ? 'side2d@1' : `side2d_${controller}@1`;
  return { name, program: side2d(controller), exports: EXPORT_NAMES, ...(claims ? { implements: [IFACE] } : {}), fixtures: [restFixture(name)] };
}
export function carried(program: Program, name: string, exports: string[], claims: boolean): Lib {
  return { name, program, exports, ...(claims ? { implements: [IFACE] } : {}), fixtures: [restFixture(name)] };
}
export const moduleOf = (lib: Lib): string => (lib.implements?.includes(IFACE) ? `lib:${IFACE}` : `lib:${bare(lib.name)}`);
export const packOf = (lib: Lib, version = '1.0.0'): PackSpec => pack('side939', [lib], version);

export function launchPiece(lib: Lib, l: Launch, carriedAssets: Assets = {}): JsonObject {
  const item: ItemSpec = { program: launchProgram(writeOffsets(LAUNCH_WRITES), moduleOf(lib), l), writes: LAUNCH_WRITES, stepRate: l.rate, links: [lib] };
  return piece(SEED, { box: item }, [packOf(lib)], carriedAssets);
}
export function climbPiece(lib: Lib, carriedAssets: Assets = {}): JsonObject {
  const item: ItemSpec = { program: climbProgram(writeOffsets(CLIMB_WRITES), moduleOf(lib), FORM), writes: CLIMB_WRITES, stepRate: 120, links: [lib] };
  return piece(SEED, { climber: item }, [packOf(lib)], carriedAssets);
}

export interface SidePiece { rate: number; controller?: Controller; pos?: 'vec2' | 'vec3'; level?: Buffer }
export function sidePiece(o: SidePiece): JsonObject {
  const lib = sideLib(o.controller ?? 'none');
  const writes = sideWrites(o.pos ?? 'vec2');
  const program = sideProgram(writeOffsets(writes, [PAD]), moduleOf(lib), {
    rate: o.rate, form: FORM, start: LEVEL.start, half: LEVEL.half, exit: LEVEL.exit, pos: o.pos ?? 'vec2', pad: readOffset(writes, PAD),
  });
  const item = { program, writes: writes as never, stepRate: o.rate, assets: [o.level ?? LEVEL_BYTES], links: [lib] } as ItemSpec;
  const p = piece(SEED, { [HERO]: item }, [packOf(lib)]);
  p['controls'] = CONTROLS;
  p['class'] = 'figure';
  obj(obj(obj(p['items'], 'items')[HERO], HERO)['params'], 'params')['reads'] = [PAD];
  return p;
}

export interface Run { x: number[]; y: number[]; won: number[]; alive: number[]; facing: number[] }
const pair = (v: JsonValue | undefined, what: string): [number, number] => {
  const first = arr(v, what)[0];
  const xy = arr(first, `${what}[0]`);
  return [num(xy[0], `${what}[0][0]`), num(xy[1], `${what}[0][1]`)];
};
const flag = (v: JsonValue | undefined, what: string): number => {
  const first = arr(v, what)[0];
  return typeof first === 'boolean' ? Number(first) : num(first, `${what}[0]`);
};
export function runOf(perStep: (name: string, k: number) => JsonValue | undefined, steps: number, what: string): Run {
  const out: Run = { x: [], y: [], won: [], alive: [], facing: [] };
  for (let k = 0; k < steps; k++) {
    const [x, y] = pair(perStep('pos', k), `${what}: ${HERO}.pos at step ${k}`);
    out.x.push(x);
    out.y.push(y);
    out.won.push(flag(perStep('won', k), `${what}: ${HERO}.won at step ${k}`));
    out.alive.push(flag(perStep('alive', k), `${what}: ${HERO}.alive at step ${k}`));
    out.facing.push(flag(perStep('facing', k), `${what}: ${HERO}.facing at step ${k}`));
  }
  return out;
}
export function bakedRun(reply: JsonObject, steps: number, what: string): Run {
  const b: Bake = bakeOf(reply, what);
  expect(b.steps.length, `${what} ran ${steps} steps`).toBe(steps);
  return runOf((name, k) => b.steps[k]!.arrays[`${HERO}.${name}`], steps, what);
}
export const trackOf = (puts: readonly Put[], rate: number): Entry[] => entriesOf(puts, rate, 'you');
export const sideBake = (p: JsonObject, puts: readonly Put[], rate: number, steps: number): JsonObject =>
  ({ call: 'bake', piece: p, track: trackOf(puts, rate) as unknown as JsonValue, steps });
export const series = (b: Bake, path: string, index = 0): number[] => b.steps.map((s) => num(s.arrays[path]?.[index], `${path}[${index}] at step ${s.step}`));
export const stepOf = (rate: number): number => FLICKS / rate;

export interface PackEntry { name: string; version: string; interfaces: JsonObject; layouts: JsonObject | undefined }
export function firstPartyPacks(): { packs: PackEntry[]; assets: Assets } {
  const [reply] = onHost([{ call: 'first_party' }]);
  expect(reply!['ok'], `first_party lists the build's first-party packs: ${show(reply)}`).toBe(true);
  const packs = arr(reply!['packs'], 'first_party.packs').map((p, i) => {
    const o = obj(p, `first_party.packs[${i}]`);
    return { name: str(o['name'], 'name'), version: str(o['version'], 'version'), interfaces: isObject(o['interfaces']) ? o['interfaces'] : {}, layouts: isObject(o['layouts']) ? o['layouts'] : undefined };
  });
  const assets = Object.fromEntries(Object.entries(obj(reply!['assets'], 'first_party.assets')).map(([k, v]) => [k, str(v, `first_party.assets.${k}`)]));
  return { packs, assets };
}
export function assetBytes(assets: Assets, id: string, what: string): Buffer {
  expect(typeof assets[id], `${what} (${id}) is among the assets first_party lists`).toBe('string');
  const bytes = Buffer.from(assets[id]!, 'base64');
  expect(sha256(bytes), `${what}'s bytes hash to its ID`).toBe(id);
  return bytes;
}

export function sideInterface(): { fp: ReturnType<typeof firstParty>; iface: Interface & { pack: string } } {
  const fp = firstParty();
  return { fp, iface: fp.iface(IFACE) };
}
export const listed = (f: InterfaceFixture, array: string): Map<number, JsonValue[]> =>
  new Map(Object.entries(f.arrays).filter(([, a]) => a[array] !== undefined).map(([k, a]) => [Number(k), a[array]!]));
