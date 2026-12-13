import { writeGlb, type Json, type Vec3 } from './glb.ts';

export interface Answer { status: number; body: Json }
export type Forward = (body: Json) => Promise<Answer>;
export type Route = (body: Json, forward: Forward) => Promise<Answer>;

const FIRST_TOPOLOGY_FRAMES: Vec3[][] = [
  [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]],
  [[0, 0, 0], [0, 0, 1], [0.5, 0, 1.5], [1, 0, 1]],
  [[0, 0.1, 0], [0, 0.1, 1], [1, 0.1, 1], [1, 0.1, 0]],
];
const QUAD = [0, 3, 2, 0, 2, 1];

const floats = (values: number[]): Buffer => {
  const b = Buffer.alloc(values.length * 4);
  values.forEach((v, i) => b.writeFloatLE(v, i * 4));
  return b;
};
const bound = (frame: Vec3[], pick: (...v: number[]) => number) => [0, 1, 2].map((k) => pick(...frame.map((p) => Math.fround(p[k]!))));

export function firstTopologySequence(object: string): Buffer {
  const indices = Buffer.alloc(QUAD.length * 2);
  QUAD.forEach((v, i) => indices.writeUInt16LE(v, i * 2));
  const uvs = floats(FIRST_TOPOLOGY_FRAMES[0]!.flatMap(([x, , z]) => [x, 1 - z / 1.5]));
  const frames = FIRST_TOPOLOGY_FRAMES.map((frame) => floats(frame.flat()));
  const bin = Buffer.concat([indices, uvs, ...frames]);
  const framesAt = indices.length + uvs.length;
  const frameCount = FIRST_TOPOLOGY_FRAMES.length;
  const json: Json = {
    asset: { version: '2.0', generator: 'planted first-topology convert' },
    scene: 0,
    scenes: [{ nodes: FIRST_TOPOLOGY_FRAMES.map((_, f) => f * 2) }],
    nodes: FIRST_TOPOLOGY_FRAMES.flatMap((_, f) => [{ name: `frame ${f}`, children: [f * 2 + 1] }, { name: object, mesh: f }]),
    meshes: FIRST_TOPOLOGY_FRAMES.map((_, f) => ({ name: object, primitives: [{ attributes: { POSITION: f + 2, TEXCOORD_0: 1 }, indices: 0, mode: 4 }] })),
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: indices.length, target: 34963 },
      { buffer: 0, byteOffset: indices.length, byteLength: uvs.length, target: 34962 },
      ...frames.map((b, f) => ({ buffer: 0, byteOffset: framesAt + f * b.length, byteLength: b.length, target: 34962 })),
    ],
    accessors: [
      { bufferView: 0, componentType: 5123, count: QUAD.length, type: 'SCALAR' },
      { bufferView: 1, componentType: 5126, count: 4, type: 'VEC2' },
      ...FIRST_TOPOLOGY_FRAMES.map((frame, f) => ({ bufferView: f + 2, componentType: 5126, count: frame.length, type: 'VEC3', min: bound(frame, Math.min), max: bound(frame, Math.max) })),
    ],
    extras: { sequence: { frame_rate: 24, start: 0, frames: frameCount } },
  };
  return writeGlb(json, bin);
}

export const keepsFirstSampleTopology = (object: string): Route => async () => {
  const receipt = { tool: 'abc-convert@1.8.12', frame_rate: 24, start: 0, frames: FIRST_TOPOLOGY_FRAMES.length, contents: [{ path: object, kind: 'object', state: 'kept', why: 'written with its first sample\'s topology' }] };
  return { status: 200, body: { outputs: { mesh: firstTopologySequence(object).toString('base64'), receipt: Buffer.from(JSON.stringify(receipt)).toString('base64') } } };
};
