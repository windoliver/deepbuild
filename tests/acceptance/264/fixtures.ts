import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DARK_SKY, REPO, arrayInput, asItem, encodeRgba, layersInput, materialOp, ortho, rgbOf, sceneDoc, screenPlane, textureInput, unlitWith, writeAsset,
  type Asset, type JsonObject, type JsonValue, type Program, type Size,
} from './helpers.ts';
import { CELL, COLS, FIELD, HALF_WIDTH, R0, GROWTH, RIPPLE_SIZE, RIPPLES, type Writes } from './programs.ts';

const step = (op: string, args: JsonObject = {}): JsonObject => ({ op, args });
export function logicItem(program: Program, writes: Writes): JsonObject {
  return { kind: 'logic@1', params: { program: program.sha, step_rate: 60, reads: [], writes: Object.fromEntries(writes.map(([n, type, count]) => [n, { type, count }])) } };
}
export const programAsset = (dir: string, program: Program): Asset => writeAsset(dir, program.bytes, 'wasm');
function oneOperatorDoc(id: string, size: Size, op: JsonObject, extra: Record<string, JsonObject> = {}): JsonObject {
  return sceneDoc(id, size, {
    cam: ortho(size), sky: DARK_SKY, ...extra, [op['id'] as string]: asItem(op), paint: unlitWith(op['id'] as string), plane: screenPlane(size, 'paint'),
  });
}
const PIXEL_STEPS: JsonObject = {
  px: step('pixel@1'), pxx: step('split@1', { x: 'px', pick: 'x' }), pxy: step('split@1', { x: 'px', pick: 'y' }),
  fx: step('convert@1', { x: 'pxx', to: 'f32' }), fy: step('convert@1', { x: 'pxy', to: 'f32' }),
};

export const RIPPLE_OP = 'ripple';
export function rippleOperator(): JsonObject {
  return materialOp(RIPPLE_OP, {
    centres: arrayInput('vec4', 'brain.centres', RIPPLES, [0, 0, 0, 0]),
    starts: arrayInput('f32', 'brain.starts', RIPPLES, 0),
  }, {
    ...PIXEL_STEPS,
    gx: step('div@1', { a: 'fx', b: CELL }), gy: step('div@1', { a: 'fy', b: CELL }),
    cx: step('floor@1', { x: 'gx' }), cy: step('floor@1', { x: 'gy' }),
    row: step('mul@1', { a: 'cy', b: COLS }), idf: step('add@1', { a: 'row', b: 'cx' }), id: step('convert@1', { x: 'idf', to: 'u32' }),
    c: step('read@1', { buf: 'centres', i: 'id' }), s: step('read@1', { buf: 'starts', i: 'id' }),
    rcx: step('split@1', { x: 'c', pick: 'x' }), rcy: step('split@1', { x: 'c', pick: 'y' }),
    ccx: step('clamp@1', { x: 'rcx', lo: 0, hi: RIPPLE_SIZE[0] }), ccy: step('clamp@1', { x: 'rcy', lo: 0, hi: RIPPLE_SIZE[1] }),
    cs: step('clamp@1', { x: 's', lo: -10, hi: 10 }),
    x: step('add@1', { a: 'fx', b: 0.5 }), y: step('add@1', { a: 'fy', b: 0.5 }),
    dx: step('sub@1', { a: 'x', b: 'ccx' }), dy: step('sub@1', { a: 'y', b: 'ccy' }),
    dxy: step('compose@1', { x: 'dx', y: 'dy' }), d: step('length@1', { x: 'dxy' }),
    tt: step('t@1'), age0: step('sub@1', { a: 'tt', b: 'cs' }), age: step('clamp@1', { x: 'age0', lo: 0, hi: 10 }),
    grow: step('mul@1', { a: 'age', b: GROWTH * 60 }), r: step('add@1', { a: 'grow', b: R0 }),
    e0: step('sub@1', { a: 'd', b: 'r' }), e: step('abs@1', { x: 'e0' }), on: step('le@1', { a: 'e', b: HALF_WIDTH }),
    white: step('const@1', { value: [1, 1, 1], type: 'vec3' }), black: step('const@1', { value: [0, 0, 0], type: 'vec3' }),
    base: step('select@1', { f: 'black', t: 'white', cond: 'on' }),
  });
}
export const rippleDoc = (program: Program, writes: Writes): JsonObject => oneOperatorDoc('ripples-264', RIPPLE_SIZE, rippleOperator(), { brain: logicItem(program, writes) });

