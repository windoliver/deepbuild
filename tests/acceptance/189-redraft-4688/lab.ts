import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { MIB, REPO, arr, isObject, obj, show, str, temp, type JsonObject, type JsonValue } from './helpers.ts';
import { keeper } from './programs.ts';

export const SAVE_AT = 1800;
export const SLOT = 1;
const WORLD = 'lab';
const HERO = 'hero';
export const SESSION = 'sess-189-4688';
export const DOC = '01JB189R' + '4688'.padStart(18, '0');
export const SHOW = 'deep-show';
export const DRIFT = 'test-physics-rapier-patch-drift';

const box = (half: number[]): JsonObject => ({ kind: 'box', half });
const use = (shape: string): JsonObject => ({ shape, contact_material: 'm' });
function world(): JsonObject {
  const targets = [HERO];
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: 60, substeps: 4, gravity: [0, -9.81, 0], seed: 189, mode: 'dynamic',
    capacity: { bodies: 32, shapes: 32, joints: 0, contacts: 256, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { capsule: { kind: 'capsule', half_height: 0.6, radius: 0.3 }, floor: box([20, 0.5, 4]) },
    bodies: {
      floor: { kind: 'static', shapes: [use('floor')], pose: { pos: [10, -0.5, 0] } },
      [HERO]: { kind: 'character', shapes: [use('capsule')], pose: { pos: [0, 0.91, 0] }, character: {} },
    },
    inputs: {
      walk: { kind: 'move', targets }, hop: { kind: 'jump', targets }, boost: { kind: 'launch', targets },
      put: { kind: 'place', targets }, duck: { kind: 'crouch', targets },
    },
    outputs: { footing: { from: HERO, read: 'grounded' } },
  };
}

function lab(sha: string): JsonObject {
  const item = (id: string, order: string, rest: JsonObject): JsonObject => ({ id, name: id, order, ...rest });
  return {
    format: 1, profile: 'scene', title: 'Lab', description: 'A world and a logic item that saves at step 1,800: a #189 budget fixture.',
    size: [640, 360], camera: 'cam', seed: 189, transport: { span: '31s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', logic: '^1', physics: '^1' } },
    worlds: { [WORLD]: world() },
    items: {
      cam: item('cam', 'a000', { kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 12], target: [0, 1, 0], fov: 40 } }),
      keeper: item('keeper', 'a001', { kind: 'logic@1', params: { program: sha, step_rate: 60, reads: [`${WORLD}.${HERO}.grounded`], writes: { request: { type: 'i32' } }, saves: { slots: 1, request: 'request' } } }),
    },
    assets: { keeper_program: { sha256: sha, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #189 budget tests.' } } },
  };
}

function scenario(evidence: string, calls: JsonObject[]): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-189', name: 'Test agent: saves', process: { pid: 4189, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4189, ppid: 1, start: 1_000 }],
    panels: { p1: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'p1' } },
    calls,
  };
}

export function runShow(bin: string, evidence: string, calls: JsonObject[], what: string): JsonObject[] {
  const r = spawnSync(bin, ['run'], {
    cwd: REPO, input: `${JSON.stringify(scenario(evidence, calls))}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, killSignal: 'SIGKILL',
    // deadline: bounds a hung deep-show; one run takes seconds
    timeout: 900_000,
  });
  const stdout = r.stdout ?? '';
  expect(r.status, `${what}: deep-show run exits 0; stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(out['ok'], `${what}: the scenario is answered: ${show(out)}`).toBe(true);
  const replies = arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(replies.length, `${what}: one reply per call`).toBe(calls.length);
  const shown = replies[0]!;
  const errors = arr(shown['issues'] ?? [], `${what}: issues`).filter((i) => isObject(i) && i['severity'] === 'error');
  expect([shown['outcome'], errors], `${what}: the lab is presented with no error: ${show(shown)}`).toEqual(['presented', []]);
  return replies;
}

export interface Lab { evidence: string; doc: JsonObject; saves: string }
let made: Lab | undefined;
export function saved(shipped: string): Lab {
  if (made) return made;
  const root = temp('lab');
  const evidence = join(root, 'evidence');
  const saves = join(root, 'saves');
  mkdirSync(evidence, { recursive: true });
  mkdirSync(saves, { recursive: true });
  const program = keeper(SAVE_AT);
  mkdirSync(join(evidence, program.sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, program.sha.slice(0, 2), program.sha.slice(2)), program.bytes);
  const doc = lab(program.sha);
  const present = { call: 'deep_show', session: SESSION, doc: DOC, document: doc, include: ['issues'] };
  const [, ran] = runShow(shipped, evidence, [present, { call: 'logic', doc: DOC, steps: SAVE_AT + 1, saves_dir: saves }], 'the lab saved by the shipped build');
  const written = arr(ran!['saves'], `the logic call's saves: ${show(ran)}`).map((s) => obj(s, 'a save'));
  expect(written.map((s) => [s['slot'], s['step']]), `the lab saves slot ${SLOT} at step ${SAVE_AT}: ${show(ran)}`).toEqual([[SLOT, SAVE_AT]]);
  str(written[0]!['hash'], 'the save\'s hash');
  made = { evidence, doc, saves };
  return made;
}
