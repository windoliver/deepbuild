import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FX_DIR, RESOLUTION_INPUT, TIME_INPUT, clone, param, type Dialect, type JsonObject } from './helpers.ts';

export const source = (...lines: string[]): string => `${lines.join('\n')}\n`;
export const lineCount = (text: string): number => text.split('\n').length - 1;

export const LEVELS_CLAMP_LINE = 7;
export const LEVELS_WGSL = source(
  '// fx.levels@1 in the WGSL subset: the same operations, in the same order, as fx@1\'s graph.',
  'fn pass(i: In) -> Out {',
  '  let c = textureSampleLevel(src, src_sampler, i.screen_uv, 0.0);',
  '  let a = c.a;',
  '  let rgb = c.rgb / max(a, 1e-6);',
  '  let span = max(i.in_white - i.in_black, 1e-6);',
  '  let x = clamp((rgb - vec3<f32>(i.in_black)) / span, vec3<f32>(0.0), vec3<f32>(1.0));',
  '  let y = mix(vec3<f32>(i.out_black), vec3<f32>(i.out_white), x);',
  '  return Out(vec4<f32>(y * a, a));',
  '}',
);
export function fxLevels(): JsonObject {
  const pack = JSON.parse(readFileSync(join(FX_DIR, 'pack.json'), 'utf8')) as { operators: Record<string, JsonObject> };
  return clone(pack.operators['fx.levels@1']!);
}
export const LEVELS_FIXTURE = { size: [64, 32] as [number, number] };
export function levelsFixturePixel(x: number, y: number): [number, number, number, number] {
  const k = Math.floor(x / 8);
  if (y < 16) { const v = Math.round((k * 255) / 7); return [v, v, v, 255]; }
  const colors: [number, number, number, number][] = [[230, 40, 30, 255], [40, 200, 60, 255], [30, 70, 220, 255], [240, 200, 40, 255], [120, 60, 160, 128], [20, 20, 20, 255], [250, 250, 250, 200], [90, 140, 150, 255]];
  return colors[k]!;
}

export const SECRET_IDENTIFIERS = ['secret_ramp', 'ramp_arg', 'knee_value', 'ramped_level'];
export const SECRET_WGSL = source(
  'fn secret_ramp(ramp_arg: f32) -> f32 {',
  '  let knee_value = clamp(ramp_arg * 1.5 - 0.25, 0.0, 1.0);',
  '  return knee_value * knee_value;',
  '}',
  'fn pass(i: In) -> Out {',
  '  let ramped_level = secret_ramp(i.screen_uv.x);',
  '  return Out(vec4<f32>(ramped_level, ramped_level, ramped_level, 1.0));',
  '}',
);

export const LOOP_LINE = 7;
export const LOOP_COLUMN = 3;
export const LOOP_WGSL = source(
  '// A pass whose loop has no count fixed at check:',
  '// v starts at its input and grows until it passes 1.',
  'fn pass(i: In) -> Out {',
  '  var v = i.v0;',
  '  v = v * 1.5;',
  '  v = v + 0.25;',
  '  loop { if v > 1.0 { break; } }',
  '  return Out(vec4<f32>(v, v, v, 1.0));',
  '}',
);
export const UNBOUNDED_LINE = 4;
export const UNBOUNDED_WGSL = source(
  'fn pass(i: In) -> Out {',
  '  let n = u32(textureSampleLevel(counts, counts_sampler, i.screen_uv, 0.0).x * 8.0);',
  '  var acc = 0.0;',
  '  for (var k = 0u; k < n; k++) {',
  '    acc = acc + 0.125;',
  '  }',
  '  return Out(vec4<f32>(acc, acc, acc, 1.0));',
  '}',
);
export const BINDING_LINE = 1;
export const BINDING_WGSL = source(
  '@group(3) @binding(0) var<storage> x: array<u32>;',
  'fn pass(i: In) -> Out {',
  '  let v = f32(x[0]) / 255.0;',
  '  return Out(vec4<f32>(v, v, v, 1.0));',
  '}',
);
export const ATOMIC_LINE = 2;
export const ATOMIC_WGSL = source(
  'fn compute(i: In) {',
  '  let before = atomicAdd(&counts[0], 1u);',
  '  atomicMax(&counts[1], before);',
  '}',
);

