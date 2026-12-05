import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import type { JsonObject, JsonValue } from './board.ts';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BINS = ['/opt/homebrew/opt/rustup/bin', join(process.env['HOME'] ?? '', '.cargo', 'bin')].filter((d) => existsSync(d));

export function releaseLogic(dir: string): string {
  const run = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26,
    env: { ...process.env, RUSTC_WRAPPER: '', ...(RUSTUP_BINS.length ? { PATH: `${RUSTUP_BINS.join(':')}:${process.env['PATH'] ?? ''}` } : {}) },
  });
  if (run.error || run.status !== 0) throw Error(`BLOCKED: cargo build --locked --release -p deep-logic didn't build: ${run.error?.message ?? run.stderr.slice(-3000)}`);
  const bin = join(dir, 'deep-logic');
  copyFileSync(join(TARGET, 'release', 'deep-logic'), bin);
  return bin;
}

export const scratch = (): string => mkdtempSync(join(tmpdir(), 'deep-3604-budget-'));
export const drop = (dir: string): void => rmSync(dir, { recursive: true, force: true });

export interface Live { call: (c: JsonObject) => Promise<JsonObject>; stop: () => void }
export function live(bin: string): Live {
  const child = spawn(bin, [], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting: ((reply: JsonObject) => void)[] = [];
  let stderr = '';
  let gone = false;
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d: string) => { stderr += d; });
  child.stdin.on('error', () => {});
  const lines = createInterface({ input: child.stdout });
  lines.on('line', (l) => {
    let parsed: JsonValue;
    try { parsed = JSON.parse(l) as JsonValue; } catch { parsed = { ok: false, code: 'unparsed', line: l.slice(0, 500) }; }
    const reply = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : { ok: false, code: 'not_an_object' };
    waiting.shift()?.(reply);
  });
  child.once('exit', (code) => {
    gone = true;
    for (const w of waiting.splice(0)) w({ ok: false, code: 'exited', status: code, stderr: stderr.slice(-1500) });
  });
  return {
    call: (c) => new Promise<JsonObject>((res) => {
      if (gone) { res({ ok: false, code: 'exited', stderr: stderr.slice(-1500) }); return; }
      waiting.push(res);
      child.stdin.write(`${JSON.stringify(c)}\n`);
    }),
    stop: () => { if (!gone && child.pid !== undefined) process.kill(child.pid, 'SIGKILL'); },
  };
}

export const show = (v: unknown): string => JSON.stringify(v)?.slice(0, 1500) ?? String(v);
export const isObj = (v: JsonValue | undefined): v is JsonObject => v !== null && v !== undefined && typeof v === 'object' && !Array.isArray(v);
export const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)] ?? Number.NaN;
