import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { isObject, shown, snapshotOf, type JsonObject, type JsonValue } from '../1722/helpers.ts';

export { isObject, shown, snapshotOf, type JsonObject };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const MIN = 60_000;

export const ID = {
  coded: '#1870.2ee57c9d',
  noGpu: '#1870.37f06768',
  panel: '#1870.9ed74ada',
  raised: '#1870.76a6bc30',
  clean: '#1870.623f0895',
  timeoutTwin: '#1870.00ef632e',
} as const;

export const PLANT = {
  noGpu: 'gpu_absent',
  raisesValidation: 'renderer_raises_validation_error',
  draw3dTimeout: 'draw3d_errors_as_timeout',
} as const;

const SIZE: [number, number] = [320, 240];
const SIZE_PATH = 'items/box/params/size';
const SESSION = 'sess-1870';
const DOC = '01JB1870D00000000000000001';
const PANEL: [number, number, number, number] = [0, 0, 800, 600];
const WINDOW: [number, number] = [800, 600];

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-show'];

function cargoBuild(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${CARGO_ARGS.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}

export function useShow(): () => string {
  let dir = '';
  let error = 'not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1870-bin-'));
    error = cargoBuild();
    if (error === '') copyFileSync(join(targetDir(), 'debug', exe('deep-show')), join(dir, exe('deep-show')));
  }, 60 * MIN);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `deep-show builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return join(dir, exe('deep-show'));
  };
}

export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1870-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function requireMac(): void {
  if (process.platform !== 'darwin') expect.fail(`INCONCLUSIVE: a 3D frame draws on macOS's Metal device; this is ${process.platform}; this is not a pass`);
}

function oneBox(size: JsonValue): JsonObject {
  return {
    format: 1, profile: 'scene', title: 'One box', description: 'A #1870 acceptance fixture: one 3D box, no light.',
    size: SIZE, camera: 'cam', transport: { span: '1s' },
    requires: { modules: { scene3d: '^1' } },
    items: {
      cam: { id: 'cam', name: 'cam', order: 'a0', kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 8], target: [0, 0, 0], fov: 40 } },
      box: { id: 'box', name: 'box', order: 'a1', kind: 'mark.box@1', params: { size, paint: { fill: { role: 'accent' } } }, at: { pos: [0, 0, 0] } },
    },
  };
}
export const BIG_BOX = oneBox('big');
export const CLEAN_BOX = oneBox([2, 2, 2]);

export const present = (document: JsonObject): JsonObject =>
  ({ call: 'deep_show', session: SESSION, doc: DOC, document, t: '0s', size: SIZE });
export const presentWithPixels = (document: JsonObject): JsonObject => ({ ...present(document), include: ['pixels'] });
export const renderBack = (): JsonObject => ({ call: 'render_back', session: SESSION, doc: DOC, t: 0, rev: 1, size: SIZE });

export function scenario(evidence: string, calls: JsonObject[], planted?: string): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-1870', name: 'Test agent: 3D render-back', process: { pid: 4100, start: 1_000 } } },
    panels: { main: { rect: PANEL } },
    docs: { [DOC]: { panel: 'main' } },
    calls, ...(planted ? { planted } : {}),
  };
}

