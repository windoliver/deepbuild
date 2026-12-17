import { describe, expect, it } from 'vitest';
import { inconclusive, judgeLimit, load } from '../405/helpers.ts';
import { show, type JsonObject } from '../535/helpers.ts';
import { HUB_DOCS, TIMEOUT, openHub, prebuildHub, present, runDrawn, told } from '../3607/hub.ts';
import { DIAGRAM, documentOf } from '../3607/helpers.ts';
import { AC, BIG, BIG_PARAMS, BOARD_AC, FLIPS } from './helpers.ts';

prebuildHub();
const RUNS = 5;
const LIMIT_MS = 1000;
type Reading = { ms: number; load: { start: number; end: number } };

describe(`${AC[2]} circuit.drawn over 100 changes`, () => {
  it(`${AC[2]} circuit.drawn over a track of 100 changes on the 128-part board runs in under 1 s (${BOARD_AC}) on the reference Mac; unmeasured is never PASS`, async () => {
    const h = await openHub();
    const { at } = await present(h, HUB_DOCS[8]!, documentOf(BIG, h.evidence, BIG_PARAMS), 'the 128-part board');
    const reading = async (): Promise<Reading> => {
      const start = load();
      const began = performance.now();
      const r = await runDrawn(h, { doc: at, diagram: DIAGRAM, track: BIG.track as unknown as JsonObject[], steps: BIG.steps });
      const ms = performance.now() - began;
      expect([r.outcome, (r.circuit?.changes ?? []).length], `circuit.drawn passes on the 128-part board, holding it at step 0 and each of the 100 changes: ${told(r)}`).toEqual(['passed', FLIPS + 1]);
      return { ms, load: { start, end: load() } };
    };
    await reading();
    const runs: Reading[] = [];
    for (let i = 0; i < RUNS; i++) runs.push(await reading());
    const verdict = await judgeLimit(LIMIT_MS, runs.map((r) => r.ms), runs.map((r) => r.load));
    const read = `circuit.drawn over 100 changes: ${runs.map((r) => r.ms.toFixed(2)).join(', ')} ms a run against ${LIMIT_MS} ms; 1-minute load ${load().toFixed(1)}`;
    console.log(`${AC[2]} ${read}; ${String(verdict['status'])}`);
    expect(verdict['status'], `no reading is over its limit by more than the margin: ${show(verdict as never)}`).not.toBe('FAIL');
    if (verdict['status'] !== 'PASS') inconclusive(`${read}; ${String(verdict['reason'])}; the budget holds only as measured on the reference Mac in the local preflight`);
  }, 2 * TIMEOUT);
});