export const F32_MUL_LINE = 12;
export const F32_MUL_WGSL = source(
  '// Integers all the way, but for one f32 multiply of two values',
  '// that arrive as bits: the source\'s one f32 operation.',
  'fn compute(i: In) {',
  '  let e = i.element;',
  '  let h = e * 2654435761u;',
  '  let k = (h >> 16u) ^ h;',
  '  let m = k & 1023u;',
  '  let w = m + i.scale;',
  '  let fa = bitcast<f32>(w);',
  '  let fb = bitcast<f32>(m);',
  '  let g = w ^ m;',
  '  let p = fa * fb;',
  '  out[e] = bitcast<u32>(p) ^ g;',
  '}',
);
export const INTEGER_WGSL = source(
  'fn compute(i: In) {',
  '  let e = i.element;',
  '  let h = e * 2654435761u;',
  '  let k = (h >> 16u) ^ h;',
  '  let m = k & 1023u;',
  '  let w = m + i.scale;',
  '  let g = w ^ m;',
  '  out[e] = g ^ k;',
  '}',
);
export const SCALE_INPUT = param('scale', 'u32', [0, 1024], 7);
export const U32_OUT = { out: { storage: { type: 'u32', count: 64 } } };

export const SAMPLE_LINE = 9;
const parallax = (line9: string): string => source(
  '// Parallax: march the height map along depth until the surface is under the ray.',
  'fn material(i: In) -> Out {',
  '  let base = clamp(i.uv0, vec2<f32>(0.0), vec2<f32>(1.0));',
  '  let dx = dpdx(base);',
  '  let dy = dpdy(base);',
  '  var uv = base;',
  '  var h = 1.0;',
  '  for (var k = 0; k < 16; k++) {',
  line9,
  '    if (h < f32(k) / 16.0) { break; }',
  '    uv = uv + vec2<f32>(0.01, 0.0) * i.depth;',
  '  }',
  '  return Out(vec3<f32>(h, h, h));',
  '}',
);
export const PARALLAX_IMPLICIT_WGSL = parallax('    h = textureSample(height, height_sampler, uv).x;');
export const PARALLAX_GRAD_WGSL = parallax('    h = textureSampleGrad(height, height_sampler, uv, dx, dy).x;');

export const IF_LINE = 4;
export const SELECT_WGSL = source(
  '// if and else on a value input: c is a above 0.5 and b below.',
  'fn pass(i: In) -> Out {',
  '  var c = i.b;',
  '  if (i.x > 0.5) { c = i.a; } else { c = i.b; }',
  '  return Out(c);',
  '}',
);
export const SELECT_A = [0.2, 0.4, 0.6, 1];
export const SELECT_B = [0.9, 0.1, 0.3, 1];
export const selectInputs = (x: number): JsonObject => ({
  x: param('x', 'f32', [0, 1], x), a: param('a', 'vec4', [0, 1], SELECT_A), b: param('b', 'vec4', [0, 1], SELECT_B),
});
export const SELECT_GRAPH: JsonObject = {
  steps: { cond: { op: 'gt@1', args: { a: 'x', b: 0.5 } }, out: { op: 'select@1', args: { f: 'b', t: 'a', cond: 'cond' } } },
};

export const AS_WRITTEN_CLAMP_LINE = 5;
export const AS_WRITTEN_STATEMENT_LINES = [2, 3, 4, 5, 6, 7];
export const AS_WRITTEN_WGSL = source(
  'fn pass(i: In) -> Out {',
  '  let u = i.screen_uv.x;',
  '  let w = i.screen_uv.y;',
  '  let v = u * 3.0 - 1.0;',
  '  let c = clamp(v, 0.0, 1.0);',
  '  let s = sin(w * 6.2831853) * 0.5 + 0.5;',
  '  return Out(vec4<f32>(c, c * s, 1.0 - c, 1.0));',
  '}',
);

export const MIXED_LINE = 7;
export const precedenceWgsl = (expr: string): string => source(
  '// A pack operator over three u32 inputs: m mixes',
  '// two binary operators as line 7 writes them.',
  'fn pass(i: In) -> Out {',
  '  let a = i.a;',
  '  let b = i.b;',
  '  let c = i.c;',
  `  let m = ${expr};`,
  '  let v = f32(m) / 255.0;',
  '  return Out(vec4<f32>(v, v, v, 1.0));',
  '}',
);
export const ABC_INPUTS: JsonObject = { a: param('a', 'u32', [1, 255], 200), b: param('b', 'u32', [1, 255], 3), c: param('c', 'u32', [1, 255], 5) };

