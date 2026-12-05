import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WRITES, type Program } from './program.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

export const DOC = '01JB1500R00000000000000001';
export const ITEM = 'fill';
const PEER: JsonObject = { pid: 3002, start: 3_000 };
const SESSION = { id: 'sess-1500', thread: 'thread-1500', name: 'Claude Code: patches', process: { pid: 4100, start: 1_000 } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 },
  { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: JsonValue | undefined): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);

export function buildShow(into: string): { bin: string; error: string } {
  const args = ['build', '--locked', '--release', '--bin', 'deep-show'];
  const env: NodeJS.ProcessEnv = { ...process.env, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}) };
  const run = spawnSync('cargo', args, {
    cwd: REPO,
    env,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    killSignal: 'SIGKILL',
    // deadline: a stale release deep-show builds within this, so a hung build fails instead of holding the lane's 20-minute cap
    timeout: 840_000,
  });
  if (run.error) return { bin: '', error: `cargo ${args.join(' ')} could not finish: ${run.error.message}` };
  if (run.status !== 0) return { bin: '', error: `cargo ${args.join(' ')} exited ${String(run.status)}: ${(run.stderr ?? '').slice(-3000)}` };
  const bin = join(into, 'deep-show');
  copyFileSync(join(TARGET, 'release', 'deep-show'), bin);
  return { bin, error: '' };
}

export function putAsset(evidence: string, p: Program): void {
  const dir = join(evidence, p.sha.slice(0, 2));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, p.sha.slice(2)), p.bytes);
}

export function board(p: Program, description: string): JsonObject {
  return {
    format: 1, profile: 'board', seed: 1500, title: 'Fill', description, size: [640, 360],
    transport: { span: '5s', frame_rate: [60, 1] }, requires: { modules: { logic: '^1' } },
    items: {
      [ITEM]: {
        id: ITEM, kind: 'logic@1', name: 'Logic fill', order: 'z0',
        params: {
          program: p.sha, step_rate: 60, writes: WRITES as unknown as JsonObject,
          budget: { fuel: 2_000_000, memory: 64 }, checkpoint: { budget: 536_870_912 },
        },
      },
    },
  };
}

export const present = (document: JsonObject): JsonObject => ({ call: 'deep show', peer: PEER, doc: DOC, document, include: ['issues'] });

export function scenario(evidence: string, calls: JsonObject[]): JsonObject {
  return {
    evidence,
    sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } },
    processes: PROCESSES,
    panels: { main: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'main' } },
    calls,
  };
}

export interface Shown { status: number | null; error: string; replies: JsonValue[]; stdout: string; stderr: string }

export function runShow(bin: string, sc: JsonObject): Shown {
  const run = spawnSync(bin, ['run'], {
    cwd: REPO,
    input: `${JSON.stringify(sc)}\n`,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    killSignal: 'SIGKILL',
    // deadline: one deep-show run of the 64 MiB document and its patches ends within this, so a hang fails instead of holding the lane
    timeout: 300_000,
  });
  const stdout = run.stdout ?? '';
  const lines = stdout.split('\n').filter((l) => l !== '');
  let replies: JsonValue[] = [];
  const first = lines[0];
  if (first !== undefined) {
    try {
      const out = JSON.parse(first) as JsonValue;
      if (isObject(out) && Array.isArray(out['replies'])) replies = out['replies'];
    } catch {
      replies = [];
    }
  }
  return { status: run.status, error: run.error ? run.error.message : '', replies, stdout, stderr: run.stderr ?? '' };
}
