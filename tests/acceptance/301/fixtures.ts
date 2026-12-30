import { createHash } from 'node:crypto';
import type { JsonObject } from './helpers.ts';

interface Program { bytes: Buffer; sha: string }

const uleb = (n: number): number[] => { const o: number[] = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  let v = BigInt(n | 0);
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    if ((v === 0n && !(b & 0x40)) || (v === -1n && (b & 0x40))) { o.push(b); return o; }
    o.push(b | 0x80);
  }
};
const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const I = {
  get: (l: number): number[] => [0x20, ...uleb(l)],
  set: (l: number): number[] => [0x21, ...uleb(l)],
  i32: (n: number): number[] => [0x41, ...sleb(n)],
  load: (offset = 0): number[] => [0x28, 0x02, ...uleb(offset)],
  store: (offset = 0): number[] => [0x36, 0x02, ...uleb(offset)],
  block: [0x02, 0x40], loop: [0x03, 0x40], if: [0x04, 0x40], end: [0x0b],
  br: (d: number): number[] => [0x0c, ...uleb(d)],
  brIf: (d: number): number[] => [0x0d, ...uleb(d)],
  add: [0x6a], mul: [0x6c], eq: [0x46], ltU: [0x49], gtU: [0x4b], geU: [0x4f],
} as const;
const code = (...parts: (readonly number[])[]): number[] => parts.flatMap((p) => [...p]);

const WRITES_AT = 16384;
const ENTRY_BYTES = 24;
const MOST_ENTRIES = 16;
const TAG = { action: 0, release: 3, lockEnd: 4 } as const;
const ACTIONS_HELD = 4;

const WRITES = [
  { name: 'cause', count: 1 },
  { name: 'ends', count: 1 },
  { name: 'held', count: ACTIONS_HELD },
];
function laidOut(): Record<string, number> {
  const at: Record<string, number> = {};
  let next = WRITES_AT;
  for (const a of WRITES) { at[a.name] = next; next += Math.ceil((4 * a.count) / 8) * 8; }
  return at;
}

function rulesProgram(): { program: Program; writes: JsonObject } {
  const at = laidOut();
  const [N, E, A, T, X] = [1, 2, 3, 4, 5];
  const where = (n: string): number => at[n]!;
  const setHeld = (v: number): number[] => code(I.get(X), I.i32(ACTIONS_HELD), I.ltU, I.if, I.get(X), I.i32(4), I.mul, I.i32(where('held')), I.add, I.i32(v), I.store(0), I.end);
  const step = code(
    I.i32(0), I.load(0), I.set(N),
    I.get(N), I.i32(MOST_ENTRIES), I.gtU, I.if, I.i32(MOST_ENTRIES), I.set(N), I.end,
    I.i32(0), I.set(E),
    I.block, I.loop,
    I.get(E), I.get(N), I.geU, I.brIf(1),
    I.get(E), I.i32(ENTRY_BYTES), I.mul, I.i32(16), I.add, I.set(A),
    I.get(A), I.load(0), I.set(T),
    I.get(A), I.load(4), I.set(X),
    I.get(T), I.i32(TAG.action), I.eq, I.if, setHeld(1), I.end,
    I.get(T), I.i32(TAG.release), I.eq, I.if, setHeld(0), I.end,
    I.get(T), I.i32(TAG.lockEnd), I.eq, I.if,
    I.i32(where('cause')), I.get(X), I.store(0),
    I.i32(where('ends')), I.i32(where('ends')), I.load(0), I.i32(1), I.add, I.store(0),
    I.end,
    I.get(E), I.i32(1), I.add, I.set(E),
    I.br(0),
    I.end, I.end,
  );
  const body = (locals: number[], b: number[]): number[] => { const f = [...locals, ...b, 0x0b]; return [...uleb(f.length), ...f]; };
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...I.i32(0), 0x0b], [0x7f, 0x00, ...I.i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body([0x00], []), body([0x01, 0x05, 0x7f], step)])),
  ]);
  const writes = Object.fromEntries(WRITES.map((a) => [a.name, { type: 'i32', count: a.count }]));
  return { program: { bytes, sha: createHash('sha256').update(bytes).digest('hex') }, writes };
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #301 acceptance job.' };

function ordered(items: Record<string, JsonObject>): JsonObject {
  return Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }]));
}

export const FIRE = 1;
export function heldPiece(): { document: JsonObject; program: Buffer } {
  const { program, writes } = rulesProgram();
  return {
    program: program.bytes,
    document: {
      format: 1, id: 'held', profile: 'scene', title: '#301 held', description: "The #301 acceptance tests' piece with a held action and a pointer lock.", size: [480, 240], seed: 301, camera: 'cam',
      transport: { span: '12s', frame_rate: [60, 1] },
      requires: { modules: { scene3d: '^1', input: '^1', logic: '^1' } },
      budget: { class: 'work_product' },
      items: ordered({
        cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 6], target: [0, 1, 0], fov: 50, near: 0.1, far: 500 } },
        floor: { kind: 'plate@1', params: { grid: [1, 1], size: [200, 200] } },
        rules: { kind: 'logic@1', params: { program: program.sha, step_rate: 60, reads: ['moves'], writes } },
      }),
      assets: { rules_program: { sha256: program.sha, license: LICENSE } },
      controls: {
        moves: {
          kind: 'actions', class: 'document', label: 'Moves', role: 'application',
          actions: { fire: { keys: ['KeyF'], release: true }, crouch: { keys: ['KeyC'], release: true } }, contexts: { play: ['fire', 'crouch'] },
          look: { buttons: ['primary'], lock_end: true },
        },
      },
    },
  };
}

export const GAIN_START = 0.2;
export const KNOB: [number, number] = [140, 180];
export const sliderDoc = (): JsonObject => ({
  format: 1, id: 'gain', profile: 'board', title: '#301 gain', description: "The #301 acceptance tests' slider.", size: [640, 360], camera: 'cam',
  layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
  controls: {
    gain: { kind: 'slider', class: 'document', label: 'Gain', role: 'slider', range: [0, 1], default: GAIN_START, handle: { item: 'knob', along: 'x', travel: 200, drag: 'along' } },
  },
  items: {
    cam: { id: 'cam', kind: 'camera@1', layer: 'main', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [320, 180, 0], view_width: 640 } },
    knob: { id: 'knob', kind: 'test.rect@1', layer: 'main', name: 'Knob', order: 'a1', params: { w: 20, h: 20, fill: [255, 255, 255] }, at: { pos: [90, 170, 0] } },
  },
});
