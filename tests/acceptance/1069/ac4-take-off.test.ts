import { describe, expect, it } from 'vitest';
import { none } from '../939/helpers.ts';
import { playSide } from '../939/rules.ts';
import { AC, HALF, RATE, TAKE_OFF_COURSE, TAKE_OFF_ROUTE, gapOf, levelOf, sideIface } from './fixtures.ts';
import { DRIVE_PLANTS, GRAPH_PLANTS, TIMEOUT, graphsOf, jumpsAcross, jumpsForward, logicBin, prebuild } from './helpers.ts';
import { launchOf } from './judges.ts';
import { botEntries, courseInput, goalMissed, isPress, keep, lockPlay, lockedSide, planted, playtest, positions, routePlay, runsOf, shown, valuesAt, stage } from './stage.ts';

prebuild(() => { logicBin(); });

const AIRBORNE = 87;
const STEPS = 300;
const about = (v: number, want: number): boolean => Math.abs(v - want) <= 0.05;
const span = TAKE_OFF_COURSE.takeOff;
const ruled = () => playSide(levelOf(TAKE_OFF_COURSE), TAKE_OFF_COURSE.form, RATE, STEPS, TAKE_OFF_ROUTE);

describe(`${AC[4]} a jump link holds only where the speed the body reaches on its take-off span carries it`, () => {
  it(`${AC[4]} with air 0 and a take-off span 0.2 m long after a standing start the body leaves at about 4.0 m/s and carries about 5.8 m over 87 steps, so the jumper's graph holds no link across the 7.0 m gap, and a planted graph that assumes full run speed links it`, async () => {
    expect([TAKE_OFF_COURSE.form.feel.air, Math.round((span.x1 - span.x0) * 100) / 100, TAKE_OFF_COURSE.start[0] - HALF, gapOf(TAKE_OFF_COURSE)], 'air 0, a take-off span 0.2 m long, the unit standing at its start, and a 7.0 m gap').toEqual([0, 0.2, span.x0, 7]);
    const rule = ruled();
    const leaves = launchOf(rule.x, rule.y, RATE, AIRBORNE);
    expect(leaves && [about(leaves.speed, 4), about(leaves.carry, 5.8), leaves.carry < gapOf(TAKE_OFF_COURSE) - 2 * HALF], `by the rule the body leaves at about 4.0 m/s and carries about 5.8 m over ${AIRBORNE} steps, short of the 6.5 m of travel: ${JSON.stringify(leaves)}`).toEqual([true, true, true]);
    const play = { play: await lockPlay(sideIface(TAKE_OFF_COURSE)), course: TAKE_OFF_COURSE, what: 'the course with a 0.2 m take-off span and air 0' };
    const [graph] = graphsOf([play]);
    expect(jumpsAcross(graph!, TAKE_OFF_COURSE, play.what), `the jumper's graph holds no jump link across the 7.0 m gap: ${JSON.stringify(graph!.links)}`).toEqual([]);
    const [assumed] = graphsOf([play], GRAPH_PLANTS.runSpeed);
    expect(jumpsForward(assumed!, TAKE_OFF_COURSE, play.what).length, `the planted graph that assumes full run speed links the 7.0 m gap (${GRAPH_PLANTS.runSpeed})`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC[4]} a planted jumper whose graph assumes full run speed jumps the 7.0 m gap from the 0.2 m span, falls and fails playtest.goal_missed, naming the gap`, async () => {
    const s = await stage();
    const at = keep({ course: TAKE_OFF_COURSE });
    const rule = ruled();
    const own = positions(await routePlay(s, at, TAKE_OFF_ROUTE, STEPS));
    none(own.flatMap(([x, y], k) => (Math.abs(x! - rule.x[k]!) <= 1e-9 && Math.abs(y! - rule.y[k]!) <= 1e-9 ? [] : [`step ${k}: (${x}, ${y}), where the rule gives (${rule.x[k]}, ${rule.y[k]})`])), 'in this suite\'s own play the body leaves the 0.2 m span where the rule says and falls short');
    const p = await planted(DRIVE_PLANTS.runSpeed);
    const from = p.plays.length;
    const r = await playtest(p, courseInput(at, await lockedSide(TAKE_OFF_COURSE), { runs: 2 }));
    const runs = runsOf(p, at, from, 2);
    expect(runs.map((x) => botEntries(x.run.reply).some(isPress)), `the planted jumper presses jump in both runs: ${shown(r)}`).toEqual([true, true]);
    for (const x of runs) {
      const ys = positions(x.run.reply).map((q) => q[1]!);
      expect([ys.some((y) => y > TAKE_OFF_COURSE.start[1]), ys.at(-1)! < span.y0, valuesAt(x.run.reply, 'hero.gap').some((v) => v >= 1)], `run ${x.i}: the unit jumps, falls below the take-off span and never reaches the far side`).toEqual([true, true, false]);
    }
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    goalMissed(r, 'gap', 'the jumper whose graph assumes full run speed');
  }, TIMEOUT);
});
