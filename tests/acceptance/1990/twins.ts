import { CLOTH, readGlb, readSequence, rewriteVec3s, writeGlb, type Json } from './sequence.ts';

export interface Answer { status: number; body: Json }
export type Forward = (body: Json) => Promise<Answer>;
export type Route = (body: Json, forward: Forward) => Promise<Answer>;

const fromB64 = (text: unknown): Buffer => Buffer.from(typeof text === 'string' ? text : '', 'base64');
const toB64 = (b: Buffer): string => b.toString('base64');
function receiptOf(answer: Answer): Json {
  try { return JSON.parse(fromB64(answer.body.outputs?.receipt).toString('utf8')) as Json; } catch { return {}; }
}
const answered = (answer: Answer, mesh: Buffer | undefined, receipt: Json): Answer =>
  ({ status: 200, body: { ...answer.body, outputs: { ...answer.body.outputs, ...(mesh && { mesh: toB64(mesh) }), receipt: toB64(Buffer.from(JSON.stringify(receipt))) } } });

export const writesThirtyFps: Route = async (body, forward) => {
  const answer = await forward(body);
  if (answer.status !== 200) return answer;
  const g = readGlb(fromB64(answer.body.outputs?.mesh));
  g.json.extras = { ...g.json.extras, sequence: { ...g.json.extras?.sequence, frame_rate: 30 } };
  return answered(answer, writeGlb(g.json, g.bin), { ...receiptOf(answer), frame_rate: 30 });
};

const transformX = (t: number): number => 0.5 * t;

export const appliesTransformSampleKToShapeSampleK: Route = async (body, forward) => {
  const answer = await forward(body);
  if (answer.status !== 200) return answer;
  const mesh = fromB64(answer.body.outputs?.mesh);
  const g = readGlb(mesh);
  const s = readSequence(mesh);
  const rate = Number(s.timing?.frame_rate);
  s.frames.forEach((frame, k) => {
    const shift = transformX(k / 48) - transformX(k / rate);
    for (const o of frame) if (o.name === CLOTH) rewriteVec3s(g, o.position, ([x, y, z]) => [x + shift, y, z]);
  });
  return answered(answer, writeGlb(g.json, g.bin), receiptOf(answer));
};

const FIRST_TOPOLOGY: [number, number, number][][] = [
  [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]],
  [[0, 0, 0], [0, 0, 1], [0.5, 0, 1.5], [1, 0, 1]],
  [[0, 0.1, 0], [0, 0.1, 1], [1, 0.1, 1], [1, 0.1, 0]],
];

export function fourVertexSequence(object: string): Buffer {
  const indices = Buffer.alloc(12);
  [0, 1, 2, 0, 2, 3].forEach((v, i) => indices.writeUInt16LE(v, i * 2));
  const positions = FIRST_TOPOLOGY.map((frame) => {
    const b = Buffer.alloc(48);
    frame.flat().forEach((v, i) => b.writeFloatLE(v, i * 4));
    return b;
  });
  const bin = Buffer.concat([indices, ...positions]);
  const json: Json = {
    asset: { version: '2.0', generator: 'planted first-topology convert' },
    scene: 0,
    scenes: [{ nodes: FIRST_TOPOLOGY.map((_, f) => f * 2) }],
    nodes: FIRST_TOPOLOGY.flatMap((_, f) => [{ name: `frame ${f}`, children: [f * 2 + 1] }, { name: object, mesh: f }]),
    meshes: FIRST_TOPOLOGY.map((_, f) => ({ name: object, primitives: [{ attributes: { POSITION: f + 1 }, indices: 0, mode: 4 }] })),
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 12, target: 34963 },
      ...FIRST_TOPOLOGY.map((_, f) => ({ buffer: 0, byteOffset: 12 + f * 48, byteLength: 48, target: 34962 })),
    ],
    accessors: [
      { bufferView: 0, componentType: 5123, count: 6, type: 'SCALAR' },
      ...FIRST_TOPOLOGY.map((frame, f) => ({
        bufferView: f + 1, componentType: 5126, count: 4, type: 'VEC3',
        min: [0, 1, 2].map((k) => Math.min(...frame.map((p) => Math.fround(p[k]!)))),
        max: [0, 1, 2].map((k) => Math.max(...frame.map((p) => Math.fround(p[k]!)))),
      })),
    ],
    extras: { sequence: { frame_rate: 24, start: 0, frames: 3 } },
  };
  return writeGlb(json, bin);
}

export const keepsFirstSampleTopology = (object: string): Route => async (body, forward) => {
  const answer = await forward(body);
  if (answer.status === 200) return answer;
  const receipt = { tool: 'abc-convert@1.8.12', frame_rate: 24, start: 0, frames: 3, contents: [{ path: object, kind: 'object', state: 'kept', why: 'written with its first sample\'s topology' }] };
  return answered({ status: 200, body: {} }, fourVertexSequence(object), receipt);
};

const rewritesContents = (change: (rows: Json[]) => Json[]): Route => async (body, forward) => {
  const answer = await forward(body);
  if (answer.status !== 200) return answer;
  const receipt = receiptOf(answer);
  return answered(answer, undefined, { ...receipt, contents: change(Array.isArray(receipt.contents) ? receipt.contents : []) });
};

export const leavesOutOfContents = (path: string): Route => rewritesContents((rows) => rows.filter((r) => r.path !== path));
export const marksKeptWritingNothing = (path: string): Route => rewritesContents((rows) => rows.map((r) => (r.path === path ? { ...r, state: 'kept', why: '' } : r)));