export interface Words { D: string; V2: string; V3: string; C: string; TIME: string; RES: string }
const WORDS: Record<Dialect, Words> = {
  glsl: { D: 'float ', V2: 'vec2', V3: 'vec3', C: 'coord', TIME: 'time', RES: 'resolution' },
  wgsl: { D: 'let ', V2: 'vec2<f32>', V3: 'vec3<f32>', C: 'vec2<f32>(i.pixel)', TIME: 'i.time', RES: 'i.resolution' },
};
const VEC2_DECL: Record<Dialect, string> = { glsl: 'vec2 ', wgsl: 'let ' };
export function twin(d: Dialect, body: (w: Words, v2: string) => string[]): string {
  const w = WORDS[d];
  const lines = body(w, VEC2_DECL[d]).map((l) => `  ${l}`);
  if (d === 'glsl') {
    return source('uniform float time;', 'uniform vec2 resolution;', 'void mainImage(out vec4 color, in vec2 coord) {', ...lines, '  color = vec4(r, g, b, 1.0);', '}');
  }
  return source('// The WGSL twin of a GLSL pass.', '// Its In holds time, resolution and pixel.', 'fn pass(i: In) -> Out {', ...lines, '  return Out(vec4<f32>(r, g, b, 1.0));', '}');
}
export const TWIN_INPUTS: JsonObject = { time: TIME_INPUT, resolution: RESOLUTION_INPUT };
type Body = (w: Words, v2: string) => string[];
const plasma = (a: number, b: number): Body => (w, v2) => [
  `${v2}p = ${w.C} / max(${w.RES}.y, 1.0);`,
  `${w.D}v = sin(p.x * ${a.toFixed(1)} + ${w.TIME}) + sin(p.y * ${b.toFixed(1)} + ${w.TIME} * 0.5) + sin((p.x + p.y) * ${(a / 2).toFixed(2)});`,
  `${w.D}r = 0.5 + 0.5 * sin(v * 3.14159);`,
  `${w.D}g = 0.5 + 0.5 * sin(v * 3.14159 + 2.094);`,
  `${w.D}b = 0.5 + 0.5 * sin(v * 3.14159 + 4.188);`,
];
const rings = (f: number, cx: number, cy: number): Body => (w, v2) => [
  `${v2}p = ${w.C} / max(${w.RES}.y, 1.0) - ${w.V2}(${cx.toFixed(2)}, ${cy.toFixed(2)});`,
  `${w.D}d = length(p);`,
  `${w.D}r = 0.5 + 0.5 * cos(d * ${f.toFixed(1)} - ${w.TIME} * 2.0);`,
  `${w.D}g = r * 0.6;`,
  `${w.D}b = 1.0 - r;`,
];
const valueNoise = (s: number): Body => (w, v2) => [
  `${v2}p = ${w.C} / max(${w.RES}.y, 1.0) * ${s.toFixed(1)};`,
  `${v2}i0 = floor(p);`,
  `${v2}f = fract(p);`,
  `${v2}u = f * f * (3.0 - 2.0 * f);`,
  `${w.D}h00 = fract(sin(dot(i0, ${w.V2}(127.1, 311.7))) * 43758.5453);`,
  `${w.D}h10 = fract(sin(dot(i0 + ${w.V2}(1.0, 0.0), ${w.V2}(127.1, 311.7))) * 43758.5453);`,
  `${w.D}h01 = fract(sin(dot(i0 + ${w.V2}(0.0, 1.0), ${w.V2}(127.1, 311.7))) * 43758.5453);`,
  `${w.D}h11 = fract(sin(dot(i0 + ${w.V2}(1.0, 1.0), ${w.V2}(127.1, 311.7))) * 43758.5453);`,
  `${w.D}r = mix(mix(h00, h10, u.x), mix(h01, h11, u.x), u.y);`,
  `${w.D}g = r;`,
  `${w.D}b = r;`,
];
const field = (x: number, y: number, rad: number): Body => (w, v2) => [
  `${v2}p = (${w.C} - 0.5 * ${w.RES}) / max(${w.RES}.y, 1.0);`,
  `${w.D}c = length(p - ${w.V2}(${x.toFixed(2)}, ${y.toFixed(2)})) - ${rad.toFixed(2)};`,
  `${v2}q = abs(p - ${w.V2}(${(-x).toFixed(2)}, ${(-y).toFixed(2)})) - ${w.V2}(0.18, 0.12);`,
  `${w.D}bx = length(max(q, ${w.V2}(0.0, 0.0))) + min(max(q.x, q.y), 0.0);`,
  `${w.D}d = min(c, bx);`,
  `${w.D}r = 1.0 - smoothstep(0.0, 0.01, d);`,
  `${w.D}g = r * 0.7 + 0.1;`,
  `${w.D}b = 0.3 + 0.7 * abs(sin(d * 40.0));`,
];
const checker = (s: number): Body => (w, v2) => [
  `${v2}p = floor(${w.C} / ${s.toFixed(1)});`,
  `${w.D}r = fract((p.x + p.y) * 0.5) * 2.0;`,
  `${w.D}g = r * 0.8 + 0.1;`,
  `${w.D}b = 1.0 - r * 0.5;`,
];
export const TWINS: { name: string; body: Body }[] = [
  { name: 'plasma-a', body: plasma(10, 8) }, { name: 'plasma-b', body: plasma(6, 14) }, { name: 'plasma-c', body: plasma(16, 4) }, { name: 'plasma-d', body: plasma(3, 3) },
  { name: 'rings-a', body: rings(40, 0.5, 0.5) }, { name: 'rings-b', body: rings(25, 0.2, 0.8) }, { name: 'rings-c', body: rings(60, 1.0, 0.3) }, { name: 'rings-d', body: rings(12, 0.0, 0.0) },
  { name: 'value-noise-a', body: valueNoise(4) }, { name: 'value-noise-b', body: valueNoise(9) }, { name: 'value-noise-c', body: valueNoise(17) }, { name: 'value-noise-d', body: valueNoise(31) },
  { name: 'field-a', body: field(0.2, 0.1, 0.25) }, { name: 'field-b', body: field(-0.3, 0.05, 0.15) }, { name: 'field-c', body: field(0.1, -0.2, 0.3) }, { name: 'field-d', body: field(0.0, 0.0, 0.1) },
  { name: 'checker-a', body: checker(4) }, { name: 'checker-b', body: checker(8) }, { name: 'checker-c', body: checker(13) }, { name: 'checker-d', body: checker(32) },
];

