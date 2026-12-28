import { inflateSync } from 'node:zlib';
import type { Face, UV } from './chest.ts';

export interface Image { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function decodePng(file: Buffer): Image {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('not a PNG');
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}, not 8-bit RGB(A)`);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0; const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : filter === 4 ? x + paeth(a, b, c) : NaN;
      if (Number.isNaN(v)) throw Error(`PNG filter ${filter}`);
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!; rgba[o + 1] = line[x * channels + 1]!; rgba[o + 2] = line[x * channels + 2]!; rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}
const texel = (im: Image, i: number, j: number): number[] => Array.from(im.rgba.subarray((j * im.width + i) * 4, (j * im.width + i) * 4 + 4));

export function chartTexels(faces: Face[], size: number): Uint8Array {
  const inside = new Uint8Array(size * size);
  for (const f of faces) {
    const [a, b, c] = f.uv.map(([u, v]) => [u * size, v * size] as const) as [readonly [number, number], readonly [number, number], readonly [number, number]];
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (area === 0) continue;
    const lo = (k: 0 | 1) => Math.max(0, Math.floor(Math.min(a[k], b[k], c[k]) - 0.5));
    const hi = (k: 0 | 1) => Math.min(size - 1, Math.ceil(Math.max(a[k], b[k], c[k]) - 0.5));
    for (let j = lo(1); j <= hi(1); j++) for (let i = lo(0); i <= hi(0); i++) {
      const x = i + 0.5; const y = j + 0.5;
      const w0 = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area;
      const w1 = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 >= 0 && w1 >= 0 && w2 >= 0) inside[j * size + i] = 1;
    }
  }
  return inside;
}

export interface PaddingReading { chart: number; padded: number; transparentChart: string[]; wrong: string[] }
export function paddingAgainstNearestChartTexel(im: Image, inside: Uint8Array, padding: number): PaddingReading {
  const size = im.width;
  const near = new Uint8Array(size * size);
  const reading: PaddingReading = { chart: 0, padded: 0, transparentChart: [], wrong: [] };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    if (!inside[j * size + i]) continue;
    reading.chart++;
    if (texel(im, i, j)[3] !== 255) reading.transparentChart.push(`(${i}, ${j}) is ${texel(im, i, j).join(', ')}`);
    for (let y = Math.max(0, j - padding); y <= Math.min(size - 1, j + padding); y++) for (let x = Math.max(0, i - padding); x <= Math.min(size - 1, i + padding); x++) near[y * size + x] = 1;
  }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    if (!near[j * size + i] || inside[j * size + i]) continue;
    let best = Infinity; let bi = -1; let bj = -1;
    for (let y = Math.max(0, j - padding); y <= Math.min(size - 1, j + padding); y++) for (let x = Math.max(0, i - padding); x <= Math.min(size - 1, i + padding); x++) {
      if (!inside[y * size + x]) continue;
      const d = (x - i) ** 2 + (y - j) ** 2;
      if (d < best) { best = d; bi = x; bj = y; }
    }
    if (best > padding * padding) continue;
    reading.padded++;
    const got = texel(im, i, j); const want = texel(im, bi, bj);
    if (got.some((v, c) => v !== want[c])) reading.wrong.push(`base_color texel (${i}, ${j}), ${Math.sqrt(best).toFixed(2)} px outside a chart, is ${got.join(', ')}; its nearest chart texel (${bi}, ${bj}) is ${want.join(', ')}`);
  }
  return reading;
}

const srgbCode = (x: number): number => { const c = Math.min(1, Math.max(0, x)); return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055); };
const linear = (code: number): number => { const c = code / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export interface Mip { size: number; px: Float64Array }
export function mips(im: Image, levels: number): Mip[] {
  const first = new Float64Array(im.width * im.width * 4);
  for (let k = 0; k < im.rgba.length; k++) first[k] = k % 4 === 3 ? im.rgba[k]! / 255 : linear(im.rgba[k]!);
  const out: Mip[] = [{ size: im.width, px: first }];
  for (let m = 1; m < levels; m++) {
    const prev = out[m - 1]!; const s = prev.size / 2; const px = new Float64Array(s * s * 4);
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) for (let c = 0; c < 4; c++) {
      const at = (x: number, y: number) => prev.px[(y * prev.size + x) * 4 + c]!;
      px[(j * s + i) * 4 + c] = (at(2 * i, 2 * j) + at(2 * i + 1, 2 * j) + at(2 * i, 2 * j + 1) + at(2 * i + 1, 2 * j + 1)) / 4;
    }
    out.push({ size: s, px });
  }
  return out;
}
function bilinear(mip: Mip, [u, v]: UV): number[] {
  const s = mip.size;
  const x = u * s - 0.5; const y = v * s - 0.5;
  const x0 = Math.floor(x); const y0 = Math.floor(y); const fx = x - x0; const fy = y - y0;
  const clamp = (k: number) => Math.min(s - 1, Math.max(0, k));
  const at = (i: number, j: number, c: number) => mip.px[(clamp(j) * s + clamp(i)) * 4 + c]!;
  return [0, 1, 2, 3].map((c) => {
    const lin = (at(x0, y0, c) * (1 - fx) + at(x0 + 1, y0, c) * fx) * (1 - fy) + (at(x0, y0 + 1, c) * (1 - fx) + at(x0 + 1, y0 + 1, c) * fx) * fy;
    return c === 3 ? lin * 255 : srgbCode(lin);
  });
}
const change = (a: number[], b: number[]): number => Math.max(...a.map((v, c) => Math.abs(v - b[c]!)));
const lerp = (a: UV, b: UV, t: number): UV => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

export interface Edge { faces: [number, number]; ends: [string, string]; uvA: [UV, UV]; uvB: [UV, UV] }
export interface Atlas { chartOf: number[]; seams: Edge[]; inner: Map<number, Edge[]> }
export function atlasOf(faces: Face[]): Atlas {
  const parent = faces.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
  const byVertex = new Map<string, number>();
  faces.forEach((f, i) => f.corners.forEach((c) => {
    const key = `${f.item}/${f.primitive}/${c}`;
    const other = byVertex.get(key);
    if (other === undefined) byVertex.set(key, i); else parent[root(i)] = root(other);
  }));
  const chartOf = faces.map((_, i) => root(i));
  const byEdge = new Map<string, { face: number; ends: [string, string]; uv: [UV, UV] }[]>();
  faces.forEach((f, i) => [[0, 1], [1, 2], [2, 0]].forEach(([p, q]) => {
    const ends = [f.pos[p!]!.join(','), f.pos[q!]!.join(',')] as [string, string];
    const flip = ends[0] > ends[1];
    const sorted: [string, string] = flip ? [ends[1], ends[0]] : ends;
    const uv: [UV, UV] = flip ? [f.uv[q!]!, f.uv[p!]!] : [f.uv[p!]!, f.uv[q!]!];
    const key = sorted.join(' | ');
    byEdge.set(key, [...(byEdge.get(key) ?? []), { face: i, ends: sorted, uv }]);
  }));
  const seams: Edge[] = [];
  const inner = new Map<number, Edge[]>();
  for (const sides of byEdge.values()) {
    if (sides.length !== 2) continue;
    const [a, b] = sides as [typeof sides[0], typeof sides[0]];
    const edge: Edge = { faces: [a.face, b.face], ends: a.ends, uvA: a.uv, uvB: b.uv };
    const same = a.uv.every((p, k) => p[0] === b.uv[k]![0] && p[1] === b.uv[k]![1]);
    if (!same) { seams.push(edge); continue; }
    const chart = chartOf[a.face]!;
    inner.set(chart, [...(inner.get(chart) ?? []), edge]);
  }
  return { chartOf, seams, inner };
}

export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SeamRow { seam: string; mip: number; across: number; nonSeam: number }
export function seamsAgainstNonSeamEdges(levels: Mip[], atlas: Atlas, points: number, seed: number): { rows: SeamRow[]; wrong: string[]; unmeasured: string[] } {
  const random = seeded(seed);
  const rows: SeamRow[] = [];
  const wrong: string[] = [];
  const unmeasured: string[] = [];
  for (const seam of atlas.seams) {
    const ts = Array.from({ length: points }, () => 0.1 + 0.8 * random());
    const charts = [...new Set(seam.faces.map((f) => atlas.chartOf[f]!))];
    const inner = charts.flatMap((c) => atlas.inner.get(c) ?? []);
    const name = `the seam ${seam.ends.join(' – ')} between charts ${charts.join(' and ')}`;
    if (!inner.length) { unmeasured.push(`${name}: neither chart has a non-seam edge`); continue; }
    levels.forEach((mip, m) => {
      let across = 0;
      for (const t of ts) across = Math.max(across, change(bilinear(mip, lerp(seam.uvA[0], seam.uvA[1], t)), bilinear(mip, lerp(seam.uvB[0], seam.uvB[1], t))));
      let nonSeam = 0;
      for (const e of inner) {
        const [p, q] = e.uvA;
        const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const oneMipTexel: UV = [(-(q[1] - p[1]) / len) * (1 / mip.size), ((q[0] - p[0]) / len) * (1 / mip.size)];
        for (const t of ts) {
          const c = lerp(p, q, t);
          nonSeam = Math.max(nonSeam, change(bilinear(mip, [c[0] - oneMipTexel[0], c[1] - oneMipTexel[1]]), bilinear(mip, [c[0] + oneMipTexel[0], c[1] + oneMipTexel[1]])));
        }
      }
      rows.push({ seam: name, mip: m, across, nonSeam });
      if (across > nonSeam) wrong.push(`base_color at mip ${m}: ${name} differs by ${across.toFixed(2)} codes between its two sides, more than the ${nonSeam.toFixed(2)} across a non-seam edge of the same chart`);
    });
  }
  return { rows, wrong, unmeasured };
}
