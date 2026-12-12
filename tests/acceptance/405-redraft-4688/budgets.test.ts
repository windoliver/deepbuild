import { afterAll, describe, expect, it } from 'vitest';
import {
  AUDIT_CHECK, HASH_CHECK, ID, PLANTED_PAIR, type Timed, arr, benchmark, brief, cleanUp, judged, num, obj, plantLoad, showBinary, timedRun, unfit,
} from './helpers.ts';

const RUNS = 5;
const PER_RUN = 6;
const AUDIT_LIMIT_MS = 500;
const HASH_LIMIT_PERCENT = 5;

function timedRuns(check: typeof AUDIT_CHECK, what: string, bin: string, bench: Awaited<ReturnType<typeof benchmark>>): Timed[] {
  const out: Timed[] = [];
  for (let k = 0; k <= RUNS; k++) out.push(timedRun(bench, bin, check, PER_RUN, `${what}, ${k === 0 ? 'warm-up' : `run ${k}`}`));
  return out.slice(1);
}

describe(`${ID} budgets on the reference Mac: the geometry audit of a 1,000-part figure, and what determinism hashing adds to render time`, () => {
  afterAll(cleanUp);

  it(`${ID} the geometry audit of a 1,000-part figure takes under 500 ms`, async (ctx) => {
    const bench = await benchmark();
    const off = unfit(bench, bench.fingerprint());
    if (off.length) ctx.skip(`INCONCLUSIVE: not a fit reference Mac: ${off.join('; ')}`);
    const bin = showBinary();
    const restore = plantLoad();
    try {
      const timed = timedRuns(AUDIT_CHECK, 'the 1,000-part audit', bin, bench);
      const runs = timed.map((t, k) => {
        const ms = t.rows.map((row, i) => {
          const what = `run ${k + 1}, audit ${i + 1}`;
          expect(row['result'], `${what}: the audit fails the figure on its one planted overlap: ${brief(row)}`).toBe('FAIL');
          const issues = arr(row['issues'], `${what}: issues`).map((v, j) => obj(v, `${what}: issues[${j}]`));
          const found = issues.some((x) => x['code'] === 'geometry.overlap' && brief([...arr(x['ids'], `${what}: ids`)].map(String).sort()) === brief([...PLANTED_PAIR].sort()));
          expect(found, `${what}: an overlap names ${PLANTED_PAIR.join(' and ')}, the last pair of the 1,000 parts: ${brief(issues, 2000)}`).toBe(true);
          const check = num(obj(row['timing'], `${what}: timing`)['check_ms'], `${what}: timing.check_ms`);
          expect(check, `${what}: the audit took some time`).toBeGreaterThan(0);
          return check;
        }).slice(1);
        return ms.reduce((a, b) => a + b, 0) / ms.length;
      });
      judged(bench, 'the geometry audit of a 1,000-part figure, mean ms per audit', AUDIT_LIMIT_MS, runs, timed, (note) => ctx.skip(note));
    } finally {
      restore();
    }
  }, 3_600_000); // deadline: a release build of deep-show from cold, then six processes each auditing the figure six times

  it(`${ID} determinism hashing adds under 5% to render time`, async (ctx) => {
    const bench = await benchmark();
    const off = unfit(bench, bench.fingerprint());
    if (off.length) ctx.skip(`INCONCLUSIVE: not a fit reference Mac: ${off.join('; ')}`);
    const bin = showBinary();
    const restore = plantLoad();
    try {
      const timed = timedRuns(HASH_CHECK, 'the 1,000-part figure hashed', bin, bench);
      const runs = timed.map((t, k) => {
        const sums = t.rows.map((row, i) => {
          const what = `run ${k + 1}, determinism ${i + 1}`;
          expect(row['result'], `${what}: seeking equals playing by the GPU pixel hash: ${brief(row)}`).toBe('PASS');
          const timing = obj(row['timing'], `${what}: timing`);
          const render = num(timing['render_ms'], `${what}: timing.render_ms`);
          const hash = num(timing['hash_ms'], `${what}: timing.hash_ms`);
          expect(render, `${what}: the canonical renders took some time`).toBeGreaterThan(0);
          expect(hash, `${what}: the pixel hashes took some time`).toBeGreaterThan(0);
          return { render, hash };
        }).slice(1);
        const render = sums.reduce((a, s) => a + s.render, 0);
        const hash = sums.reduce((a, s) => a + s.hash, 0);
        return (100 * hash) / render;
      });
      judged(bench, 'determinism hashing on the 1,000-part figure, percent of render time', HASH_LIMIT_PERCENT, runs, timed, (note) => ctx.skip(note));
    } finally {
      restore();
    }
  }, 3_600_000); // deadline: a release build of deep-show from cold, then six processes each rendering and hashing the figure twelve times
});
