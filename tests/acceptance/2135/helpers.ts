import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const AC1 = '#2135.eaa170aa';
export const AC2 = '#2135.b8eee63a';
export const AC3 = '#2135.81b0ce18';
export const MINUTE = 60_000;

export const CARGO_ENV: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
export const debugBin = (name: string): string => join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', name);

const cargoErrors = (stderr: string, max = 3000): string =>
  stderr.split('\n').filter((l) => !/Blocking waiting|^\s*Compiling|^\s*Finished|^\s*Downloaded|^\s*Downloading|^\s*Checking|^\s*Locking|^\s*Updating/.test(l)).join('\n').slice(-max);

export interface Cargo { status: number | null; stdout: string; stderr: string }
export function cargo(args: string[]): Cargo {
  const r = spawnSync('cargo', args, { cwd: REPO, env: CARGO_ENV, encoding: 'utf8', maxBuffer: 1 << 28 });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? r.error?.message ?? '' };
}
export function build(args: string[]): void {
  const r = cargo(['build', '--locked', ...args]);
  expect(r.status, `BLOCKED: cargo build --locked ${args.join(' ')} failed: ${cargoErrors(r.stderr)}`).toBe(0);
}
export const errorsOf = cargoErrors;

const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `da2135-${tag}-`)));
  made.push(dir);
  return dir;
}
export function removeTemps(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export const pause = (ms: number): Promise<void> => new Promise((resolve) => {
  // deadline: the pause between two reads of a poll that has its own deadline
  setTimeout(resolve, ms);
});
export async function poll<T>(read: () => T | undefined, ms: number, every = 250): Promise<T | undefined> {
  for (let tries = Math.ceil(ms / every); tries > 0; tries--) {
    const found = read();
    if (found !== undefined) return found;
    await pause(every);
  }
  return read();
}

export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const scriptOf = (dir: string | undefined): string | null =>
  dir !== undefined && existsSync(join(dir, 'main.js')) ? sha256(readFileSync(join(dir, 'main.js'))) : null;
export const foldersIn = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir).map((name) => join(dir, name)).filter((path) => statSync(path).isDirectory()).sort() : [];

export interface Proc { pid: number; ppid: number; comm: string }
export function processes(): Proc[] {
  const out = spawnSync('/bin/ps', ['-A', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8', maxBuffer: 1 << 24 }).stdout;
  return out.split('\n').map((line) => /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line)).filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), comm: m[3]!.trim() }));
}
export const argsOf = (pid: number): string => spawnSync('/bin/ps', ['-ww', '-o', 'args=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
export const panelDirOf = (args: string): string | undefined => / --panel (\S+)/.exec(args)?.[1];
export const childrenNamed = (pid: number, name: string): Proc[] => processes().filter((p) => p.ppid === pid && p.comm.split('/').at(-1) === name);

export async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

export function selfSignedPem(dir: string): string {
  const at = (f: string): string => join(dir, f);
  writeFileSync(at('ca.cnf'), '[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = deep-2135 throwaway authority\n');
  for (const args of [
    ['ecparam', '-name', 'prime256v1', '-param_enc', 'named_curve', '-out', at('p256.pem')],
    ['req', '-x509', '-new', '-newkey', `ec:${at('p256.pem')}`, '-nodes', '-keyout', at('ca.key'), '-out', at('ca.pem'), '-days', '2', '-config', at('ca.cnf')],
  ]) {
    const r = spawnSync('openssl', args, { cwd: dir, encoding: 'utf8' });
    expect(r.status, `BLOCKED: openssl ${args[0]} made no PEM: ${r.error?.message ?? r.stderr}`).toBe(0);
  }
  return at('ca.pem');
}

export interface Ran { status: number | null; signal: string | null; stdout: string; stderr: string; timedOut: boolean }
export function runAsync(argv: string[], timeoutMs: number): Promise<Ran> {
  return new Promise((resolve) => {
    const child: ChildProcess = spawn(argv[0]!, argv.slice(1), { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout!.setEncoding('utf8').on('data', (d: string) => { stdout += d; });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
    // deadline: a run that hangs is stopped by its own PID
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.once('error', (e) => { clearTimeout(timer); resolve({ status: null, signal: null, stdout, stderr: `${argv[0]} could not run: ${e.message}`, timedOut }); });
    child.once('close', (status, signal) => { clearTimeout(timer); resolve({ status, signal, stdout, stderr, timedOut }); });
  });
}
export function lastJson(stdout: string): unknown {
  const lines = stdout.split('\n').map((l) => l.trim()).filter((l) => l !== '');
  try { return lines.length ? JSON.parse(lines.at(-1)!) : null; } catch { return null; }
}
