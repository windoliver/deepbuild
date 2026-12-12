import { CORES, PINNED_LOAD, oneMinuteLoad } from './pin-load.ts';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';

const ID = '#1992.9d39bde2';
const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const BIN = 'deep-gpu';
const PKG = 'deep-gpu-layer';
const LIMIT = 1.02;
const RUNS = 5;
const FRAMES = 300;
const FPS = 30;
const EXP_DENSITY = 0.002;
const LINEAR = { near: 0, far: 693 };
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Verdict { status: string; reason?: string; margin?: number }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Verdict;
}
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const dir = mkdtempSync(join(tmpdir(), 'deep-1992-redraft-4688-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const show = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);
const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
const targetOf = (root: string): string => (process.env['CARGO_TARGET_DIR'] ? resolve(root, process.env['CARGO_TARGET_DIR']) : join(root, 'target'));
const cargoEnv = (target: string): NodeJS.ProcessEnv => ({
  ...process.env,
  RUSTC_WRAPPER: '',
  CARGO_TARGET_DIR: target,
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
});

function git(args: string[], quiet = false): string {
  const run = spawnSync('git', args, { cwd: REPO, encoding: 'utf8' });
  const out = (run.stdout ?? '').trim();
  if (run.status !== 0 || (!out && !quiet)) blocked(`git ${args.join(' ')} exited ${String(run.status)}: ${(run.stderr ?? '').trim()}`);
  return out;
}

function release(cwd: string, target: string, to: string, what: string): string {
  const args = ['build', '--locked', '--release', '-p', PKG, '--bin', BIN];
  // deadline: a cold release build of deep-gpu stays inside the test's 17.5-minute bound
  const run = spawnSync('cargo', args, { cwd, env: cargoEnv(target), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 840_000, killSignal: 'SIGKILL' });
  if (run.status !== 0) blocked(`${what}'s release ${BIN} doesn't build (cargo ${args.join(' ')}): ${String(run.status)} ${run.error?.message ?? ''} ${(run.stderr ?? '').slice(-2000)}`);
  copyFileSync(join(target, 'release', BIN), to);
  return to;
}

function mergeBaseBin(sha: string): string {
  const tree = join(targetOf(REPO), 'acceptance-1992-redraft-4688-base', sha.slice(0, 12));
  const done = join(tree, '.exported');
  if (!existsSync(done)) {
    rmSync(tree, { recursive: true, force: true });
    mkdirSync(tree, { recursive: true });
    const tar = join(dir, `${sha.slice(0, 12)}.tar`);
    git(['archive', '--format=tar', '-o', tar, sha], true);
    if (!existsSync(tar)) blocked(`git archive of the merge base ${sha} wrote no ${tar}`);
    const untar = spawnSync('tar', ['-xf', tar, '-C', tree], { encoding: 'utf8' });
    if (untar.status !== 0) blocked(`the merge base ${sha} doesn't unpack: ${(untar.stderr ?? '').trim()}`);
    rmSync(tar, { force: true });
    writeFileSync(done, sha);
  }
  return release(tree, join(tree, 'target'), join(dir, `${BIN}-merge-base`), `the merge base ${sha.slice(0, 12)}`);
}

function castleDocs(): { exp: string; linear: string; look: Json; size: Json } {
  const castle = JSON.parse(readFileSync(join(REPO, 'packs', 'examples', 'castle.json'), 'utf8')) as JsonObject;
  const look = JSON.parse(readFileSync(join(REPO, 'packs', 'examples', 'castle.look.json'), 'utf8')) as Json;
  const withCurve = (curve: Json): string => {
    const doc = structuredClone(castle);
    const items = doc['items'];
    const sky = isObject(items) ? Object.values(items).find((item) => isObject(item) && item['kind'] === 'sky@1') : undefined;
    const params = isObject(sky) ? sky['params'] : undefined;
    if (!isObject(params)) return blocked(`packs/examples/castle.json has no sky@1 with params: ${show(items).slice(0, 300)}`);
    if (params['fog_density'] !== EXP_DENSITY) blocked(`the castle's sky fog_density is ${show(params['fog_density'])}, not ${EXP_DENSITY}, so linear ${show(LINEAR)} isn't its halfway distance`);
    params['fog_curve'] = curve;
    const path = join(dir, `castle-${typeof curve === 'string' ? curve : 'linear'}.json`);
    writeFileSync(path, JSON.stringify(doc));
    return path;
  };
  return { exp: withCurve('exp'), linear: withCurve({ linear: LINEAR }), look, size: castle['size'] ?? null };
}

const p50 = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.max(0, Math.ceil(0.5 * xs.length) - 1)] ?? Number.NaN;

function p50GpuMs(bin: string, doc: string, look: Json, size: Json): number {
  const line = { out: dir, calls: [{ call: 'view3d', doc, look, size, packs: [join(REPO, 'packs', 'composites-1.0.0')], frames: FRAMES, fps: FPS, timings: true }] };
  // deadline: one 300-frame castle orbit in a fresh deep-gpu process, bounded so a hung GPU can't hold the lane
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, env: { ...process.env, RUSTC_WRAPPER: '' }, timeout: 120_000, killSignal: 'SIGKILL' });
  const last = (run.stdout ?? '').trim().split('\n').at(-1) ?? '';
  let answer: Json = null;
  try {
    answer = JSON.parse(last) as Json;
  } catch {
    blocked(`${bin} run on ${doc} exited ${String(run.status)} with no JSON answer: ${run.error?.message ?? ''} ${(run.stderr ?? '').slice(-1500)}`);
  }
  const replies = isObject(answer) ? answer['replies'] : undefined;
  const reply = Array.isArray(replies) ? replies[0] : undefined;
  const frames = isObject(reply) ? reply['frames'] : undefined;
  if (run.status !== 0 || !isObject(answer) || answer['ok'] !== true || !isObject(reply) || reply['code'] !== undefined || !Array.isArray(frames)) {
    return blocked(`${bin} run on ${doc} answered ${show(answer)} (exit ${String(run.status)}): ${(run.stderr ?? '').slice(-1500)}`);
  }
  const gpu = frames.map((frame) => (isObject(frame) ? frame['gpu_ms'] : null));
  const times = gpu.filter((ms): ms is number => typeof ms === 'number' && Number.isFinite(ms) && ms >= 0);
  if (times.length !== FRAMES || gpu.length !== FRAMES) blocked(`${bin} drew ${gpu.length} frames of ${doc}, ${times.length} with a GPU time, not ${FRAMES}: the frame time can't be read`);
  return p50(times);
}

