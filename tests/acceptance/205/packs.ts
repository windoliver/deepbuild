import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { box, clone, coreColor, ortho, packItem, param, sceneDoc, writeJson, type JsonObject, type Size } from './helpers.ts';

export const TOON_ID = 'deepbuild/toon';
export const TOON_REF = 'deepbuild/toon@1.0.0';
export const BANDS = [0.2, 0.55, 1.0];
export const CEL_DECLARED_NS = 10;

const step = (op: string, args: JsonObject = {}): JsonObject => ({ op, args });
const fn = (about: string, ins: JsonObject, outs: JsonObject, steps: JsonObject, extra: JsonObject = {}): JsonObject =>
  ({ about, ports: { in: ins, out: outs }, steps, ...extra });

export const RAMP = fn('Three bands from a light value: 0.2 below 0.33, 0.55 to 0.66, 1 above.', { light: 'f32' }, { band: 'f32' }, {
  lo: step('gt@1', { a: 'light', b: 0.33 }), hi: step('gt@1', { a: 'light', b: 0.66 }),
  mid: step('select@1', { f: BANDS[0]!, t: BANDS[1]!, cond: 'lo' }), band: step('select@1', { f: 'mid', t: BANDS[2]!, cond: 'hi' }),
});
export const EDGE = fn('The screen-space x derivative of a value.', { x: 'f32' }, { d: 'f32' }, { d: step('ddx@1', { x: 'x' }) });

export const CEL_STEPS: JsonObject = {
  uv: step('screen_uv@1'), uy: step('split@1', { x: 'uv', pick: 'y' }), light: step('sub@1', { a: 1, b: 'uy' }),
  band: step('use@1', { name: 'toon.ramp@1', light: 'light' }), tinted: step('mul@1', { a: 'tint', b: 'band.band' }),
  p: step('mul@1', { a: 'uv', b: 24 }), n: step('fbm@1', { p: 'p', seed: 7, octaves: 3 }), g: step('mul@1', { a: 'n', b: 'grain' }),
  rough: step('add@1', { a: 'g', b: 0.6 }),
};
export const CEL_INPUTS: JsonObject = { tint: param('tint', 'vec3', [0, 1], [1, 1, 1]), grain: param('grain', 'f32', [0, 0.2], 0.08) };
export const cel = (origin: 'pack' | 'composed', id = 'toon.cel@1'): JsonObject => ({
  id, kind: 'material', origin, about: 'Cel bands from a light that falls from the top of the view, with a little roughness grain.',
  inputs: clone(CEL_INPUTS), steps: clone(CEL_STEPS), outputs: { base_color: 'tinted', roughness: 'rough' }, cost: { ns_per_px: CEL_DECLARED_NS },
});
export const OUTLINE_STEPS: JsonObject = {
  uv: step('screen_uv@1'), c: step('sample@1', { tex: 'src', uv: 'uv', lod: 0 }), rgb: step('split@1', { x: 'c', pick: 'rgb' }),
  lum: step('luminance@1', { rgb: 'rgb' }), e: step('fwidth@1', { x: 'lum' }), edge: step('gt@1', { a: 'e', b: 'threshold' }),
  uy: step('split@1', { x: 'uv', pick: 'y' }), light: step('sub@1', { a: 1, b: 'uy' }),
  band: step('use@1', { name: 'toon.ramp@1', light: 'light' }),
  ink: step('compose@1', { x: 'band.band', y: 'band.band', z: 'band.band', w: 1 }), out: step('select@1', { f: 'c', t: 'ink', cond: 'edge' }),
};
export const outline = (): JsonObject => ({
  id: 'toon.outline@1', kind: 'pass', origin: 'pack', about: 'Ink on the edges of the frame, its grey the band of a light that falls from the top.',
  inputs: { src: clone(coreColor), threshold: param('threshold', 'f32', [0, 1], 0.25) }, steps: clone(OUTLINE_STEPS),
  outputs: { color: 'out', blend: 'replace' }, chain: 'effects', order: 'a0', resolution: 'full', cost: { ns_per_px: 10 }, fallback: 'look',
});
export const SCATTER_DDX_STEP = 'slope';
export const scatter = (withDdx = false): JsonObject => ({
  id: 'toon.scatter@1', kind: 'compute', origin: 'pack', about: 'A seeded value per element, for dots a look may scatter.',
  inputs: {},
  steps: {
    e: step('element@1'), h: step('hash@1', { a: 'e' }), r: step('rand@1', { key: 'h' }),
    ...(withDdx ? { [SCATTER_DDX_STEP]: step('ddx@1', { x: 'r' }), w: step('write@1', { buf: 'dots', i: 'e', v: SCATTER_DDX_STEP }) } : { w: step('write@1', { buf: 'dots', i: 'e', v: 'r' }) }),
  },
  outputs: { dots: { storage: { type: 'f32', count: 1024 } } }, elements: 1024, workgroup: 64, cost: { ns_per_element: 10 },
});

