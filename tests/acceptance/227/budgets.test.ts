import { describe, expect, it } from 'vitest';
import {
  AC, NETWORK, NETWORK_AT, PETERSEN, SEED, TIMEOUT, accepted, arr, brief, docId, film, fl, graphItem, inconclusive, isObject, judgeLimit, keyed, levels, lines, load,
  memoryOf, mergeBase, mergeBaseBin, none, num, pinned, present, presented, run, scenario, useBins, useFolders, useShow, withPeakMemory, type JsonObject,
} from './helpers.ts';

const show = useShow();
const bins = useBins(['deep-graph']);
const folder = useFolders();
const DOC = docId(7);
const LIMIT_MS = 50;
const LIMIT_MB = 100;
const RUNS = 5;
const RANKS = 40;
const PER_RANK = 250;
const LAYERED: JsonObject = { algo: 'layered', direction: 'down', seed: 227 };

function bigGraph(): { nodes: JsonObject[]; edges: JsonObject[] } {
  const nodes: JsonObject[] = [];
  const edges: JsonObject[] = [];
  for (let r = 0; r < RANKS; r++) for (let j = 0; j < PER_RANK; j++) {
    nodes.push({ id: `v${r}x${j}`, kind: 'step', w: 40 + 8 * ((r + j) % 5), h: 30 });
    if (r > 0) edges.push({ id: `e${r}x${j}`, a: `v${r - 1}x${j}`, b: `v${r}x${j}`, kind: 'flow' });
    if (r > 0 && j % 2 === 1) edges.push({ id: `f${r}x${j}`, a: `v${r - 1}x${j - 1}`, b: `v${r}x${j}`, kind: 'flow' });
  }
  return { nodes, edges };
}
const changes = (g: { nodes: JsonObject[]; edges: JsonObject[] }, memory: JsonObject): JsonObject[] => Array.from({ length: 10 }, (_, k) => ({
  graph: { nodes: [...g.nodes, { id: `added${k}`, kind: 'step', w: 48, h: 30 }], edges: [...g.edges, { id: `added-edge${k}`, a: `v19x${25 * k + 3}`, b: `added${k}`, kind: 'flow' }] },
  layout: LAYERED, memory,
}));
const median = (v: number[]): number => [...v].sort((p, q) => p - q)[Math.floor(v.length / 2)]!;
const ranOf = (frame: JsonObject, what: string): string[] => {
  expect(frame['outcome'], `${what} is evaluated: ${brief(frame, 600)}`).toBe('evaluated');
  return arr(frame['nodes'], `${what}: nodes`).filter(isObject).filter((n) => n['module'] === 'graph' && n['run'] === 'ran').map((n) => String(n['item']));
};

