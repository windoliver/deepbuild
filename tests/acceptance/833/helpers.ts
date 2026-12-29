import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';

export type Obj = { [key: string]: any };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 5_400_000;
export const STEP_FLICKS = 705_600_000 / 60;
export const CLOCK = 'reading:clock';
export const HOUR = 3_600;
export const DAY = 24 * HOUR;
export const START = 1_750_000_000;

export const show = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500).replaceAll(homedir(), '~');
export const scalar = (v: unknown): number => Number(Array.isArray(v) ? v[0] : v);

const folders: string[] = [];
const children: ChildProcess[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-833-${tag}-`)));
  folders.push(dir);
  return dir;
}
afterAll(() => {
  for (const child of children.splice(0)) child.kill('SIGKILL');
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const RUST_BINS = ['/opt/homebrew/opt/rustup/bin', join(homedir(), '.cargo', 'bin')].filter((dir) => existsSync(dir));
const binaries = new Map<string, string>();
function built(name: string, crate: string): string {
  const known = binaries.get(name);
  if (known) return known;
  const env = { ...process.env, PATH: [...RUST_BINS, process.env['PATH'] ?? ''].join(':'), CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync('cargo', ['build', '--locked', '-p', crate, '--bin', name], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (run.status !== 0) throw Error(`BLOCKED: ${name} did not build: ${(run.error?.message ?? run.stderr).slice(-2000).replaceAll(homedir(), '~')}`);
  const bin = join(tempDir('bin'), name);
  copyFileSync(join(TARGET, 'debug', name), bin);
  binaries.set(name, bin);
  return bin;
}

export interface Running { line(): Promise<Obj>; call(line: Obj): Promise<Obj>; quit(): Promise<void> }
function running(bin: string, args: string[], env: NodeJS.ProcessEnv = {}): Running {
  const child = spawn(bin, args, { cwd: REPO, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'ignore'] });
  children.push(child);
  child.stdin.on('error', () => undefined);
  const exited = new Promise<void>((done) => { child.once('exit', () => done()); });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const line = async (): Promise<Obj> => {
    const next = await lines.next();
    return next.done ? { ok: false, code: 'exited', args } : JSON.parse(next.value) as Obj;
  };
  let last: Promise<unknown> = Promise.resolve();
  const call = (asked: Obj): Promise<Obj> => {
    const reply = last.then(() => {
      child.stdin.write(`${JSON.stringify(asked)}\n`);
      return line();
    });
    last = reply;
    return reply;
  };
  return { line, call, quit: async () => { child.stdin.end(); await exited; } };
}
export const deepLogic = (args: string[] = [], env: NodeJS.ProcessEnv = {}): Running => running(built('deep-logic', 'deep-logic'), args, env);
export async function inOneProcess(line: Obj, args: string[] = []): Promise<Obj> {
  const process = deepLogic(args);
  const reply = await process.call(line);
  await process.quit();
  return reply;
}
export async function deepDrive(): Promise<Running> {
  const drive = running(built('deep-drive', 'deep-replica'), ['--out', tempDir('drive')]);
  expect(await drive.line(), 'deep-drive says it is ready').toEqual({ ready: true });
  return drive;
}

interface Program { sha: string; b64: string }
function program(name: string): Program {
  const bytes = readFileSync(join(HERE, `${name}.wasm`));
  return { sha: createHash('sha256').update(bytes).digest('hex'), b64: bytes.toString('base64') };
}
const F64 = { type: 'f64' };
const I32 = { type: 'i32' };
export function idlePiece(params: Obj = {}): Obj {
  const idle = program('idle');
  return {
    seed: 833,
    class: 'figure',
    controls: {},
    items: {
      idle: {
        kind: 'logic@1',
        params: {
          program: idle.sha, step_rate: 60, reads: [CLOCK], checkpoint: { every: 60 },
          writes: { away: F64, back: F64, grown: I32, now: F64, offset: F64, save: I32 },
          ...params,
        },
      },
    },
    assets: { [idle.sha]: idle.b64 },
  };
}
export function withMachineClockReader(piece: Obj, id: string): Obj {
  const reader = program('machine-clock');
  return {
    ...piece,
    items: { ...piece['items'], [id]: { kind: 'logic@1', params: { program: reader.sha, step_rate: 60, reads: [], writes: { now: F64 } } } },
    assets: { ...piece['assets'], [reader.sha]: reader.b64 },
  };
}

export const arrayAt = (steps: Obj[], k: number, name: string): number => scalar(steps.find((s) => s['step'] === k)?.['arrays']?.[`idle.${name}`]);
export const clockEntries = (track: Obj[]): Obj[] => track.filter((e) => e['reading'] === CLOCK);
export const readingAt = (track: Obj[], k: number): Obj | undefined => clockEntries(track).filter((e) => e['t'] <= k * STEP_FLICKS).at(-1);
