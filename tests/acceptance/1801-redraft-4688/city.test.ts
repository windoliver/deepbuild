import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CAP, CITY_ITEMS, EXTRA_QUERIES, LIMIT_MS, NAMING, PINNED_LOAD, SHARED, benchmark, brief, capped, cityDoc, cores, fitReferenceMac, folder, isObject,
  oneMinuteLoad, readOf, releaseShow, runShow, scenario, wrongRows, type Load, type Ran,
} from './helpers.ts';

const bins = folder();
let bin = '';
let buildProblem = 'the release deep-show was not built';

beforeAll(() => {
  try {
    bin = releaseShow(bins.path);
    buildProblem = '';
  } catch (error) {
    buildProblem = String(error);
  }
},
// deadline: one release build of deep-show, a no-op when target/release holds a fresh one
600_000);

afterAll(() => bins.done());

const inputFor = (queries: number): { input: string; done: () => void } => {
  const evidence = folder();
  return { input: `${JSON.stringify(scenario(evidence.path, cityDoc(), queries))}\n`, done: evidence.done };
};

const cores1000 = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

describe('#1801.b157ee5c refs_to in a city of 5,000 items where 600 name one shared material, under a 400-row cap', () => {
  it('#1801.b157ee5c refs_to the shared material under a 400-row cap returns 400 rows, each an item naming it in its material field, and a coverage block with the total of 600', () => {
    expect(buildProblem, 'the release deep-show builds').toBe('');
    const city = cityDoc();
    const items = isObject(city['items']) ? Object.values(city['items']).filter(isObject) : [];
    expect(items.length, 'the city holds 5,000 items').toBe(CITY_ITEMS);
    expect(items.filter((item) => item['material'] === SHARED).length, `600 of them name ${SHARED}`).toBe(NAMING);

    const { input, done } = inputFor(1);
    const ran = ((): Ran => {
      try {
        return runShow(bin, input, 1);
      } finally {
        done();
      }
    })();
    expect(ran.problem, 'deep-show run answers the refs_to call').toBe('');
    const reply = ran.replies[0];
    expect(reply, 'one reply').toBeDefined();
    const read = readOf(reply ?? {});
    if (typeof read === 'string') return expect.fail(read);
    console.log(`#1801.b157ee5c refs_to ${SHARED} under a cap of ${CAP}: ${read.rows.length} rows, coverage ${brief(read.coverage, 400)}`);
    expect(read.rows.length, `refs_to returns ${CAP} rows under the cap`).toBe(CAP);
    expect(wrongRows(read), `each row is an item naming ${SHARED} in its material field, kind material, once`).toEqual([]);
    expect(read.coverage['rows_total'], 'the coverage block gives the total of 600').toBe(NAMING);
    expect(read.coverage['rows_shown'], 'and the 400 it shows').toBe(CAP);
    expect(read.coverage['complete'], 'a cut answer is not complete').toBe(false);
    expect(read.coverage['items_total'], 'over the document\'s 5,000 items').toBe(CITY_ITEMS);
  },
  // deadline: one deep-show run of the city
  60_000);

  it('#1801.b157ee5c refs_to under a 400-row cap in the city answers in under 50 ms on the reference Mac: the release deep-show, one warm-up and five runs, each the time of 100 more calls over a run of one, judged by judgeLimit on each run\'s idle cores', async (ctx) => {
    expect(buildProblem, 'the release deep-show builds').toBe('');
    const bench = await benchmark();
    const before = fitReferenceMac(bench, bench.fingerprint());
    if (before.status !== 'PASS') return ctx.skip(`INCONCLUSIVE: the timing is judged on a fit reference Mac only: ${before.reason ?? before.status}`);

    const pair = (k: number): number => {
      const one = inputFor(1);
      const many = inputFor(1 + EXTRA_QUERIES);
      const ran: { one?: Ran; many?: Ran } = {};
      try {
        if (k % 2) {
          ran.many = runShow(bin, many.input, 1 + EXTRA_QUERIES);
          ran.one = runShow(bin, one.input, 1);
        } else {
          ran.one = runShow(bin, one.input, 1);
          ran.many = runShow(bin, many.input, 1 + EXTRA_QUERIES);
        }
      } finally {
        one.done();
        many.done();
      }
      for (const [what, r] of [['one call', ran.one], [`${1 + EXTRA_QUERIES} calls`, ran.many]] as const) {
        expect(r?.problem, `run ${k}, ${what}: deep-show run answers`).toBe('');
        const wrong = (r?.replies ?? []).map((reply, n) => [n, capped(reply)] as const).filter(([, p]) => p !== '');
        expect(wrong.slice(0, 3).map(([n, p]) => `call ${n + 1}: ${p}`), `run ${k}, ${what}: every reply is 400 rows of the 600`).toEqual([]);
      }
      return Math.max(0, ((ran.many?.ms ?? 0) - (ran.one?.ms ?? 0)) / EXTRA_QUERIES);
    };

    const warm = pair(0);
    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    for (let k = 1; k <= 5; k++) {
      const start = oneMinuteLoad();
      const mark = bench.idleMark();
      const ms = pair(k);
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: oneMinuteLoad() });
      runs.push(ms);
    }

    const machine = bench.fingerprint();
    const fit = fitReferenceMac(bench, machine);
    const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const told = `#1801.b157ee5c refs_to under a cap of ${CAP}, ms a call (warm-up ${warm.toFixed(3)}): ${runs.map((x) => x.toFixed(3)).join(', ')} against ${LIMIT_MS}; cores idle over each run ${cores1000(idle)} of ${cores()}; one-minute loads read ${loads.map((l) => `${l.start}-${l.end}`).join(', ')} (pinned at ${PINNED_LOAD}): ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(told);
    expect(verdict.status, told).not.toBe('FAIL');
    if (fit.status !== 'PASS') return ctx.skip(`INCONCLUSIVE: the machine was no longer a fit reference Mac: ${fit.reason ?? fit.status}; ${told}`);
    if (!idle.every((c) => c !== null && c >= 1000)) return ctx.skip(`INCONCLUSIVE: a run left under one core idle, or its cores weren't read; ${told}`);
    expect(verdict.status, `on a fit reference Mac with every run leaving a core idle, the judge decides on the cores, whatever the load: ${told}`).toBe('PASS');
  },
  // deadline: six pairs of deep-show runs of the city, about 2 s each
  240_000);
});
