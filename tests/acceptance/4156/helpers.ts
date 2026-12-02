import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blocked, stopOwned, type World } from '../1355/helpers.ts';

export { blocked, call, events, start, startHub, until, type Ev, type Hub, type Line, type World } from '../1355/helpers.ts';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
export const NODE = process.execPath;
export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;

export const AC1 = 'AC1 #4156.a368658c';
export const AC2 = 'AC2 #4156.372873fb';
export const AC3 = 'AC3 #4156.40d4015d';

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const READS = fileURLToPath(new URL('../1355/fixtures/reads.rs', import.meta.url));

export function requireWindows(): void {
  if (process.platform !== 'win32') blocked(`this criterion is Windows' own and this machine runs ${process.platform}, where nothing of it can read PASS; run it on the reference Windows machine (README: How to run)`);
  if (!existsSync(CLI)) blocked('packages/cli/dist/main.js is missing; run npm run build --workspaces first');
}

const homes = [homedir()];
export const tilde = (text: string): string => homes.reduce((plain, home) => plain.replaceAll(home, '~').replaceAll(home.replaceAll('\\', '/'), '~'), text);
export const slashed = (path: string): string => path.replaceAll('\\', '/');

const worlds: string[] = [];
const KEPT_OUT = /^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|AWS_BEARER|GH_|GITHUB_|GIT_|NODE_OPTIONS$|MAKEFLAGS$|CARGO_MAKEFLAGS$|MFLAGS$)/i;
export function makeWorld(): World {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh4156-')));
  worlds.push(dir);
  const [home, local, roaming, temp] = ['h', 'l', 'a', 't'].map((name) => { mkdirSync(join(dir, name)); return join(dir, name); }) as [string, string, string, string];
  homes.unshift(home);
  const set: Record<string, string> = { HOME: home, USERPROFILE: home, HOMEDRIVE: home.slice(0, 2), HOMEPATH: home.slice(2), LOCALAPPDATA: local, APPDATA: roaming, TEMP: temp, TMP: temp, GIT_CONFIG_NOSYSTEM: '1' };
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!KEPT_OUT.test(key) && !(key.toUpperCase() in set)) env[key] = value;
  return { dir, home, root: join(local, 'DeepBuild'), env: { ...env, ...set } };
}

export async function cleanup(): Promise<void> {
  await stopOwned();
  for (const dir of worlds.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
}

export function built(w: World, name: 'holder' | 'copies' | 'reads'): string {
  const source = name === 'reads' ? READS : join(FIXTURES, `${name}.rs`);
  const program = join(w.dir, `${name}.exe`);
  try {
    execFileSync('rustc', ['--edition', '2021', '-C', 'target-feature=+crt-static', '-o', program, source], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  } catch (error) {
    blocked(`rustc couldn't build ${name}.rs, a program these tests run on Windows: ${tilde(String((error as { stderr?: unknown }).stderr ?? error)).slice(0, 600)}; install the toolchain rust-toolchain.toml names, with the MSVC linker`);
  }
  return program;
}

export function git(w: World, cwd: string, args: readonly string[]): void {
  try {
    execFileSync('git', ['-c', 'user.name=dh4156', '-c', 'user.email=dh4156@example.test', ...args], { cwd, env: w.env, stdio: 'ignore', windowsHide: true });
  } catch (error) {
    blocked(`git ${args[0]} failed in ${tilde(cwd)}: ${tilde(String(error)).slice(0, 300)}; put git on PATH`);
  }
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
