import { hitsProgram } from '../210/programs.ts';
import { assemble, memoryPages, pagesOf } from '../211/helpers.ts';
import { walkWrites, walker } from '../211/programs.ts';
import { PLUGIN, TILT, deviceControl, fallbackSlider, manifestFor, tiltBytes, tiltDeclaration } from '../207/fixtures.ts';
import { FLICKS, type JsonObject, type JsonValue, type Play, type Plays } from '../551/fixtures.ts';

export { PLUGIN, TILT, manifestFor, tiltBytes, tiltDeclaration };
export type { JsonObject, JsonValue, Play, Plays };

export const RATE = 60;
export const STEP = FLICKS / RATE;
export const DELAY = 2;
export const WINDOW = 8;
export const RELAY = 'https://relay.test/554';
export const GEAR = 'test.gear';
export const PORT = 'gear';
export const NOTES = 'notes';
export const HITS = 'hits.occurrences';
export const WIND = 'wind';
export const GAUGE = 'gauge';
export const STEER = 'steer';
export const READINGS_LINE = "Readings in this piece come from player 2's copy.";

export interface Program { name: string; bytes: Buffer; sha: string }

const ulid = (k: number): string => `01JB554D${String(k).padStart(18, '0')}`;
export const DOC = { port: ulid(1), wind: ulid(2), gauge: ulid(3), walk: ulid(4), tilt: ulid(5) } as const;

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #554 acceptance tests.' };
const order = (k: number): string => `a${String(k).padStart(4, '0')}`;
const slider = (label: string, range: [number, number], increment: number): JsonObject => ({ kind: 'slider', class: 'document', label, role: 'slider', range, default: 0, increment });

