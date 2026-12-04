import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { CARGO_ENV, DROP_STEPS, DROP_WORLD, REPO, TIMEOUT, blocked, dropScene, inconclusive, obj, show, type JsonValue } from '../1921/helpers.ts';

const CRITERION = '#4364.0162dcd4';
const MERGE_BASE = 'bb228c4b5';
const TWIN = 'occurrences_rebuild_uses';
const RUNS = 5;
const REQUIRED_DROP = 0.4;
const MIB = 1024 * 1024;
const BUILD_ARGS = ['build', '--locked', '--release', '-p', 'deep-physics-rapier', '--bin', 'deep-physics'];

type Side = 'base' | 'checkout' | 'twin';
const SIDES: Side[] = ['base', 'checkout', 'twin'];
interface Run { wholeMs: number; solverMs: number | null; loadStart: number; loadEnd: number }
type Round = Record<Side, Run>;

let work = '';
const bins: Partial<Record<'base' | 'checkout', string>> = {};
let rounds: Round[] | undefined;

function cargoRelease(cwd: string, target: string): string {
  const r = spawnSync('cargo', BUILD_ARGS, { cwd, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV, CARGO_TARGET_DIR: target } });
  if ((r.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') blocked('cargo is not on this machine');
  if (r.error) return `cargo could not run: ${r.error.message}`;
  return r.status === 0 ? '' : `cargo ${BUILD_ARGS.join(' ')} failed in ${cwd}:\n${(r.stderr ?? '').slice(-4000)}`;
}

function exportMergeBase(dir: string): void {
  const r = spawnSync('sh', ['-c', 'git -C "$0" archive --format=tar "$1" | tar -x -C "$2"', REPO, MERGE_BASE, dir], { encoding: 'utf8', maxBuffer: 64 * MIB });
  if (r.status !== 0 || !existsSync(join(dir, 'Cargo.toml'))) blocked(`the merge base ${MERGE_BASE} can't be exported with git archive: ${(r.stderr ?? '').slice(-2000)}`);
}

function buildBoth(): void {
  work = mkdtempSync(join(tmpdir(), 'deep-4364-0162dcd4-'));
  const target = join(work, 'target');
  const built = join(target, 'release', 'deep-physics');
  const checkoutError = cargoRelease(REPO, target);
  if (checkoutError === '') {
    bins.checkout = join(work, 'deep-physics-checkout');
    copyFileSync(built, bins.checkout);
  }
  expect(checkoutError, 'this checkout builds deep-physics in release').toBe('');
  const tree = join(work, 'base');
  mkdirSync(tree);
  exportMergeBase(tree);
  const baseError = cargoRelease(tree, target);
  if (baseError !== '') blocked(`the merge base ${MERGE_BASE} doesn't build deep-physics in release: ${baseError}`);
  bins.base = join(work, 'deep-physics-base');
  copyFileSync(built, bins.base);
}

function timeDrop(side: Side): Run {
  const bin = side === 'base' ? bins.base! : bins.checkout!;
  const args = side === 'twin' ? ['--planted', TWIN] : [];
  const what = `${side}'s deep-physics${args.length ? ` ${args.join(' ')}` : ''}`;
  const call = { call: 'time', scene: dropScene(), world: DROP_WORLD, steps: DROP_STEPS };
  const loadStart = loadavg()[0]!;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(call)}\n`, encoding: 'utf8', maxBuffer: 512 * MIB, timeout: 600_000, killSignal: 'SIGKILL' });
  const loadEnd = loadavg()[0]!;
  const stdout = r.stdout ?? '';
  expect(r.status, `${what} exits 0 (${r.signal ?? r.error?.message ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one reply to the time call`).toBe(1);
  const reply = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the reply`);
  expect(reply['ok'], `${what} times ${DROP_STEPS} steps of the 800-body drop: ${show(reply)}`).toBe(true);
  const whole = reply['ms'];
  const solver = reply['solver_ms'];
  const isSteps = (v: JsonValue | undefined): v is number[] => Array.isArray(v) && v.length === DROP_STEPS && v.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0);
  expect(isSteps(whole), `${what}: ms is ${DROP_STEPS} step times in ms: ${show(whole).slice(0, 300)}`).toBe(true);
  const wholeMs = (whole as number[]).reduce((a, b) => a + b, 0) / DROP_STEPS;
  if (side === 'base') return { wholeMs, solverMs: null, loadStart, loadEnd };
  expect(isSteps(solver), `${what}: solver_ms is ${DROP_STEPS} times in ms inside Rapier's world.step: ${show(solver).slice(0, 300)}`).toBe(true);
  const over = (solver as number[]).findIndex((s, k) => s > (whole as number[])[k]!);
  expect(over, `${what}: no step's solver_ms exceeds its whole ms (step ${over})`).toBe(-1);
  return { wholeMs, solverMs: (solver as number[]).reduce((a, b) => a + b, 0) / DROP_STEPS, loadStart, loadEnd };
}

