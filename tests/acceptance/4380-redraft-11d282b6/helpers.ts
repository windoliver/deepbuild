import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TOOL_DIR = join(REPO, 'target', 'acceptance', '4380-redraft-11d282b6');
const MANIFEST = join(TOOL_DIR, 'Cargo.toml');
const TOOL_TARGET = join(TOOL_DIR, 'target');

export type ToolBin = 'speed' | 'checkpoint';

function writeToolManifest(): void {
  mkdirSync(TOOL_DIR, { recursive: true });
  const crate = (name: string) => JSON.stringify(join(REPO, 'crates', name));
  const bin = (name: ToolBin) => `[[bin]]\nname = "${name}"\npath = ${JSON.stringify(join(HERE, 'tool', `${name}.rs`))}\n`;
  writeFileSync(MANIFEST, [
    '[package]\nname = "acceptance-4380-redraft-11d282b6"\nversion = "0.0.0"\nedition = "2021"\npublish = false\n',
    bin('speed'),
    bin('checkpoint'),
    `[dependencies]\ndeep-canvas-media = { path = ${crate('deep-canvas-media')} }\ndeep-canvas = { path = ${crate('deep-canvas')} }\nserde_json = { version = "1", features = ["preserve_order", "float_roundtrip"] }\n`,
    '[workspace]\n',
  ].join('\n'));
  if (!existsSync(join(TOOL_DIR, 'Cargo.lock'))) copyFileSync(join(REPO, 'Cargo.lock'), join(TOOL_DIR, 'Cargo.lock'));
}

export function buildToolOrThrowBlocked(name: ToolBin): string {
  writeToolManifest();
  const run = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--wait', '1440', '--', 'cargo', 'build', '--release', '--manifest-path', MANIFEST, '--bin', name], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, CARGO_TARGET_DIR: TOOL_TARGET },
  });
  if (run.status !== 0) {
    const errors = `${run.stdout ?? ''}\n${run.stderr ?? ''}`.split('\n').filter((l) => !/Compiling|Blocking|Finished|Downloaded|Downloading|Updating|Locking|Adding/.test(l)).join('\n').slice(-3000);
    throw new Error(`BLOCKED: the tool's ${name} binary (target/acceptance/4380-redraft-11d282b6, cargo build --release --bin ${name} through scripts/throttle.mjs build) did not build, exit ${String(run.status)}:\n${errors}`);
  }
  return join(TOOL_TARGET, 'release', name);
}

export function runToolForJson(bin: string, args: string[], timeoutMs: number): Record<string, unknown> {
  const run = spawnSync(bin, args, { cwd: REPO, encoding: 'utf8', timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`${bin} ${args.join(' ')} exited ${String(run.status)} (${String(run.signal)}): ${(run.stderr ?? '').slice(-3000)}`);
  return JSON.parse(run.stdout.trim().split('\n').at(-1)!) as Record<string, unknown>;
}

export function oneMinuteLoad(): number {
  return loadavg()[0]!;
}
