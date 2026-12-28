import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import { LOOK, asset, blocked, documentOf, ffmpeg, ffmpegTools, putStore, videoItem, type JsonObject, type JsonValue } from '../499/video/helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const ITEM = 'rec';
export const WORKER = 'decode-worker-live';

const tilde = (path: string): string => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path);
const brief = (v: JsonValue | undefined): string => tilde(JSON.stringify(v) ?? 'nothing').slice(0, 800);

export function useRenderBinary(): () => string {
  const supplied = process.env['DEEP_BIN_DIR'];
  const path = join(supplied === undefined ? join(REPO, 'target', 'debug') : resolve(supplied), 'deep-canvas-render');
  let error = 'its file was never looked for';
  beforeAll(() => {
    error = '';
    if (supplied === undefined) {
      const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
      const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-canvas-render'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
      if (run.error) error = `cargo could not run: ${run.error.message}`;
      else if (run.status !== 0) error = `cargo build --locked --bin deep-canvas-render failed:\n${tilde(run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n')).slice(-4000)}`;
    }
    if (error === '') {
      try {
        accessSync(path, constants.X_OK);
      } catch {
        error = `${tilde(path)} is missing or not executable`;
      }
    }
  }, TIMEOUT);
  return () => {
    if (error !== '') blocked(`the binary deep-canvas-render isn't there: ${error}`);
    return path;
  };
}

export function useTemp(tag: string): () => string {
  const made: string[] = [];
  afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => {
    const d = mkdtempSync(join(tmpdir(), `deep-2140-${tag}-`));
    made.push(d);
    return d;
  };
}

export function buildStartLogger(dir: string): string {
  if (process.platform !== 'darwin') blocked(`the live view and its decode worker run on macOS only; this is ${process.platform}`);
  const out = join(dir, 'start-log.dylib');
  const run = spawnSync('cc', ['-dynamiclib', '-o', out, join(HERE, 'start-log.c')], { encoding: 'utf8' });
  if (run.error || run.status !== 0 || !existsSync(out)) blocked(`cc couldn't build the start logger: ${run.error?.message ?? tilde(run.stderr ?? '')}; unblock: xcode-select --install`);
  return out;
}

export interface Movie { path: string; store: string; sha: string }

export function realMovie(dir: string): Movie {
  ffmpegTools();
  const path = join(dir, 'private.mp4');
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30', '-frames:v', '30', '-c:v', 'libx264', '-bf', '0', '-g', '30', '-pix_fmt', 'yuv420p', path]);
  const store = join(dir, 'store');
  const sha = putStore(store, readFileSync(path));
  return { path, store, sha };
}

export function boardNaming(name: string, sha: string): JsonObject {
  return documentOf('2140-ac4', 'board', [640, 360], [videoItem(ITEM, name, [0, 0, 320, 240])], { [ITEM]: asset(sha) }, {}, { span: '2s' });
}

export interface Start { pid: number; argv: string[] }
export interface Session { answer: JsonValue; starts: Start[] }

export function sessionWithStartLog(bin: string, logger: string, dir: string, doc: JsonObject, store: string, what: string): Session {
  const log = join(dir, `starts-${Math.random().toString(36).slice(2)}.log`);
  const line: JsonObject = { look: LOOK, store, steps: [{ doc, t: 0, view: { zoom: 1, theme: 'light' }, frames: 1 }] };
  const env = { ...process.env, DYLD_INSERT_LIBRARIES: logger, DEEP_START_LOG: log };
  const run = spawnSync(bin, ['session'], { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', env, maxBuffer: 256 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
  if (run.error) expect.fail(`${what}: deep-canvas-render session didn't finish: ${run.error.message}`);
  expect(run.status, `${what}: deep-canvas-render session exits 0 (signal ${run.signal ?? 'none'}); stderr: ${tilde(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: deep-canvas-render session answers one line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  if (typeof answer === 'object' && answer !== null && !Array.isArray(answer) && answer['code'] === 'unsupported_platform') blocked(`${what}: deep-canvas-render answers unsupported_platform`);
  const starts = existsSync(log)
    ? readFileSync(log, 'utf8').split('\n').filter((l) => l !== '').map((l) => { const [pid, ...argv] = l.split('\t'); return { pid: Number(pid), argv }; })
    : [];
  if (!starts.some((s) => s.argv[1] === 'session')) blocked(`${what}: the start logger didn't see the render process itself start, so it can't see a worker either (DYLD_INSERT_LIBRARIES not honoured?); it logged ${JSON.stringify(starts.map((s) => s.argv.map(tilde)))}`);
  return { answer, starts };
}

export const workerStarts = (s: Session): Start[] => s.starts.filter((x) => x.argv[1] === WORKER);
export const describeStarts = (starts: readonly Start[]): string => JSON.stringify(starts.map((s) => s.argv.map(tilde)));
export const describeAnswer = brief;
