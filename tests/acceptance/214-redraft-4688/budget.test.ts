import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, expect, it, type TestContext } from 'vitest';
import {
  CHUNKS, FRAMES, MESH, MOVING, PLAIN_FRAMES, REPO, SETTLED, brief, buildRelease, median, meshDoc, plainDoc, program, runGpu, stepInNode, view3d,
  writeJson, writtenProblems, type JsonObject, type JsonValue, type Ran,
} from './helpers.ts';

const ID = '#214.571429f4';
const LIMIT_MS = 0.1;
const RUNS = 5;

const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };
const CORES = kernel.cpus().length;
const PLANTED_LOAD = 2 * CORES + 1;
kernel.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

interface Load { start: number; end: number }
interface Verdict { status: string; reason?: string }
interface Bench {
  judgeLimit: (input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }) => Verdict;
  fingerprint: () => unknown;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
}

const folders: string[] = [];
const folder = (): string => {
  const d = mkdtempSync(join(tmpdir(), 'deep-214-budget-'));
  folders.push(d);
  return d;
};
afterAll(() => { for (const d of folders.splice(0)) rmSync(d, { recursive: true, force: true }); });

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

function replyOf(ctx: TestContext, ran: Ran, what: string): JsonObject {
  const shown = `${what}: deep-gpu run exited ${ran.status} (${ran.signal ?? 'no signal'}${ran.error ? `, ${ran.error}` : ''}); stdout: ${ran.stdout.slice(0, 2000)}; stderr: ${ran.stderr.slice(-3000)}`;
  const lines = ran.stdout.split('\n').filter((l) => l !== '');
  let answer: JsonValue = null;
  try { answer = JSON.parse(lines[0] ?? 'null') as JsonValue; } catch { answer = null; }
  expect(ran.status, shown).toBe(0);
  expect(lines.length, `${shown}: one output line`).toBe(1);
  expect(isObject(answer) && answer['ok'] === true, `${shown}: the scenario is taken`).toBe(true);
  const replies = (answer as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === 1, `${shown}: one reply`).toBe(true);
  const reply = (replies as JsonValue[])[0];
  expect(isObject(reply), `${shown}: the reply is an object`).toBe(true);
  const r = reply as JsonObject;
  if (r['code'] === 'unsupported_platform' || r['code'] === 'gpu_unavailable') ctx.skip(`INCONCLUSIVE: ${what}: view3d answers ${String(r['code'])}, so nothing is drawn on this machine`);
  expect(r['code'], `${what}: view3d draws the document, not refuses it: ${brief(r, 3000)}`).toBeUndefined();
  return r;
}

function framesOf(reply: JsonObject, count: number, what: string): JsonObject[] {
  const frames = reply['frames'];
  expect(Array.isArray(frames), `${what}: the reply has frames: ${brief(reply, 2000)}`).toBe(true);
  const list = (frames as JsonValue[]).filter(isObject);
  expect(list.map((f) => f['frame']), `${what}: frames 0 to ${count - 1}, in order`).toEqual(Array.from({ length: count }, (_, n) => n));
  return list;
}

const listOf = (f: JsonObject, field: string): JsonValue | undefined => (isObject(f[field]) ? (f[field] as JsonObject)[MESH] : undefined);

function meshProblems(frames: JsonObject[]): string[] {
  const out: string[] = [];
  for (const f of frames) {
    const n = Number(f['frame']);
    const uploads = listOf(f, 'chunk_uploads');
    const bounds = listOf(f, 'bounds_passes');
    const ms = f['chunk_ms'];
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) out.push(`frame ${n}: chunk_ms is ${brief(ms)}, not a time`);
    const want = n === 0 ? Array.from({ length: CHUNKS }, (_, c) => c) : n <= MOVING ? [1] : [];
    if (JSON.stringify(uploads) !== JSON.stringify(want)) out.push(`frame ${n}: ${MESH} uploads chunks ${brief(uploads)}, not ${JSON.stringify(want)}`);
    if (JSON.stringify(bounds) !== JSON.stringify(want)) out.push(`frame ${n}: ${MESH}'s bounds passes are ${brief(bounds)}, not ${JSON.stringify(want)}`);
    if (n > MOVING && ms !== 0) out.push(`frame ${n}: no chunk changed, yet ${brief(ms)} ms went on meshes from logic`);
  }
  return out;
}

function plainProblems(frames: JsonObject[]): string[] {
  const out: string[] = [];
  for (const f of frames) {
    const n = Number(f['frame']);
    if (JSON.stringify(f['chunk_uploads']) !== '{}') out.push(`frame ${n}: chunk_uploads is ${brief(f['chunk_uploads'])}, not {}`);
    if (JSON.stringify(f['bounds_passes']) !== '{}') out.push(`frame ${n}: bounds_passes is ${brief(f['bounds_passes'])}, not {}`);
    if (f['chunk_ms'] !== 0) out.push(`frame ${n}: chunk_ms is ${brief(f['chunk_ms'])}, not 0`);
  }
  return out;
}

