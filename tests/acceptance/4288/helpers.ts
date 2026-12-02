import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const BASE = '63c085dc6b394a2a731e95bd3d69827a6358b53f';
export const NODE = process.execPath;
export const MINUTE = 60_000;

export const AC1 = 'AC1 #4288.4addc9ba';
export const AC2 = 'AC2 #4288.98d2737e';
export const AC3 = 'AC3 #4288.cd239147';
export const AC4 = 'AC4 #4288.39612417';

export const COPY = 'dh4288-copy';
export const LINK = 'dh4288-link';

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

const homes = [homedir()];
export const tilde = (text: string): string => homes.reduce((plain, home) => plain.replaceAll(home, '~'), text);
export const shown = (text: string, size = 600): string => tilde(text).slice(0, size);

export interface World { dir: string; copy: string; link: string; home: string; table: string; empty: string; env: NodeJS.ProcessEnv }
export interface Ran { status: number | null; signal: string | null; stdout: string; stderr: string }

const KEPT_OUT = /^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|AWS_BEARER|GH_|GITHUB_|GIT_|NODE_OPTIONS$|NODE_TEST_CONTEXT$|MAKEFLAGS$|CARGO_MAKEFLAGS$|MFLAGS$|TMPDIR$|PATH$|HOME$)/i;
const worlds: string[] = [];

export function requireCheckout(): void {
  if (!existsSync(join(REPO, 'node_modules', 'typescript'))) blocked(`${tilde(REPO)} has no node_modules; run npm ci --no-audit --no-fund there first`);
  if (process.platform === 'win32') blocked('these criteria run on macOS and Linux, where a path through a link is what the scripts are started by; this machine runs win32');
}

export function isolatedEnv(dir: string, set: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!KEPT_OUT.test(key)) env[key] = value;
  return { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CEILING_DIRECTORIES: dir, ...set };
}

export function ownedDir(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  worlds.push(dir);
  return dir;
}

export function makeWorld(plant?: (copy: string) => void): World {
  requireCheckout();
  const dir = ownedDir('dh4288-');
  const copy = join(dir, COPY), link = join(dir, LINK);
  const [home, table, bin, temp, empty] = ['home', 'table', 'bin', 'tmp', 'empty'].map((name) => { mkdirSync(join(dir, name)); return join(dir, name); }) as [string, string, string, string, string];
  homes.unshift(home);
  symlinkSync(NODE, join(bin, 'node'));
  cpSync(join(REPO, 'scripts'), join(copy, 'scripts'), { recursive: true });
  symlinkSync(join(REPO, 'node_modules'), join(copy, 'node_modules'));
  for (const file of ['packages/hub/package.json', 'crates/deep-canvas/src/craft.json']) {
    mkdirSync(dirname(join(copy, file)), { recursive: true });
    cpSync(join(REPO, file), join(copy, file));
  }
  mkdirSync(join(copy, 'packages', 'contracts', 'schemas'), { recursive: true });
  plant?.(copy);
  symlinkSync(copy, link);
  if (realpathSync(link) !== copy || link === copy) blocked(`the link ${link} the test made doesn't lead to ${copy}`);
  const env = isolatedEnv(dir, { HOME: home, TMPDIR: temp, PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`, DEEP_THROTTLE_TABLE: table });
  return { dir, copy, link, home, table, empty, env };
}

export function cleanup(): void {
  for (const dir of worlds.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

export function run(command: string, args: readonly string[], env: NodeJS.ProcessEnv, cwd: string): Promise<Ran> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 3 * MINUTE, killSignal: 'SIGKILL' });
    let stdout = '', stderr = '';
    child.stdout.setEncoding('utf8').on('data', (text: string) => { stdout += text; });
    child.stderr.setEncoding('utf8').on('data', (text: string) => { stderr += text; });
    child.once('error', (error) => reject(Error(`BLOCKED: ${command} could not start: ${error.message}`)));
    child.once('close', (status, signal) => resolve({ status, signal, stdout, stderr }));
  });
}

export function baseBytes(path: string): string {
  const shown = spawnSync('git', ['show', `${BASE}:${path}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (shown.status !== 0) blocked(`git can't read ${path} at the base ${BASE.slice(0, 9)}, which the planted programs are made from: ${shown.stderr.trim()}; fetch that commit`);
  return shown.stdout;
}

export function writePlanted(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

export function grantsIn(table: string): Array<Record<string, unknown>> {
  const log = join(table, 'log');
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line) as Record<string, unknown>]; } catch { return []; }
  }).filter((entry) => entry.event === 'granted');
}

export async function plantedFailure(scenario: () => Promise<void>): Promise<string> {
  try {
    await scenario();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/^(BLOCKED|INCONCLUSIVE)\b/.test(message)) throw error;
    return message;
  }
  return '';
}
