import { availableParallelism, loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import { LAMPS_SIZE, lampsDoc, lampsMeanLuminance } from './fixtures.ts';
import {
  AC, LIT_ONLY_IN_THE_FINAL, TIMEOUT, finalCall, finalReceipt, fmt, frameAt, framesOf, inconclusive, linearOf, num, obj, runFinals, tileMeans, useDir, useGpu, writeJson,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const LIMIT = 1.5;
const SAMPLES = 1024;

interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; said: string }
function judgeCost(few: number, many: number, busy: boolean): Judged {
  const said = `512 lamps cost ${fmt(many / few)}× a frame with 8 (${fmt(many)} s against ${fmt(few)} s), against ${LIMIT}×`;
  if (many <= LIMIT * few) return { status: 'PASS', said };
  return busy ? { status: 'INCONCLUSIVE', said: `${said}, over the limit while the machine was loaded` } : { status: 'FAIL', said };
}

describe(`${AC[5]} the cost of a frame does not grow with its lamps`, () => {
  it(`${AC[5]} a frame lit by 512 lamps costs at most 1.5× a frame lit by 8 at the same 1,024 samples, and holds all their light`, () => {
    const out = dir(); const cost = { 8: Infinity, 512: Infinity }; const path = { samples: SAMPLES, bounces: 1 };
    const order = [8, 512, 512, 8] as const;
    const busy = loadavg()[0]! >= availableParallelism() - 1;
    const replies = runFinals(gpu(), out, order.map((count) => finalCall(writeJson(out, `lamps-${count}`, lampsDoc(count)), { path, size: LAMPS_SIZE, match: LIT_ONLY_IN_THE_FINAL })));
    replies.forEach((reply, k) => {
      const count = order[k]!; const what = `the final under ${count} lamps`;
      const means = tileMeans(linearOf(out, frameAt(framesOf(reply, what), 0, what), LAMPS_SIZE, what));
      const got = means.reduce((sum, m) => sum + m, 0) / means.length; const want = lampsMeanLuminance(count);
      expect(Math.abs(got / want - 1), `${what}: the mean luminance is ${fmt(got)} against the lamps' own ${fmt(want)}`).toBeLessThanOrEqual(0.01);
      cost[count] = Math.min(cost[count], num(obj(finalReceipt(reply, what)['timing'], `${what}: timing`)['trace'], `${what}: timing.trace`));
    });
    const judged = judgeCost(cost[8], cost[512], busy);
    console.log(`${judged.status} ${judged.said}`);
    if (judged.status === 'INCONCLUSIVE') inconclusive(judged.said);
    expect(judged.status, judged.said).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[5]} a frame whose cost doubles with its lamps fails the judge on a quiet machine and is never a pass on a loaded one`, () => {
    expect([judgeCost(1, 1.5, false).status, judgeCost(1, 2, false).status, judgeCost(1, 2, true).status]).toEqual(['PASS', 'FAIL', 'INCONCLUSIVE']);
  });
});