it('#214.571429f4 rebuilding and uploading one 12,000-vertex chunk takes under 0.1 ms on a reference Mac, a frame with no changed chunk uploads nothing, and a scene without a mesh from logic does no mesh work a frame', async (ctx) => {
  const { budgetsText } = (await import(pathToFileURL(join(REPO, 'scripts', 'budget-tasks.mjs')).href)) as { budgetsText: (file: string) => string };
  const table = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks?: JsonObject[] };
  const task = (table.tasks ?? []).find((t) => Array.isArray(t['criteria']) && (t['criteria'] as JsonValue[]).includes(ID));
  expect(task, `benchmarks/budgets.json holds a task naming ${ID}, so the local preflight times it against the merge base`).toBeDefined();
  expect(Object.values(isObject(task!['targets']) ? (task!['targets'] as JsonObject) : {}), `the task's targets hold the criterion's ${LIMIT_MS} ms: ${brief(task)}`).toContain(LIMIT_MS);

  const fixture = program();
  const stepped = stepInNode(fixture.bytes, [0, 7, MOVING, MOVING + 5]);
  expect([0, 7, MOVING, MOVING + 5].flatMap((k, s) => writtenProblems(stepped[s]!, k)), 'the fixture program writes two sheets of 3,000 quads, chunk 1 raised a step at a time until it stops').toEqual([]);

  const built = buildRelease(folder());
  expect(built.error, 'deep-gpu builds for release from this checkout').toBe('');

  const out = folder();
  const wasm = join(out, `${fixture.sha}.wasm`);
  writeFileSync(wasm, fixture.bytes);
  const assets = { [fixture.sha]: wasm };
  const sheets = writeJson(out, 'sheets', meshDoc(fixture.sha));
  const plain = writeJson(out, 'plain', plainDoc());

  const plainFrames = framesOf(replyOf(ctx, runGpu(built.path, out, [view3d(plain, PLAIN_FRAMES, {})]), 'the scene without a mesh from logic'), PLAIN_FRAMES, 'the scene without a mesh from logic');
  expect(plainProblems(plainFrames), 'a scene without a mesh from logic: no chunk uploaded, no bounds pass and no time on meshes from logic, every frame').toEqual([]);

  const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
  const machine = bench.fingerprint();
  const timedRun = (what: string): { ms: number; idle: number | null; load: Load } => {
    const mark = bench.idleMark();
    const start = kernel.loadavg()[0]!;
    const ran = runGpu(built.path, out, [view3d(sheets, FRAMES, assets)]);
    const idle = bench.idleSince(mark);
    const end = kernel.loadavg()[0]!;
    const frames = framesOf(replyOf(ctx, ran, what), FRAMES, what);
    expect(meshProblems(frames), `${what}: frame 0 builds both chunks, frames 1 to ${MOVING} rebuild and upload chunk 1 alone, and frames ${MOVING + 1} to ${FRAMES - 1}, where no chunk changed, upload nothing`).toEqual([]);
    const ms = median(frames.slice(SETTLED, MOVING + 1).map((f) => f['chunk_ms'] as number));
    return { ms, idle, load: { start, end } };
  };

  const warm = timedRun('the warm-up run');
  const runs: number[] = [];
  const idle: (number | null)[] = [];
  const loads: Load[] = [];
  for (let k = 1; k <= RUNS; k++) {
    const r = timedRun(`run ${k}`);
    runs.push(r.ms);
    idle.push(r.idle);
    loads.push(r.load);
  }
  const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
  console.log(`${ID}: one chunk of 12,000 vertices rebuilt and uploaded in ${runs.map((x) => x.toFixed(4)).join(', ')} ms (median of frames ${SETTLED} to ${MOVING} a run; warm-up ${warm.ms.toFixed(4)} ms) against ${LIMIT_MS} ms, cores left idle ${idle.join(', ')} thousandths, load planted at ${PLANTED_LOAD} on ${CORES} cores: ${verdict.status} ${verdict.reason ?? ''}`);
  expect(verdict.status, `FAIL: one 12,000-vertex chunk against ${LIMIT_MS} ms: ${brief(verdict)}`).not.toBe('FAIL');
  if (verdict.status === 'PASS') return;

  const quiet = loads.map(() => ({ start: 0, end: 0 }));
  const fit = bench.judgeLimit({ limit: 1, runs: runs.map(() => 0), fingerprint: machine, loads: quiet, idle });
  const spare = idle.every((cores) => cores !== null && cores >= 1000);
  if (fit.status === 'PASS' && spare) {
    expect(verdict.status, `on a fit reference Mac with every run leaving ${idle.join(', ')} thousandths of a core idle, the judge read INCONCLUSIVE at a one-minute load of ${PLANTED_LOAD} on ${CORES} cores: it judged by the load, not the idle cores: ${brief(verdict)}`).toBe('PASS');
  }
  ctx.skip(`INCONCLUSIVE: one 12,000-vertex chunk against ${LIMIT_MS} ms is judged only on a fit reference Mac with a core idle over every run: ${verdict.reason ?? verdict.status}; this machine: ${fit.reason ?? fit.status}`);
  // deadline: the release build and seven deep-gpu runs end inside the lane's 20-minute cap or fail here
}, 1_020_000);
