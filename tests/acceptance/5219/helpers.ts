import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { isObject, sha256, shown, type JsonObject, type JsonValue } from '../1722/helpers.ts';

export { shown, type JsonObject };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const MIN = 60_000;

export const RAISES_VALIDATION = 'renderer_raises_validation_error';

const SESSION = 'sess-5219';
const DOC = '01JB5219D00000000000000001';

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
    dir = mkdtempSync(join(tmpdir(), 'deep-5219-bin-'));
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
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-5219-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

const ONE_BOX: JsonObject = {
  format: 1, profile: 'scene', title: 'One box', description: 'A #5219 acceptance fixture: one 3D box, no light.',
  size: [320, 240], camera: 'cam', transport: { span: '1s', frame_rate: [30, 1] },
  requires: { modules: { scene3d: '^1' } },
  items: {
    cam: { id: 'cam', name: 'cam', order: 'a0', kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 8], target: [0, 0, 0], fov: 40 } },
    box: { id: 'box', name: 'box', order: 'a1', kind: 'mark.box@1', params: { size: [2, 2, 2], paint: { fill: { role: 'accent' } } }, at: { pos: [0, 0, 0] } },
  },
};

export const outFolder = (root: string): string => join(root, 'still');

export function stillExportScenario(root: string, planted?: string): JsonObject {
  return {
    evidence: join(root, 'evidence'),
    sessions: { [SESSION]: { thread: 'thread-5219', name: 'Test agent: 3D export', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }],
    panels: { main: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'main' } },
    calls: [
      { call: 'deep_show', session: SESSION, doc: DOC, document: ONE_BOX, include: ['issues'] },
      { call: 'export', doc: DOC, out: outFolder(root), range: { still: { t: '0s' } }, video: { codec: 'png_seq' } },
    ],
    ...(planted ? { planted } : {}),
  };
}

export function runShow(bin: string, sc: JsonObject, label: string): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 20 * MIN, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`deep-show run (${label}): ${run.error.message}`);
  expect(run.status, `deep-show run (${label}) exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 800)}; stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `deep-show run (${label}): one answer line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  const planted = sc['planted'] ? ` with planted ${String(sc['planted'])}` : '';
  expect(isObject(answer) && answer['ok'], `deep-show run (${label}) answers the scenario ok${planted}; got ${shown(answer)}`).toBe(true);
  const replies = Array.isArray((answer as JsonObject)['replies']) ? ((answer as JsonObject)['replies'] as JsonValue[]) : [];
  expect(replies.length, `deep-show run (${label}): one reply per call, got ${shown(answer)}`).toBe((sc['calls'] as JsonValue[]).length);
  return replies.map((r) => (isObject(r) ? r : {}));
}

export function pngsUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return (readdirSync(dir, { recursive: true }) as string[]).filter((p) => p.endsWith('.png')).sort().map((p) => join(dir, p));
}

export const fileSha256 = (path: string): string => sha256(readFileSync(path));

function holdsValue(value: JsonValue | undefined, wanted: string): boolean {
  if (value === wanted) return true;
  if (Array.isArray(value)) return value.some((v) => holdsValue(v, wanted));
  if (isObject(value)) return Object.values(value).some((v) => holdsValue(v, wanted));
  return false;
}

export function failedWithValidationProblem(reply: JsonObject): string | null {
  const named = holdsValue(reply, 'validation');
  if (reply['outcome'] !== 'exported' && named) return null;
  return `the export answers outcome ${shown(reply['outcome'])}, code ${shown(reply['code'])}, ${named ? 'naming' : 'not naming'} validation: ${shown(reply)}`;
}

export function exportedFrameHashes(reply: JsonObject): JsonValue | undefined {
  const receipt = reply['receipt'];
  return isObject(receipt) ? receipt['frame_hashes'] : undefined;
}
