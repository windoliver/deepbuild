import { describe, expect, it } from 'vitest';
import {
  CRITERIA, PLANTED, PLOT_T, PLOT_V, SPEED, STEP, Script, TIMEOUT, bakeOf, columnOf, docId, failsNaming, labDoc, landingsOf, none, presented, runShow, sameWhenSought, secs,
  seriesFailures, seriesJudgeFailsItsPlants, useBins, useFolders, valuesOf, type JsonObject, type Planted,
} from './helpers.ts';

const ID = CRITERIA[5];
const bin = useBins(['deep-show']);
const folder = useFolders();
const [ALL, KEPT] = [docId(1), docId(2)];
const KEEP = secs(2);
const TIMES = [122, 123, 124, 362, 602].map((k) => k * STEP);
const SOUGHT = [TIMES[4]!, TIMES[0]!, TIMES[3]!, TIMES[2]!, TIMES[1]!];

interface Rows { ts: number[] | null; vs: number[] | null }
interface Read { heights: number[]; flew: boolean; played: Record<string, Map<number, Rows>>; sought: Record<string, Map<number, Rows>> }
function read(planted?: Planted): Read {
  const s = new Script();
  const docs: [string, JsonObject][] = [
    [ALL, labDoc({ title: 'The ball\'s height, a row every 4 steps', plot: true, height: {} })],
    [KEPT, labDoc({ title: 'The ball\'s height, the last 2 s of rows', plot: true, height: { keep: '2s' } })],
  ];
  const shown = docs.map(([id, d]) => s.present(id, d));
  docs.forEach((_, k) => {
    s.enter(`p${k + 1}`, 'speed', SPEED, secs(0.3 + 0.01 * k));
    s.enter(`p${k + 1}`, 'angle', 60, secs(0.5 + 0.01 * k));
  });
  s.enter('p1', 'fire', true, secs(1.004));
  s.enter('p2', 'fire', true, secs(1.004));
  const world = s.world(ALL);
  const frames = (times: readonly number[]) => docs.map(([id]) => times.map((t) => s.frame(id, t, [PLOT_T, PLOT_V])));
  const [played, sought] = [frames(TIMES), frames(SOUGHT)];
  const r = runShow(bin('deep-show'), folder(), { docs: [ALL, KEPT], ...(planted ? { planted } : {}) }, s.calls);
  shown.forEach((i, k) => presented(r[i]!, k === 0 ? 'the lab with a series fed by the ball\'s height output' : 'the lab whose height output keeps 2 s'));
  const bake = bakeOf(r[world]!, 'the lab after the press');
  const rowsAt = (calls: number[][], times: readonly number[], k: number): Map<number, Rows> =>
    new Map(times.map((t, i) => { const v = valuesOf(r[calls[k]![i]!]!, `the frame at ${t} flicks`); return [t, { ts: columnOf(v[PLOT_T]), vs: columnOf(v[PLOT_V]) }]; }));
  return {
    heights: (bake.bodies['ball'] ?? []).map((st) => st.pos[1]), flew: landingsOf(bake.rows).length === 1,
    played: { [ALL]: rowsAt(played, TIMES, 0), [KEPT]: rowsAt(played, TIMES, 1) }, sought: { [ALL]: rowsAt(sought, SOUGHT, 0), [KEPT]: rowsAt(sought, SOUGHT, 1) },
  };
}
const judged = (r: Read, doc: string, keep: number | null, what: string): string[] =>
  [...r.played[doc]!].flatMap(([t, rows]) => seriesFailures(t, rows.ts, rows.vs, r.heights, 4, keep, what));
const text = (m: ReadonlyMap<number, Rows>): Map<number, string> => new Map([...m].map(([t, v]) => [t, JSON.stringify(v)]));
let kept: Read | undefined;
const clean = (): Read => (kept ??= read());

describe(`${ID} a series fed by the ball's height output samples its bake every 4 steps and keeps the last 2 s`, () => {
  it(`${ID} with sample: 4 the series gains one row every 4 steps of the 120 Hz world, 30 a second, each the ball's height after its step`, () => {
    seriesJudgeFailsItsPlants();
    const r = clean();
    expect(r.flew, 'the fixture: the press launches the ball and it lands once, so the heights the rows hold rise and fall').toBe(true);
    none(judged(r, ALL, null, 'the series'), 'a row at each of the steps 4, 8, 12 … up to the frame\'s time');
    expect([TIMES[0]!, TIMES[2]!, TIMES[4]!].map((t) => r.played[ALL]!.get(t)!.ts?.length), '30 rows in the first second, the 31st at step 124, 150 in 5 s').toEqual([30, 31, 150]);
  }, TIMEOUT);

  it(`${ID} with keep: 2 s the series holds the last 60 rows`, () => {
    seriesJudgeFailsItsPlants();
    const r = clean();
    none(judged(r, KEPT, KEEP, 'the series that keeps 2 s'), 'only the rows of the last 2 s');
    expect([TIMES[3]!, TIMES[4]!].map((t) => r.played[KEPT]!.get(t)!.ts?.length), '60 rows at 3 s and at 5 s').toEqual([60, 60]);
  }, TIMEOUT);

  it(`${ID} the series holds the same rows when seeking as when playing`, () => {
    seriesJudgeFailsItsPlants();
    const r = clean();
    none([...judged(r, ALL, null, 'played'), ...judged(r, KEPT, KEEP, 'played, keeping 2 s')], 'what playing shows');
    none([...sameWhenSought(text(r.played[ALL]!), text(r.sought[ALL]!), 'the series'), ...sameWhenSought(text(r.played[KEPT]!), text(r.sought[KEPT]!), 'the series that keeps 2 s')], 'five times, sought to out of order after playing');
  }, TIMEOUT);

  it(`${ID} a planted series that takes a row at each frame it draws (${PLANTED.frameSamples}) fails, naming the rows it holds`, () => {
    seriesJudgeFailsItsPlants();
    const r = read(PLANTED.frameSamples);
    failsNaming([...judged(r, ALL, null, 'the series'), ...sameWhenSought(text(r.played[ALL]!), text(r.sought[ALL]!), 'the series')], [/the series holds \d+ rows|sought to/], PLANTED.frameSamples);
  }, TIMEOUT);
});
