import { describe, expect, test } from 'vitest';
import {
  askKinds, askLogic, ceilingFailures, FUEL_CAP, list, obj, stepFuel, TIMEOUT, type Host, type Json, type JsonObject,
} from '../546-redraft-5364b/surface.ts';
import { CENTRE, GUIDE_SHARE, stampAt, stampPiece, stampSized } from './stamp.ts';

const HZ = 120;
const RADIUS2 = 1100;
const ONE_STEP_SHARE = 4000;

function showpieceCeilings(): Record<Host, number> {
  const table = obj(askKinds('step_ceilings')['step_ceilings'], 'step_ceilings');
  return obj(obj(table[String(HZ)], `${HZ} Hz`)['showpiece'], 'showpiece') as unknown as Record<Host, number>;
}

function lastGrid(bake: JsonObject): Json[] {
  const rows = list(bake['steps'], 'steps').map((s) => obj(s, 'a step'));
  const last = rows.filter((r) => obj(r['arrays'], 'arrays')['stamp.grid'] !== undefined).at(-1);
  expect(last, 'the bake holds the grid').toBeDefined();
  return list(obj(last!['arrays'], 'arrays')['stamp.grid'], 'stamp.grid');
}

describe('#275.9aed4c9c the paint stamp fails logic.budget on the web done in one step and passes split into rings, with the same cells', () => {
  test('the stamp done in one step, sized between 1.2 and 3 times the showpiece class\'s web step ceiling and under its fuel budget, fails logic.budget naming the step, the host web and the ceiling', () => {
    const ceiling = showpieceCeilings();
    const piece = stampPiece('showpiece', HZ, stampSized(ONE_STEP_SHARE, RADIUS2));
    const track = stampAt(HZ, 1, CENTRE);
    const [bake, budget] = askLogic([
      { call: 'bake', piece, track, steps: 4, arrays: ['stamp.done'] },
      { call: 'budget', piece, track, steps: 4, on: ['app', 'web'] },
    ]);
    const fuel = stepFuel(bake!, 'stamp');
    const [step, used] = [...fuel].reduce((a, b) => (b[1] > a[1] ? b : a));
    expect(used, `the one-step stamp uses at least 1.2 times the web ceiling ${ceiling.web}`).toBeGreaterThanOrEqual(1.2 * ceiling.web);
    expect(used, `the one-step stamp uses at most 3 times the web ceiling ${ceiling.web}`).toBeLessThanOrEqual(3 * ceiling.web);
    expect(used, 'the one-step stamp stays under its fuel budget').toBeLessThanOrEqual(FUEL_CAP);
    expect(budget!['verdict'], 'logic.budget fails the one-step stamp').toBe('FAIL');
    expect(ceilingFailures(budget!).filter((f) => f.host === 'web'), 'the web failure names the step, the host web and the ceiling')
      .toEqual([{ step, host: 'web', ceiling: ceiling.web, fuel: used }]);
  }, TIMEOUT);

  test('split into rings of the guide\'s share, the stamp claims the same cells, its grid equal after its last ring, with every step under the app and web ceilings, and passes logic.budget', () => {
    const ceiling = showpieceCeilings();
    const track = stampAt(HZ, 1, CENTRE);
    const whole = stampPiece('showpiece', HZ, stampSized(ONE_STEP_SHARE, RADIUS2));
    const split = stampPiece('showpiece', HZ, stampSized(GUIDE_SHARE, RADIUS2));
    const steps = 10;
    const [wholeBake, splitBake, onApp, onBoth] = askLogic([
      { call: 'bake', piece: whole, track, steps, arrays: ['stamp.grid', 'stamp.done'] },
      { call: 'bake', piece: split, track, steps, arrays: ['stamp.grid', 'stamp.done'] },
      { call: 'budget', piece: split, track, steps, on: ['app'] },
      { call: 'budget', piece: split, track, steps, on: ['app', 'web'] },
    ]);
    const fuel = stepFuel(splitBake!, 'stamp');
    const rows = list(splitBake!['steps'], 'steps').map((s) => obj(s, 'a step'));
    const done = rows.map((r) => list(obj(r['arrays'], 'arrays')['stamp.done'], 'stamp.done')[0]);
    expect(done.indexOf(1), 'the split stamp finishes within the bake').toBeGreaterThan(1);
    const wholeGrid = lastGrid(wholeBake!);
    expect(wholeGrid.filter((v) => v !== 0).length, 'the one-step stamp claims cells').toBeGreaterThan(GUIDE_SHARE);
    expect(lastGrid(splitBake!), 'after its last ring the split grid equals the one-step grid, cell for cell').toEqual(wholeGrid);
    for (const [k, f] of fuel) {
      expect(f, `step ${k} fits the app ceiling ${ceiling.app}`).toBeLessThanOrEqual(ceiling.app);
      expect(f, `step ${k} fits the web ceiling ${ceiling.web}`).toBeLessThanOrEqual(ceiling.web);
    }
    expect(onApp!['verdict'], `the split stamp passes logic.budget in the app: ${JSON.stringify(onApp!['failures'])}`).toBe('PASS');
    expect(onBoth!['failures'], 'on the app and the web no step fails').toEqual([]);
    expect(onBoth!['verdict'], 'with web, logic.budget waits only for the player\'s timed run').toBe('BLOCKED');
  }, TIMEOUT);
});
