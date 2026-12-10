import type { Converted } from './helpers.ts';
import { writeGlb, type Vec3 } from './glb.ts';

export interface Polygon { index: number; points: number[]; surface: string }
export interface Layer { number: number; name: string; points: Vec3[]; polygons: Polygon[] }
export interface Lwo { form: string; layers: Layer[]; surfaces: Map<string, Vec3> }

const DEFAULT_SURFACE = 'Default';
const DEFAULT_COLOUR: Vec3 = [0.78431, 0.78431, 0.78431];

function zeroTerminated(b: Buffer, at: number): [string, number] {
  let end = at;
  while (end < b.length && b[end] !== 0) end += 1;
  const length = end - at + 1;
  return [b.toString('latin1', at, end), at + length + (length % 2)];
}

function index(b: Buffer, at: number): [number, number] {
  return b[at] === 0xff ? [b.readUInt32BE(at) & 0x00ffffff, at + 4] : [b.readUInt16BE(at), at + 2];
}

function colourOf(b: Buffer, sizeBytes: 2 | 4): Vec3 {
  for (let at = 0; at + 4 + sizeBytes <= b.length;) {
    const id = b.toString('latin1', at, at + 4);
    const size = sizeBytes === 2 ? b.readUInt16BE(at + 4) : b.readUInt32BE(at + 4);
    const body = b.subarray(at + 4 + sizeBytes, at + 4 + sizeBytes + size);
    if (id === 'COLR' && body.length >= 12) return [body.readFloatBE(0), body.readFloatBE(4), body.readFloatBE(8)];
    at += 4 + sizeBytes + size + (size % 2);
  }
  return DEFAULT_COLOUR;
}

export function readLwo(bytes: Uint8Array): Lwo {
  const b = Buffer.from(bytes);
  if (b.length < 12 || b.toString('latin1', 0, 4) !== 'FORM') throw Error('it is not an IFF FORM');
  const form = b.toString('latin1', 8, 12);
  if (form !== 'LWO2' && form !== 'LWO3') throw Error(`it is a ${form} FORM, where this tool reads LWO2 and LWO3`);
  const end = 8 + b.readUInt32BE(4);
  if (end > b.length) throw Error(`its FORM says ${end - 8} bytes and it holds ${b.length - 8}`);
  const tags: string[] = [];
  const layers: Layer[] = [];
  const surfaces = new Map<string, Vec3>();
  let last: Polygon[] = [];
  const current = (): Layer => {
    if (!layers.length) layers.push({ number: 0, name: '', points: [], polygons: [] });
    return layers.at(-1)!;
  };
  for (let at = 12; at + 8 <= end;) {
    const id = b.toString('latin1', at, at + 4);
    const size = b.readUInt32BE(at + 4);
    const body = b.subarray(at + 8, at + 8 + size);
    at += 8 + size + (size % 2);
    if (id === 'TAGS') {
      for (let k = 0; k < body.length;) { const [tag, next] = zeroTerminated(body, k); tags.push(tag); k = next; }
    } else if (id === 'LAYR') {
      layers.push({ number: body.readUInt16BE(0), name: zeroTerminated(body, 16)[0], points: [], polygons: [] });
    } else if (id === 'PNTS') {
      const layer = current();
      for (let k = 0; k + 12 <= body.length; k += 12) layer.points.push([body.readFloatBE(k), body.readFloatBE(k + 4), body.readFloatBE(k + 8)]);
    } else if (id === 'POLS') {
      last = [];
      if (body.toString('latin1', 0, 4) !== 'FACE') continue;
      const layer = current();
      for (let k = 4; k + 2 <= body.length;) {
        const count = body.readUInt16BE(k) & 0x03ff;
        k += 2;
        const points: number[] = [];
        for (let i = 0; i < count; i += 1) { const [v, next] = index(body, k); points.push(v); k = next; }
        const polygon = { index: layer.polygons.length, points, surface: DEFAULT_SURFACE };
        layer.polygons.push(polygon);
        last.push(polygon);
      }
    } else if (id === 'PTAG') {
      if (body.toString('latin1', 0, 4) !== 'SURF') continue;
      for (let k = 4; k + 4 <= body.length;) {
        const [poly, next] = index(body, k);
        const tag = body.readUInt16BE(next);
        k = next + 2;
        if (last[poly] && tags[tag] !== undefined) last[poly]!.surface = tags[tag]!;
      }
    } else if (id === 'SURF') {
      const [name, afterName] = zeroTerminated(body, 0);
      const [, afterSource] = zeroTerminated(body, afterName);
      surfaces.set(name, colourOf(body.subarray(afterSource), form === 'LWO3' ? 4 : 2));
    }
  }
  for (const layer of layers) {
    for (const polygon of layer.polygons) {
      const bad = polygon.points.find((p) => p >= layer.points.length);
      if (bad !== undefined) throw Error(`polygon ${polygon.index} of layer ${layer.name || layer.number} names point ${bad}, and the layer holds ${layer.points.length}`);
    }
  }
  return { form, layers, surfaces };
}

