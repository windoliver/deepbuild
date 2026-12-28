import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pixelsOf } from './png.ts';
import type { LogicProgram } from './programs.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
export const SLOW = 7_200_000;
const MIB = 1024 * 1024;
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const WAT = join(REPO, 'tests', 'acceptance', '544', 'wat');
const WAT_TARGET = join(REPO, 'target', 'acceptance-214-redraft-5674-wat');

export const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

function cargoBuild(args: string[], cwd: string, target: string): void {
  const env = {
    ...process.env,
    CARGO_INCREMENTAL: '0',
    CARGO_PROFILE_DEV_DEBUG: '0',
    CARGO_TARGET_DIR: target,
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  const run = spawnSync('cargo', ['build', '--locked', ...args], { cwd, env, encoding: 'utf8', maxBuffer: 64 * MIB });
  if (run.status !== 0) throw Error(`BLOCKED: cargo build ${args.join(' ')} failed: ${run.error?.message ?? run.stderr.slice(-3000)}`);
}

export function builtBins(): string {
  const supplied = process.env['DEEP_BIN_DIR'];
  if (supplied === undefined) cargoBuild(['--bin', 'deep-gpu', '--bin', 'deep-logic'], REPO, join(REPO, 'target'));
  cargoBuild(['--manifest-path', join(WAT, 'Cargo.toml')], WAT, WAT_TARGET);
  return supplied === undefined ? join(REPO, 'target', 'debug') : resolve(supplied);
}

export interface Assembled extends LogicProgram { sha: string; path: string }
export function assembled(dir: string, program: LogicProgram): Assembled {
  const file = join(dir, `${program.id}.wat`);
  writeFileSync(file, program.text);
  const run = spawnSync(join(WAT_TARGET, 'debug', 'acceptance-544-wat'), [dir, file], { encoding: 'utf8' });
  if (run.status !== 0) throw Error(`the assembler refused ${program.id}: ${run.stderr}`);
  const path = join(dir, `${program.id}.wasm`);
  return { ...program, path, sha: sha256(readFileSync(path)) };
}

function answered(bin: string, args: string[], line: JsonObject): JsonObject {
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: SLOW, killSignal: 'SIGKILL' });
  if (run.status !== 0) throw Error(`${bin} exits ${run.status ?? run.signal}: ${run.stderr.slice(-2000)}`);
  const answer = JSON.parse(run.stdout) as JsonObject;
  if (answer['ok'] !== true) throw Error(`${bin} refuses the call: ${JSON.stringify(answer).slice(0, 2000)}`);
  return answer;
}

export const logicItem = (p: Assembled): JsonObject => ({ kind: 'logic@1', params: { program: p.sha, step_rate: 60, reads: [], writes: p.writes, budget: p.budget } });

export interface Baked { traps: JsonValue; fuel: number[] }
export function baked(bins: string, p: Assembled, steps: number): Baked {
  const piece = { seed: 214, items: { [p.id]: logicItem(p) }, assets: { [p.sha]: readFileSync(p.path).toString('base64') } };
  const answer = answered(join(bins, 'deep-logic'), [], { call: 'bake', piece, track: [], steps, arrays: [] });
  const fuel = (answer['steps'] as { items: Record<string, { fuel: number }> }[]).map((s) => s.items[p.id]!.fuel);
  return { traps: answer['traps']!, fuel };
}

export interface Click { pick: string | null; hit: { point: [number, number, number] }[] }
export interface Frame { frame: number; final: string; ids: string; picks: Record<string, string>; clicks?: Click[] }
export function drawn(bins: string, out: string, calls: JsonObject[]): Frame[][] {
  const answer = answered(join(bins, 'deep-gpu'), ['run'], { out, calls });
  return (answer['replies'] as JsonObject[]).map((reply) => {
    if (reply['code'] === 'unsupported_platform' || reply['code'] === 'gpu_unavailable') throw Error(`INCONCLUSIVE: view3d reports ${reply['code']}`);
    if (reply['code'] !== undefined) throw Error(`view3d refuses a picture: ${JSON.stringify(reply).slice(0, 2000)}`);
    return reply['frames'] as unknown as Frame[];
  });
}

export interface Seen { share: number; left: number; right: number; top: number; bottom: number; pixels: number[] }
export function seenOf(out: string, frame: Frame, item: string): Seen {
  const { width, height, rgba } = pixelsOf(readFileSync(join(out, `${frame.ids}.png`)));
  const ids = new DataView(rgba.buffer);
  const keys = new Set(Object.entries(frame.picks).filter(([, id]) => id.split(/[#.]/)[0] === item).map(([key]) => Number(key)));
  const pixels = Array.from({ length: width * height }, (_, n) => n).filter((n) => keys.has(ids.getUint32(n * 4, true)));
  const [xs, ys] = [pixels.map((n) => n % width), pixels.map((n) => Math.floor(n / width))];
  const least = (v: number[]): number => v.reduce((a, b) => Math.min(a, b), Infinity);
  const most = (v: number[]): number => v.reduce((a, b) => Math.max(a, b), -Infinity);
  return { share: pixels.length / (width * height), left: least(xs) / width, right: (width - 1 - most(xs)) / width, top: least(ys) / height, bottom: (height - 1 - most(ys)) / height, pixels };
}
