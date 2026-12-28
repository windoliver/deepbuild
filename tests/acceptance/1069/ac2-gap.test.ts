import { describe, expect, it } from 'vitest';
import { none } from '../939/helpers.ts';
import { playSide } from '../939/rules.ts';
import { AC, FORM, GAP_COURSE, GAP_ROUTE, GAP_ROUTE_REACHES, HALF, HERO, RUNS, SPAN, RATE, STUCK, WIDE_COURSE, gapOf, levelOf, sideIface } from './fixtures.ts';
import { DRIVE_PLANTS, GRAPH_PLANTS, TIMEOUT, graphsOf, jumpsAcross, jumpsForward, logicBin, prebuild } from './helpers.ts';
import { arcAfter, firstInside, stuckOf } from './judges.ts';
import {
  botEntries, courseInput, goalMissed, isPress, isStick, keep, lockPlay, lockedSide, planted, playtest, positions, routePlay, runsOf, shown, stage, valuesAt, word,
} from './stage.ts';

prebuild(() => { logicBin(); });

const twoPlaces = (v: number): number => Math.round(v * 100) / 100;
const xsOf = (xy: number[][]): number[] => xy.map((p) => p[0]!);
const ysOf = (xy: number[][]): number[] => xy.map((p) => p[1]!);
const ruled = () => playSide(levelOf(GAP_COURSE), FORM, RATE, SPAN, GAP_ROUTE);

