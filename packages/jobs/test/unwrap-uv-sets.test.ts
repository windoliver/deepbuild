import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const UNWRAP = join(import.meta.dirname, '..', 'unwrap');
const TOOLS = { 'planar-unwrap@1.0.0': join(UNWRAP, 'tool', 'unwrap.mjs'), 'xatlas@1.0.0': join(UNWRAP, 'xatlas', 'unwrap.mjs') };
const PARAMS = { uv: 'uv1', texel_density: 64, resolution: 256, padding: 4, rotate_charts: true, by_material: false };

interface Gltf { meshes: { primitives: { attributes: Record<string, number> }[] }[]; accessors: { bufferView: number; byteOffset?: number; count: number }[]; bufferViews: { byteOffset?: number; byteStride?: number }[] }

function quadWithoutUv0(): Buffer {
  const positions = Buffer.from(Float32Array.of(0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0).buffer);
  const indices = Buffer.from(Uint32Array.of(0, 1, 2, 0, 2, 3).buffer);
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }, { bufferView: 1, componentType: 5125, count: 6, type: 'SCALAR' }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.length }, { buffer: 0, byteOffset: positions.length, byteLength: indices.length }],
    buffers: [{ byteLength: positions.length + indices.length }],
  };
  const raw = Buffer.from(JSON.stringify(json));
  const text = Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat([positions, indices]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + bin.length, 8);
  head.writeUInt32LE(text.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(bin.length, 0);
  binHead.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, text, binHead, bin]);
}

function unwrapped(tool: string): { json: Gltf; bin: Buffer } {
  const ran = spawnSync(process.execPath, [tool], { input: JSON.stringify({ params: PARAMS, inputs: { mesh: quadWithoutUv0().toString('base64') } }), encoding: 'utf8' });
  expect(ran.status, ran.stderr).toBe(0);
  const answer = JSON.parse(ran.stdout) as { outputs?: { mesh: string }; refused?: string };
  expect(answer.refused).toBeUndefined();
  const glb = Buffer.from(answer.outputs!.mesh, 'base64');
  const length = glb.readUInt32LE(12);
  return { json: JSON.parse(glb.subarray(20, 20 + length).toString('utf8')) as Gltf, bin: glb.subarray(28 + length) };
}

function pairs(json: Gltf, bin: Buffer, accessor: number): number[][] {
  const a = json.accessors[accessor]!;
  const view = json.bufferViews[a.bufferView]!;
  const at = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const stride = view.byteStride ?? 8;
  return Array.from({ length: a.count }, (_, i) => [bin.readFloatLE(at + i * stride), bin.readFloatLE(at + i * stride + 4)]);
}

describe('unwrap output UV sets', () => {
  for (const [name, tool] of Object.entries(TOOLS)) {
    it(`${name} on a mesh with no uv0 writes TEXCOORD_0 as zeros beside uv1, so its UV sets start at 0 as glTF requires`, () => {
      const { json, bin } = unwrapped(tool);
      for (const p of json.meshes.flatMap((m) => m.primitives)) {
        const sets = Object.keys(p.attributes).filter((k) => k.startsWith('TEXCOORD_')).map((k) => Number(k.slice('TEXCOORD_'.length))).sort();
        expect(sets).toEqual([0, 1]);
        expect(pairs(json, bin, p.attributes.TEXCOORD_0!).flat().every((v) => v === 0)).toBe(true);
        expect(pairs(json, bin, p.attributes.TEXCOORD_1!).flat().some((v) => v !== 0)).toBe(true);
      }
    });
  }
});
