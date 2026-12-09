import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';
import { FILL_STEPS, STATE_BYTES, TAIL, fillProgram } from './program.ts';
import { DOC, ITEM, REPO, board, buildShow, isObject, present, putAsset, runShow, scenario, show, type JsonObject, type JsonValue } from './show.ts';

const pinned = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
const CORES = cpus().length;
const PINNED_LOAD = 2 * CORES + 1;
pinned.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();

const LIMIT_MS = 200;
const RUNS = 5;
const PATCHES = 6;
const FIRST_PATCH = FILL_STEPS + 6;
const GAP = 10;
const PATCH_FRAMES = Array.from({ length: PATCHES }, (_, i) => FIRST_PATCH + i * GAP);
const JOIN_FRAMES = PATCH_FRAMES.map((f) => f + 1);
const FRAMES = FIRST_PATCH + PATCHES * GAP;

interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}
interface Timed { ms: number; idle: number | null; load: Load }

const dir = mkdtempSync(join(tmpdir(), 'deep-1500-redraft-4688-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const loadNow = (): number => pinned.loadavg()[0] ?? PINNED_LOAD;

function field(o: JsonValue | undefined, key: string): JsonValue | undefined {
  return isObject(o) ? o[key] : undefined;
}

function joinMs(replies: JsonValue[], what: string): number {
  expect(replies.length, `${what}: one reply for the first presentation and one for play_frames: ${show(replies)}`).toBe(2);
  const [shown, played] = replies;
  expect(field(shown, 'outcome'), `${what}: the document with the 64 MiB logic item is presented: ${show(shown)}`).toBe('presented');
  expect(field(played, 'ok'), `${what}: play_frames plays the document and lands its ${PATCHES} patches: ${show(played)}`).toBe(true);
  const joins = field(played, 'joins');
  const rows = field(played, 'frames');
  expect(Array.isArray(joins) && Array.isArray(rows), `${what}: play_frames answers its joins and its rows: ${show(played)}`).toBe(true);
  const joinList = joins as JsonValue[];
  const rowList = rows as JsonValue[];
  expect(joinList.map((j) => [field(j, 'frame'), field(j, 'outcome')]), `${what}: each patch joins the run at the frame after it lands and carries it on: ${show(joinList)}`)
    .toEqual(JOIN_FRAMES.map((f) => [f, 'carried']));
  expect(rowList.map((r) => [field(r, 'frame'), (field(r, 'from') as number) > 0, field(field(r, 'arrays'), `${ITEM}.n`), field(field(r, 'arrays'), `${ITEM}.tail`)]),
    `${what}: each first carried-on frame runs from the join, not from step 0, its step and the last byte of the 64 MiB state as the run left them: ${show(rowList)}`)
    .toEqual(JOIN_FRAMES.map((f) => [f, true, [f], [TAIL]]));
  const ns: JsonValue[] = joinList.map((j) => field(j, 'ns') ?? null);
  expect(ns.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0), `${what}: each join gives its time from the patch to its first carried-on frame, in ns: ${show(ns)}`).toBe(true);
  return Math.max(...(ns as number[])) / 1e6;
}

function timed(b: Benchmark, bin: string, sc: JsonObject, what: string): Timed {
  const start = loadNow();
  const mark = b.idleMark();
  const run = runShow(bin, sc);
  const idle = b.idleSince(mark);
  const end = loadNow();
  expect([run.error, run.status], `${what}: deep-show run exits 0: ${run.stdout.slice(0, 1500)} ${run.stderr.slice(-1500)}`).toEqual(['', 0]);
  return { ms: joinMs(run.replies, what), idle, load: { start, end } };
}

const cores = (idle: number | null): string => (idle === null ? 'unread' : (idle / 1000).toFixed(2));

describe('#1500.d43f7964 a patch carried into a live run of a 64 MiB state, judged on each run\'s idle cores', () => {
  it('#1500.d43f7964 from the patch to the first carried-on frame takes under 200 ms on the reference Mac, with a 64 MiB state', async (ctx: TestContext) => {
    const built = buildShow(dir);
    expect(built.error, 'the release deep-show builds (cargo build --locked --release --bin deep-show)').toBe('');
    const program = fillProgram();
    expect(program.bytes.length > 0 && STATE_BYTES === 64 * 1024 * 1024, 'the logic item\'s memory is 64 MiB').toBe(true);
    const evidence = mkdtempSync(join(dir, 'evidence-'));
    putAsset(evidence, program);
    const events: JsonObject[] = PATCH_FRAMES.map((frame, i) => ({ frame, revise: board(program, `A 64 MiB state, patch ${i + 1}.`) }));
    const sc = scenario(evidence, [
      present(board(program, 'A 64 MiB state.')),
      { call: 'play_frames', doc: DOC, frames: FRAMES, events, rows: JOIN_FRAMES },
    ]);
    const b = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    const machine = b.fingerprint();
    const fit = b.judgeLimit({
      limit: 1, runs: Array.from({ length: RUNS }, () => 0), fingerprint: machine,
      loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })), idle: Array.from({ length: RUNS }, () => CORES * 1000),
    });
    timed(b, built.bin, sc, 'the warm-up run');
    const five = Array.from({ length: RUNS }, (_, i) => timed(b, built.bin, sc, `timed run ${i + 1}`));
    const runs = five.map((t) => t.ms);
    const idle = five.map((t) => t.idle);
    const loads = five.map((t) => t.load);
    const v = b.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const told = `the slowest of ${PATCHES} joins a run, ms from the patch to the first carried-on frame: ${runs.map((x) => x.toFixed(2)).join(', ')} against ${LIMIT_MS}; cores idle over each run ${idle.map(cores).join(', ')} of ${CORES}; one-minute load pinned at ${PINNED_LOAD}; machine ${String(machine['model'])} macOS ${String(machine['macosBuild'])}; this machine fit to judge: ${fit.status}${fit.reason ? ` (${fit.reason})` : ''}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
    console.log(`#1500.d43f7964 ${told}`);
    expect(v.status, `FAIL ${told}`).not.toBe('FAIL');
    expect(['PASS', 'INCONCLUSIVE'], `the judge's verdict is PASS, FAIL or INCONCLUSIVE: ${told}`).toContain(v.status);
    if (v.status === 'PASS') return;
    const everyRunIdle = idle.every((c) => c !== null && c >= 1000);
    if (fit.status === 'PASS' && everyRunIdle) {
      const spread = Math.max(0.05, (Math.max(...runs) - Math.min(...runs)) / LIMIT_MS);
      const straddle = !runs.every((r) => r <= LIMIT_MS) && !runs.every((r) => r > LIMIT_MS * (1 + spread));
      expect([straddle, v.reason ?? ''], `on a fit reference Mac with a core or more idle over every run the judge reads INCONCLUSIVE only when the five runs straddle ${LIMIT_MS}, never by the pinned load: ${told}`)
        .toEqual([true, `the five runs are neither all within ${LIMIT_MS} nor all over it by more than the ${(spread * 100).toFixed(1)}% margin`]);
    }
    ctx.skip(`INCONCLUSIVE ${told}`);
  },
  // deadline: a stale release build, a warm-up and five timed runs end within this, under the lane's 20-minute cap
  1_020_000);
});