export function convertLwo(bytes: Uint8Array, keepClockwise: boolean): Converted {
  const lwo = readLwo(bytes);
  const names = [...lwo.surfaces.keys()];
  for (const layer of lwo.layers) for (const p of layer.polygons) if (!names.includes(p.surface)) names.push(p.surface);
  const materials = names.map((name) => ({ name, colour: lwo.surfaces.get(name) ?? DEFAULT_COLOUR }));
  const nodes = lwo.layers.filter((l) => l.polygons.length).map((layer) => {
    const lists = new Map<number, number[]>();
    for (const polygon of layer.polygons) {
      if (polygon.points.length < 3) continue;
      const order = keepClockwise ? polygon.points : [...polygon.points].reverse();
      const list = lists.get(names.indexOf(polygon.surface)) ?? [];
      for (let i = 1; i + 1 < order.length; i += 1) list.push(order[0]!, order[i]!, order[i + 1]!);
      lists.set(names.indexOf(polygon.surface), list);
    }
    return {
      name: layer.name || `layer ${layer.number}`,
      positions: layer.points.map(([x, y, z]): Vec3 => [x, y, -z]),
      primitives: [...lists].map(([material, indices]) => ({ material, indices })),
    };
  });
  const dropped = lwo.layers.flatMap((l) => l.polygons.filter((p) => p.points.length < 3).map((p) => ({ name: `polygon ${p.index} of layer ${l.name || l.number}`, why: 'it has fewer than 3 points' })));
  const receipt = {
    contents: [
      ...nodes.map((n) => ({ path: n.name, kind: 'object', state: 'kept', why: 'the layer is a node and mesh of its own' })),
      ...materials.map((m) => ({ path: m.name, kind: 'material', state: 'kept', why: 'the surface is a material with its base colour' })),
    ],
    dropped,
  };
  return { mesh: writeGlb(nodes, materials), receipt: Buffer.from(`${JSON.stringify(receipt)}\n`) };
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const n = Math.hypot(...a); return n > 0 ? [a[0] / n, a[1] / n, a[2] / n] : [0, 0, 0]; };
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function newell(points: Vec3[]): Vec3 {
  const n: Vec3 = [0, 0, 0];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]!;
    n[0] += (p[1] - q[1]) * (p[2] + q[2]);
    n[1] += (p[2] - q[2]) * (p[0] + q[0]);
    n[2] += (p[0] - q[0]) * (p[1] + q[1]);
  });
  return n;
}

export interface Facing { triangle: number; layer: string; polygon: number | undefined; agreement: number }

export function facingsOf(triangles: Vec3[][], lwo: Lwo): Facing[] {
  return triangles.map((corners, triangle) => {
    const inFile = corners.map(([x, y, z]): Vec3 => [x, y, -z]);
    for (const layer of lwo.layers) {
      const ids = inFile.map((p) => layer.points.findIndex((q) => Math.hypot(...sub(p, q)) <= 1e-5));
      if (ids.some((i) => i < 0)) continue;
      const polygon = layer.polygons.find((poly) => ids.every((i) => poly.points.includes(i)));
      if (!polygon) continue;
      const front = newell(polygon.points.map((i) => layer.points[i]!));
      const frontOnceZNegated: Vec3 = [front[0], front[1], -front[2]];
      const faces = cross(sub(corners[1]!, corners[0]!), sub(corners[2]!, corners[0]!));
      return { triangle, layer: layer.name, polygon: polygon.index, agreement: dot(unit(faces), unit(frontOnceZNegated)) };
    }
    return { triangle, layer: '', polygon: undefined, agreement: Number.NaN };
  });
}