export const MOD_LINE = 6;
export const MOD_CONSTANT_LINE = 7;
export const MOD_SEED = 205;
export const MOD_GLSL = source(
  'void mainImage(out vec4 color, in vec2 coord) {',
  `  uint h = (uint(coord.x) + ${MOD_SEED}u) * 2654435761u;`,
  '  h = (h ^ (h >> 15u)) * 2246822519u;',
  '  float x = float(int(h >> 16u) - 32768) / 4096.0;',
  '  float y = 0.0625 + float(h % 3000u) / 1024.0;',
  '  float m = mod(x, y);',
  '  float k = mod(-1.0, 3.0);',
  '  color = vec4(m, k, x, 1.0);',
  '}',
);
export function modInputs(k: number): { x: number; y: number } {
  let h = Math.imul((k + MOD_SEED) >>> 0, 2654435761) >>> 0;
  h = Math.imul((h ^ (h >>> 15)) >>> 0, 2246822519) >>> 0;
  return { x: ((h >>> 16) - 32768) / 4096, y: 0.0625 + (h % 3000) / 1024 };
}

export interface Refusal { name: string; text: string; lines: number[]; construct: RegExp; inputs: JsonObject }
export const WHILE_LINE = 5;
export const GLSL_REFUSALS: Refusal[] = [
  {
    name: 'while', lines: [WHILE_LINE], construct: /while/, inputs: { time: TIME_INPUT }, text: source(
      'uniform float time;',
      'void mainImage(out vec4 color, in vec2 coord) {',
      '  float v = fract(time);',
      '  int n = 0;',
      '  while (v < 1.0) { v = v * 2.0 + 0.01; n = n + 1; }',
      '  color = vec4(v, float(n) / 64.0, 0.0, 1.0);',
      '}',
    ),
  },
  {
    name: 'a for bound by an input whose max is 100', lines: [4], construct: /for/, inputs: { steps: param('steps', 'f32', [0, 100], 10) }, text: source(
      'uniform float steps;',
      'void mainImage(out vec4 color, in vec2 coord) {',
      '  float acc = 0.0;',
      '  for (int k = 0; k < int(steps); k++) {',
      '    acc = acc + 0.01;',
      '  }',
      '  color = vec4(acc, acc, acc, 1.0);',
      '}',
    ),
  },
  {
    name: 'a uniform the operator does not declare', lines: [1], construct: /gain/, inputs: {}, text: source(
      'uniform float gain;',
      'void mainImage(out vec4 color, in vec2 coord) {',
      '  color = vec4(gain, gain, gain, 1.0);',
      '}',
    ),
  },
  {
    name: 'a sampler the operator does not declare', lines: [1], construct: /noise_map/, inputs: {}, text: source(
      'uniform sampler2D noise_map;',
      'void mainImage(out vec4 color, in vec2 coord) {',
      '  color = texture(noise_map, coord / 64.0);',
      '}',
    ),
  },
  {
    name: '#extension', lines: [1], construct: /extension/, inputs: {}, text: source(
      '#extension GL_OES_standard_derivatives : enable',
      'void mainImage(out vec4 color, in vec2 coord) {',
      '  color = vec4(1.0, 0.0, 0.0, 1.0);',
      '}',
    ),
  },
  {
    name: 'recursion', lines: [1, 2], construct: /fall/, inputs: {}, text: source(
      'float fall(float x) {',
      '  return x < 0.01 ? x : fall(x * 0.5);',
      '}',
      'void mainImage(out vec4 color, in vec2 coord) {',
      '  float v = fall(coord.x);',
      '  color = vec4(v, v, v, 1.0);',
      '}',
    ),
  },
  {
    name: 'a derivative under divergent flow', lines: [7], construct: /dFdx/, inputs: { time: TIME_INPUT }, text: source(
      'uniform float time;',
      'void mainImage(out vec4 color, in vec2 coord) {',
      '  float h = fract(coord.x / 16.0 + time);',
      '  float acc = 0.0;',
      '  for (int k = 0; k < 8; k++) {',
      '    if (h > 0.5) { break; }',
      '    acc = acc + dFdx(h);',
      '    h = h + 0.1;',
      '  }',
      '  color = vec4(acc, acc, acc, 1.0);',
      '}',
    ),
  },
];

