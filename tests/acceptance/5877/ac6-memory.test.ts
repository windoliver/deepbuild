import { describe, expect, it } from 'vitest';
import { GAP_COURSE, TIMEOUT, courseInput, keep, lockedSide, logicBin, openStage, playsHere, playtest, prebuild, show } from './stage.ts';
import { driveBin } from '../184/helpers.ts';

prebuild(() => { logicBin(); driveBin('debug'); });

const FREE_FOR_THREE_MB = 1_700;

describe('#5877 criterion 6: free memory bounds the count', () => {
  it('with memory free for only three replicas the lease grants three, and the result names the count granted and why', async () => {
    const at = keep({ course: GAP_COURSE });
    const s = await openStage({ cores: 22, freeMb: FREE_FOR_THREE_MB });
    await playsHere(s, at);
    const r = await playtest(s, courseInput(at, await lockedSide(GAP_COURSE)));
    expect(r.at_once, `the result names the count granted: ${show(r, 800)}`).toBe(3);
    expect(s.most(), 'three runs played at once, never more').toBe(3);
    expect(JSON.stringify(r), 'the result says the count is memory bound').toMatch(/memory/i);
  }, TIMEOUT);
});
