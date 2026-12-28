import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CORES, EXPECTED_ORIGINS, PLANTED_LOAD, benchmark, fitReference, fixture, oneMinuteLoad, type Fixture, type Load } from './helpers.ts';

const ID = '#1098.4e407b8b';
const LIMIT_MS = 20;
const RUNS = 5;
const RUN_MS = 400; // deadline: each run raises pairs of asks for at least this long, well past the 100 ms the idle counters resolve
const MIN_PAIRS = 8;

let f: Fixture | undefined;
beforeAll(async () => {
  f = await fixture();
}, 300_000); // deadline: writing a 5,000-result transcript into the evidence store and opening the record and the asks core on a loaded machine
afterAll(async () => {
  await f?.close();
});

interface Run { added: number; placed: number; bare: number; pairs: number; ms: number }

async function oneRun(fx: Fixture, label: string): Promise<Run> {
  let pairs = 0;
  let placed = 0;
  let bare = 0;
  const started = performance.now();
  while (pairs < MIN_PAIRS || performance.now() - started < RUN_MS) {
    const session = await fx.session();
    for (const withTargets of pairs % 2 ? [true, false] : [false, true]) {
      const at = performance.now();
      await fx.raise(session, withTargets, `${label}-${pairs}`);
      const ms = performance.now() - at;
      if (withTargets) placed += ms;
      else bare += ms;
    }
    pairs += 1;
  }
  return { added: Math.max(0, (placed - bare) / pairs), placed: placed / pairs, bare: bare / pairs, pairs, ms: performance.now() - started };
}

describe('placing the targets of a plan stays within its budget', () => {
  it('#1098.4e407b8b placing every target of one plan, over a session with 5000 recorded tool results, adds under 20 ms to raising its ask, on the reference Mac', async (ctx) => {
    const fx = f!;
    const checked = await fx.raise(await fx.session(), true, 'placed-check');
    const card = await fx.asks.card(checked);
    expect(card.targets.map(({ ref, origin }) => ({ ref, origin })), 'the timed raise places each target of its plan from the record').toEqual(EXPECTED_ORIGINS);
    expect(card.targets.filter(({ origin }) => origin === 'read').map(({ first }) => first), 'each read target cites the tool result, among the last of the 5,000, where it first appears').toEqual([
      expect.stringMatching(/^session:R1098S\d+#r04999$/),
      expect.stringMatching(/^session:R1098S\d+#r04998$/),
    ]);

    await oneRun(fx, 'warm');
    const bench = await benchmark();
    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    const each: string[] = [];
    for (let r = 0; r < RUNS; r++) {
      const start = oneMinuteLoad();
      const mark = bench.idleMark();
      const run = await oneRun(fx, `run${r}`);
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: oneMinuteLoad() });
      runs.push(run.added);
      each.push(`run ${r + 1}: ${run.pairs} pairs over ${run.ms.toFixed(0)} ms, ${run.placed.toFixed(2)} ms placed vs ${run.bare.toFixed(2)} ms bare, adds ${run.added.toFixed(2)} ms, idle ${idle[r]}`);
    }
    const machine = bench.fingerprint();
    const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const said = `${each.join('; ')}; one-minute load planted at ${PLANTED_LOAD} on ${CORES} cores; machine ${machine.model ?? 'unknown'}`;
    console.log(`${ID} ${verdict.status}: ${verdict.reason ?? ''} ${said}`);
    if (verdict.status === 'BLOCKED') expect.fail(`BLOCKED: ${verdict.reason}; ${said}`);
    if (verdict.status === 'INCONCLUSIVE') {
      const judgeable = fitReference(bench, machine) && idle.every((cores) => cores !== null && cores >= 1000);
      if (judgeable) expect(verdict.status, `on a fit reference Mac with a core or more idle over every run, the judge read the planted load and called it loaded: ${verdict.reason}; ${said}`).not.toBe('INCONCLUSIVE');
      ctx.skip(`INCONCLUSIVE: ${verdict.reason}; ${said}`);
    }
    expect(verdict.status, `placing every target adds under ${LIMIT_MS} ms in each of five runs: ${verdict.reason ?? ''}; ${said}`).toBe('PASS');
  }, 900_000); // deadline: the warm-up and five runs of raised pairs, each a few hundred ms, on a loaded machine
});
