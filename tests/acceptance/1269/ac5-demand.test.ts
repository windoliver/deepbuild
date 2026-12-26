import { describe, expect, it } from 'vitest';
import { TIMEOUT, checkCall, logicBin, none, onHost, prebuild } from '../190/helpers.ts';
import { AC, COUNTS, alive, countOf, crossedLine, framesOf, geh, judgeCall, piece, playbackCall, roadsOf, ruleOf, signalOf } from './helpers.ts';
import { HOUR, RATE, crossing, light } from './scenes.ts';

prebuild(() => { logicBin(); });

describe(`${AC[5]} counts drive demand, and a junction with no plan runs one`, () => {
  it(`${AC[5]} a count 20% higher at one entry raises that edge's simulated count by 20% within GEH 5`, () => {
    const replies = onHost([225, 270].map((south) => judgeCall(piece(crossing({ south, quarters: 4 })), HOUR)));
    const [as, raised] = replies.map((r) => ruleOf(r, COUNTS)) as [ReturnType<typeof ruleOf>, ReturnType<typeof ruleOf>];
    expect([as.verdict, raised.verdict], `${COUNTS} passes on both`).toEqual(['PASS', 'PASS']);
    const [before, after] = [countOf(as, 'south'), countOf(raised, 'south')];
    expect(geh(after, 1.2 * before), `the entry's count goes from ${before} to ${after}, against 1.2 × ${before}: GEH`).toBeLessThan(5);
  }, TIMEOUT);

  it(`${AC[5]} a signalled junction with no plan runs two phases by approach axis, listed as inferred`, () => {
    const STEPS = 240 * RATE;
    const unplanned = piece(crossing({ planned: false }));
    const [checked, planned, played] = onHost([checkCall(unplanned), checkCall(piece(crossing())), playbackCall(unplanned, STEPS, Array.from({ length: STEPS }, (_, k) => k))]);
    const roads = roadsOf(checked!);
    const signal = signalOf(roads, 'cross');
    expect([signal.certainty, signalOf(roadsOf(planned!), 'cross').certainty === 'inferred'], 'only the junction with no plan is inferred').toEqual(['inferred', false]);
    const axes = signal.phases.map((p) => [...new Set(p.movements.map(([from]) => from))].sort());
    expect(axes.sort(), 'its two phases, one for each approach axis').toEqual([['east', 'west'], ['south']]);

    const frames = framesOf(played!);
    const crossings = Array.from({ length: STEPS - 1 }, (_, i) => i + 1).flatMap((k) => alive(frames.get(k)!).flatMap((v) => {
      const lane = crossedLine(roads, frames.get(k - 1)!, frames.get(k)!, v);
      return lane ? [{ k, v, from: lane.line }] : [];
    }));
    expect([crossings.some((c) => c.from === 'south'), crossings.some((c) => c.from !== 'south')], 'vehicles cross in both phases').toEqual([true, true]);
    none(crossings.filter(({ k, from }) => [k - 1, k].every((j) => light(signal.phases, from, j / RATE) === 'red')).map(({ k, v, from }) => `step ${k}: ${v} from ${from}`), 'vehicles that cross outside their own phase');
  }, TIMEOUT);
});