export interface ToonOptions { scatterDdx?: boolean; extra?: Record<string, JsonObject> }
export function toonManifest(o: ToonOptions = {}): JsonObject {
  return {
    name: 'toon', version: '1.0.0', license: 'Apache-2.0', description: 'toon@1: cel bands, an outline pass and a scatter, for the #205 acceptance tests.',
    requires: { core: '>=0.0.0', modules: { effects: '>=0.0.0', scene3d: '>=0.0.0' } },
    functions: { 'toon.ramp@1': clone(RAMP), 'toon.edge@1': clone(EDGE) },
    operators: { 'toon.cel@1': cel('pack'), 'toon.outline@1': outline(), 'toon.scatter@1': scatter(o.scatterDdx ?? false), ...(o.extra ?? {}) },
  };
}
export function writePack(root: string, folder: string, manifest: JsonObject): string {
  const dir = join(root, folder);
  mkdirSync(dir, { recursive: true });
  writeJson(dir, 'pack.json', manifest);
  return dir;
}
const bare = (name: string, functions: JsonObject): JsonObject => ({
  name, version: '1.0.0', license: 'Apache-2.0', description: `${name}@1: step functions for the #205 acceptance tests.`,
  requires: { core: '>=0.0.0', modules: { effects: '>=0.0.0' } }, functions,
});
const calls = (next: string): JsonObject => ({ c: step('use@1', { name: next, x: 'x' }), y: step('add@1', { a: 'c.y', b: 1 }) });
const ONE = { x: 'f32' };
const Y = { y: 'f32' };
export const cyclePack = (): JsonObject => bare('a', {
  'a.f@1': fn('Calls a.g@1.', ONE, Y, calls('a.g@1')), 'a.g@1': fn('Calls a.f@1.', ONE, Y, calls('a.f@1')), 'a.h@1': fn('Calls itself.', ONE, Y, calls('a.h@1')),
});
export const DEPTH = ['d.f1@1', 'd.f2@1', 'd.f3@1', 'd.f4@1', 'd.f5@1'];
export const depthPack = (): JsonObject => bare('d', Object.fromEntries(DEPTH.map((name, k) => [
  name, fn(`Level ${k + 1}.`, ONE, Y, k + 1 < DEPTH.length ? calls(DEPTH[k + 1]!) : { y: step('add@1', { a: 'x', b: 1 }) }),
])));
export const ADD_FN = 'x.addf@1';
export const ADD_STEP = 'fadd';
export const addPack = (): JsonObject => bare('x', {
  [ADD_FN]: fn('One f32 add.', { v: 'f32' }, { [ADD_STEP]: 'f32' }, { [ADD_STEP]: step('add@1', { a: 'v', b: 1.5 }) }, { exact: true }),
});

export const callerPass = (id: string, name: string): JsonObject => ({
  id, kind: 'pass', origin: 'composed', about: `Calls ${name}.`, inputs: {},
  steps: {
    uv: step('screen_uv@1'), ux: step('split@1', { x: 'uv', pick: 'x' }), call: step('use@1', { name, x: 'ux' }),
    out: step('compose@1', { x: 'call.y', y: 0, z: 0, w: 1 }),
  },
  outputs: { color: 'out', blend: 'replace' }, chain: 'effects', order: 'a0', resolution: 'full', cost: { ns_per_px: 50 }, fallback: 'look',
});
export const EDGE_CALL = 'slopecall';
export const edgeCaller = (): JsonObject => ({
  id: 'edge-in-compute', kind: 'compute', origin: 'composed', about: 'A compute graph that calls toon.edge@1.', inputs: {},
  steps: {
    e: step('element@1'), fe: step('convert@1', { x: 'e', to: 'f32' }), [EDGE_CALL]: step('use@1', { name: 'toon.edge@1', x: 'fe' }),
    w: step('write@1', { buf: 'out', i: 'e', v: `${EDGE_CALL}.d` }),
  },
  outputs: { out: { storage: { type: 'f32', count: 64 } } }, elements: 64, workgroup: 64, cost: { ns_per_element: 1000 },
});
export const exactCaller = (): JsonObject => ({
  id: 'exact-calls-addf', kind: 'compute', origin: 'composed', about: 'An exact graph that calls x.addf@1.', inputs: {}, determinism: 'exact',
  steps: {
    e: step('element@1'), fe: step('bitcast@1', { x: 'e', to: 'f32' }), call: step('use@1', { name: ADD_FN, v: 'fe' }),
    bits: step('bitcast@1', { x: `call.${ADD_STEP}`, to: 'u32' }), w: step('write@1', { buf: 'out', i: 'e', v: 'bits' }),
  },
  outputs: { out: { storage: { type: 'u32', count: 64 } } }, elements: 64, workgroup: 64, cost: { ns_per_element: 1000 },
});

