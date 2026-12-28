import { describe, expect, it } from 'vitest';
import {
  AC, CONTROLS, ON_HATCH_BUILD, WALLS, brief, docId, failsNaming, judge, none, numberAt, overlayCheck, planDoc, useBins, useFolders,
} from './helpers.ts';

const ID = AC.ac3;
const bin = useBins(['deep-show']);
const folder = useFolders();

describe(`${ID} walls stood on the dense hatch of a landscape sheet`, () => {
  it(`${ID} a build on the hatch that follows no wall line has a share within 0.2 of its best control and fails, naming the control`, () => {
    const [row] = judge(bin('deep-show'), folder(), [{ doc: docId(5), document: planDoc(ON_HATCH_BUILD), check: overlayCheck(Object.keys(WALLS)) }]);
    const failing = row!.results.filter((r) => r['holds'] === false);
    expect(failing.length, `a pass fails on the hatch: ${brief(row!.results)}`).toBeGreaterThan(0);
    for (const r of failing) {
      const pass = String(r['pass']);
      const [share, control] = [numberAt(r, 'share'), numberAt(r, 'control_share')];
      expect(share - control, `the ${pass} pass's share ${share} is within 0.2 of its best control's ${control}`).toBeLessThan(0.2);
      const name = r['control'];
      expect(CONTROLS as readonly unknown[], `the ${pass} pass names its best control: ${brief(r)}`).toContain(name);
      none(failsNaming(row!, (s) => s === name, `the control ${String(name)}`), `plan.overlay on the hatch, the ${pass} pass`);
    }
  });
});
