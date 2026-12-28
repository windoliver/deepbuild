import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import {
  MIB, blocked, inChrome, onMac, ran, replies, rewritten, webRun, webRunnerSource,
  type Budget, type JsonObject, type Ran, type Read,
} from '../238/helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 18_000_000;

export const CRITERIA = {
  conformance: '#3977.a4a38246',
  laneNan: '#3977.d2101a22',
  relaxedFuelPages: '#3977.1f5399fe',
  v128Global: '#3977.44a757d6',
  planted: '#3977.6965d368',
} as const;

export const CANONICAL_F32 = 0x7fc00000n;
export const CANONICAL_F64 = 0x7ff8000000000000n;

export const VENDORED = [
  'wasm-spec-fffc6e12fa/simd_f32x4.wast',
  'wasm-spec-fffc6e12fa/simd_f32x4_arith.wast',
  'wasm-spec-fffc6e12fa/simd_f64x2.wast',
  'wasm-spec-fffc6e12fa/simd_i32x4_arith.wast',
  'wasm-spec-fffc6e12fa/simd_conversions.wast',
  'wasm-spec-fffc6e12fa/simd_splat.wast',
  'wasmtime-3c8a3e79aa/canonicalize-nan.wast',
  'wasmtime-3c8a3e79aa/edge-of-memory.wast',
  'wasmtime-3c8a3e79aa/load_splat_out_of_bounds.wast',
] as const;

const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
};

let converter = '';
function converterBin(): string {
  if (converter) return converter;
  const target = join(process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'), 'acceptance-3977-wast');
  const run = spawnSync('cargo', ['build', '--locked', '--manifest-path', join(HERE, 'wast', 'Cargo.toml')], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV, CARGO_TARGET_DIR: target },
  });
  if (run.status !== 0) blocked(`this suite's .wast converter (tests/acceptance/3977/wast) didn't build: ${run.error?.message ?? run.stderr.slice(-3000)}`);
  converter = join(target, 'debug', 'acceptance-3977-wast');
  return converter;
}

export interface LaneCheck { at: number; width: number; exact?: string; nan?: 'canonical' | 'arithmetic' }
export interface Assertion { at: string; export: string; program: string; read: number; checks: LaneCheck[]; trap: string | null }

export function assertionsOf(vendored: string): Assertion[] {
  const run = spawnSync(converterBin(), [join(HERE, 'vendor', vendored)], { encoding: 'utf8', maxBuffer: 1024 * MIB });
  expect(run.status, `the converter turns every assertion of ${vendored} into a provider program: ${run.stderr.slice(-2000)}`).toBe(0);
  return run.stdout.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as Assertion);
}

export const FUEL: Budget = { fuel: 1_000_000_000 };
const readsOf = (a: Assertion): Read[] => (a.read ? [{ at: 0, len: a.read }] : []);
export const runOf = (a: Assertion): JsonObject => ({ call: 'run', program: a.program, role: 'provider', seed: 0, budget: { ...FUEL }, read: readsOf(a).map((r) => ({ ...r })) });

const littleEndian = (hex: string): bigint => BigInt(`0x${(hex.match(/../g) ?? ['00']).reverse().join('')}`);

export function nanKindOf(bits: bigint, width: number): 'canonical' | 'arithmetic' | 'signalling' | 'number' {
  const [exponent, mantissa, quiet] = width === 4 ? [0x7f800000n, 0x007fffffn, 0x00400000n] : [0x7ff0000000000000n, 0x000fffffffffffffn, 0x0008000000000000n];
  if ((bits & exponent) !== exponent || (bits & mantissa) === 0n) return 'number';
  if ((bits & mantissa) === quiet) return 'canonical';
  return (bits & quiet) === quiet ? 'arithmetic' : 'signalling';
}

const TRAP_KINDS: [RegExp, string][] = [
  [/out of bounds/, 'bounds'], [/divide by zero/, 'divide'], [/integer overflow/, 'overflow'],
  [/invalid conversion/, 'conversion'], [/unreachable/, 'unreachable'], [/indirect call|undefined element|uninitialized/, 'call'],
];
export const trapKindOf = (message: string): string => TRAP_KINDS.find(([re]) => re.test(message))?.[1] ?? message;

export function wrongnessOf(a: Assertion, r: Ran): string | null {
  if (a.trap !== null) return r.trap?.kind === trapKindOf(a.trap) ? null : `expected a ${trapKindOf(a.trap)} trap, got ${JSON.stringify(r.trap)}`;
  if (r.trap) return `expected results, got the trap ${JSON.stringify(r.trap)}`;
  if (!a.read) return null;
  const hex = r.reads.get(`0+${a.read}`) ?? '';
  for (const c of a.checks) {
    const lane = hex.slice(c.at * 2, (c.at + c.width) * 2);
    if (c.exact !== undefined && lane !== c.exact) return `byte ${c.at}: expected ${c.exact}, got ${lane}`;
    if (c.nan === 'canonical' && nanKindOf(littleEndian(lane), c.width) !== 'canonical') return `byte ${c.at}: expected a canonical NaN, got ${lane}`;
    if (c.nan === 'arithmetic' && !['canonical', 'arithmetic'].includes(nanKindOf(littleEndian(lane), c.width))) return `byte ${c.at}: expected an arithmetic NaN, got ${lane}`;
  }
  return null;
}

