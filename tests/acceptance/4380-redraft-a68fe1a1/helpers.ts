import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const AC = 'AC4 #4380.a68fe1a1';
export const SAMPLE_RATE = 48_000;
export const NINE_MINUTES_S = 540;

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TOOL = join(HERE, 'tool');
const BUILD = join(REPO, 'target', 'acceptance', '4380-redraft-a68fe1a1');
const TARGET = join(BUILD, 'target');
const MIB = 1024 * 1024;

export type Bin = 'reverb-play' | 'reverb-packed';
export type Reading = Record<string, unknown>;

export function blocked(why: string): never {
  throw new Error(`BLOCKED: ${why}; this is not a pass`);
}

export function loadReading(): string {
  return `load ${loadavg()[0]!.toFixed(2)} on ${cpus().length} cores`;
}

export function p50(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

const manifest = (): string => `[package]
name = "acceptance-4380-redraft-a68fe1a1"
version = "0.0.0"
edition = "2021"
license = "Apache-2.0"
publish = false

[[bin]]
name = "reverb-play"
path = ${JSON.stringify(join(TOOL, 'play.rs'))}

[[bin]]
name = "reverb-packed"
path = ${JSON.stringify(join(TOOL, 'packed.rs'))}

[dependencies]
deep-canvas = { path = ${JSON.stringify(join(REPO, 'crates', 'deep-canvas'))} }
deep-canvas-media = { path = ${JSON.stringify(join(REPO, 'crates', 'deep-canvas-media'))} }
serde_json = { version = "1", features = ["preserve_order", "float_roundtrip"] }
sha2 = "0.10"

[workspace]
`;

const cargoEnv = (): NodeJS.ProcessEnv => ({
  ...process.env,
  PATH: `/opt/homebrew/opt/rustup/bin${delimiter}${process.env['PATH'] ?? ''}`,
  CARGO_TARGET_DIR: TARGET,
});

const built = new Map<Bin, string>();

export function buildTool(bin: Bin): string {
  const known = built.get(bin);
  if (known) return known;
  mkdirSync(BUILD, { recursive: true });
  writeFileSync(join(BUILD, 'Cargo.toml'), manifest());
  if (!existsSync(join(BUILD, 'Cargo.lock'))) copyFileSync(join(REPO, 'Cargo.lock'), join(BUILD, 'Cargo.lock'));
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--', 'cargo', 'build', '--release', '--manifest-path', join(BUILD, 'Cargo.toml'), '--bin', bin], {
    cwd: REPO, env: cargoEnv(), encoding: 'utf8', maxBuffer: 64 * MIB,
  });
  if (r.error) blocked(`cargo could not run to build ${bin}: ${r.error.message}`);
  if (r.status !== 0) {
    const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking|Compiling|Finished|Downloaded|Downloading|Locking|Updating|Adding/.test(l));
    blocked(`${bin}, which drives the reverb's ${bin === 'reverb-packed' ? 'packed checkpoint (State::to_bytes and State::from_bytes)' : 'processing and JSON checkpoint'}, did not build:\n${lines.join('\n').slice(-3000)}`);
  }
  const path = join(TARGET, 'release', process.platform === 'win32' ? `${bin}.exe` : bin);
  if (!existsSync(path)) blocked(`${bin} built but ${path} is missing`);
  built.set(bin, path);
  return path;
}

export function runTool(bin: Bin, args: string[]): Reading {
  const path = buildTool(bin);
  const r = spawnSync(path, args, { encoding: 'utf8', maxBuffer: 64 * MIB, timeout: 20 * 60_000 });
  if (r.error) throw new Error(`${bin} ${args.join(' ')} could not run: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${bin} ${args.join(' ')} exited ${String(r.status ?? r.signal)}:\n${(r.stderr ?? '').slice(-3000)}`);
  return JSON.parse(r.stdout.trim()) as Reading;
}

export function numbersIn(reading: Reading, key: string): number[] {
  const v = reading[key];
  if (!Array.isArray(v) || v.length === 0 || !v.every((x) => typeof x === 'number')) throw new Error(`the reading has no ${key}: ${JSON.stringify(reading)}`);
  return v as number[];
}

export function numberIn(reading: Reading, key: string): number {
  const v = reading[key];
  if (typeof v !== 'number') throw new Error(`the reading has no number ${key}: ${JSON.stringify(reading)}`);
  return v;
}

export function sampleName(index: number): string {
  const frame = Math.floor(index / 2);
  return `sample ${index} (frame ${frame}, channel ${index % 2}, at ${(NINE_MINUTES_S + frame / SAMPLE_RATE).toFixed(6)} s)`;
}
