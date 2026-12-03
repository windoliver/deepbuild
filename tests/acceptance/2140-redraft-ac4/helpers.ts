import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import { LOOK, asset, blocked, cfr30, documentOf, putStore, videoItem, type JsonObject, type JsonValue } from '../499/video/helpers.ts';
import { useBinary } from '../3467/helpers.ts';

const SUITE = dirname(fileURLToPath(import.meta.url));
const REPO = join(SUITE, '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const TAG = 'AC4 #2140.ee6595b6';
export const ITEM = 'rec';
export const ASSET_PATH = `items/${ITEM}/params/asset`;

export const tilde = (text: string): string => text.split(homedir()).join('~');

export interface Start { pid: number; ppid: number; argv: string[] }
export interface Run { answer: JsonObject; starts: Start[]; renderPid: number }
export interface Movie { file: string; store: string; sha: string }

export function useRenderBinary(): () => string {
  return useBinary('deep-canvas-render');
}

export function useTemp(): () => string {
  const made: string[] = [];
  afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => {
    const d = mkdtempSync(join(tmpdir(), 'deep-2140-ac4-'));
    made.push(d);
    return d;
  };
}

export function useStartRecorder(temp: () => string): () => string {
  let library = '';
  let error = '';
  beforeAll(() => {
    if (process.platform !== 'darwin') { error = `the live view and its decode worker are macOS only; this is ${process.platform}`; return; }
    library = join(temp(), 'starts.dylib');
    const made = spawnSync('clang', ['-dynamiclib', '-o', library, join(SUITE, 'starts.c')], { encoding: 'utf8' });
    if (made.error || made.status !== 0) error = `the start recorder doesn't build (clang): ${made.error?.message ?? tilde(made.stderr ?? '').slice(0, 1500)}`;
  });
  return () => {
    if (error !== '') blocked(error);
    return library;
  };
}

export function movieOutsideStore(temp: () => string): Movie {
  const dir = temp();
  const file = join(dir, 'private.mp4');
  cfr30(file);
  const store = join(dir, 'store');
  mkdirSync(store, { recursive: true });
  return { file, store, sha: putStore(store, readFileSync(file)) };
}

export function boardNaming(movie: Movie, named: string): JsonObject {
  return documentOf('2140-ac4', 'board', [640, 360], [videoItem(ITEM, named, [0, 0, 320, 240])], { [ITEM]: asset(movie.sha) }, {}, { span: '2s' });
}

export function sessionLine(doc: JsonObject, store: string): JsonObject {
  return { look: LOOK, store, steps: [{ doc, t: 0, view: { zoom: 1, theme: 'light' }, frames: 1 }] };
}

export function runRecordingStarts(bin: string, library: string, line: JsonObject, temp: () => string, what: string): Run {
  const log = join(temp(), 'starts.jsonl');
  const run = spawnSync(bin, ['session'], {
    cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL',
    env: { ...process.env, DYLD_INSERT_LIBRARIES: library, DEEP_2140_STARTS: log },
  });
  if (run.error) expect.fail(`${what}: deep-canvas-render session didn't finish: ${run.error.message}`);
  expect(run.status, `${what}: deep-canvas-render session exits 0; stderr: ${tilde(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(typeof answer === 'object' && answer !== null && !Array.isArray(answer), `${what}: the answer is an object`).toBe(true);
  const obj = answer as JsonObject;
  if (obj['ok'] === false && obj['code'] === 'unsupported_platform') blocked(`${what}: deep-canvas-render answers unsupported_platform`);
  const starts = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Start) : [];
  const own = starts.filter((s) => s.argv[1] === 'session');
  if (own.length !== 1) blocked(`${what}: the start recorder wasn't loaded into deep-canvas-render session (it logged ${own.length} such starts), so the run says nothing of the workers it started; a hardened or restricted binary ignores DYLD_INSERT_LIBRARIES`);
  return { answer: obj, starts, renderPid: own[0]!.pid };
}

export function workersOf(run: Run): Start[] {
  return run.starts.filter((s) => s.ppid === run.renderPid && s.argv[1] === 'decode-worker-live');
}

export function requireRecorderSeesWorkers(bin: string, library: string, movie: Movie, temp: () => string): void {
  const run = runRecordingStarts(bin, library, sessionLine(boardNaming(movie, movie.sha), movie.store), temp, 'the recorder check: the movie named by its hash');
  if (workersOf(run).length === 0) blocked(`the start recorder logged no decode-worker-live child when the movie is named by its hash (answer ${tilde(JSON.stringify(run.answer)).slice(0, 300)}), so a run with none says nothing`);
}

export const showStart = (s: Start): string => tilde(s.argv.join(' '));