describe(`${AC[2]} the jumper's graph links a gap its jump carries, and jumpers at jitter 0 reach the gap course every run`, () => {
  it(`${AC[2]} with run 6 m/s, jump 2.5 m and g = 9.81 m/s² at 60 Hz a jump stays airborne 87 steps and carries 8.70 m, so the jumper's graph holds a jump link across a 7.0 m gap and none across a 10.0 m gap, and a planted graph that counts only the rise (4.3 m) holds none across the 7.0 m gap`, async () => {
    const rule = ruled();
    const arc = arcAfter(rule.x, rule.y, 0, RATE);
    expect(arc && [arc.air, twoPlaces(arc.carry), twoPlaces((arc.climb * FORM.run) / RATE)], 'by the rule a jump at run speed stays airborne 87 steps, carries 8.70 m and rises over 4.3 m of it').toEqual([87, 8.7, 4.3]);
    expect([gapOf(GAP_COURSE), gapOf(GAP_COURSE) - 2 * HALF, gapOf(WIDE_COURSE), gapOf(WIDE_COURSE) - 2 * HALF], 'the gaps are 7.0 m and 10.0 m wide, 6.5 m and 9.5 m of travel for a 0.5 m wide body').toEqual([7, 6.5, 10, 9.5]);
    const plays = [
      { play: await lockPlay(sideIface(GAP_COURSE)), course: GAP_COURSE, what: 'the course over the 7.0 m gap' },
      { play: await lockPlay(sideIface(WIDE_COURSE)), course: WIDE_COURSE, what: 'the course over the 10.0 m gap' },
    ];
    const [near, wide] = graphsOf(plays);
    expect(jumpsForward(near!, GAP_COURSE, plays[0]!.what).length, `the jumper's graph holds a jump link from the take-off span across the 7.0 m gap: ${JSON.stringify(near!.links)}`).toBeGreaterThan(0);
    expect(jumpsAcross(wide!, WIDE_COURSE, plays[1]!.what), 'the jumper\'s graph holds no jump link across the 10.0 m gap').toEqual([]);
    const [rise] = graphsOf([plays[0]!], GRAPH_PLANTS.rise);
    expect(jumpsAcross(rise!, GAP_COURSE, plays[0]!.what), `the planted graph that counts only the rise holds no jump link across the 7.0 m gap (${GRAPH_PLANTS.rise})`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} jumpers at jitter 0 reach a three-region course over the 7.0 m gap, a one-way ledge and the ladder in 20 of 20 runs, writing move, jump and climb entries as the bot`, async () => {
    const s = await stage();
    const at = keep({ course: GAP_COURSE });
    const rule = ruled();
    const own = positions(await routePlay(s, at, GAP_ROUTE));
    none(own.flatMap(([x, y], k) => (Math.abs(x! - rule.x[k]!) <= 1e-9 && Math.abs(y! - rule.y[k]!) <= 1e-9 ? [] : [`step ${k}: (${x}, ${y}), where the rule gives (${rule.x[k]}, ${rule.y[k]})`])), 'in this suite\'s own play of the route the unit is where the rule puts it at every step');
    const arc = arcAfter(xsOf(own), ysOf(own), 0, RATE);
    expect(arc && [arc.air, twoPlaces(arc.carry)], 'in that play the gap\'s jump stays airborne 87 steps and carries 8.70 m').toEqual([87, 8.7]);
    expect(Object.fromEntries(Object.entries(GAP_COURSE.regions).map(([name, b]) => [name, firstInside(b, xsOf(own), ysOf(own))])), 'the route reaches the gap, the ledge and the ladder in order').toEqual(GAP_ROUTE_REACHES);
    const from = s.plays.length;
    const r = await playtest(s, courseInput(at, await lockedSide(GAP_COURSE)));
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.filter((x) => botEntries(x.run.reply).length > 0).map((x) => x.i), 'each of the 20 runs holds the jumper\'s entries with the writer bot').toEqual(runs.map((x) => x.i));
    expect([r.outcome, r.testsRun, r.failures.map((f) => f.message)], `the playtest passes 20 runs, each reaching the gap, the ledge and the ladder: ${shown(r)}`).toEqual(['passed', RUNS, []]);
    expect(runs.length, 'the replica played 20 runs of the jumper').toBe(RUNS);
    for (const x of runs) {
      const e = botEntries(x.run.reply);
      expect([e.some(isPress), e.some((v) => isStick(v) && Number(v['value']['x']) > 0), e.some((v) => isStick(v) && Number(v['value']['y']) > 0)], `run ${x.i} writes a jump, a move right and a climb`).toEqual([true, true, true]);
    }
  }, TIMEOUT);

  it(`${AC[2]} a planted jumper whose graph counts only the rise fails playtest.goal_missed, naming the gap`, async () => {
    const p = await planted(DRIVE_PLANTS.rise);
    const at = keep({ course: GAP_COURSE });
    const from = p.plays.length;
    const r = await playtest(p, courseInput(at, await lockedSide(GAP_COURSE), { runs: 2 }));
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    goalMissed(r, 'gap', 'the jumper whose graph counts only the rise');
    const runs = runsOf(p, at, from, 2);
    expect(runs.map((x) => valuesAt(x.run.reply, `${HERO}.gap`).some((v) => v >= 1)), 'neither run reaches the far side of the gap').toEqual([false, false]);
  }, TIMEOUT);

  it(`${AC[2]} a planted piece whose jump action does nothing leaves every run stuck, naming the step its unit last moved and the step it was found stuck`, async () => {
    const s = await stage();
    const at = keep({ course: GAP_COURSE, jumps: false });
    const top = GAP_COURSE.start[1];
    const own = positions(await routePlay(s, at, GAP_ROUTE));
    expect(ysOf(own).every((y) => y <= top), 'in this suite\'s own play the route\'s jump press leaves the unit no higher than it stood').toBe(true);
    const from = s.plays.length;
    const r = await playtest(s, courseInput(at, await lockedSide(GAP_COURSE)));
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.filter((x) => botEntries(x.run.reply).some(isPress)).map((x) => x.i), 'the jumper presses jump in each of the 20 runs').toEqual(Array.from({ length: RUNS }, (_, i) => i));
    for (const x of runs) {
      const xy = positions(x.run.reply);
      expect(ysOf(xy).every((y) => y <= top), `run ${x.i}: the unit never rises above where it stood`).toBe(true);
      const stuck = stuckOf(xy, STUCK.by, STUCK.within * RATE);
      expect(stuck, `run ${x.i}: its unit moves less than ${STUCK.by} m over ${STUCK.within} s`).toBeDefined();
      const f = r.failures.find((y) => y.test === `bot 0 run ${x.i}` && y.message.startsWith('playtest.stuck'));
      expect(f, `run ${x.i} fails playtest.stuck: ${shown(r)}`).toBeDefined();
      expect([word(`step ${stuck!.from}`).test(f!.message), word(`step ${stuck!.at}`).test(f!.message)], `run ${x.i}'s failure names step ${stuck!.from}, where its unit last moved, and step ${stuck!.at}, where it was found stuck: ${f!.message}`).toEqual([true, true]);
    }
  }, TIMEOUT);
});