function answerOf(bin: string, sub: 'run' | 'screen', input: JsonObject, label: string): JsonObject {
  const run = spawnSync(bin, [sub], { cwd: REPO, input: `${JSON.stringify(input)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 20 * MIN, killSignal: 'SIGKILL' });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${label} did not finish within 20 minutes`);
  if (run.error) throw Error(`${label}: ${run.error.message}`);
  expect(run.status, `${label} exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 800)}; stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one answer line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(answer), `${label}: the answer is an object, got ${shown(answer)}`).toBe(true);
  const planted = input['planted'] ? ` with planted ${String(input['planted'])}` : '';
  expect((answer as JsonObject)['ok'], `${label}: deep-show ${sub} answers the scenario ok${planted}; got ${shown(answer)}`).toBe(true);
  return answer as JsonObject;
}

export function runShow(bin: string, sc: JsonObject, label: string): JsonObject[] {
  const answer = answerOf(bin, 'run', sc, `deep-show run (${label})`);
  const replies = Array.isArray(answer['replies']) ? answer['replies'] : [];
  expect(replies.length, `deep-show run (${label}): one reply per call, got ${shown(answer)}`).toBe((sc['calls'] as JsonValue[]).length);
  return replies.map((r) => (isObject(r) ? r : {}));
}

export function runScreen(bin: string, sc: JsonObject, png: string, label: string): JsonObject {
  return answerOf(bin, 'screen', { ...sc, window: WINDOW, out: png, t: 0 }, `deep-show screen (${label})`);
}

const issuesOf = (reply: JsonObject): JsonValue[] => (Array.isArray(reply['issues']) ? reply['issues'] : []);
const snapshotsOf = (reply: JsonObject): JsonValue[] => (Array.isArray(reply['snapshots']) ? reply['snapshots'] : []);
const said = (reply: JsonObject): string =>
  `outcome ${shown(reply['outcome'])}, reason ${shown(reply['reason'])}, code ${shown(reply['code'])}, snapshots ${shown(snapshotsOf(reply).map((s) => (isObject(s) ? s['sha256'] ?? null : s)))}`;

function holdsValue(value: JsonValue | undefined, wanted: string): boolean {
  if (value === wanted) return true;
  if (Array.isArray(value)) return value.some((v) => holdsValue(v, wanted));
  if (isObject(value)) return Object.values(value).some((v) => holdsValue(v, wanted));
  return false;
}

export function codedRefusalProblem(reply: JsonObject): string | null {
  const coded = issuesOf(reply).some((i) => isObject(i) && i['path'] === SIZE_PATH && i['code'] === 'out_of_range');
  if (reply['outcome'] === 'not_presented' && coded) return null;
  return `answers ${said(reply)}, ${coded ? 'with' : 'with no'} issue at ${SIZE_PATH} coded out_of_range: ${shown(reply)}`;
}

export function noGpuProblem(reply: JsonObject): string | null {
  const named = reply['reason'] === 'unsupported_platform' || reply['code'] === 'unsupported_platform';
  const timedOut = reply['reason'] === 'timeout' || reply['code'] === 'timeout';
  if (named && !timedOut && reply['outcome'] !== 'presented') return null;
  return `answers ${said(reply)}, not unsupported_platform: ${shown(reply)}`;
}

export function raisedProblem(reply: JsonObject): string | null {
  const named = issuesOf(reply).some((i) => holdsValue(i, 'validation'));
  if (reply['outcome'] === 'not_presented' && named) return null;
  return `answers ${said(reply)}, ${named ? 'with' : 'with no'} issue naming validation: ${shown(reply)}`;
}

export function layerProblem(answer: JsonObject, layer: string): string | null {
  const { replies: _, ...window } = answer;
  const forLayer = (value: JsonValue): boolean => {
    if (Array.isArray(value)) return value.some(forLayer);
    if (!isObject(value)) return false;
    if (value['layer'] === layer && holdsValue(value, 'out_of_range')) return true;
    return Object.entries(value).some(([k, v]) => (k === layer && holdsValue(v, 'out_of_range')) || forLayer(v));
  };
  if (forLayer(window as JsonObject)) return null;
  return `the window's reply names no out_of_range for layer ${layer}: ${shown(window as JsonObject)}`;
}

export function agentLayer(bands: JsonObject): string {
  const rows = Array.isArray(bands['bands']) ? bands['bands'] : [];
  const layers = rows.filter((r): r is JsonObject => isObject(r) && r['layer'] !== 'card').map((r) => String(r['layer']));
  expect(layers.length, `the screen call lists the document's one writer layer: ${shown(bands)}`).toBe(1);
  return layers[0]!;
}
