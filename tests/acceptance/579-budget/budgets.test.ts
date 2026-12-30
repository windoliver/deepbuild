import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO } from '../2009/helpers.ts';
import { CRITERIA, TIMEOUT, ask, bakeCall, inconclusive, session, show, useBins, useTemp } from './helpers.ts';

const ID = CRITERIA[5];
const ENTRIES = 100_000;
const LOOKUP_P95_NS = 50_000;
const CHOOSE_NS = 1_000_000;
const PLAYED_FRAMES = 120;
const bins = useBins([undefined]);
const temp = useTemp();

interface Bench {
  fingerprint: () => unknown;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  judgeLimit: (o: unknown) => { status: string; reason?: string };
}

const timeCall = { call: 'cache_time', entries: ENTRIES, lookups: 10_000, seed: 579 };

describe(`${ID} with 100,000 entries a lookup takes under 50 µs at p95 and choosing the next entry to remove under 1 ms on the reference Mac, and nothing runs per frame`, () => {
  it(`${ID} frames played from a kept bake do no cache work`, async () => {
    const store = temp();
    const [bake] = ask(bins.bin(), [bakeCall(0, store)]);
    expect(bake?.['ok'], `the lab's bake is kept: ${show(bake)}`).toBe(true);
    const s = session(bins.bin());
    try {
      const view = await s.call({ ...bakeCall(0, store), call: 'view', span: 60 });
      expect(view['ok'], `the baked view opens: ${show(view)}`).toBe(true);
      const busy: string[] = [];
      for (let f = 1; f <= PLAYED_FRAMES; f += 1) {
        const frame = await s.call({ call: 'frame', session: String(view['session']) });
        if (frame['cache_ops'] !== 0) busy.push(`frame ${f}: cache_ops ${show(frame['cache_ops'])}`);
      }
      expect(busy, 'no frame looks up, writes or removes a cache entry').toEqual([]);
    } finally {
      s.stop();
    }
  }, TIMEOUT);

  it(`${ID} a lookup's p95 is under 50 µs and choosing the next entry to remove under 1 ms with 100,000 entries, judged by the perf lane's rule`, async () => {
    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
    const [warm] = ask(bins.bin(), [timeCall]);
    expect(warm?.['ok'], `cache_time answers with ${ENTRIES} entries: ${show(warm)}`).toBe(true);
    expect(warm?.['entries'], 'the index held every entry').toBe(ENTRIES);
    const lookups: number[] = [];
    const choices: number[] = [];
    const idle: (number | null)[] = [];
    for (let k = 0; k < 5; k += 1) {
      const mark = bench.idleMark();
      const [reply] = ask(bins.bin(), [timeCall]);
      idle.push(bench.idleSince(mark));
      lookups.push(Number(reply?.['lookup_p95_ns']));
      choices.push(Number(reply?.['choose_ns']));
    }
    const machine = bench.fingerprint();
    const lookup = bench.judgeLimit({ limit: LOOKUP_P95_NS, runs: lookups, fingerprint: machine, idle });
    const choose = bench.judgeLimit({ limit: CHOOSE_NS, runs: choices, fingerprint: machine, idle });
    for (const [what, r] of [['a lookup at p95', lookup], ['choosing the next entry to remove', choose]] as const) {
      if (r.status === 'INCONCLUSIVE') inconclusive(`${what}: ${r.reason ?? 'no reason'}`);
      expect(r.status, `${what}: ${show(r as never)}`).toBe('PASS');
    }
  }, TIMEOUT);
});