function alternatedRounds(): Round[] {
  if (rounds) return rounds;
  for (const side of SIDES) timeDrop(side);
  const out: Round[] = [];
  for (let r = 0; r < RUNS; r++) {
    const round = {} as Round;
    for (let i = 0; i < SIDES.length; i++) {
      const side = SIDES[(i + r) % SIDES.length]!;
      round[side] = timeDrop(side);
    }
    out.push(round);
  }
  rounds = out;
  return out;
}

interface Wrappers { base: number[]; checkout: number[]; twin: number[]; record: string }
function wrapperTimes(): Wrappers {
  const all = alternatedRounds();
  const base = all.map((r) => r.base.wholeMs - r.checkout.solverMs!);
  const checkout = all.map((r) => r.checkout.wholeMs - r.checkout.solverMs!);
  const twin = all.map((r) => r.twin.wholeMs - r.twin.solverMs!);
  const record = all.map((r, i) => `round ${i + 1}: ${SIDES.map((s) => `${s} whole ${r[s].wholeMs.toFixed(4)} ms${r[s].solverMs === null ? '' : ` solver ${r[s].solverMs!.toFixed(4)} ms`} load ${r[s].loadStart.toFixed(2)}->${r[s].loadEnd.toFixed(2)}`).join('; ')}; wrapper base ${base[i]!.toFixed(4)} checkout ${checkout[i]!.toFixed(4)} twin ${twin[i]!.toFixed(4)} ms/step`).join('\n');
  console.log(`${CRITERION} alternated readings on the 800-body drop, ${DROP_STEPS} steps a run, ${availableParallelism()} cores:\n${record}`);
  const cores = availableParallelism();
  const loads = all.flatMap((r) => SIDES.flatMap((s) => [r[s].loadStart, r[s].loadEnd]));
  if (loads.some((l) => l > cores)) inconclusive(`a run's 1-minute load (highest ${Math.max(...loads).toFixed(2)}) is above the ${cores} cores, so the readings count neither way:\n${record}`);
  if (base.some((b) => b <= 0)) inconclusive(`the merge base's wrapper time isn't positive in every round:\n${record}`);
  return { base, checkout, twin, record };
}

beforeAll(buildBoth, 2 * TIMEOUT);
afterAll(() => { if (work) rmSync(work, { recursive: true, force: true }); });

test(`${CRITERION} a planted wrapper that rebuilds self.uses() every step is measurably slower outside Rapier's world.step than this checkout: its fastest of 5 alternated runs is slower than this checkout's slowest`, () => {
  const w = wrapperTimes();
  expect(Math.min(...w.twin) > Math.max(...w.checkout), `the twin's per-step wrapper time (${w.twin.map((x) => x.toFixed(4)).join(', ')} ms) is wholly above this checkout's (${w.checkout.map((x) => x.toFixed(4)).join(', ')} ms):\n${w.record}`).toBe(true);
}, 1_800_000);

test(`${CRITERION} a planted wrapper that rebuilds self.uses() every step fails the alternated timing check: in each of 5 rounds its wrapper time outside world.step drops less than 40% from the merge base's`, () => {
  const w = wrapperTimes();
  const drops = w.twin.map((t, i) => 1 - t / w.base[i]!);
  const text = drops.map((d) => `${(d * 100).toFixed(1)}%`).join(', ');
  const ownDrops = w.checkout.map((c, i) => `${((1 - c / w.base[i]!) * 100).toFixed(1)}%`).join(', ');
  console.log(`${CRITERION} drop from the merge base per round: twin ${text}; this checkout ${ownDrops}`);
  if (drops.some((d) => d < REQUIRED_DROP) && drops.some((d) => d >= REQUIRED_DROP)) inconclusive(`the twin's drops (${text}) are neither all under nor all at or over 40%:\n${w.record}`);
  expect(drops.every((d) => d < REQUIRED_DROP), `the twin's wrapper time drops ${text} from the merge base's, which passes the 40% check it must fail:\n${w.record}`).toBe(true);
}, 1_800_000);