export const LEVEL_OP = 'level';
export const LEVEL_SIZE: Size = [64, 64];
const greyOf = (v: string): JsonObject => ({
  vc: step('clamp@1', { x: v, lo: 0, hi: 1 }), base: step('compose@1', { x: 'vc', y: 'vc', z: 'vc' }),
});
export function levelOperator(input: string, source: string, as: string, count: number, dflt: JsonValue, element = 0): JsonObject {
  return materialOp(LEVEL_OP, { [input]: arrayInput(as, source, count, dflt) }, {
    idx: step('const@1', { value: element, type: 'u32' }), v: step('read@1', { buf: input, i: 'idx' }), ...greyOf('v'),
  });
}
export const levelDoc = (id: string, op: JsonObject, program: Program, writes: Writes): JsonObject =>
  oneOperatorDoc(id, LEVEL_SIZE, op, { brain: logicItem(program, writes) });
export const constantDoc = (id: string, value: number): JsonObject =>
  oneOperatorDoc(id, LEVEL_SIZE, materialOp(LEVEL_OP, {}, { v: step('const@1', { value, type: 'f32' }), ...greyOf('v') }));

export const FIELD_OP = 'strip';
export const FIELD_INPUT = 'field';
export const FIELD_SIZE: Size = [FIELD, 64];
export function fieldDoc(program: Program, writes: Writes): JsonObject {
  const op = materialOp(FIELD_OP, { [FIELD_INPUT]: arrayInput('f32', 'brain.field', FIELD, 0) }, {
    px: step('pixel@1'), pxx: step('split@1', { x: 'px', pick: 'x' }), v: step('read@1', { buf: FIELD_INPUT, i: 'pxx' }), ...greyOf('v'),
  });
  return oneOperatorDoc('field-264', FIELD_SIZE, op, { brain: logicItem(program, writes) });
}

export const MAPS = 25;
export const MAP = 512;
export const TILE_OP = 'tile';
const hsv = (h: number, s: number, v: number): [number, number, number] => {
  const f = (n: number): number => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [Math.round(f(5) * 255), Math.round(f(3) * 255), Math.round(f(1) * 255)];
};
export function mapRgba(k: number, size: number): Uint8Array {
  const rgba = new Uint8Array(size * size * 4);
  const cell = size / 8;
  const light = hsv(k / MAPS, 0.75, 0.9);
  const dark = hsv(k / MAPS, 0.9, 0.4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const stripe = Math.abs(x - y) < size / 32 || Math.abs(x + y - size) < size / 32;
    const c = stripe ? [245, 245, 245] : (Math.floor(x / cell) + Math.floor(y / cell) + k) % 2 === 0 ? light : dark;
    rgba.set([c[0]!, c[1]!, c[2]!, 255], (y * size + x) * 4);
  }
  return rgba;
}
export const writeMap = (dir: string, k: number, size = MAP): Asset => writeAsset(dir, encodeRgba(size, size, mapRgba(k, size)), 'texture.png');
export const writeSolid = (dir: string, size: number, rgb: [number, number, number]): Asset => {
  const rgba = new Uint8Array(size * size * 4);
  for (let o = 0; o < rgba.length; o += 4) rgba.set([...rgb, 255], o);
  return writeAsset(dir, encodeRgba(size, size, rgba), 'texture.png');
};
export const KTX2 = (): Buffer => readFileSync(join(REPO, 'tests', 'acceptance', '4380', 'fixtures', 'uastc-color.ktx2'));
export const KTX2_SIZE = 128;
export function tileDoc(id: string, texture: JsonObject, layer: number | null, size: Size = [MAP, MAP]): JsonObject {
  const op = materialOp(TILE_OP, { maps: texture }, {
    uv: step('screen_uv@1'), c: step('sample@1', { tex: 'maps', uv: 'uv', lod: 0, ...(layer === null ? {} : { layer }) }), ...rgbOf('c', 'base'),
  });
  return oneOperatorDoc(id, size, op);
}
export const MOSAIC = 128;
export function mosaicDoc(shas: string[]): JsonObject {
  const op = materialOp(TILE_OP, { maps: layersInput(shas) }, {
    ...PIXEL_STEPS,
    hx: step('add@1', { a: 'fx', b: 0.5 }), hy: step('add@1', { a: 'fy', b: 0.5 }),
    qx: step('div@1', { a: 'hx', b: MOSAIC }), qy: step('div@1', { a: 'hy', b: MOSAIC }),
    ux: step('fract@1', { x: 'qx' }), uy: step('fract@1', { x: 'qy' }), uv: step('compose@1', { x: 'ux', y: 'uy' }),
    cx: step('floor@1', { x: 'qx' }), cy: step('floor@1', { x: 'qy' }), row: step('mul@1', { a: 'cy', b: 5 }),
    lf: step('add@1', { a: 'row', b: 'cx' }), layer: step('convert@1', { x: 'lf', to: 'u32' }),
    c: step('sample@1', { tex: 'maps', uv: 'uv', lod: 2, layer: 'layer' }), ...rgbOf('c', 'base'),
  });
  return oneOperatorDoc('mosaic-264', [5 * MOSAIC, 5 * MOSAIC], op);
}

