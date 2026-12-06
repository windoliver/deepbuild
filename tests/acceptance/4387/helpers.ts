import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const FIXTURES = join(HERE, 'fixtures');
const WORK = join(REPO, 'target', 'acceptance', '4387');

export const AC = {
  1: '#4387.97d72929 AC1',
  2: '#4387.45521b09 AC2',
  3: '#4387.b1016d93 AC3',
  4: '#4387.14fbf528 AC4',
  5: '#4387.44821037 AC5',
} as const;

export type Format = 'rgba8unorm' | 'rgba16float';
export type Texel = [number, number, number, number];
export interface Level { w: number; h: number; values: Texel[]; hex?: string }
export interface Run {
  level0: Level & { hex: string };
  gpu: null | { adapter: null; why: string } | { adapter: string; backend: string; levels: (Level & { hex: string })[] };
  cpu: { levels: Level[] };
}

export function blocked(reason: string): never {
  throw new Error(`BLOCKED: ${reason}`);
}

export const loadReading = (): string => `load ${loadavg().map((l) => l.toFixed(2)).join(' ')} on ${cpus().length} cores`;

const cargoEnv = (): NodeJS.ProcessEnv => ({
  ...process.env,
  CARGO_INCREMENTAL: '0',
  CARGO_PROFILE_RELEASE_DEBUG: '0',
});

function manifest(): string {
  return [
    '[package]', 'name = "acceptance-4387-mips"', 'version = "0.0.0"', 'edition = "2021"', 'publish = false', '',
    '[workspace]', '',
    '[[bin]]', 'name = "mips"', `path = "${join(HERE, 'tool', 'mips.rs')}"`, '',
    '[dependencies]',
    `deep-effects-render = { path = "${join(REPO, 'crates', 'deep-effects-render')}" }`,
    `deep-canvas-effects = { path = "${join(REPO, 'crates', 'deep-canvas-effects')}" }`,
    `deep-gpu = { path = "${join(REPO, 'crates', 'deep-gpu')}" }`,
    'wgpu = { version = "30", default-features = false, features = ["std", "wgsl"] }',
    'pollster = "0.4"',
    'half = "2"',
    'serde_json = "1"',
    '',
    '[profile.release]', 'debug = false', 'strip = "none"', '',
  ].join('\n');
}

let built: string | undefined;

export function buildTool(): string {
  if (built !== undefined) return built;
  const dir = join(WORK, 'mips');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'Cargo.toml'), manifest());
  if (!existsSync(join(dir, 'Cargo.lock'))) copyFileSync(join(REPO, 'Cargo.lock'), join(dir, 'Cargo.lock'));
  const run = spawnSync('node', [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--wait', '120', '--', 'cargo', 'build', '--release', '--bins'], {
    cwd: dir, encoding: 'utf8', env: { ...cargoEnv(), CARGO_TARGET_DIR: join(dir, 'target') }, maxBuffer: 256 * 1024 * 1024,
  });
  if (run.status !== 0) {
    const tail = (run.stderr ?? '').split('\n').filter((l) => !/Compiling|Blocking|Downloaded|Downloading|Locking|Adding|Updating|Fetching/.test(l)).join('\n').slice(-5000);
    throw new Error(`the mips test tool does not build against this tree (cargo build --release in ${dir}):\n${tail}`);
  }
  built = join(dir, 'target', 'release', 'mips');
  return built;
}

export interface Ask { format: Format; w: number; h: number; texels?: Texel[]; gpu?: boolean }

export function mipsOf(ask: Ask): Run {
  const r = spawnSync(buildTool(), [], { input: JSON.stringify(ask), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  if (r.status !== 0) throw new Error(`mips ${ask.format} ${ask.w}x${ask.h} exited ${r.status ?? r.signal}: ${(r.stderr ?? '').slice(-3000)}`);
  return JSON.parse(r.stdout.trim().split('\n').pop() ?? '') as Run;
}

export function gpuLevels(run: Run): (Level & { hex: string })[] {
  const g = run.gpu;
  if (g === null || g.adapter === null) blocked(`needs a GPU adapter (the Mac): ${g === null ? 'not asked' : g.why}`);
  return g.levels;
}

export function fill(w: number, h: number, at: (x: number, y: number) => number): Texel[] {
  const out: Texel[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = at(x, y);
    out.push([v, v, v, v]);
  }
  return out;
}

export const sizes = (levels: Level[]): string => levels.map((l) => `${l.w}x${l.h}`).join(' ');

export function worst(a: Texel[], b: Texel[]): number {
  let most = a.length === b.length ? 0 : Infinity;
  for (let i = 0; i < Math.min(a.length, b.length); i++) for (let c = 0; c < 4; c++) most = Math.max(most, Math.abs(a[i]![c]! - b[i]![c]!));
  return most;
}

export function baseFixture(name: string): Buffer {
  return readFileSync(join(FIXTURES, name));
}
