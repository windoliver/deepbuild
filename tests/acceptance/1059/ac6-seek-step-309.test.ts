import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, VISIBLE, drawnScene, none, playRun, stateName, statesCall, useBin, useDir, visibleOf, weightsOf } from './helpers.ts';
import { firstFixture } from './programs.ts';
import { statesRigGlb } from './rig.ts';

const STEP = 309;

describe(`${AC[6]} seeking straight to step 309 of the first fixture`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[6]} the seek gives the weights and the visible value that playing gives at step 309, bit for bit; rebuilding the fade from the seek point fails, naming the step`, () => {
    const d = drawnScene(dir(), statesRigGlb(), { title: 'The first fixture, played and seeked', seconds: 8, program: firstFixture(), table: 'first', oneShot: true });
    const [played, seeked] = playRun(gpu(), dir(), [statesCall(d, STEP + 1), statesCall(d, 2, 0, [[0, STEP]])]);
    expect([...seeked!.keys()], 'the seeking session draws frame 0, then seeks to step 309').toEqual([0, STEP]);
    const [p, s] = [played!.get(STEP), seeked!.get(STEP)];
    const [wp, ws] = [p ? weightsOf(p) : 'no played frame', s ? weightsOf(s) : 'no seeked frame'];
    const failures: string[] = [];
    if (typeof wp === 'string' || typeof ws === 'string') failures.push(`step ${STEP}: played ${String(wp)}, seeked ${String(ws)}`);
    else for (const v of [0, 1, 2]) if (!Object.is(wp[v], ws[v])) failures.push(`step ${STEP}: ${stateName(v)} weighs ${ws[v]} seeked and ${wp[v]} played`);
    const [vp, vs] = [p && visibleOf(p), s && visibleOf(s)];
    if (vp === undefined || vp !== vs) failures.push(`step ${STEP}: ${VISIBLE} reads ${JSON.stringify(vs)} seeked and ${JSON.stringify(vp)} played`);
    none(failures, 'the seek to step 309 against play');
  }, TIMEOUT);
});