export const OP_TABLE_WEIGHTS: JsonObject = { 'screen_uv@1': 2, 'split@1': 0, 'sub@1': 1, 'mul@1': 2, 'add@1': 1, 'gt@1': 1, 'select@1': 2 };
export const opTable = (version: number, octave: number): JsonObject => ({
  version, ns_per_unit: 0.15, weights: { ...OP_TABLE_WEIGHTS, 'noise@1': octave, 'fbm@1': octave },
});
export const TABLE_1 = opTable(1, 16);
export const TABLE_2 = opTable(2, 24);

export function bulkManifest(): JsonObject {
  const functions: JsonObject = {};
  const operators: JsonObject = {};
  for (let k = 0; k < 50; k++) {
    functions[`bulk.f${k}@1`] = fn(`Function ${k}.`, { x: 'f32' }, { y: 'f32' }, {
      a: step('mul@1', { a: 'x', b: 1 + k / 100 }), b: step('add@1', { a: 'a', b: k / 1000 }), y: step('clamp@1', { x: 'b', lo: 0, hi: 1 }),
    });
    operators[`bulk.g${k}@1`] = {
      id: `bulk.g${k}@1`, kind: 'pass', origin: 'pack', about: `Graph ${k}.`, inputs: { src: clone(coreColor) },
      steps: {
        uv: step('screen_uv@1'), c: step('sample@1', { tex: 'src', uv: 'uv', lod: 0 }), cr: step('split@1', { x: 'c', pick: 'x' }),
        call: step('use@1', { name: `bulk.f${k}@1`, x: 'cr' }), out: step('compose@1', { x: 'call.y', y: 'call.y', z: 'call.y', w: 1 }),
      },
      outputs: { color: 'out', blend: 'replace' }, chain: 'effects', order: 'a0', resolution: 'full', cost: { ns_per_px: 50 }, fallback: 'look',
    };
  }
  return {
    name: 'bulk', version: '1.0.0', license: 'Apache-2.0', description: 'bulk@1: 50 graphs and 50 step functions, for the #205 budget.',
    requires: { core: '>=0.0.0', modules: { effects: '>=0.0.0' } }, functions, operators,
  };
}

export const TOON_SIZE: Size = [192, 128];
export const TOON_ITEMS = ['cel', 'outline', 'scatter'];
export function toonFigure(id: string, material: JsonObject = packItem('material', 'toon.cel@1')): JsonObject {
  return sceneDoc(id, TOON_SIZE, {
    cam: ortho(TOON_SIZE[0], 32),
    sky: { kind: 'sky@1', params: { top: [0.05, 0.06, 0.09, 1], low: [0.02, 0.02, 0.03, 1], ambient_top: [0.2, 0.2, 0.25], ambient_low: [0.1, 0.1, 0.1] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-30, 25, 0] } },
    cel: material,
    toonm: { kind: 'material@1', params: { base_color: [0.9, 0.5, 0.3, 1], roughness: 0.6, op: 'cel' } },
    ball: { kind: 'ball@1', params: { radius: 1.2, segments: 96 }, at: { pos: [-1.4, 0, 0] }, material: 'toonm' },
    block: box([1.8, 1.8, 1.8], [1.6, 0, 0], { material: 'toonm', at: { pos: [1.6, 0, 0], rot: [20, 30, 0] } }),
    outline: packItem('pass', 'toon.outline@1', { chain: 'effects', order: 'a0', resolution: 'full' }),
    scatter: packItem('compute', 'toon.scatter@1'),
  }, { packs: [TOON_REF] });
}