export function textureCountOperator(id: string, singles: string[], layers: string[]): JsonObject {
  const inputs: JsonObject = { lib: layersInput(layers) };
  const steps: JsonObject = { uv: step('screen_uv@1'), l: step('sample@1', { tex: 'lib', uv: 'uv', lod: 0, layer: 0 }) };
  let acc = 'l';
  singles.forEach((sha, k) => {
    inputs[`t${k}`] = textureInput(sha);
    steps[`s${k}`] = step('sample@1', { tex: `t${k}`, uv: 'uv', lod: 0 });
    steps[`a${k}`] = step('add@1', { a: acc, b: `s${k}` });
    acc = `a${k}`;
  });
  steps['m'] = step('mul@1', { a: acc, b: 1 / (singles.length + 1) });
  return materialOp(id, inputs, { ...steps, ...rgbOf('m', 'base') }, { cost: { ns_per_px: 200 } });
}

export const WIDE_OP = 'wide';
export const WIDE_FETCHES = 24;
export function wideOperator(sha: string): JsonObject {
  const steps: JsonObject = { uv: step('screen_uv@1') };
  let acc = '';
  for (let k = 0; k < WIDE_FETCHES; k++) {
    steps[`o${k}`] = step('add@1', { a: 'uv', b: k / 64 });
    steps[`s${k}`] = step('sample@1', { tex: 'albedo', uv: `o${k}`, lod: 0 });
    if (k > 0) steps[`a${k}`] = step('add@1', { a: acc, b: `s${k}` });
    acc = k === 0 ? 's0' : `a${k}`;
  }
  steps['m'] = step('mul@1', { a: acc, b: 1 / WIDE_FETCHES });
  return materialOp(WIDE_OP, { albedo: textureInput(sha) }, { ...steps, ...rgbOf('m', 'base') }, { cost: { ns_per_px: 400 } });
}

