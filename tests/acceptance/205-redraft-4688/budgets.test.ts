import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import {
  GRAPHS, ID, SIZE, SOURCE_LINES, bench, build, figure, gpuOnly, liveCall, longSource, passOp, pinLoad, run, settle, shadeSource, shadeSpans,
  shadeSteps, shown, timed, unpinLoad, writeAsset, writePack, type Bench, type Reply, type Timed,
} from './helpers.ts';

pinLoad();

const LIMITS = { lower_ms: 2, pack_check_ms: 1000, gpu_time_apart_percent: 2 };
const LONG_RUN_MS = 400;
const mean = (values: number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;
const sized = (once: (count: number) => Timed, first: number): number => {
  let count = first;
  for (let span = once(count); span.ms < LONG_RUN_MS && count < first * 4096; span = once(count)) count = Math.ceil((count * 1.5 * LONG_RUN_MS) / Math.max(span.ms, 1));
  return count;
};

let b: Bench;
let bins = '';
let built = 'the build did not run';
const made: string[] = [];
const scratch = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-205-budgets-'));
  made.push(dir);
  return dir;
};

beforeAll(async () => {
  b = await bench();
  bins = scratch();
  built = build(bins);
},
// deadline: the release build of deep-gpu and deep-show, bounded at 12 minutes inside
13 * 60_000);

afterAll(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  unpinLoad();
});

function checkLowered(problem: string, replies: Reply[], calls: number): number {
  expect(problem, problem).toBe('');
  expect(replies.length, 'one reply per check_operator call').toBe(calls);
  return mean(replies.map((reply, k) => {
    const timing = (reply['timing'] ?? {}) as Reply;
    const issues = Array.isArray(reply['issues']) ? (reply['issues'] as Reply[]) : [];
    expect(issues.filter((i) => ['operator_source', 'operator_unbounded', 'asset_missing'].includes(String(i['code']))), `call ${k}: the source lowers: ${shown(reply, 1500)}`).toEqual([]);
    expect(reply['canonical'], `call ${k}: the reply carries the lowered graph: ${shown(reply, 1500)}`).toBeTruthy();
    expect(typeof timing['lower_ms'] === 'number' && timing['lower_ms'] >= 0, `call ${k}: timing.lower_ms: ${shown(timing)}`).toBe(true);
    expect(typeof timing['lower_thread'], `call ${k}: timing.lower_thread names the thread that lowered: ${shown(timing)}`).toBe('string');
    expect(timing['lower_thread'], `call ${k}: lowered off the UI thread: ${shown(timing)}`).not.toBe(timing['ui_thread']);
    return timing['lower_ms'] as number;
  }));
}

function checked(problem: string, replies: Reply[], ids: string[]): number {
  expect(problem, problem).toBe('');
  expect(replies.length, 'one reply per install_pack call').toBe(ids.length);
  return mean(replies.map((reply, k) => {
    expect(reply['outcome'], `${ids[k]}: the pack check admits it: ${shown(reply, 2000)}`).toBe('installed');
    expect(typeof reply['check_ms'] === 'number' && reply['check_ms'] > 0, `${ids[k]}: install_pack answers the pack check's time: ${shown(reply['check_ms'])}`).toBe(true);
    return reply['check_ms'] as number;
  }));
}

function gpuMs(ctx: TestContext, problem: string, replies: Reply[], what: string): number {
  expect(problem, `${what}: ${problem}`).toBe('');
  const reply = replies[0] ?? {};
  expect(reply['code'], `${what}: the live call is answered: ${shown(reply, 1500)}`).toBeUndefined();
  const read = shadeSpans(reply);
  if (read.sources.some((s) => s !== 'timestamps')) ctx.skip(`INCONCLUSIVE: ${what}: the GPU's timestamps weren't read, the passes' source is ${read.sources.join(', ')}`);
  expect(read.count, `${what}: the shade operator is a timed pass in each frame past 3 at ${SIZE.join('x')}: ${shown({ sessions: reply['sessions'], frame: (reply['frames'] ?? [])[4] }, 3000)}`).toBeGreaterThan(50);
  expect(read.median, `${what}: the shade pass takes GPU time`).toBeGreaterThan(0);
  return read.median;
}

