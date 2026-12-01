import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { describe, expect, it, type TestContext } from 'vitest';
import {
  REPO, TASKS, arr, commonRuns, judged, machineReading, obj, readJson, record, requireMac, str, targetOf,
  type JsonObject, type JsonValue, type Recorded,
} from '../854/redraft-3300/helpers.ts';

const TASK = TASKS.replica;
const PLANT = TASK.planted;
const FIXTURE = join(REPO, 'benchmarks', 'canvas', 'figure.json');
const LOOK = join(REPO, 'tests', 'acceptance', '379', 'fixtures', 'look.json');
const DEEP_GPU = join(REPO, 'target', 'release', 'deep-gpu');

interface Pipeline { name: string; on_first_frame: boolean }
interface ColdView { pipelines: Pipeline[]; velocityBytes: number | null }

function readPipeline(value: JsonValue, what: string): Pipeline {
  const o = obj(value, what);
  expect(typeof o['on_first_frame'], `${what}.on_first_frame is a boolean`).toBe('boolean');
  return { name: str(o['name'], `${what}.name`), on_first_frame: o['on_first_frame'] as boolean };
}

function pipelinesOfEachRun(report: JsonObject, what: string): Pipeline[][] {
  const runs = commonRuns(report, what);
  const fixture = str(report['fixture'], `${what}: fixture`);
  expect(existsSync(isAbsolute(fixture) ? fixture : join(REPO, fixture)), `${what}: the replica opens a fixture file in the checkout: ${fixture}`).toBe(true);
  return runs.map((run, r) => {
    const at = `${what}: run ${r + 1}`;
    const pipelines = arr(run['pipelines'], `${at}: pipelines`).map((p, k) => readPipeline(p, `${at}: pipelines[${k}]`));
    expect(pipelines.length, `${at}: the fixture draws with at least one pipeline, listed`).toBeGreaterThan(0);
    return pipelines;
  });
}

const namesOnFirstFrame = (pipelines: readonly Pipeline[]): string[] => pipelines.filter((p) => p.on_first_frame).map((p) => p.name);

let shipped: Recorded | undefined;
let planted: Recorded | undefined;
const shippedRecording = (): Recorded => (shipped ??= record('replica'));
const plantedRecording = (): Recorded => (planted ??= record('replica', true));