export const FOLD_WRITES: JsonObject = { acc: { type: 'i32', count: 2 } };
export function foldProgram(): Program {
  return assemble('fold', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 4096))
  (global $acc (mut i64) (i64.const 0))
  (func (export "init") (param $seed i64) (global.set $acc (local.get $seed)))
  (func (export "step") (param $k i64) (local $i i32)
    (loop $l
      (global.set $acc (i64.add (i64.mul (global.get $acc) (i64.const 31)) (i64.load (local.get $i))))
      (local.set $i (i32.add (local.get $i) (i32.const 8)))
      (br_if $l (i32.lt_u (local.get $i) (i32.const 512))))
    (i64.store (i32.const 4096) (global.get $acc))))`);
}
export const walkProgram = (): Program => walker({ name: 'walk', slots: 8, moves: 8, topology: { torus: [32, 32] }, start: 528, pathSeed: 554_001n, mode: 'visit' });

export interface Logic { id: string; program: Program; reads: string[]; writes: JsonObject; more?: JsonObject }
export interface NetPiece {
  id: string; title: string; controls: JsonObject; logic: Logic[];
  net?: JsonObject; ports?: JsonObject; sources?: JsonObject;
}
export function netPiece(o: NetPiece): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 30, 26], target: [0, 0, 0], fov: 50 } },
    table: { kind: 'mark.box@1', params: { size: [40, 0.2, 22] }, at: { pos: [0, -0.1, 0] } },
    ...Object.fromEntries(o.logic.map((l) => [l.id, { kind: 'logic@1', params: { program: l.program.sha, step_rate: RATE, reads: l.reads, writes: l.writes, checkpoint: { every: 60 }, ...l.more } }])),
    match: { kind: 'net@1', params: { relay: RELAY, players: 2, step_rate: RATE, delay: DELAY, window: WINDOW, hash_every: 1, ...o.net } },
  };
  const withIds: JsonObject = {};
  let k = 0;
  for (const [id, item] of Object.entries(items)) withIds[id] = { id, name: id, order: order(k++), ...item };
  return {
    format: 1, id: o.id, profile: 'scene', title: o.title, description: 'A two-player piece the #554 acceptance tests play.', size: [640, 360], camera: 'cam', seed: 554,
    transport: { span: '70s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', input: '^1', logic: '^1', net: '^1' } },
    budget: { class: 'showpiece' },
    controls: o.controls,
    assets: Object.fromEntries(o.logic.map((l) => [`${l.program.name}_program`, { sha256: l.program.sha, license: LICENSE }])),
    ...(o.sources ? { sources: o.sources } : {}),
    ...(o.ports ? { ports: o.ports } : {}),
    items: withIds,
  };
}

export const portPiece = (): JsonObject => netPiece({
  id: DOC.port, title: 'A drum pad for two', controls: { [NOTES]: slider('Note', [0, 127], 1) },
  logic: [{ id: 'hits', program: hitsProgram(), reads: [NOTES], writes: { n: { type: 'i32' } }, more: { emits: { hit: { fields: { note: 'f64' }, max_per_step: 16 } } } }],
  ports: { [PORT]: { plugin: GEAR, out: [NOTES, HITS] } },
});
export const windPiece = (): JsonObject => netPiece({
  id: DOC.wind, title: 'A sail race on one feed', controls: { trim: slider('Trim', [-1, 1], 0.25) },
  logic: [{ id: 'sail', program: foldProgram(), reads: [`reading:${WIND}`, 'trim'], writes: FOLD_WRITES }],
  sources: { [WIND]: { shape: 'scalar', delivery: 'latest' } },
  net: { readings_from: 2 },
});
export const gaugePiece = (): JsonObject => netPiece({
  id: DOC.gauge, title: 'A gauge for two', controls: { trim: slider('Trim', [-1, 1], 0.25) },
  logic: [{ id: 'dial', program: foldProgram(), reads: [`reading:${GAUGE}`, 'trim'], writes: FOLD_WRITES }],
  sources: { [GAUGE]: { shape: 'scalar', delivery: 'each', max_per_step: 4 } },
  ports: { [PORT]: { plugin: GEAR, in: [GAUGE] } },
  net: { readings_from: 2 },
});
export const walkPiece = (net: JsonObject = {}): JsonObject => netPiece({
  id: DOC.walk, title: 'A paged walk for two', controls: { [STEER]: slider('Steer', [0, 0.75], 0.25) },
  logic: [{ id: 'walk', program: walkProgram(), reads: [STEER], writes: walkWrites(8), more: { pages: pagesOf({ max: 1024, slots: 8, moves: 8, lead: 4 }) as unknown as JsonObject } }],
  net,
});
export const tiltPiece = (): JsonObject => netPiece({
  id: DOC.tilt, title: 'A tilt table for two', controls: { tilt: deviceControl(TILT, { from: PLUGIN, fallback: 'lean' }), lean: fallbackSlider('Lean') },
  logic: [{ id: 'table', program: foldProgram(), reads: ['tilt'], writes: FOLD_WRITES }],
});
export const WALK_MEMORY_PAGES = memoryPages(8);

export const gearManifest = (o: { entries?: string[]; rows?: string[]; sources?: string[] }): JsonObject => ({
  panels: {}, grant: { hosts: ['gear.local'] },
  ports: { [PORT]: { entries: o.entries ?? [], rows: o.rows ?? [], sources: o.sources ?? [], sound: false } },
});

export function notesPlays(steps: number): Plays {
  const at = (p: number, offset: number): Play[] => Array.from({ length: Math.floor(steps / 10) }, (_, i) => ({ step: 10 * i + offset, control: NOTES, value: (37 * i + 11 * p) % 128 }));
  return { '1': at(1, 0), '2': at(2, 5) };
}
export function steerPlays(steps: number, every: number): Plays {
  const at = (p: number): Play[] => Array.from({ length: Math.floor(steps / every) }, (_, i) => ({ step: every * i + (p - 1), control: STEER, value: 0.25 * ((i * (p + 2) + p) % 4) }));
  return { '1': at(1), '2': at(2) };
}
export const feedValues = (steps: number, every: number): { step: number; value: number }[] =>
  Array.from({ length: Math.floor((steps - 40) / every) }, (_, i) => ({ step: 20 + every * i, value: (((i * 53) % 97) - 48) / 8 }));
