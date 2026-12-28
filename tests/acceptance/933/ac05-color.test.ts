import { describe, expect, it } from 'vitest';
import { DOC, Pool, TIMEOUT, VIEWS, accessInput, accessKit, criterion, deltaE, failsNaming, fillOf, hubOnce, noneWith, runAccess, runFill, shown } from './helpers.ts';
import { fixture } from './fixtures.ts';

const CRITERION = 'Two sides colored #CC3333 and #339933, about 0.31 apart in OKLab as seen and about 0.03 under deuteranopia, fail access.color, naming both sides and deuteranopia; #E69F00 and #0072B2, at least 0.29 apart as seen and under all three simulations, pass; and a planted check that compares only as seen passes the red and green pair and fails, naming the simulation';
const AC = criterion(5, CRITERION);
const PLANTED = 'access_color_as_seen_only';
const SIDES = [{ name: 'red_team', role: 'team_a' }, { name: 'green_team', role: 'team_b' }];
const RED_GREEN = { team_a: '#cc3333', team_b: '#339933' };
const ORANGE_BLUE = { team_a: '#e69f00', team_b: '#0072b2' };
const hub = hubOnce();
const redGreen = () => fixture(DOC.redGreen, { look: RED_GREEN });

describe(`${AC} sides stay apart under colour-vision simulation`, () => {
  it(`${AC} #CC3333 and #339933 sit about 0.31 apart as seen and about 0.03 under deuteranopia, and fail access.color naming both sides and deuteranopia`, async () => {
    expect(deltaE(RED_GREEN.team_a, RED_GREEN.team_b, 'seen'), 'ΔE as seen').toBeCloseTo(0.31, 2);
    expect(deltaE(RED_GREEN.team_a, RED_GREEN.team_b, 'deuteranopia'), 'ΔE under deuteranopia').toBeCloseTo(0.03, 2);
    const r = await runAccess(await hub(), accessInput(redGreen().at, { sides: SIDES }));
    failsNaming(r, 'access.color', [/\bred_team\b/, /\bgreen_team\b/, /\bdeuteranopia\b/i], 'the red and green sides');
  }, TIMEOUT);

  it(`${AC} #E69F00 and #0072B2, at least 0.29 apart as seen and under all three simulations, pass access.color`, async () => {
    for (const v of VIEWS) expect(deltaE(ORANGE_BLUE.team_a, ORANGE_BLUE.team_b, v), `ΔE ${v}`).toBeGreaterThanOrEqual(0.29);
    const r = await runAccess(await hub(), accessInput(fixture(DOC.orangeBlue, { look: ORANGE_BLUE }).at, { sides: SIDES }));
    expect(r.testsRun, `access.game runs on the orange and blue sides: ${shown(r)}`).toBeGreaterThan(0);
    noneWith(r, 'access.color', 'the orange and blue sides');
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED}: a check that compares only as seen passes the red and green pair, and the clean fill fails it naming the simulation`, async () => {
    const pool = await Pool.open(1);
    const kit = await accessKit(pool);
    const input = accessInput(redGreen().at, { sides: SIDES });
    const plantedRun = await runFill(fillOf(kit, PLANTED), input);
    const cleanRun = await runFill(fillOf(kit, 'clean'), input);
    noneWith(plantedRun, 'access.color', `planted ${PLANTED} on the red and green pair`);
    failsNaming(cleanRun, 'access.color', [/\bdeuteranopia\b/i], `the clean fill on the pair ${PLANTED} passes`);
  }, TIMEOUT);
});
