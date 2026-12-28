import { inflateSync } from 'node:zlib';

export type V3 = [number, number, number];
export type Rgb = [number, number, number];

export interface Pinhole { position: V3; target: V3; fov: number; size: [number, number] }

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };

export function project(cam: Pinhole, p: V3): [number, number] {
  const f = unit(sub(cam.target, cam.position));
  const r = unit(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const focal = Math.max(...cam.size) / 2 / Math.tan((cam.fov * Math.PI) / 360);
  const d = sub(p, cam.position); const z = dot(d, f);
  return [cam.size[0] / 2 + (focal * dot(d, r)) / z, cam.size[1] / 2 - (focal * dot(d, u)) / z];
}

export interface Plane { width: number; height: number; data: Float64Array }

export function mips(p: Plane): Plane[] {
  const out = [p];
  while (out.at(-1)!.width > 1 || out.at(-1)!.height > 1) {
    const a = out.at(-1)!; const w = Math.max(1, a.width >> 1); const h = Math.max(1, a.height >> 1);
    const data = new Float64Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
      let s = 0;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const sx = Math.min(2 * x + dx, a.width - 1); const sy = Math.min(2 * y + dy, a.height - 1);
        s += a.data[(sy * a.width + sx) * 3 + c]!;
      }
      data[(y * w + x) * 3 + c] = s / 4;
    }
    out.push({ width: w, height: h, data });
  }
  return out;
}

function bilinear(p: Plane, u: number, v: number): Rgb {
  const x = u * p.width - 0.5; const y = v * p.height - 0.5;
  const x0 = Math.floor(x); const y0 = Math.floor(y); const fx = x - x0; const fy = y - y0;
  const at = (xx: number, yy: number, c: number): number =>
    p.data[(Math.min(Math.max(yy, 0), p.height - 1) * p.width + Math.min(Math.max(xx, 0), p.width - 1)) * 3 + c]!;
  const one = (c: number): number => (at(x0, y0, c) * (1 - fx) + at(x0 + 1, y0, c) * fx) * (1 - fy) + (at(x0, y0 + 1, c) * (1 - fx) + at(x0 + 1, y0 + 1, c) * fx) * fy;
  return [one(0), one(1), one(2)];
}

export function trilinear(chain: Plane[], u: number, v: number, level: number): Rgb {
  const l = Math.min(Math.max(level, 0), chain.length - 1);
  const l0 = Math.floor(l); const f = l - l0;
  const a = bilinear(chain[l0]!, u, v);
  if (f === 0 || l0 + 1 >= chain.length) return a;
  const b = bilinear(chain[l0 + 1]!, u, v);
  return [0, 1, 2].map((c) => a[c]! * (1 - f) + b[c]! * f) as Rgb;
}

export function roughLevel(size: [number, number], roughness: number, ior: number): number {
  const side = Math.max(size[0], size[1]);
  const l = Math.log2(side) * roughness * Math.min(Math.max(2 * ior - 2, 0), 1);
  return Math.max(-Math.log2(2 ** -l + 2 / side), 0);
}

export const tapSpacing = (level: number): number => ((2 ** level - 1) * 3) / 8;

export function roughRead(chain: Plane[], x: number, y: number, level: number): Rgb {
  const { width, height } = chain[0]!;
  const step = tapSpacing(level);
  const read = Math.max(level - 2, 0);
  const weights = [1, 2, 1];
  const sum: Rgb = [0, 0, 0];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const w = (weights[i]! * weights[j]!) / 16;
    const s = trilinear(chain, (x + (i - 1) * step) / width, (y + (j - 1) * step) / height, read);
    for (let c = 0; c < 3; c++) sum[c] = sum[c]! + w * s[c]!;
  }
  return sum;
}

const srgb = (x: number): number => { const c = Math.min(Math.max(x, 0), 1); return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; };
export const code = (x: number): number => Math.round(srgb(x) * 255);

export interface Image { width: number; height: number; rgba: Uint8Array }

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function decodePng(file: Uint8Array): Image {
  const buf = Buffer.from(file);
  if (!buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('not a PNG');
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < buf.length) {
    const len = buf.readUInt32BE(at); const type = buf.toString('latin1', at + 4, at + 8); const body = buf.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  const channels = ({ 2: 3, 6: 4 } as Record<number, number>)[color];
  if (depth !== 8 || channels === undefined || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}`);
  const stride = width * channels;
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
    for (let x = 0; x < width; x++) rgba.set([line[x * channels]!, line[x * channels + 1]!, line[x * channels + 2]!, channels === 4 ? line[x * channels + 3]! : 255], (y * width + x) * 4);
    previous = line;
  }
  return { width, height, rgba };
}
