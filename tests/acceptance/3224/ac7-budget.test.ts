import { expect, it } from 'vitest';
import { BIG, BIG_IDS, bigDoc } from './fixtures.ts';
import {
  TIMEOUT, changesCheck, claimId, claimOf, docId, inconclusive, judgeLimit, load, none, presented, readingOf, releaseBin, reqId, run, scenarioOf,
  show, showBin, sinceOf, useFolders, verdict,
} from './helpers.ts';
import { brief, listsOf, passFailures, type JsonObject } from './judges.ts';

const ID = '#3224.0a5393b3';
const folder = useFolders();
const [DOC, CLAIM, REQ] = [docId(1), claimId(1), reqId(1)];
const RUNS = 5;
const WHAT = `the check on the ${BIG.items}-item document`;
const WANT = listsOf(BIG_IDS, { changed: [BIG.bound] });

function reading(bin: string, claims: JsonObject): number {
  const [first, moved, judged] = run(bin, scenarioOf(folder(), DOC, claims, [show(DOC, bigDoc()), show(DOC, bigDoc(true)), verdict(CLAIM)]));
  presented(first!, `the ${BIG.items}-item document`);
  presented(moved!, `the ${BIG.items}-item document with one item moved`);
  const r = readingOf(judged!, REQ);
  none(passFailures(r, WANT, WHAT), `${WHAT} reads 1 changed and ${BIG.items - 1} unchanged`);
  expect(r?.checkMs, `the row reports its own time, timing.check_ms: ${brief(r?.raw['timing'] ?? null)}`).not.toBeNull();
  return r!.checkMs!;
}

it(`${ID} budget, drafted, on the reference Mac: the check on a 10,000-item document takes under 50 ms, inside the cheap checks' bound`, async () => {
  expect(BIG_IDS.length, 'the document holds 10,000 items').toBe(BIG.items);
  const bin = showBin();
  const since = sinceOf(bin, folder(), DOC, bigDoc(), `the ${BIG.items}-item document`);
  const claims = { [CLAIM]: claimOf(DOC, [{ id: REQ, check: changesCheck({ since, within: [BIG.bound], created: 'refuse' }) }]) };
  reading(bin, claims);
  const now = (): { start: number; end: number }[] => Array.from({ length: RUNS }, () => ({ start: load(), end: load() }));
  const gate = await judgeLimit(BIG.ms, Array.from({ length: RUNS }, () => 0), now());
  if (gate['status'] !== 'PASS') inconclusive(`the timing: this machine can't judge it now: ${String(gate['reason'])}`);

  const release = releaseBin(folder());
  reading(release, claims);
  const times: number[] = [];
  const loads: { start: number; end: number }[] = [];
  for (let k = 0; k < RUNS; k++) {
    const start = load();
    times.push(reading(release, claims));
    loads.push({ start, end: load() });
  }
  const judged = await judgeLimit(BIG.ms, times, loads);
  console.log(`${ID} ${WHAT}, check_ms per run: ${times.map((x) => x.toFixed(3)).join(', ')} → ${String(judged['status'])}`);
  expect(judged['status'], `${WHAT} against ${BIG.ms} ms: ${JSON.stringify(judged)}`).not.toBe('FAIL');
  if (judged['status'] !== 'PASS') inconclusive(`${WHAT}: ${JSON.stringify(judged)}`);
}, 4 * TIMEOUT);
