import { describe, expect, it } from 'vitest';
import { DOC, TIMEOUT, accessInput, criterion, failsNaming, hubOnce, noneWith, runAccess, shown } from './helpers.ts';
import { BUTTONS, MOVES, fixture } from './fixtures.ts';

const CRITERION = 'A fixture game whose 6 listed actions all sit on a control with `bindings` passes access.rebind; a twin whose `fire` sits on a control with `bindings: none` fails, naming fire and the control';
const AC = criterion(2, CRITERION);
const hub = hubOnce();

describe(`${AC} every listed action can be rebound`, () => {
  it(`${AC} the fixture game's 6 listed actions all sit on a control with bindings and pass access.rebind`, async () => {
    expect([...MOVES, ...BUTTONS].length, 'the fixture game lists 6 actions').toBe(6);
    const r = await runAccess(await hub(), accessInput(fixture(DOC.rebind).at));
    expect(r.testsRun, `access.game runs on the fixture game: ${shown(r)}`).toBeGreaterThan(0);
    noneWith(r, 'access.rebind', 'the fixture game whose 6 actions all have bindings');
  }, TIMEOUT);

  it(`${AC} a twin whose fire sits on a control with bindings: none fails access.rebind, naming fire and the control buttons`, async () => {
    const r = await runAccess(await hub(), accessInput(fixture(DOC.fireUnbound, { fireUnbound: true }).at));
    failsNaming(r, 'access.rebind', [/\bfire\b/, /\bbuttons\b/], 'the twin whose fire has bindings: none');
  }, TIMEOUT);
});
