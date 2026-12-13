import { loadavg } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { claim, CRITERIA, dropFixture, inMb, makeFixture, MB, MOST_RISE, NEWEST_OPEN, REPO, type Fixture } from './helpers.ts';

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}
const CLAIMS_A_RUN = 4;
const benchmark = ():Promise<Benchmark> => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Benchmark>;

let fixture: Fixture | undefined;
beforeAll(() => { fixture = makeFixture(); });
afterAll(() => dropFixture(fixture));

test(`#2645.027eeba7 the same claim raises the resident memory of the process holding it by under 16 MB in each of five runs, judged with the cores left idle over each run`, async (ctx) => {
  const f = fixture!;
  const { fingerprint, idleMark, idleSince, judgeLimit } = await benchmark();
  const rises: number[] = [];
  const idle: (number | null)[] = [];
  const loads: { start: number; end: number }[] = [];
  for (let run = 0; run < 5; run++) {
    const start = loadavg()[0]!;
    const mark = idleMark();
    const reads = Array.from({ length: CLAIMS_A_RUN }, () => claim(f.transcript));
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0]! });
    for (const read of reads) {
      expect(read.opened, `run ${run + 1}: the claim opens the newest list's unfinished items`).toEqual(NEWEST_OPEN);
      expect(read.rise, `run ${run + 1}: the claim raised resident memory by ${inMb(read.rise)}, more than the transcript's ${inMb(f.size)}`).toBeLessThan(f.size);
    }
    rises.push(Math.max(...reads.map((read) => read.rise)));
  }
  const shown = `rises ${rises.map((r) => (r / MB).toFixed(2)).join(', ')} MB; idle ${JSON.stringify(idle)} thousandths of a core; one-minute loads ${loads.map(({ start, end }) => `${start.toFixed(1)}→${end.toFixed(1)}`).join(', ')}`;
  console.log(`${CRITERIA.memory} ${shown}`);
  const result = judgeLimit({ limit: MOST_RISE, runs: rises, fingerprint: fingerprint(), loads, idle });
  if (result.status === 'BLOCKED') expect.fail(`BLOCKED: ${result.reason}; ${shown}`);
  if (result.status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: ${result.reason}; ${shown}`);
  expect(result.status, `the claim raises resident memory by under ${MOST_RISE / MB} MB in each of five runs: ${result.reason ?? ''}; ${shown}`).toBe('PASS');
}, 900_000);
