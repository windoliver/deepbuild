import { loadavg } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PACKS, SIZE, SPAN_S, bench, build, cleanLook, cleanUp, handDoc, mathDoc, present, run, scratch, shown, writeJson, type Bench, type Reply } from './helpers.ts';

const ID = '#233.f4f81b7b';
const FPS = 60;
const RUNS = 5;
const SIDES = ['math', 'hand'] as const;
type Side = (typeof SIDES)[number];

interface Reading { gpu: number | null; cpu: number | null; why: string[]; shares: Array<number | null> }
interface Round { math: Reading; hand: Reading; idle: number | null; load: { start: number; end: number } }

let b: Bench;
let bins = '';
let dir = '';
let built = 'the build did not run';
let made = 'the documents were not written';
const files: Record<Side, string> = { math: '', hand: '' };

beforeAll(async () => {
  b = await bench();
  bins = scratch();
  dir = scratch();
  built = build(bins);
  if (built) return;
  const checked = present(join(bins, 'deep-show'), mathDoc());
  if (checked.problem) {
    made = checked.problem;
    return;
  }
  files.math = writeJson(join(dir, 'math.json'), mathDoc());
  files.hand = writeJson(join(dir, 'hand.json'), handDoc(mathDoc(), (checked.presented['expansions'] ?? []) as Reply[]));
  made = '';
},
// deadline: the release build of deep-show and deep-gpu, then one scenario of seconds
20 * 60_000);

afterAll(() => cleanUp());

const median = (xs: number[]): number => [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)] ?? Number.NaN;

function budgetCall(side: Side): Reply {
  return {
    call: 'frame_budget', look: cleanLook(), writer: 'agent:alpha', doc: files[side], render: { seconds: SPAN_S, pixels: SIZE }, fps: FPS, report: ['frames'],
    ...(side === 'math' ? { packs: PACKS } : {}),
  };
}

function read(reply: Reply, side: Side): Reading {
  expect(reply['code'], `${side}: frame_budget answers the document: ${shown(reply, 2000)}`).toBeUndefined();
  const rows = (reply['frames'] ?? []) as Reply[];
  for (let r = 1; r <= RUNS; r++) {
    expect(rows.filter((f) => f['run'] === r).length, `${side}: timed run ${r} takes its p95 over at least 300 frames`).toBeGreaterThanOrEqual(300);
  }
  const limits = (reply['limits'] ?? {}) as Reply;
  const why: string[] = [];
  const p95s = (limit: unknown, name: string): number | null => {
    const l = (limit ?? null) as Reply | null;
    const values = ((l?.['runs'] ?? []) as Reply[]).map((r) => r['p95_ms']);
    if (l && !l['missing'] && values.length === RUNS && values.every((v) => typeof v === 'number' && Number.isFinite(v))) return median(values as number[]);
    why.push(!l ? `${side}: frame_budget reports no ${name} runs` : l['missing'] ? `${side}: ${name} time is missing its ${l['missing']}` : `${side}: ${name} p95s ${shown(values)}`);
    return null;
  };
  const shares = (((limits['gpu'] ?? {}) as Reply)['runs'] ?? []) as Reply[];
  return { gpu: p95s(limits['gpu'], 'GPU'), cpu: p95s(limits['cpu'], 'CPU'), why, shares: shares.map((r) => (typeof r['gpu_others'] === 'number' ? r['gpu_others'] : null)) };
}

function round(k: number): Round {
  const order: Side[] = k % 2 ? ['hand', 'math'] : ['math', 'hand'];
  const start = loadavg()[0] ?? Number.NaN;
  const mark = b.idleMark();
  const ran = run(join(bins, 'deep-gpu'), { out: dir, calls: order.map(budgetCall) });
  const idle = b.idleSince(mark);
  const end = loadavg()[0] ?? Number.NaN;
  expect(ran.problem, ran.problem).toBe('');
  expect(ran.replies.length, 'one reply per frame_budget call').toBe(2);
  const [first, second] = order.map((side, i) => read(ran.replies[i] ?? {}, side));
  const bySide = order[0] === 'math' ? { math: first!, hand: second! } : { math: second!, hand: first! };
  return { ...bySide, idle, load: { start, end } };
}

describe(`${ID} a math@1 document's frame time on the reference Mac`, () => {
  it(`${ID} a math@1 document's GPU and CPU frame time equal, under the frame-budget rule, those of its expansion written by hand`, () => {
    expect(built, built).toBe('');
    expect(made, made).toBe('');
    round(0);
    const rounds = Array.from({ length: RUNS }, (_, k) => round(k + 1));
    const machine = b.fingerprint();
    const loads = rounds.map((r) => r.load);
    const idle = rounds.map((r) => r.idle);
    const others = rounds.map((r) => {
      const all = [...r.math.shares, ...r.hand.shares];
      return all.length === 2 * RUNS && all.every((s) => s !== null) ? { share: Math.max(...(all as number[])) } : { unread: `deep-gpu read the GPU's other users as ${shown(all)}` };
    });
    const unread = rounds.flatMap((r) => [...r.math.why, ...r.hand.why]);
    const values = (side: Side, metric: 'gpu' | 'cpu'): number[] => rounds.map((r) => r[side][metric] ?? Number.NaN);
    const judged = (metric: 'gpu' | 'cpu'): Reply => {
      const main = values('hand', metric);
      const runs = values('math', metric);
      if (runs.some((v) => !Number.isFinite(v)) || main.some((v) => !Number.isFinite(v))) return { status: 'INCONCLUSIVE', reason: `the ${metric} time wasn't read on every run: ${unread.join('; ')}` };
      return b.judgeLimit({ limit: Math.max(...main), main, runs, fingerprint: machine, loads, idle, ...(metric === 'gpu' ? { others } : {}) });
    };
    const verdicts = { gpu: judged('gpu'), cpu: judged('cpu') };
    const said = shown({ verdicts, math: { gpu: values('math', 'gpu'), cpu: values('math', 'cpu') }, hand: { gpu: values('hand', 'gpu'), cpu: values('hand', 'cpu') }, idle, loads, others, machine }, 5000);
    const failed = Object.entries(verdicts).filter(([, v]) => v['status'] === 'FAIL').map(([metric, v]) => `${metric}: ${v['reason']}`);
    expect(failed, `the math@1 document's frame time, judged against its hand-written expansion's five runs: ${said}`).toEqual([]);
    const open = Object.entries(verdicts).filter(([, v]) => v['status'] !== 'PASS');
    if (open.length) {
      const state = open.some(([, v]) => v['status'] === 'BLOCKED') ? 'BLOCKED' : 'INCONCLUSIVE';
      throw new Error(`${state}: the frame time counts only as judged on a reference Mac with a core idle over each run: ${open.map(([metric, v]) => `${metric} ${v['status']}: ${v['reason']}`).join('; ')}; ${said}`);
    }
    expect(Object.values(verdicts).map((v) => v['status'])).toEqual(['PASS', 'PASS']);
  },
  // deadline: six deep-gpu runs, each drawing both documents for a warm-up and five runs of 300 frames
  15 * 60_000);
});