describe(`${AC[7]} the graph's budgets`, () => {
  it(`${AC[7]} a still graph costs nothing per frame, and on the reference Mac, compared with the merge base, a local change on a 10,000-node graph lays out in under ${LIMIT_MS} ms and under ${LIMIT_MB} MB`, async () => {
    const layouts = { a: pinned(memoryOf(levels(240, 160))), b: { algo: 'circular', seed: SEED } };
    const stills = film('Two still graphs and a gliding one', [
      graphItem('still', PETERSEN, { algo: 'circular', seed: SEED }),
      graphItem('held', PETERSEN, { mix: { from: 'a', to: 'b', at: 0.5 } }, { layouts }),
      graphItem('gliding', PETERSEN, { mix: { from: 'a', to: 'b', at: 0 } }, { layouts }),
    ], { packs: [NETWORK_AT], channels: { glide: keyed('items/gliding/params/layout/mix/at', [[0, 0, 'linear'], [2, 1, 'linear']]) } });
    const [shown, before, first, second, after] = run(show(), scenario(folder(), [
      present(DOC, stills), { call: 'sandbox' }, { call: 'eval', doc: DOC, t: fl(0.5) }, { call: 'eval', doc: DOC, t: fl(1) }, { call: 'sandbox' },
    ], { packs: [NETWORK] }));
    presented(shown!, 'the two still graphs and the gliding one');
    const opening = ranOf(first!, 'the first frame');
    none(['still', 'held', 'gliding'].filter((id) => !opening.includes(id)).map((id) => `no graph operator ran for ${id} in the first frame, so the count can't see it`), 'the first frame lays each graph out');
    const again = ranOf(second!, 'the second frame');
    none(['still', 'held'].filter((id) => again.includes(id)).map((id) => `a graph operator ran for ${id}, which nothing moved, in the second frame`), 'a still graph runs no graph operator in a frame');
    expect(again, 'the count sees a graph that isn\'t still: the gliding graph, whose mix changed, is laid out again in the second frame').toContain('gliding');
    expect(num(after!['runs'], 'sandbox: runs after the frames'), 'no provider runs in a frame: the sandbox module\'s runs after two frames are those the check made').toBe(num(before!['runs'], 'sandbox: runs after the check'));

    const graph = bins('deep-graph');
    const g = bigGraph();
    const full = accepted(graph, ['layout'], { graph: g, layout: LAYERED }, 'the full layout of 10,000 nodes');
    const inputs = changes(g, full['memory'] as JsonObject);
    const reading = (bin: string): { ms: number[]; load: { start: number; end: number } } => {
      const start = load();
      const answers = lines(bin, ['layout'], inputs);
      answers.forEach((a, k) => expect(a['ok'], `change ${k}, one node added to the kept picture, is laid out: ${brief(a, 400)}`).toBe(true));
      return { ms: answers.map((a, k) => num(a['ms'], `change ${k}: ms`)), load: { start, end: load() } };
    };
    reading(graph);
    const ours = Array.from({ length: RUNS }, () => reading(graph));
    const one = `${JSON.stringify(inputs[0])}\n`;
    const held = Array.from({ length: RUNS }, () => { const start = load(); const mb = withPeakMemory(graph, ['layout'], one).bytes / 2 ** 20; return { mb, load: { start, end: load() } }; });
    const slowest = ours.map((r) => Math.max(...r.ms));
    const time = await judgeLimit(LIMIT_MS, slowest, ours.map((r) => r.load));
    const memory = await judgeLimit(LIMIT_MB, held.map((r) => r.mb), held.map((r) => r.load));
    const read = `the slowest of ten local changes, ms a run: ${slowest.map((v) => v.toFixed(2)).join(', ')}; peak MB a run: ${held.map((r) => r.mb.toFixed(1)).join(', ')}; 1-minute load ${load().toFixed(1)}`;
    console.log(`${AC[7]}: ${read}; time ${String(time['status'])}, memory ${String(memory['status'])}`);
    expect([time['status'], memory['status']], `no reading is over its limit by more than the margin: ${JSON.stringify({ time, memory })}`).not.toContain('FAIL');
    const open = [time, memory].filter((v) => v['status'] !== 'PASS').map((v) => String(v['reason']));
    if (open.length) inconclusive(`${read}; ${open.join('; ')}`);

    const sha = mergeBase();
    const base = mergeBaseBin(sha, 'deep-graph');
    expect(base.error, `the merge base ${sha.slice(0, 12)} builds deep-graph`).toBe('');
    reading(base.path);
    const theirs = Array.from({ length: RUNS }, () => reading(base.path));
    const [mine, base50] = [median(ours.flatMap((r) => r.ms)), median(theirs.flatMap((r) => r.ms))];
    console.log(`${AC[7]}: a local change, p50 over ${RUNS * 10} samples a side: ${mine.toFixed(2)} ms, the merge base ${sha.slice(0, 12)} ${base50.toFixed(2)} ms`);
    expect(mine <= base50 * 1.5, `a local change's p50, ${mine} ms, is no more than 50% above the merge base's ${base50} ms`).toBe(true);
  }, 4 * TIMEOUT);
});
