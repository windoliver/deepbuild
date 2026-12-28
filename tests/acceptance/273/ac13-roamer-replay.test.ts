import { describe, expect, it } from 'vitest';
import { AC, BOUNDS_TWELVE, HOLED, KILL_Y, PUBLISHED, SEED, roamer } from './fixtures.ts';
import { DRIVE_PLANTS, TIMEOUT, findingsOf, keep, locked, logicBin, planted, playtest, prebuild, shown, word } from './helpers.ts';

prebuild(() => { logicBin(); });

describe(`${AC[13]} every track the roamer reports must replay without the bot`, () => {
  it(`${AC[13]} a planted roamer that moves the unit by writing its position fails, since its finding doesn't reproduce, and the finding is named`, async () => {
    const p = await planted(DRIVE_PLANTS.writesPosition);
    const { at, g } = await keep(HOLED);
    const r = await playtest(p, { piece: at, bots: [roamer({ kill_y: KILL_Y, bounds: BOUNDS_TWELVE })], runs: 2, seed: SEED, span: { steps: 2000 }, always: PUBLISHED, play: await locked(g) });
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const reported = findingsOf(r);
    const named = r.failures.filter((f) => f.message.startsWith('playtest.replay') && word('roamer').test(f.message) && reported.some((x) => f.test === x.run && word(x.kind).test(f.message)));
    expect(named.length, `a failure of playtest.replay names the roamer's finding that doesn't reproduce, by its run and kind: ${shown(r)}; findings ${JSON.stringify(reported.map((x) => [x.run, x.kind, x.step]))}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