describe(`${ID} the WGSL subset's three budgets on the reference Mac`, () => {
  it(`${ID} parsing and lowering a ${SOURCE_LINES}-line source takes under 2 ms, off the UI thread, judged on five runs after a warm-up`, (ctx) => {
    gpuOnly(ctx);
    expect(built, built).toBe('');
    const dir = scratch();
    let serial = 0;
    const once = (calls: number): Timed => {
      const list: Reply[] = [];
      for (let k = 0; k < calls; k++) {
        const text = longSource(serial++);
        expect(text.trimEnd().split('\n').length, 'the fixture source is 300 lines').toBe(SOURCE_LINES);
        const { id, path } = writeAsset(dir, text);
        list.push({ call: 'check_operator', operator: passOp(`long-${k}`, { source: { wgsl: id } }), assets: { [id]: path } });
      }
      const span = timed(b, () => run(join(bins, 'deep-gpu'), { out: dir, calls: list }));
      return { value: checkLowered(span.result.problem, span.result.replies, calls), idle: span.idle, load: span.load, ms: span.ms };
    };
    const calls = sized(once, 100);
    const runs = Array.from({ length: 5 }, () => once(calls));
    settle(ctx, b, `parsing and lowering, the mean timing.lower_ms over ${calls} sources a run`, LIMITS.lower_ms, runs);
  },
  // deadline: five runs and the warm-ups that size them, seconds each
  4 * 60_000);

  it(`${ID} a pack of ${GRAPHS} graphs and ${GRAPHS} step functions checks in under 1 s, judged on five runs after a warm-up`, (ctx) => {
    expect(built, built).toBe('');
    const dir = scratch();
    let serial = 0;
    const once = (packs: number): Timed => {
      const offered = Array.from({ length: packs }, () => writePack(dir, serial++));
      const scenario = { evidence: join(dir, `evidence-${serial}`), packs: [], calls: offered.map((p) => ({ call: 'install_pack', id: p.id, dir: p.dir })) };
      const span = timed(b, () => run(join(bins, 'deep-show'), scenario));
      return { value: checked(span.result.problem, span.result.replies, offered.map((p) => p.id)), idle: span.idle, load: span.load, ms: span.ms };
    };
    once(1);
    const packs = sized(once, 1);
    const runs = Array.from({ length: 5 }, () => once(packs));
    settle(ctx, b, `the pack check, the mean check_ms over ${packs} fresh packs a run`, LIMITS.pack_check_ms, runs);
  },
  // deadline: five runs and the warm-ups that size them, seconds each
  4 * 60_000);

  it(`${ID} an operator written in the subset costs the same GPU time per frame as its hand-written graph, within 2%, judged on five runs after a warm-up`, (ctx) => {
    gpuOnly(ctx);
    expect(built, built).toBe('');
    const dir = scratch();
    const asset = writeAsset(dir, shadeSource());
    const hand = shadeSteps();
    const fromSource = { doc: figure(dir, 'from-source', passOp('shade', { source: { wgsl: asset.id }, cost: { ns_per_px: 1 } })), assets: { [asset.id]: asset.path }, what: 'the operator from its source' };
    const byHand = { doc: figure(dir, 'by-hand', passOp('shade', { steps: hand.steps, outputs: { color: hand.color, blend: 'replace' }, cost: { ns_per_px: 1 } })), assets: {}, what: 'its hand-written graph' };
    const once = (round: number): Timed => {
      const order = round % 2 === 0 ? [fromSource, byHand] : [byHand, fromSource];
      const span = timed(b, () => order.map((side) => ({ side, ran: run(join(bins, 'deep-gpu'), { out: dir, calls: [liveCall(side.doc, side.assets)] }) })));
      const ms = new Map(span.result.map(({ side, ran }) => [side, gpuMs(ctx, ran.problem, ran.replies, side.what)]));
      const ratio = ms.get(fromSource)! / ms.get(byHand)!;
      return { value: 100 * Math.abs(ratio - 1), idle: span.idle, load: span.load, ms: span.ms };
    };
    once(0);
    const runs = Array.from({ length: 5 }, (_, k) => once(k + 1));
    settle(ctx, b, "the GPU time per frame of the subset's operator apart from its hand-written graph's, in percent of the hand-written graph's median pass time", LIMITS.gpu_time_apart_percent, runs);
  },
  // deadline: twelve live runs of 120 frames each
  6 * 60_000);
});
