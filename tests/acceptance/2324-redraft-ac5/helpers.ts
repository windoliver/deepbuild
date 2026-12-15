import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));

export const FIRST_VERSION_PAST_ALL_17 = '49.0.5';
export const OLD_VERSION = '49.0.2';

export const MANIFESTS_PINNING_THE_ENGINE = [
  'crates/deep-sandbox-wasmtime/Cargo.toml',
  'crates/deep-logic/Cargo.toml',
  'spikes/245/Cargo.toml',
];

export const readRepoText = (path: string): string => readFileSync(join(REPO, path), 'utf8');
export const readRepoJson = (path: string): any => JSON.parse(readRepoText(path));

export function engineVersionsInLock(): string[] {
  const lock = readRepoText('Cargo.lock');
  return [...lock.matchAll(/^\[\[package\]\]\r?\nname = "wasmtime"\r?\nversion = "([^"]+)"/gm)].map((m) => m[1] ?? '');
}

export function isAtOrPast(version: string, floor: string): boolean {
  const a = version.split('.').map(Number);
  const b = floor.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return true;
}

export function meteringReadings(): any[] {
  const table = readRepoJson('crates/deep-logic/metering.json');
  return Array.isArray(table.readings) ? table.readings : [table];
}

export function sandboxModulePin(): string | undefined {
  return /pub const WASMTIME: &str = "([^"]*)";/.exec(readRepoText('crates/deep-canvas-sandbox/src/module.rs'))?.[1];
}

export function scheduleSandboxPin(): string | undefined {
  return readRepoJson('crates/deep-show/schedule/full.json').interfaces?.['sandbox@1']?.implementation?.pins?.wasmtime?.version;
}

export function repoRulesEngineRows(): Record<string, string | undefined> {
  const deps = readRepoJson('scripts/repo-rules.json').deps ?? {};
  const rows: Record<string, string | undefined> = {};
  for (const manifest of MANIFESTS_PINNING_THE_ENGINE)
    for (const section of Object.values<any>(deps[manifest] ?? {}))
      if (section?.wasmtime) rows[manifest] = section.wasmtime.spec;
  return rows;
}

export function runRepoRules(): { status: number | null; lines: string[] } {
  const run = spawnSync(process.execPath, [join(REPO, 'scripts', 'repo-rules.mjs')], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return { status: run.status, lines: `${run.stdout ?? ''}`.split('\n').filter((line) => line && !line.startsWith('  Fix:')) };
}

export function buildReleaseLogic(): string {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('GIT_')) env[key] = value;
  const args = ['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'];
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...env, CARGO_TARGET_DIR: join(REPO, 'target') } });
  if (run.error) return `cargo ${args.join(' ')} could not run: ${run.error.message}`;
  return run.status === 0 ? '' : `cargo ${args.join(' ')} failed: ${(run.stderr ?? '').slice(-3000)}`;
}

export function fuelChargedPerStepNow(): { bench: number; twin: number } {
  const run = spawnSync(join(REPO, 'target', 'release', 'deep-logic'), [], { cwd: REPO, input: '{"call":"metering"}\n', encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.status !== 0) throw Error(`deep-logic exited ${run.status}: ${run.stderr}`);
  const reply = JSON.parse(run.stdout.trim().split('\n')[0] ?? '{}');
  if (reply.ok !== true || !Array.isArray(reply.fuel)) throw Error(`deep-logic metering answered ${run.stdout}`);
  return { bench: reply.fuel[0], twin: reply.fuel[1] };
}
