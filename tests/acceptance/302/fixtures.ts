import { createHash } from 'node:crypto';
import { FLICKS, type JsonObject, type Motion } from './helpers.ts';

export interface Program { name: string; bytes: Buffer; sha: string }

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
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const load = (offset: number): number[] => [0x28, 0x02, ...uleb(offset)];
const store = (offset: number): number[] => [0x36, 0x02, ...uleb(offset)];
const IF = [0x04, 0x40];
const END = [0x0b];

export const WRITES_AT = 16384;
const COUNT_AT = WRITES_AT;
const READ_AT = WRITES_AT + 8;
const FIRST_ENTRY = 16;
const WORDS = [0, 4, 8, 12];

function rulesProgram(): Program {
  const step = [
    ...i32(COUNT_AT), ...i32(0), ...load(0), ...store(0),
    ...WORDS.flatMap((o) => [...i32(READ_AT + o), ...i32(0), ...store(0)]),
    ...i32(0), ...load(0), ...IF,
    ...WORDS.flatMap((o) => [...i32(READ_AT + o), ...i32(0), ...load(FIRST_ENTRY + o), ...store(0)]),
    ...END,
  ];
  const body = (b: number[]): number[] => { const f = [0x00, ...b, 0x0b]; return [...uleb(f.length), ...f]; };
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...i32(0), 0x0b], [0x7f, 0x00, ...i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body([]), body(step)])),
  ]);
  return { name: 'rules', bytes, sha: createHash('sha256').update(bytes).digest('hex') };
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #302 acceptance tests.' };
export const SEED = 302;

export interface Piece { document: JsonObject; programs: Program[] }
function piece(id: string, moves: JsonObject, span = '20s'): Piece {
  const program = rulesProgram();
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 6], target: [0, 1, 0], fov: 50, near: 0.1, far: 500 } },
    floor: { kind: 'plate@1', params: { grid: [1, 1], size: [200, 200] } },
    rules: { kind: 'logic@1', params: { program: program.sha, step_rate: 60, reads: ['moves'], writes: { count: { type: 'i32', count: 1 }, read: { type: 'i32', count: 4 } } } },
  };
  return {
    programs: [program],
    document: {
      format: 1, id, profile: 'scene', title: `#302 ${id}`, description: `The #302 acceptance tests' document ${id}.`, size: [480, 240], seed: SEED, camera: 'cam',
      transport: { span, frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', input: '^1', logic: '^1' } }, budget: { class: 'work_product' },
      items: Object.fromEntries(Object.entries(items).map(([key, item], k) => [key, { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, ...item }])),
      assets: { rules_program: { sha256: program.sha, license: LICENSE } },
      controls: { moves: { kind: 'actions', class: 'document', label: 'Moves', role: 'application', ...moves } },
    },
  };
}

const sticks = (left: JsonObject): JsonObject => ({ actions: { jump: { pad: ['south'] } }, contexts: { play: ['jump'] }, sticks: { left: { dead_zone: 0.2, ...left } } });
export const fineStick = (span?: string): Piece => piece('fine-stick', sticks({ precision: 'fine' }), span);
export const radialStick = (): Piece => piece('radial-stick', sticks({ precision: 'fine', shape: 'radial' }));
export const axisStick = (): Piece => piece('axis-stick', sticks({ precision: 'fine', shape: 'axis' }));
export const lookPiece = (): Piece => piece('look', { actions: { fire: { keys: ['KeyF'] } }, contexts: { play: ['fire'] }, look: { buttons: ['primary'] } });

export const AIM: [number, number] = [0.6, -0.25];
export const AIM_FINE = { x: 19_660, y: -8_192 };
export const AIM_FROM_COARSE = { x: 19_456, y: -8_192 };
export const DIAGONAL: [number, number] = [0.3, 0.05];
export const CENTRED: [number, number] = [0.1, 0.1];
export const RADIAL = { x: 9_830, y: 1_638 };
export const AXIS = { x: 9_830, y: 0 };

export const LOOK_MOTIONS: Motion[] = [
  { before: [3.5, -1.25], after: [5.25, -1.875] },
  { before: [0.5, 0], after: [0.5, 0] },
];
export const LOOK_RAW = { dx: 64, dy: -20 };
export const LOOK_ACCELERATED = { dx: 92, dy: -30 };
export const LATER_MOTIONS: [number, Motion][] = [
  [302 + 1 / 3, { before: [1.25, 0.5], after: [1.875, 0.75] }],
  [303 + 2 / 3, { before: [-2, 0.75], after: [-3, 1.125] }],
];

export const READINGS_A_SECOND = 240;
export type Reading = { t: number; value: [number, number] };
const readingAt = (k: number, t0: number): number => t0 + Math.round((k * FLICKS) / READINGS_A_SECOND);
export function sweep(seconds: number, t0 = 0): Reading[] {
  const n = seconds * READINGS_A_SECOND;
  return Array.from({ length: n }, (_, j) => {
    const p = (j + 1) / n;
    const x = p <= 0.5 ? 0.25 + 0.7 * (p / 0.5) : 0.95 - 0.7 * ((p - 0.5) / 0.5);
    return { t: readingAt(j + 1, t0), value: [x, 0.5] };
  });
}
export const still = (seconds: number): Reading[] => Array.from({ length: seconds * READINGS_A_SECOND }, (_, j) => ({ t: readingAt(j + 1, 0), value: [0, 0] }));
