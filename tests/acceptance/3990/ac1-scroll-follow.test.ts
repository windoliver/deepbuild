import { describe, it } from 'vitest';
import { LIST_CENTRE, MAX_Y, drawnAt, rowFiftyFailures, scrollDoc, scrollOf } from './criteria.ts';
import { AC, DOC, Script, TIMEOUT, binOf, none, prebuild, presented, runShow, same, scenario, scopeView, show, toPanel, useTemp, type Pt } from './helpers.ts';

prebuild();
const temp = useTemp();

describe(`${AC[1]} a ui.scroll@1 of 10,000 rows`, () => {
  it(`${AC[1]} wheel deltas past both ends clamp the offset to [0, max] and drawn follows the viewport`, () => {
    const bin = binOf();
    const ev = temp();
    const D = DOC(2);
    const view = scopeView(bin, ev, D, scrollDoc(), 'the list');
    const at = toPanel(view, LIST_CENTRE);
    const s = new Script();
    s.present(D, scrollDoc());
    const start = s.scope();
    const steps: { name: string; i: number; offset: Pt | null; drawn: Pt | null }[] = [
      { name: 'a wheel of 2,400 px down', i: s.wheel(at, [0, 2400]), offset: null, drawn: null },
      { name: 'a wheel of 1,000,000 px down and 300 px right', i: s.wheel(at, [300, 1_000_000]), offset: [0, MAX_Y], drawn: [9990, 9999] },
      { name: 'a wheel of 5,000 px down past the end', i: s.wheel(at, [0, 5000]), offset: [0, MAX_Y], drawn: [9990, 9999] },
      { name: 'a wheel of 1,000,000 px up and 300 px left', i: s.wheel(at, [-300, -1_000_000]), offset: [0, 0], drawn: [0, 9] },
      { name: 'a wheel of 5,000 px up past the start', i: s.wheel(at, [0, -5000]), offset: [0, 0], drawn: [0, 9] },
    ];
    const r = runShow(bin, scenario(ev, D, s.calls), 'the list under the wheel');
    presented(r[0]!, 'the list');
    const failures: string[] = [];
    const first = scrollOf(r[start]!, 'the list at the start');
    if (!same(first.offset, [0, 0]) || !same(first.max, [0, MAX_Y]) || !same(first.drawn, [0, 9])) failures.push(`at the start the list has offset ${show(first.offset)}, max ${show(first.max)} and drawn ${show(first.drawn)}, not [0, 0], [0, ${MAX_Y}] and [0, 9]`);
    for (const step of steps) {
      const got = scrollOf(r[step.i]!, `after ${step.name}`);
      if (step.offset === null) {
        if (!(got.offset[0] === 0 && got.offset[1] > 0 && got.offset[1] < MAX_Y)) failures.push(`after ${step.name} the offset is ${show(got.offset)}, not [0, y] with 0 < y < ${MAX_Y}`);
        if (!same(got.drawn, drawnAt(got.offset[1]))) failures.push(`after ${step.name} drawn is ${show(got.drawn)}, not ${show(drawnAt(got.offset[1]))} for offset y ${got.offset[1]}`);
        continue;
      }
      if (!same(got.offset, step.offset)) failures.push(`after ${step.name} the offset is ${show(got.offset)}, not ${show(step.offset)}`);
      if (!same(got.drawn, step.drawn)) failures.push(`after ${step.name} drawn is ${show(got.drawn)}, not ${show(step.drawn)}`);
    }
    none(failures, 'the wheel clamps the offset and drawn follows the viewport');
  }, TIMEOUT);

  it(`${AC[1]} keyboard and d-pad navigation focusing off-screen row 50 scroll it whole into the viewport`, () => {
    const bin = binOf();
    none([...rowFiftyFailures(bin, temp(), 'keys'), ...rowFiftyFailures(bin, temp(), 'pad')], 'row 50 shows whole once focused');
  }, TIMEOUT);
});
