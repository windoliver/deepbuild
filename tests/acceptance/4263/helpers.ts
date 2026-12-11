import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const MINUTE = 60_000;
export const AC1 = 'AC1 #4263.0aacd3f1';

export const PLAIN_BUILD = ['--bin', 'deep-physics'] as const;
export const PLANTED_FEATURE = 'test-f32-sin-by-method';
export const PLANTED_FUNCTION = 'sinf';
export const PLANTED_BUILD = ['-p', 'deep-physics-rapier', '--bin', 'deep-physics', '--features', PLANTED_FEATURE] as const;

const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

export function requireWindows(): void {
  if (process.platform !== 'win32') blocked(`this criterion is Windows' own and this machine runs ${process.platform}, where nothing of it can read PASS; run it on the reference Windows machine (README: How to run)`);
}

const tilde = (text: string): string => text.replaceAll(homedir(), '~');
const tail = (text: string | null | undefined, size: number): string => JSON.stringify(tilde(text ?? '').slice(-size));
const withCargo = (): NodeJS.ProcessEnv => ({ ...process.env, PATH: `${join(homedir(), '.cargo', 'bin')}${delimiter}${process.env.PATH ?? ''}` });
const builtRunner = (): string => join(process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target'), 'debug', 'deep-physics.exe');

export function cargoBuild(args: readonly string[]): void {
  const command = `cargo build --locked ${args.join(' ')}`;
  const r = spawnSync('cargo', ['build', '--locked', ...args], { cwd: REPO, env: withCargo(), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 90 * MINUTE, windowsHide: true });
  if (r.error || r.status !== 0) blocked(`${command} failed, so there is no build for the check to read: exit ${r.status}${r.error ? ` (${r.error.message})` : ''}, stderr ends ${tail(r.stderr, 2500)}`);
  if (!existsSync(builtRunner())) blocked(`${command} left no ${tilde(builtRunner())}`);
}

export function repoRulesPhysicsBuildLines(): { lines: string[]; shown: string } {
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'repo-rules.mjs')], { cwd: REPO, env: withCargo(), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 30 * MINUTE, windowsHide: true });
  const lines = (r.stdout ?? '').split(/\r?\n/).filter((line) => /^[A-Z]+ physics-build: /.test(line));
  return { lines, shown: `node scripts/repo-rules.mjs exited ${r.status}${r.error ? ` (${r.error.message})` : ''}; its physics-build lines ${JSON.stringify(lines.map(tilde))}; stdout ends ${tail(r.stdout, 1500)}; stderr ends ${tail(r.stderr, 1500)}` };
}