const zeroLoads = (): Load[] => Array.from({ length: RUNS }, () => ({ start: 0, end: 0 }));
const allIdle = (): number[] => Array.from({ length: RUNS }, () => 1000 * CORES);

function fitNow(bench: Benchmark, machine: Record<string, unknown>): Verdict {
  return bench.judgeLimit({ limit: 1, runs: Array.from({ length: RUNS }, () => 0.5), fingerprint: machine, loads: zeroLoads(), idle: allIdle() });
}

const cores = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

describe(`${ID} linear fog costs what exp does: the castle's p50 GPU frame time with fog_curve linear against the same fixture with exp on the merge base`, () => {
  it(`${ID} the castle fixture with fog_curve linear holds its p50 frame time within 2% of the same fixture with exp, against the merge base, release deep-gpu, judged by judgeLimit on each run's idle cores`, async (ctx: TestContext) => {
    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    const before = fitNow(bench, bench.fingerprint());
    if (before.status !== 'PASS') {
      console.log(`${ID} INCONCLUSIVE before any build: this machine can't judge a budget now: ${before.reason ?? before.status}`);
      ctx.skip(`INCONCLUSIVE: this machine can't judge a budget now: ${before.reason ?? before.status}`);
    }
    const head = git(['rev-parse', 'HEAD']);
    const base = git(['merge-base', 'HEAD', 'origin/main']);
    console.log(`${ID} the merge base: ${base} (git merge-base HEAD origin/main); HEAD ${head}`);
    const mine = release(REPO, targetOf(REPO), join(dir, `${BIN}-change`), 'this checkout');
    const theirs = base === head ? mine : mergeBaseBin(base);
    const { exp, linear, look, size } = castleDocs();
    const ratio = (k: number): { ratio: number; exp: number; linear: number } => {
      const sides = k % 2 === 0
        ? (() => { const e = p50GpuMs(theirs, exp, look, size); return { e, l: p50GpuMs(mine, linear, look, size) }; })()
        : (() => { const l = p50GpuMs(mine, linear, look, size); return { e: p50GpuMs(theirs, exp, look, size), l }; })();
      if (!(sides.e > 0)) blocked(`the merge base's exp p50 GPU frame time reads ${sides.e} ms, so no ratio can be taken`);
      return { ratio: sides.l / sides.e, exp: sides.e, linear: sides.l };
    };
    ratio(1);
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    const readings: { ratio: number; exp: number; linear: number }[] = [];
    for (let k = 0; k < RUNS; k++) {
      const start = oneMinuteLoad();
      const mark = bench.idleMark();
      readings.push(ratio(k));
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: oneMinuteLoad() });
    }
    const runs = readings.map((r) => r.ratio);
    const machine = bench.fingerprint();
    const verdict = bench.judgeLimit({ limit: LIMIT, runs, fingerprint: machine, loads, idle });
    const told = `linear p50 GPU ms over the merge base ${base.slice(0, 12)}'s exp p50 GPU ms, five runs ${readings.map((r) => `${r.ratio.toFixed(4)} (${r.linear.toFixed(3)}/${r.exp.toFixed(3)})`).join(', ')} against ${LIMIT}, cores idle over each ${cores(idle)} of ${CORES}, one-minute load pinned at ${PINNED_LOAD}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(`${ID} ${told}`);
    expect(verdict.status, told).not.toBe('FAIL');
    if (verdict.status === 'PASS') return;
    const fit = fitNow(bench, machine);
    const idleRead = idle.every((c) => c !== null && c >= 1000);
    if (fit.status === 'PASS' && idleRead) {
      expect(verdict.status, `on a fit reference Mac with every run leaving a core or more idle, the judge read ${verdict.status}, not a verdict: it read the load, not the cores left idle; ${told}`).toBe('PASS');
    }
    ctx.skip(`INCONCLUSIVE ${told}${fit.status === 'PASS' ? '' : `; machine: ${fit.reason ?? fit.status}`}`);
  // deadline: two release builds of deep-gpu (the merge base's cold), a warm-up and five runs of two 300-frame orbits each
  }, 1_050_000);
});
