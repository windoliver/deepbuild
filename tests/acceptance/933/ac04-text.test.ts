import { describe, expect, it } from 'vitest';
import { DOC, TIMEOUT, accessInput, criterion, failsNaming, hubOnce, noneWith, runAccess, shown } from './helpers.ts';
import { HUD_FITS, HUD_OVERFLOWS, TEXT_SIZES, fixture } from './fixtures.ts';

const CRITERION = 'With the shell\'s text sizes 100%, 125% and 150%, a score readout that fits its plate at all three passes access.text; a twin whose plate fits at 100% and overflows at 150% fails, naming the readout and 150%';
const AC = criterion(4, CRITERION);
const hub = hubOnce();

describe(`${AC} HUD text fits at every text size`, () => {
  it(`${AC} a score readout that fits its plate at 100%, 125% and 150% passes access.text`, async () => {
    expect(TEXT_SIZES, 'the shell offers 100%, 125% and 150%').toEqual([100, 125, 150]);
    const r = await runAccess(await hub(), accessInput(fixture(DOC.hud, { hud: HUD_FITS }).at, { hud: ['score'] }));
    expect(r.testsRun, `access.game runs on the HUD fixture: ${shown(r)}`).toBeGreaterThan(0);
    noneWith(r, 'access.text', 'the readout that fits at all three sizes');
  }, TIMEOUT);

  it(`${AC} a twin whose plate fits at 100% and overflows at 150% fails access.text, naming the readout and 150%`, async () => {
    const r = await runAccess(await hub(), accessInput(fixture(DOC.hudOverflows, { hud: HUD_OVERFLOWS }).at, { hud: ['score'] }));
    failsNaming(r, 'access.text', [/\bscore\b/, /\b150 ?%/], 'the readout that overflows at 150%');
    expect(r.failures.filter((f) => /^access\.text/.test(f.message) && /\b100 ?%/.test(f.message)).map((f) => f.message), 'the readout fits at 100%').toEqual([]);
  }, TIMEOUT);
});
