import { spawnSync } from 'node:child_process';
import { Buffer } from 'node:buffer';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { logicItem, pathProgram, putPrograms, type Program, type Quadratic } from '../265/helpers.ts';
import {
  FLICKS, REPO, STILL, arr, camera, isObject, look, markBox, num, obj, runGpu, sha256, show, writeJson,
  type JsonObject, type JsonValue, type V3,
} from '../449/helpers.ts';

export { FLICKS, arr, isObject, num, obj, show, type JsonObject, type JsonValue, type V3 };

export const CRITERION = '#451.6846b36f';
export const TIMEOUT = 3_600_000;

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function buildDeepGpu(): string {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    NO_COLOR: '1',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-gpu'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `BLOCKED: cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `BLOCKED: cargo build --locked --bin deep-gpu failed:\n${(run.stderr ?? '').split('\n').filter((line) => !/Blocking waiting|Compiling|Finished/.test(line)).join('\n').slice(-4000)}`;
  return '';
}
export function useDeepGpu(): () => string {
  let copied = '';
  let path = '';
  let error = 'BLOCKED: deep-gpu was not built before the tests';
  beforeAll(() => {
    const supplied = process.env['DEEP_BIN_DIR'];
    if (supplied !== undefined) {
      path = join(resolve(supplied), 'deep-gpu');
      error = existsSync(path) ? '' : `BLOCKED: DEEP_BIN_DIR holds no deep-gpu (${path})`;
      return;
    }
    error = buildDeepGpu();
    if (error !== '') return;
    const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
    copied = mkdtempSync(join(tmpdir(), 'deep-451-3010b-bin-'));
    path = join(copied, 'deep-gpu');
    copyFileSync(join(target, 'debug', 'deep-gpu'), path);
  }, TIMEOUT);
  afterAll(() => { if (copied) rmSync(copied, { recursive: true, force: true }); copied = ''; });
  return () => { expect(error, 'deep-gpu is there to run').toBe(''); return path; };
}
export function useTempDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-451-3010b-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export const runNoop = (bin: string, out: string, calls: JsonObject[]): JsonObject[] => runGpu(bin, out, calls, { backend: 'noop' });

export const FPS = 30;
export const SECONDS = 3;
export const FRAMES = FPS * SECONDS + 1;
export const frameTime = (n: number): number => (n * FLICKS) / FPS;
export const WALKER_Y = 0.3;
export const HELD_X: Quadratic = { a: -2, b: 0.02, c: 0 };
export const BLENDED_Z: Quadratic = { a: -1, b: 0.004, c: 0.00005 };
export const DUST = { count: 48, life: 1, rate: 37.3 } as const;

function sceneDoc(title: string, items: Record<string, JsonObject>, extra: JsonObject): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [id, item] of Object.entries(items)) withIds[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id: `doc-451-3010b-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, profile: 'scene', title, description: `${title}: a #451 redraft fixture.`,
    size: [320, 240], seed: 451, camera: 'cam', requires: { modules: { scene3d: '^1', effects: '^1', logic: '^1' } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    transport: { span: `${SECONDS}s`, frame_rate: [FPS, 1] },
    ...extra,
    items: withIds,
  };
}
const worldDust = (anchor: string): JsonObject => ({
  kind: 'particles@1', at: { pos: [0, 0, 0] },
  params: {
    count: DUST.count, life: [DUST.life, DUST.life], space: 'world', emit: { anchor, rate: DUST.rate }, motion: STILL,
    draw: 'puff', size: 5, opacity: 1, color: [{ at: 0, role: 'spark-a' }, { at: 1, role: 'spark-b' }],
  },
});
const SPHERE: JsonObject = { kind: 'mark.sphere@1', params: { size: [0.25, 0.25, 0.25], paint: { fill: { role: 'lamp' } } }, at: { pos: [0, WALKER_Y, 0] } };

export interface Placed { doc: string; assets: Record<string, string> }
export function logicWalker(dir: string): Placed {
  const program: Program = pathProgram('stride', [HELD_X, BLENDED_Z]);
  const stride = logicItem(program, { x: 'hold', z: 'linear' });
  const doc = sceneDoc('Logic walker', {
    cam: camera([0, 5, 7.5], [0, WALKER_Y, 0], 50),
    floor: markBox([8, 0.02, 5], [0, -0.01, 0], 'floor'),
    stride,
    walker: SPHERE,
    dust: worldDust('walker'),
  }, {
    drivers: {
      'walker-x': { target: 'items/walker/at/pos/0', expr: 'v', vars: { v: 'stride.x' } },
      'walker-z': { target: 'items/walker/at/pos/2', expr: 'v', vars: { v: 'stride.z' } },
    },
  });
  return { doc: writeJson(dir, 'logic-walker.json', doc), assets: putPrograms(dir, [program]) };
}
export function stillWalker(dir: string): string {
  return writeJson(dir, 'still-walker.json', sceneDoc('Logic walker', {
    cam: camera([0, 5, 7.5], [0, WALKER_Y, 0], 50),
    floor: markBox([8, 0.02, 5], [0, -0.01, 0], 'floor'),
    walker: SPHERE,
    dust: worldDust('walker'),
  }, {}));
}
export function draggedKnob(dir: string): string {
  return writeJson(dir, 'dragged-knob.json', sceneDoc('Dragged knob', {
    cam: camera([0, 2, 6], [0, 0.5, 0], 50),
    knob: SPHERE,
    glow: worldDust('knob'),
  }, {
    controls: {
      slide: {
        kind: 'drag_along', class: 'document', label: 'Slide the knob', role: 'slider', range: [0, 1], default: 0,
        handle: { item: 'knob', along: { polyline: [[-2, 0.5], [2, 0.5]] }, drag: 'along' },
      },
    },
  }));
}

export const view3d = (spec: JsonObject): JsonObject => ({ call: 'view3d', look: look(), size: [320, 240], ...spec });

export interface Birth { row: number; born: number; ends: number }
export function birthsOf(reply: JsonObject, id: string, what: string): Birth[] {
  expect(reply['outcome'], `${what}: the particles call checks the document: ${show(reply)}`).toBe('checked');
  const item = obj(obj(reply['items'], `${what}: items`)[id], `${what}: items.${id}`);
  return arr(item['particles'], `${what}: items.${id}.particles`).map((p, i) => {
    const q = obj(p, `${what}: items.${id}.particles[${i}]`);
    return { row: num(q['row'], `${what}: row`), born: num(q['born'], `${what}: born`), ends: num(q['ends'], `${what}: ends`) };
  });
}

export const bucketOf = (born: number): number => Math.floor(born * FPS);

export function rowsHash(rows: readonly (V3 | null)[]): string {
  const out = Buffer.alloc(rows.reduce((n, p) => n + (p === null ? 1 : 25), 0));
  let o = 0;
  for (const p of rows) {
    if (p === null) { out[o++] = 0; continue; }
    out[o++] = 1;
    for (const x of p) { out.writeDoubleLE(x, o); o += 8; }
  }
  return sha256(out);
}
