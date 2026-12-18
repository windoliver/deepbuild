import { IDENTITY, multiply, trs, type Matrix } from '../../1988/glb.ts';
import { accessor, type Gltf, type JsonObject } from '../../423/helpers.ts';

type Rows = number[][];
const list = (g: Gltf, key: string): JsonObject[] => ((g.json[key] as JsonObject[] | undefined) ?? []);

interface Channel { node: number; path: 'translation' | 'rotation' | 'scale'; times: number[]; values: Rows; interpolation: string }

export function channelsOf(g: Gltf, animation: number): Channel[] {
  const anim = list(g, 'animations')[animation]!;
  const samplers = anim['samplers'] as JsonObject[];
  return (anim['channels'] as JsonObject[])
    .filter((c) => ['translation', 'rotation', 'scale'].includes(String((c['target'] as JsonObject)['path'])))
    .map((c) => {
      const s = samplers[c['sampler'] as number]!;
      return {
        node: (c['target'] as JsonObject)['node'] as number,
        path: (c['target'] as JsonObject)['path'] as Channel['path'],
        times: accessor(g, s['input'] as number).map((r) => r[0]!),
        values: accessor(g, s['output'] as number),
        interpolation: String(s['interpolation'] ?? 'LINEAR'),
      };
    });
}

export const spanOf = (channels: Channel[]): number => Math.max(...channels.map((c) => c.times[c.times.length - 1]!));

const lerp = (a: number[], b: number[], f: number): number[] => a.map((v, i) => v + (b[i]! - v) * f);
const normalize = (q: number[]): number[] => { const l = Math.hypot(...q); return q.map((v) => v / l); };
function slerpShorter(a: number[], b: number[], f: number): number[] {
  let d = a.reduce((s, v, i) => s + v * b[i]!, 0);
  const to = d < 0 ? b.map((v) => -v) : b;
  d = Math.abs(d);
  if (d > 1 - 1e-12) return lerp(a, to, f);
  const theta = Math.acos(Math.min(1, d));
  const s = Math.sin(theta);
  return a.map((v, i) => (v * Math.sin((1 - f) * theta) + to[i]! * Math.sin(f * theta)) / s);
}

function sampleChannel(c: Channel, t: number): number[] {
  const n = c.times.length;
  const cubic = c.interpolation === 'CUBICSPLINE';
  const value = (k: number): number[] => (cubic ? c.values[3 * k + 1]! : c.values[k]!);
  if (t <= c.times[0]!) return value(0);
  if (t >= c.times[n - 1]!) return value(n - 1);
  let k = 0;
  while (c.times[k + 1]! <= t) k++;
  const td = c.times[k + 1]! - c.times[k]!;
  const s = (t - c.times[k]!) / td;
  if (c.interpolation === 'STEP') return value(k);
  if (cubic) {
    const v0 = value(k); const b0 = c.values[3 * k + 2]!; const v1 = value(k + 1); const a1 = c.values[3 * (k + 1)]!;
    const s2 = s * s; const s3 = s2 * s;
    const p = v0.map((_, i) => (2 * s3 - 3 * s2 + 1) * v0[i]! + td * (s3 - 2 * s2 + s) * b0[i]! + (-2 * s3 + 3 * s2) * v1[i]! + td * (s3 - s2) * a1[i]!);
    return c.path === 'rotation' ? normalize(p) : p;
  }
  return c.path === 'rotation' ? slerpShorter(value(k), value(k + 1), s) : lerp(value(k), value(k + 1), s);
}

function localOf(node: JsonObject, posed: Map<string, number[]>, index: number): Matrix {
  if (Array.isArray(node['matrix'])) return (node['matrix'] as number[]).slice();
  const t = posed.get(`${index}/translation`) ?? (node['translation'] as number[] | undefined) ?? [0, 0, 0];
  const r = posed.get(`${index}/rotation`) ?? (node['rotation'] as number[] | undefined) ?? [0, 0, 0, 1];
  const s = posed.get(`${index}/scale`) ?? (node['scale'] as number[] | undefined) ?? [1, 1, 1];
  return trs(t, r, s);
}

export function worldsAt(g: Gltf, channels: Channel[], t: number, item: Matrix = IDENTITY): Map<number, Matrix> {
  const posed = new Map<string, number[]>();
  for (const c of channels) posed.set(`${c.node}/${c.path}`, sampleChannel(c, t));
  const nodes = list(g, 'nodes');
  const out = new Map<number, Matrix>();
  const walk = (i: number, parent: Matrix): void => {
    const w = multiply(parent, localOf(nodes[i]!, posed, i));
    out.set(i, w);
    for (const child of ((nodes[i]!['children'] as number[] | undefined) ?? [])) walk(child, w);
  };
  const scene = list(g, 'scenes')[(g.json['scene'] as number | undefined) ?? 0]!;
  for (const root of scene['nodes'] as number[]) walk(root, item);
  return out;
}

const applyPoint = (m: Matrix, p: number[]): number[] => [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!);

export function skinPoint(p: number[], influences: { matrix: Matrix; weight: number }[]): number[] {
  const total = influences.reduce((s, x) => s + x.weight, 0);
  const out = [0, 0, 0];
  for (const { matrix, weight } of influences) {
    const q = applyPoint(matrix, p);
    for (let i = 0; i < 3; i++) out[i]! += (weight / total) * q[i]!;
  }
  return out;
}

export const largestGap = (a: number[], b: number[]): number => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
