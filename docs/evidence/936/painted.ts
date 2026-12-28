import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { denseCrate, type Fixture } from '../../../tests/acceptance/936-redraft-b/fixtures.ts';
import type { Json } from '../../../tests/acceptance/936-redraft-b/gltf.ts';
import { CRATE_HEIGHT } from './scenes.ts';

interface Glb { json: Json; bin: Buffer }
const { readGlb, values, writeGlb } = await import(join(import.meta.dirname, '../../../packages/jobs/game/tool/glb.mjs')) as {
  readGlb: (bytes: Buffer, what: string) => Glb; values: (glb: Glb, accessor: number) => number[][]; writeGlb: (json: Json, bin: Buffer) => Buffer;
};

function planks(): Buffer {
  const size = 512;
  const rows = Buffer.alloc(size * (size * 4 + 1));
  const wood = [[176, 120, 66], [158, 104, 54], [190, 134, 78], [166, 110, 60]];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [u, v] = [((x / size) * 3) % 1, ((y / size) * 2) % 1];
    const plank = Math.min(5, Math.floor(u * 6));
    const gap = (u * 6) % 1 < 0.06;
    const brace = Math.abs(v - 0.14) < 0.07 || Math.abs(v - 0.86) < 0.07;
    const color = brace ? [38, 92, 128] : gap ? [70, 44, 24] : wood[plank % wood.length]!;
    rows.set([...color, 255], y * (size * 4 + 1) + 1 + x * 4);
  }
  const chunk = (type: string, body: Buffer): Buffer => {
    const named = Buffer.concat([Buffer.from(type, 'latin1'), body]);
    const ends = Buffer.alloc(8);
    ends.writeUInt32BE(body.length, 0);
    ends.writeUInt32BE(crc32(named) >>> 0, 4);
    return Buffer.concat([ends.subarray(0, 4), named, ends.subarray(4)]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

type Vec3 = [number, number, number];
const AXES = [0, 1, 2] as const;
const MARGIN = 0.02;

function sideOf([a, b, c]: [Vec3, Vec3, Vec3]): { axis: 0 | 1 | 2; sign: 1 | -1 } {
  const normal = AXES.map((k) => {
    const [u, v] = [(k + 1) % 3, (k + 2) % 3] as [number, number];
    return (b[u]! - a[u]!) * (c[v]! - a[v]!) - (b[v]! - a[v]!) * (c[u]! - a[u]!);
  });
  const axis = AXES.reduce((most, k) => (Math.abs(normal[k]!) > Math.abs(normal[most]!) ? k : most), 0 as 0 | 1 | 2);
  return { axis, sign: normal[axis]! > 0 ? 1 : -1 };
}

export function paintedCrate(): Fixture {
  const fixture = denseCrate();
  const glb = readGlb(fixture.mesh, 'the crate');
  const primitive = glb.json.meshes[0].primitives[0];
  const places = values(glb, primitive.attributes.POSITION) as Vec3[];
  const order = values(glb, primitive.indices).map(([i]) => i!);
  const positions: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  const split = new Map<string, number>();
  for (let t = 0; t < order.length; t += 3) {
    const corners = order.slice(t, t + 3);
    const { axis, sign } = sideOf(corners.map((i) => places[i]!) as [Vec3, Vec3, Vec3]);
    const [across, up] = axis === 1 ? [0, 2] : [axis === 0 ? 2 : 0, 1];
    const mirror = (axis === 0 ? -sign : sign) as number;
    for (const i of corners) {
      const key = `${i} ${axis} ${sign}`;
      if (!split.has(key)) {
        split.set(key, positions.length / 3);
        positions.push(...places[i]!);
        const side = axis * 2 + (sign > 0 ? 1 : 0);
        const along = (v: number): number => MARGIN + (1 - 2 * MARGIN) * (v / CRATE_HEIGHT + 0.5);
        uv.push(((side % 3) + along(mirror * places[i]![across]!)) / 3, (Math.floor(side / 3) + along((axis === 1 ? sign : -1) * places[i]![up]!)) / 2);
      }
      indices.push(split.get(key)!);
    }
  }
  const image = planks();
  const parts = [Buffer.from(Float32Array.from(positions).buffer), Buffer.from(Float32Array.from(uv).buffer), Buffer.from(Uint32Array.from(indices).buffer), image];
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((n, b) => n + b.length, 0));
  const ends = (of: (a: number, b: number) => number): number[] => AXES.map((k) => positions.reduce((m, v, i) => (i % 3 === k ? of(m, v) : m), positions[k]!));
  return { ...fixture, mesh: writeGlb({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'crate', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length / 3, type: 'VEC3', min: ends(Math.min), max: ends(Math.max) },
      { bufferView: 1, componentType: 5126, count: uv.length / 2, type: 'VEC2' }, { bufferView: 2, componentType: 5125, count: indices.length, type: 'SCALAR' },
    ],
    bufferViews: parts.map((b, i) => ({ buffer: 0, byteOffset: starts[i], byteLength: b.length })), buffers: [{ byteLength: Buffer.concat(parts).length }],
    images: [{ mimeType: 'image/png', bufferView: 3 }], samplers: [{ magFilter: 9729, minFilter: 9987 }], textures: [{ source: 0, sampler: 0 }],
    materials: [{ name: 'planks', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 } }],
  }, Buffer.concat(parts)) };
}