export const resultKey = (r: Ran): string => JSON.stringify([r.trap?.kind ?? null, [...r.reads].sort()]);

export function runsOnMac(calls: JsonObject[]): Ran[] {
  return onMac(calls).map((reply, i) => ran(reply, `deep-sandbox on this Mac, call ${i}`));
}

export async function runsInChrome(calls: JsonObject[]): Promise<{ userAgent: string; runs: Ran[] }> {
  const rewrites = onMac(calls.map((c) => ({ call: 'rewrite', program: c['program'] ?? '', role: c['role'] ?? 'provider', budget: c['budget'] ?? null })));
  const requests = rewrites.map((reply, i) => webRun(rewritten(reply, `rewrite ${i} on this Mac`).b64, calls[i]!['budget'] as unknown as Budget, (calls[i]!['read'] ?? []) as unknown as Read[]));
  const out = await inChrome(webRunnerSource(), requests, TIMEOUT - 600_000);
  expect(out.replies.length, 'headless Chrome answers every request').toBe(calls.length);
  return { userAgent: out.userAgent, runs: out.replies.map((reply, i) => ran(reply, `the web runner in headless Chrome, request ${i}`)) };
}

const X64_CONTEXT = 'colima-x64';
const X64_VOLUMES = { target: 'acceptance-3977-x64-target', registry: 'acceptance-3977-x64-registry', git: 'acceptance-3977-x64-git' };

function x64Docker(args: string[], input: string | undefined, timeoutMs: number): { status: number | null; stdout: string; stderr: string } {
  const run = spawnSync('docker', args, { env: { ...process.env, DOCKER_CONTEXT: X64_CONTEXT }, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: timeoutMs, killSignal: 'SIGKILL', ...(input !== undefined ? { input } : {}) });
  if (run.error) return { status: null, stdout: '', stderr: run.error.message };
  return { status: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '' };
}

function laneImage(): string {
  const pin = JSON.parse(readFileSync(join(REPO, 'scripts', 'lane-x86.json'), 'utf8')) as { image: string; digest: string };
  const ref = `${pin.image}@${pin.digest}`;
  const info = x64Docker(['info', '--format', '{{.Architecture}}'], undefined, 60_000);
  if (info.status !== 0 || info.stdout.trim() !== 'x86_64') blocked(`no x86_64 Linux VM answers on the docker context ${X64_CONTEXT} (${info.stderr.trim().split('\n').slice(-1)[0] ?? info.stdout.trim()}): start it with colima start --profile x64`);
  const image = x64Docker(['image', 'inspect', '--format', '{{.Architecture}}', ref], undefined, 60_000);
  if (image.status !== 0) blocked(`the x86_64 VM holds no ${ref}, and this suite pulls nothing: run DOCKER_CONTEXT=${X64_CONTEXT} docker pull ${ref}`);
  return ref;
}

const channel = (): string => /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))?.[1] ?? blocked('rust-toolchain.toml names no channel');

let x64Built: string | undefined;
function x64Sandbox(): string {
  const ref = laneImage();
  x64Built ??= (() => {
    const r = x64Docker([
      'run', '--rm', '--pull', 'never', '-v', `${REPO}:/src:ro`, '-v', `${X64_VOLUMES.target}:/target`,
      '-v', `${X64_VOLUMES.registry}:/usr/local/cargo/registry`, '-v', `${X64_VOLUMES.git}:/usr/local/cargo/git`,
      '-w', '/src', '-e', 'CARGO_TARGET_DIR=/target', '-e', `RUSTUP_TOOLCHAIN=${channel()}`,
      '-e', `CARGO_INCREMENTAL=${CARGO_ENV['CARGO_INCREMENTAL']}`, '-e', `CARGO_PROFILE_DEV_DEBUG=${CARGO_ENV['CARGO_PROFILE_DEV_DEBUG']}`,
      ref, 'cargo', 'build', '--locked', '--bin', 'deep-sandbox',
    ], undefined, TIMEOUT - 1_800_000);
    return r.status === 0 ? '' : `cargo build --locked --bin deep-sandbox on the x86_64 VM failed (${r.status}):\n${r.stderr.slice(-4000)}`;
  })();
  expect(x64Built, 'deep-sandbox builds on Linux x86_64').toBe('');
  return ref;
}

export function runsOnX64(calls: JsonObject[]): Ran[] {
  const ref = x64Sandbox();
  const text = `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`;
  const r = x64Docker(['run', '--rm', '-i', '--pull', 'never', '--network', 'none', '-v', `${X64_VOLUMES.target}:/target:ro`, ref, '/target/debug/deep-sandbox'], text, 3_600_000);
  const lines = r.stdout.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as JsonObject);
  expect(r.status, `deep-sandbox on Linux x86_64 exits 0: ${r.stderr.slice(-1500)}`).toBe(0);
  return replies({ status: r.status, signal: null, timedOut: false, lines, stdout: r.stdout, stderr: r.stderr }, calls, 'deep-sandbox on Linux x86_64')
    .map((reply, i) => ran(reply, `deep-sandbox on Linux x86_64, call ${i}`));
}
