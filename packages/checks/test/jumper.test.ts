import { describe, expect, it } from 'vitest';
import { FORM, HALF, HERO, JITTER, RUNS, goalsOf, jumper, sideIface, type Course, type Row } from '../../../tests/acceptance/1069/fixtures.ts';
import { TIMEOUT, graphsOf, logicBin, prebuild, spanOf } from '../../../tests/acceptance/1069/helpers.ts';
import { courseInput, keep, lockPlay, lockedSide, playtest, positions, runsOf, shown, stage, valuesAt } from '../../../tests/acceptance/1069/stage.ts';

prebuild(() => { logicBin(); });

const START: Row = { x0: 0, y0: 2.8, x1: 6, y1: 3, class: 'one_way' };
const LOW: Row = { x0: 6.5, y0: 0.8, x1: 11, y1: 1, class: 'one_way' };
const NEAR: Row = { x0: 13, y0: 2.8, x1: 15.5, y1: 3, class: 'one_way' };
const FAR: Row = { x0: 15.5, y0: 2.8, x1: 18, y1: 3, class: 'one_way' };
const CATCH: Course = {
  rows: [{ x0: -10, y0: -1, x1: 50, y1: 0, class: 'solid' }, START, LOW, NEAR, FAR, { x0: -10, y0: 0, x1: 50, y1: 0.3, class: 'hazard' }],
  start: [1, 3 + HALF],
  regions: { gap: { x0: 13.5, y0: 3, x1: 15.4, y1: 4 } },
  form: FORM,
  takeOff: START,
  far: NEAR,
};
const onLow = (xy: number[][]): boolean => xy.some(([x, y]) => Math.abs(y! - (LOW.y1 + HALF)) < 1e-9 && x! > LOW.x0 && x! < LOW.x1);

describe('the jumper on a course whose gap has a ledge under it and whose far side is two touching spans, its goal on the nearer', () => {
  it('its graph walks between the touching spans, drops off the take-off span onto the ledge below and jumps from that ledge back up to the far side', async () => {
    const play = { play: await lockPlay(sideIface(CATCH)), course: CATCH, what: 'the catch course' };
    const [g] = graphsOf([play]);
    const [start, low, near, far] = [START, LOW, NEAR, FAR].map((r) => spanOf(g!, r, play.what));
    const has = (kind: string, from: number, to: number): boolean => g!.links.some((l) => l.kind === kind && l.from === from && l.to === to);
    expect([has('walk', near!, far!), has('drop', start!, low!), has('jump', start!, near!), has('jump', low!, far!)], JSON.stringify(g!.links)).toEqual([true, true, true, true]);
  }, TIMEOUT);

  it(`at jitter ${JITTER} a run whose late press drops it onto the ledge plans again from there and still reaches the goal, which no route from the ledge reaches without the walk link`, async () => {
    const s = await stage();
    const at = keep({ course: CATCH });
    const from = s.plays.length;
    const r = await playtest(s, courseInput(at, await lockedSide(CATCH), { bots: [jumper(JITTER, ['gap'])], goals: goalsOf(['gap'], false) }));
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.length, `the replica played ${RUNS} runs: ${shown(r)}`).toBe(RUNS);
    const read = runs.map((x) => ({ i: x.i, fell: onLow(positions(x.run.reply)), crossed: valuesAt(x.run.reply, `${HERO}.gap`).some((v) => v >= 1) }));
    const caught = read.filter((x) => x.fell);
    expect([caught.length > 0, read.some((x) => !x.fell && x.crossed)], `some runs drop onto the ledge and some jump straight across: ${JSON.stringify(read)}`).toEqual([true, true]);
    expect(caught.filter((x) => x.crossed).length, `a run caught on the ledge plans again and crosses: ${JSON.stringify(caught)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
