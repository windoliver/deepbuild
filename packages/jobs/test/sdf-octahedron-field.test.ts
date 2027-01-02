import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { sdf } from '../asset-tools/mesh/sdf.mjs';

const V = {
  px: [1.2, 0.1, -0.05], nx: [-0.9, -0.05, 0.1], py: [0.05, 1.1, 0.2],
  ny: [-0.1, -1.3, 0], pz: [0.15, 0.05, 0.95], nz: [0, -0.1, -1.05],
} as const;
const FACES = [['px', 'py', 'pz'], ['py', 'nx', 'pz'], ['nx', 'ny', 'pz'], ['ny', 'px', 'pz'], ['py', 'px', 'nz'], ['nx', 'py', 'nz'], ['ny', 'nx', 'nz'], ['px', 'ny', 'nz']] as const;

function octahedronGlb(): Buffer {
  const positions = new Float32Array(FACES.flatMap((f) => f.flatMap((v) => [...V[v]])));
  const count = positions.length / 3;
  const indices = Uint32Array.from({ length: count }, (_, i) => i);
  const bin = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(indices.buffer)]);
  const doc = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength }, { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength }],
    accessors: [{ bufferView: 0, componentType: 5126, count, type: 'VEC3' }, { bufferView: 1, componentType: 5125, count, type: 'SCALAR' }],
  };
  let text = Buffer.from(JSON.stringify(doc));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + bin.length, 8);
  head.writeUInt32LE(text.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(bin.length, 0); binHead.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, text, binHead, bin]);
}

it('the mesh.sdf job bakes the skewed octahedron at 16 cells into the field the Rust port must also give', () => {
  const glb = octahedronGlb();
  const { field } = sdf({ mesh: createHash('sha256').update(glb).digest('hex'), resolution: 16 }, glb);
  const pinned = readFileSync(join(import.meta.dirname, '..', 'asset-tools', 'fixtures', 'octahedron-16.sdf'));
  expect(field.length).toBe(16 * 16 * 16 * 4);
  expect(Buffer.compare(field, pinned)).toBe(0);
});