export const COSTS: [string, number][] = [['cost_a', 20], ['cost_b', 10], ['cost_c', 8], ['cost_d', 4]];
export function costsDoc(id: string, size: Size): JsonObject {
  const items: Record<string, JsonObject> = { cam: ortho(size), sky: DARK_SKY };
  COSTS.forEach(([op, ns], k) => {
    items[op] = asItem(materialOp(op, {}, { v: step('const@1', { value: 0.2 + k / 8, type: 'f32' }), ...greyOf('v') }, { cost: { ns_per_px: ns } }));
    items[`${op}_paint`] = unlitWith(op);
    const w = size[0] / 100 / 4;
    items[`${op}_part`] = { kind: 'mark.box@1', params: { size: [w, size[1] / 100, 0.01] }, at: { pos: [-size[0] / 200 + w * (k + 0.5), 0, 0] }, material: `${op}_paint` };
  });
  return sceneDoc(id, size, items);
}

export const CHAIN_BODY = 200;
export function chainFunction(body: number, from = 'x'): JsonObject {
  const steps: JsonObject = { s0: step('clamp@1', { x: from, lo: 0, hi: 1 }) };
  for (let j = 1; j < body - 1; j++) steps[`s${j}`] = step('add@1', { a: `s${j - 1}`, b: 0.0001 });
  steps['y'] = step('add@1', { a: `s${body - 2}`, b: 0.0001 });
  return { about: `A chain of ${body} steps.`, ports: { in: { x: 'f32' }, out: { y: 'f32' } }, steps };
}
export interface Chain { op: JsonObject; inlined: number; written: number }
export function chainOperator(id: string, total: number, fn: string, body: number, nudge = 0.0001): Chain {
  const calls = Math.floor((total - 4) / body);
  const own = total - calls * body;
  const steps: JsonObject = { tt: step('t@1'), p0: step('clamp@1', { x: 'tt', lo: 0, hi: 1 }) };
  let prev = 'p0';
  for (let j = 1; j < own - 3; j++) { steps[`p${j}`] = step('add@1', { a: prev, b: nudge }); prev = `p${j}`; }
  for (let c = 0; c < calls; c++) { steps[`c${c}`] = step('use@1', { name: fn, x: prev }); prev = `c${c}.y`; }
  steps['v'] = step('clamp@1', { x: prev, lo: 0, hi: 1 });
  steps['base'] = step('compose@1', { x: 'v', y: 'v', z: 'v' });
  return { op: materialOp(id, {}, steps, { cost: { ns_per_px: 20_000 } }), inlined: Object.keys(steps).length - calls + calls * body, written: Object.keys(steps).length };
}
export function ownStepsOperator(id: string, count: number): JsonObject {
  const steps: JsonObject = { tt: step('t@1'), p0: step('clamp@1', { x: 'tt', lo: 0, hi: 1 }) };
  for (let j = 1; j < count - 2; j++) steps[`p${j}`] = step('add@1', { a: `p${j - 1}`, b: 0.0001 });
  steps['base'] = step('compose@1', { x: `p${count - 3}`, y: `p${count - 3}`, z: `p${count - 3}` });
  return materialOp(id, {}, steps, { cost: { ns_per_px: 5000 } });
}
export const TEN = 10;
export function tenFetchFunction(): JsonObject {
  const steps: JsonObject = {};
  for (let k = 0; k < TEN; k++) steps[`s${k}`] = step('sample@1', { tex: 'tex', uv: 'uv', lod: k % 4 });
  for (let k = 1; k < TEN; k++) steps[k === TEN - 1 ? 'y' : `a${k}`] = step('add@1', { a: k === 1 ? 's0' : `a${k - 1}`, b: `s${k}` });
  return { about: 'Ten fetches of one texture, summed.', ports: { in: { tex: 'texture', uv: 'vec2' }, out: { y: 'vec4' } }, steps };
}
export function twiceOperator(id: string, fn: string, sha: string): JsonObject {
  return materialOp(id, { albedo: textureInput(sha) }, {
    uv: step('screen_uv@1'),
    one: step('use@1', { name: fn, tex: 'albedo', uv: 'uv' }), two: step('use@1', { name: fn, tex: 'albedo', uv: 'uv' }),
    sum: step('add@1', { a: 'one.y', b: 'two.y' }), m: step('mul@1', { a: 'sum', b: 1 / (2 * TEN) }), ...rgbOf('m', 'base'),
  }, { cost: { ns_per_px: 400 } });
}
