import { describe, expect, it } from 'vitest';
import { budgetCall, budgetOf, ceilingOf, line, stepTable } from '../546/helpers.ts';
import {
  AC, FUEL_CAP, TIMEOUT, bakeCall, bakeOf, bins, entryAt, exampleOf, fixtureOf, fixturePasses, guideOf, none, obj, onMac, pieceOf, prebuild, rateOf, runFixtures,
} from './helpers.ts';
import { CELLS, CENTRE_VALUE, doneStep, gridAt, shareOf, withShare } from './stamp.ts';

prebuild(() => { bins(); });

const AT = 10;

describe(`${AC[3]} the paint stamp done in one step fails logic.budget on the web; split into rings it claims the same cells under the ceiling and passes`, () => {
  it(`${AC[3]} done in one step the stamp spends 1.2 to 3 times the showpiece class's web step ceiling under its fuel budget and fails logic.budget naming the step, host web and the ceiling; split into rings it claims the same grid with every step under both hosts' ceilings and passes`, () => {
    const ex = exampleOf('stamp');
    const rate = rateOf(ex.params);
    const table = stepTable();
    const web = ceilingOf(table, rate, 'showpiece', 'web');
    const app = ceilingOf(table, rate, 'showpiece', 'app');
    const smallest = Math.min(...[60, 120].flatMap((hz) => [ceilingOf(table, hz, 'showpiece', 'app'), ceilingOf(table, hz, 'showpiece', 'web')]));
    const share = shareOf(ex.source);
    const track = [entryAt('stamp', AT, rate, CENTRE_VALUE)] as never;
    const oneStep = pieceOf(ex, { id: 'stamp', cls: 'showpiece', program: withShare(ex.source, CELLS), params: { budget: { ...obj(ex.params['budget'] ?? {}, 'the stamp\'s budget'), fuel: FUEL_CAP } } });
    const split = pieceOf(ex, { id: 'stamp', cls: 'showpiece' });
    const splitSteps = AT + Math.ceil(CELLS / share) + 4;
    const [oneBake, oneBudget, splitBake, splitApp, splitBoth] = onMac([
      bakeCall(oneStep, { steps: AT + 2, track }), budgetCall(oneStep, { steps: AT + 2, track }, ['app', 'web']),
      bakeCall(split, { steps: splitSteps, track }), budgetCall(split, { steps: splitSteps, track }, ['app']), budgetCall(split, { steps: splitSteps, track }, ['app', 'web']),
    ]);
    const ob = bakeOf(oneBake!, 'the one-step stamp\'s bake');
    expect(ob.traps, 'the one-step stamp stays under its fuel budget').toEqual([]);
    const fuel = ob.steps.find((s) => s.step === AT)?.items['stamp']?.fuel ?? 0;
    expect(fuel > 1.2 * web && fuel < 3 * web && fuel < FUEL_CAP, `done in one step the stamp spends ${fuel} at step ${AT}: between 1.2 and 3 times the showpiece web ceiling ${web}, under ${FUEL_CAP}`).toBe(true);
    expect(doneStep(ob), `the one-step stamp is done at step ${AT}, the step its entry lands in`).toBe(AT);
    const ou = budgetOf(oneBudget!, 'logic.budget of the one-step stamp');
    expect(ou.verdict, 'logic.budget fails the one-step stamp').toBe('FAIL');
    expect(ou.failures.some((f) => f.rule === 'ceiling' && f.step === AT && f.host === 'web' && f.ceiling === web), `a failure names step ${AT}, host web and the ceiling ${web}: ${ou.failures.map(line).join(', ')}`).toBe(true);

    const sb = bakeOf(splitBake!, 'the split stamp\'s bake');
    expect(sb.traps, 'the split stamp doesn\'t trap').toEqual([]);
    const end = doneStep(sb);
    expect(end !== undefined && end > AT, `the split stamp ends after step ${AT}, within ${splitSteps} steps`).toBe(true);
    expect(gridAt(sb, end!), 'after its last ring the split stamp\'s grid equals the one-step stamp\'s').toEqual(gridAt(ob, AT));
    const over = sb.steps.filter((s) => (s.items['stamp']?.fuel ?? 0) > Math.min(app, web, smallest)).map((s) => `step ${s.step}: ${s.items['stamp']?.fuel}`);
    none(over, `every step of the split stamp is under the app's ${app} and the web's ${web}, and the smallest of both hosts at 60 and 120 Hz, ${smallest}`);
    const sa = budgetOf(splitApp!, 'logic.budget of the split stamp on app');
    expect([sa.verdict, sa.failures.map(line)], 'logic.budget passes the split stamp on app').toEqual(['PASS', []]);
    const sw = budgetOf(splitBoth!, 'logic.budget of the split stamp on app and web');
    expect(sw.failures.map(line), 'logic.budget finds nothing in the split stamp on app and web').toEqual([]);
    expect([sw.verdict, sw.blocked.map((b) => b.host)], 'on app and web it waits only on the web\'s timed run').toEqual(['BLOCKED', ['web']]);

    const [rings] = runFixtures([{ fixture: fixtureOf(guideOf(), 'paint_stamp_rings').raw, assets: [ex.program.bytes] }], 'AC3');
    none(fixturePasses(rings!, 'paint_stamp_rings'), 'the paint stamp\'s fixture passes');
  }, TIMEOUT);
});