export const TEXTURE_LINE = 6;
export const fetchesGlsl = (n: number): string => source(
  'uniform sampler2D src;',
  'void mainImage(out vec4 color, in vec2 coord) {',
  '  vec2 uv = coord / 64.0;',
  '  vec4 acc = vec4(0.0);',
  `  for (int k = 0; k < ${n}; k++) {`,
  '    acc = acc + texture(src, uv + vec2(float(k) / 64.0, 0.0));',
  '  }',
  `  color = acc / ${n.toFixed(1)};`,
  '}',
);
export const fetchesWgsl = (n: number): string => source(
  'fn pass(i: In) -> Out {',
  '  let uv = vec2<f32>(i.pixel) / 64.0;',
  '  var acc = vec4<f32>(0.0);',
  `  for (var k = 0; k < ${n}; k++) {`,
  '    acc = acc + textureSample(src, src_sampler, uv + vec2<f32>(f32(k) / 64.0, 0.0));',
  '  }',
  `  return Out(acc / ${n.toFixed(1)});`,
  '}',
);
export const SHADE_GLSL = source(
  'uniform sampler2D shade;',
  'void mainImage(out vec4 color, in vec2 coord) {',
  '  color = texture(shade, coord / 64.0);',
  '}',
);
export const SHADE_INPUT = param('shade', 'f32', [0, 1], 0.5);

export const LONG_LINES = 300;
export function longWgsl(seed: number): string {
  const helpers = Array.from({ length: 6 }, (_, h) => [
    `fn h${h}(x: f32) -> f32 {`,
    '  let v0 = x * 0.9999 + 0.0001;',
    ...Array.from({ length: 44 }, (_, k) => `  let v${k + 1} = v${k} * ${(0.9999 - (seed % 7) / 100000).toFixed(6)} + ${((h + 1) * 0.0001).toFixed(4)};`),
    '  return v44;',
    '}',
  ]).flat();
  return source(
    '// Six helpers of 45 steps each, called in a chain:',
    '// 300 lines for the lowering\'s budget.',
    ...helpers,
    'fn pass(i: In) -> Out {',
    '  let a0 = h0(i.screen_uv.x);',
    ...Array.from({ length: 5 }, (_, k) => `  let a${k + 1} = h${k + 1}(a${k});`),
    '  let s = a5 * 0.5 + 0.25;',
    '  return Out(vec4<f32>(s, s, s, 1.0));',
    '}',
  );
}
