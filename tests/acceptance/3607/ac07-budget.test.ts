import { HUB_DOCS, TIMEOUT, openHub, prebuildHub, present, runDrawn, told } from './hub.ts';
import { describe, expect, it } from 'vitest';
import { GRID } from '../3604/circuits.ts';
import { inconclusive, judgeLimit, load } from '../405/helpers.ts';
import { show, useTemp, type JsonObject } from '../535/helpers.ts';
import { AC, DIAGRAM, LOGIC, WIRING, docId, documentOf, entry, showOf, showRun, type Fix } from './helpers.ts';

prebuildHub();
const temp = useTemp();
const RUNS = 5;
const [LAYOUT_MS, CHECK_MS] = [50, 1000];
const FLIPS = 100;
const BIG: Fix = { ...GRID, item: LOGIC, steps: 2 * FLIPS + 2, track: Array.from({ length: FLIPS }, (_, j) => entry('x1', 2 * (j + 1), GRID.rate, (j + 1) % 2, j + 1)) };
const PARAMS: JsonObject = { size: [1840, 1000] };
type Reading = { ms: number; load: { start: number; end: number } };

async function judged(limit: number, runs: Reading[], what: string): Promise<void> {
  const verdict = await judgeLimit(limit, runs.map((r) => r.ms), runs.map((r) => r.load));
  const read = `${what}: ${runs.map((r) => r.ms.toFixed(2)).join(', ')} ms a run against ${limit} ms; 1-minute load ${load().toFixed(1)}`;
  console.log(`${AC[7]} ${read}; ${String(verdict['status'])}`);
  expect(verdict['status'], `no reading is over its limit by more than the margin: ${show(verdict as never)}`).not.toBe('FAIL');
  if (verdict['status'] !== 'PASS') inconclusive(`${read}; ${String(verdict['reason'])}; the budget is a proposal until measured on the reference Mac in the local preflight`);
}

describe(`${AC[7]} the diagram's budgets`, () => {
  it(`${AC[7]} a circuit of 64 nodes and 128 parts expands, lays out and routes in under 50 ms on the reference Mac; unmeasured is never PASS`, async () => {
    expect([BIG.circuit.nodes.length, BIG.circuit.parts.length], 'the budget circuit holds 64 nodes and 128 parts').toEqual([64, 128]);
    const reading = (): Reading => {
      const evidence = temp();
      const doc = docId(70);
      const start = load();
      const [shown, provided] = showRun(evidence, [doc], [showOf(doc, documentOf(BIG, evidence, PARAMS), ['issues', 'timing']), { call: 'provided', doc }], 'the 128-part circuit');
      const expand = (shown!['timing'] as JsonObject | undefined)?.['expand_ms'] as JsonObject | undefined;
      const rows = (Array.isArray(provided!['provided']) ? provided!['provided'] : []).filter((r) => (r as JsonObject)['item'] === WIRING) as JsonObject[];
      expect(typeof expand?.[DIAGRAM] === 'number' && rows.length > 0 && rows.every((r) => typeof r['ms'] === 'number'), `the check times ${DIAGRAM}'s expansion and the providers that lay out and route ${WIRING}: ${show(shown!['timing'] ?? null)}; ${show(rows as never)}`).toBe(true);
      return { ms: (expand![DIAGRAM] as number) + rows.reduce((sum, r) => sum + (r['ms'] as number), 0), load: { start, end: load() } };
    };
    reading();
    await judged(LAYOUT_MS, Array.from({ length: RUNS }, reading), 'expand, lay out and route');
  }, 2 * TIMEOUT);

  it(`${AC[7]} circuit.drawn over a track of 100 changes runs in under 1 s on the reference Mac; unmeasured is never PASS`, async () => {
    const h = await openHub();
    const { at } = await present(h, HUB_DOCS[8]!, documentOf(BIG, h.evidence, PARAMS), 'the 128-part circuit');
    const reading = async (): Promise<Reading> => {
      const start = load();
      const began = performance.now();
      const r = await runDrawn(h, { doc: at, diagram: DIAGRAM, track: BIG.track as unknown as JsonObject[], steps: BIG.steps });
      const ms = performance.now() - began;
      expect([r.outcome, (r.circuit?.changes ?? []).length], `circuit.drawn passes on the 128-part circuit, holding it at step 0 and each of the 100 changes: ${told(r)}`).toEqual(['passed', FLIPS + 1]);
      return { ms, load: { start, end: load() } };
    };
    await reading();
    const runs: Reading[] = [];
    for (let i = 0; i < RUNS; i++) runs.push(await reading());
    await judged(CHECK_MS, runs, 'circuit.drawn over 100 changes');
  }, 2 * TIMEOUT);
});
