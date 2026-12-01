import { describe, expect, it } from 'vitest';
import {
  AC, FULL, INSTANCE, KIND, SANKEY, SCALE, TIMEOUT, brief, docId, film, flowRun, graphItemOf, inconclusive, isObject, judgeLimit, load, presented, show, useBuilds,
  useFolders, type JsonObject,
} from './helpers.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const DOC = docId(7);
const RUNS = 5;
const [FULL_MS, VALUES_MS] = [50, 5];
const RANKS = 10;
const PER_RANK = 20;

function bigGraph(factor: number): JsonObject {
  const id = (r: number, j: number): string => `n${r}x${j}`;
  const outs = new Map<string, string[]>();
  for (let r = 0; r + 1 < RANKS; r++) for (let j = 0; j < PER_RANK; j++) outs.set(id(r, j), [id(r + 1, j), id(r + 1, (j + 1) % PER_RANK), ...(r + 2 < RANKS && j < 5 ? [id(r + 2, j)] : [])]);
  const inflow = new Map<string, number>();
  for (let j = 0; j < PER_RANK; j++) inflow.set(id(0, j), 10 + j);
  const edges: JsonObject[] = [];
  for (let r = 0; r < RANKS; r++) for (let j = 0; j < PER_RANK; j++) {
    const from = id(r, j);
    const to = outs.get(from) ?? [];
    for (const b of to) {
      const value = (inflow.get(from) ?? 0) / to.length;
      inflow.set(b, (inflow.get(b) ?? 0) + value);
      edges.push({ id: `e${edges.length}`, a: from, b, value: value * factor });
    }
  }
  const nodes = Array.from({ length: RANKS * PER_RANK }, (_, k) => {
    const [r, j] = [Math.floor(k / PER_RANK), k % PER_RANK];
    return { id: id(r, j), w: 12, h: 12, ...(r === 0 ? { value: (10 + j) * factor } : {}) };
  });
  return { nodes, edges };
}
const bigFilm = (factor: number): JsonObject => film('Two hundred flows', {
  id: INSTANCE, kind: KIND, name: 'Two hundred flows', order: 'b0', at: { pos: [0, 0, 0] },
  params: { graph: bigGraph(factor), flow: { unit: 'W', scale: SCALE / 20 }, layout: { algo: SANKEY, seed: 915 } },
});
function layoutMs(provided: JsonObject, graph: string, what: string): number {
  const rows = (Array.isArray(provided['provided']) ? provided['provided'] : []).filter(isObject).filter((r) => r['item'] === graph && String(r['provider']).startsWith('flow.'));
  const ms = rows.at(-1)?.['ms'];
  expect(typeof ms === 'number' && Number.isFinite(ms), `${what}: the check laid the graph out, its row in provided carrying its ms: ${brief(provided, 1500)}`).toBe(true);
  return ms as number;
}

describe(`${AC[7]} the sankey layout's budgets`, () => {
  it(`${AC[7]} a sankey graph of 200 nodes and 400 edges lays out in under 50 ms and a change of values alone relays out in under 5 ms, measured on a reference Mac against the merge base; unmeasured is never PASS`, async () => {
    const graph = graphItemOf(bin(FULL), folder());
    const edges = (bigGraph(1)['edges'] as JsonObject[]).length;
    expect([RANKS * PER_RANK, edges], 'the budget graph holds 200 nodes and 400 edges').toEqual([200, 400]);
    const reading = (): { full: number; values: number; load: { start: number; end: number } } => {
      const start = load();
      const [first, rowsFirst, second, rowsSecond] = flowRun(bin(FULL), folder(), [DOC], {}, [
        show(DOC, bigFilm(1)), { call: 'provided', doc: DOC }, show(DOC, bigFilm(1.5)), { call: 'provided', doc: DOC },
      ]);
      presented(first!, 'the 200-node graph');
      presented(second!, 'the 200-node graph, every value 1.5 times');
      return { full: layoutMs(rowsFirst!, graph, 'the first check'), values: layoutMs(rowsSecond!, graph, 'the revision that changes values alone'), load: { start, end: load() } };
    };
    reading();
    const runs = Array.from({ length: RUNS }, reading);
    const full = await judgeLimit(FULL_MS, runs.map((r) => r.full), runs.map((r) => r.load));
    const values = await judgeLimit(VALUES_MS, runs.map((r) => r.values), runs.map((r) => r.load));
    const read = `full layout ms a run: ${runs.map((r) => r.full.toFixed(2)).join(', ')}; values alone ms a run: ${runs.map((r) => r.values.toFixed(2)).join(', ')}; 1-minute load ${load().toFixed(1)}`;
    console.log(`${AC[7]}: ${read}; full ${String(full['status'])}, values ${String(values['status'])}`);
    expect([full['status'], values['status']], `no reading is over its limit by more than the margin: ${JSON.stringify({ full, values })}`).not.toContain('FAIL');
    const open = [full, values].filter((v) => v['status'] !== 'PASS').map((v) => String(v['reason']));
    inconclusive(`${read}; ${open.length ? open.join('; ') : 'within both limits here'}; the budget is measured in the scheduled budget window on a reference Mac at the merged commit against its merge base, and the merge base has no ${SANKEY} layout to time beside it, so this run is a reading`);
  }, 2 * TIMEOUT);
});