let built = false;
function buildReleaseDeepGpuOrSkip(ctx: TestContext): void {
  if (built) return;
  const r = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'], {
    cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'], timeout: 3_600_000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ENOENT') ctx.skip(`INCONCLUSIVE: no release deep-gpu can be built here, cargo is not installed: ${r.error.message}`);
  expect(r.error, `cargo build --release -p deep-gpu-layer --bin deep-gpu ran: ${r.error?.message}`).toBeUndefined();
  expect(r.status, `cargo build --release -p deep-gpu-layer --bin deep-gpu exits 0; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  built = true;
}

function coldViewAskingVelocity(withPlant: boolean): ColdView {
  const out = mkdtempSync(join(tmpdir(), 'deep-3370-cold-'));
  try {
    const call = { call: 'view3d', doc: FIXTURE, look: readJson(LOOK), size: [1280, 800], frames: 1, fps: 60, cold: true, capture: 'every', targets: ['velocity'] };
    const args = ['run', ...(withPlant ? ['--planted', PLANT] : [])];
    const shown = `deep-gpu ${args.join(' ')} view3d cold with the velocity target`;
    const r = spawnSync(DEEP_GPU, args, { cwd: REPO, encoding: 'utf8', input: `${JSON.stringify({ out, calls: [call] })}\n`, timeout: 600_000, killSignal: 'SIGKILL', maxBuffer: 512 * 1024 * 1024 });
    expect(r.error, `${shown} ran: ${r.error?.message}`).toBeUndefined();
    expect(r.status, `${shown} exits 0; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
    const lines = (r.stdout ?? '').split('\n').filter((l) => l.trim() !== '');
    let last: JsonValue = null;
    try { last = lines.length ? (JSON.parse(lines.at(-1)!) as JsonValue) : null; } catch { last = null; }
    const answer = obj(last ?? undefined, `${shown}: its answer`);
    expect(answer['ok'], `${shown} answers ok: ${JSON.stringify(answer).slice(0, 1500)}`).toBe(true);
    const reply = obj(arr(answer['replies'], `${shown}: replies`)[0], `${shown}: replies[0]`);
    const cold = obj(reply['cold'], `${shown}: replies[0].cold`);
    const pipelines = arr(cold['pipelines'], `${shown}: cold.pipelines`).map((p, k) => readPipeline(p, `${shown}: cold.pipelines[${k}]`));
    const first = obj(arr(reply['frames'], `${shown}: frames`)[0], `${shown}: frames[0]`);
    const velocity = first['velocity'];
    if (velocity === undefined || velocity === null) return { pipelines, velocityBytes: null };
    const file = join(out, `${str(velocity, `${shown}: frames[0].velocity`)}.f32`);
    expect(existsSync(file), `${shown}: the first frame's velocity target is written beside the output: ${file}`).toBe(true);
    return { pipelines, velocityBytes: statSync(file).size };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

let shippedCold: ColdView | undefined;
let plantedCold: ColdView | undefined;
const shippedColdView = (): ColdView => (shippedCold ??= coldViewAskingVelocity(false));
const plantedColdView = (): ColdView => (plantedCold ??= coldViewAskingVelocity(true));

describe(`#3370 deep-gpu run view3d cold: the replica planted to compile on its first frame compiles there, the shipped one before it`, () => {
  it(`#3370.bca9dc77 the replica planted to compile on its first frame lists, in every run, at least one pipeline compiled on that frame, all of them the shipped replica's, and the lane fails it on first_settled_ms naming them`, (ctx) => {
    requireMac(ctx);
    const shippedNames = new Set(pipelinesOfEachRun(shippedRecording().report, TASK.id).flat().map((p) => p.name));
    const what = `${TASK.id} --planted ${PLANT}`;
    const runs = pipelinesOfEachRun(plantedRecording().report, what);
    runs.forEach((pipelines, r) => expect(namesOnFirstFrame(pipelines), `run ${r + 1}: the planted replica compiles at least one pipeline on its first frame, of ${pipelines.map((p) => p.name).join(', ')}`).not.toEqual([]));
    const compiled = [...new Set(runs.flatMap(namesOnFirstFrame))];
    expect(compiled.filter((n) => !shippedNames.has(n)), `the pipelines compiled on the first frame are among the shipped replica's: ${[...shippedNames].join(', ')}`).toEqual([]);
    console.log(`${what}: compiled on the first frame: ${compiled.join(', ')}; ${machineReading()}`);
    const verdict = judged(plantedRecording().report);
    const shown = JSON.stringify(verdict).slice(0, 2000);
    expect(verdict['status'], `the lane fails the planted replica: ${shown}`).toBe('FAIL');
    expect(targetOf(verdict, 'first_settled_ms').status, `the failing target is first_settled_ms: ${shown}`).toBe('FAIL');
    const reason = str(verdict['reason'], 'verdict.reason');
    expect(compiled.filter((n) => !reason.includes(n)), `the failure names every pipeline compiled on the first frame: ${reason.slice(0, 1500)}`).toEqual([]);
  }, 3_600_000);

  it(`#3370.2754b36d the shipped replica lists every pipeline with on_first_frame false in every run, and the lane's verdict names none of them as compiled on the first frame`, (ctx) => {
    requireMac(ctx);
    const runs = pipelinesOfEachRun(shippedRecording().report, TASK.id);
    runs.forEach((pipelines, r) => expect(namesOnFirstFrame(pipelines), `run ${r + 1}: the shipped replica compiles every pipeline before its first frame`).toEqual([]));
    const names = [...new Set(runs.flat().map((p) => p.name))];
    console.log(`${TASK.id}: compiled before the first frame: ${names.join(', ')}; ${machineReading()}`);
    const reason = String(judged(shippedRecording().report)['reason'] ?? '');
    expect(names.filter((n) => reason.includes(n)), `the lane's verdict names no shipped pipeline: ${reason.slice(0, 1500)}`).toEqual([]);
  }, 3_600_000);

  it(`#3370.af15e49c under the plant no renderer exists before the first frame: every pipeline the cold view lists was compiled on its first frame`, (ctx) => {
    requireMac(ctx);
    buildReleaseDeepGpuOrSkip(ctx);
    const { pipelines } = plantedColdView();
    expect(pipelines.length, 'the planted cold view lists the pipelines it drew its first frame with').toBeGreaterThan(0);
    expect(pipelines.filter((p) => !p.on_first_frame).map((p) => p.name), 'no pipeline was compiled before the first frame under the plant').toEqual([]);
  }, 3_600_000);

  it(`#3370.af15e49c under the plant the core target the driver asked for applies on the first frame: frame 1 writes the velocity target, as large as the shipped replica writes it`, (ctx) => {
    requireMac(ctx);
    buildReleaseDeepGpuOrSkip(ctx);
    const shippedBytes = shippedColdView().velocityBytes;
    expect(shippedBytes, 'the shipped cold view writes the velocity target it was asked for on frame 1').not.toBeNull();
    expect(shippedBytes!, 'the shipped velocity target holds the frame').toBeGreaterThan(0);
    expect(plantedColdView().velocityBytes, 'the planted cold view writes the velocity target it was asked for on frame 1, the size of the shipped one').toBe(shippedBytes);
  }, 3_600_000);
});
