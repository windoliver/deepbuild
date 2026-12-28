import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const MIN = 60_000;
export const AC2 = 'AC2 #5219.e49c918d';

const SIZE: [number, number] = [320, 240];
const SESSION = 'sess-5219';
const DOC = '01JB5219D00000000000000001';
const PANEL: [number, number, number, number] = [0, 0, 800, 600];

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1200) ?? 'undefined';

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-show'];

function cargoBuild(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${CARGO_ARGS.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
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
  size: SIZE, camera: 'cam', transport: { span: '1s' },
  requires: { modules: { scene3d: '^1' } },
  items: {
    cam: { id: 'cam', name: 'cam', order: 'a0', kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 8], target: [0, 0, 0], fov: 40 } },
    box: { id: 'box', name: 'box', order: 'a1', kind: 'mark.box@1', params: { size: [2, 2, 2], paint: { fill: { role: 'accent' } } }, at: { pos: [0, 0, 0] } },
  },
};

export function cleanExportScenario(root: string): JsonObject {
  return {
    evidence: join(root, 'evidence'),
    sessions: { [SESSION]: { thread: 'thread-5219', name: 'Test agent: 3D export', process: { pid: 4100, start: 1_000 } } },
    panels: { main: { rect: PANEL } },
    docs: { [DOC]: { panel: 'main' } },
    calls: [
      { call: 'deep_show', session: SESSION, doc: DOC, document: ONE_BOX, t: '0s', size: SIZE },
      { call: 'export', doc: DOC, out: join(root, 'still'), range: { still: { t: '0s' } }, video: { codec: 'png_seq' } },
    ],
  };
}

export function runShow(bin: string, sc: JsonObject): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 20 * MIN, killSignal: 'SIGKILL' });
  if (run.error) return expect.fail(`deep-show run: ${run.error.message}`);
  expect(run.status, `deep-show run exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 800)}; stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `deep-show run: one answer line, got ${lines.length}`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  const replies = isObject(answer) && Array.isArray(answer['replies']) ? answer['replies'] : [];
  expect(replies.length, `deep-show run: one reply per call, got ${shown(answer)}`).toBe((sc['calls'] as JsonValue[]).length);
  return replies.map((r) => (isObject(r) ? r : {}));
}

export function exportedReply(replies: JsonObject[]): JsonObject {
  const [presented, exported] = replies;
  expect(exported!['outcome'], `the clean export is exported; deep_show answered ${shown(presented)}; export answered ${shown(exported)}`).toBe('exported');
  return exported!;
}

export function receiptFrameHashes(reply: JsonObject): JsonValue | undefined {
  return isObject(reply['receipt']) ? reply['receipt']['frame_hashes'] : undefined;
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]));
}

export function pngSha256sUnder(out: string): Record<string, string> {
  return Object.fromEntries(
    filesUnder(out).filter((f) => f.endsWith('.png')).map((f) => relative(out, f)).sort()
      .map((name) => [name, createHash('sha256').update(readFileSync(join(out, name))).digest('hex')]),
  );
}
