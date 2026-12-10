import { describe, expect, it } from 'vitest';
import { DOC, TIMEOUT, VIEWS, accessInput, criterion, deltaE, failsNaming, hubOnce, lightness, noneWith, runAccess, shown } from './helpers.ts';
import { fixture } from './fixtures.ts';

const CRITERION = 'A platformer whose hazard tiles and ground differ by ΔE 0.06 fails, naming the pair; raising the hazard role\'s lightness passes. A hazard told apart only by hue (ΔL 0.03, no shape) fails, naming the class';
const AC = criterion(7, CRITERION);
const CLASSES = [
  { name: 'ground', items: 'ground', role: 'ground', shape: 'none', danger: false },
  { name: 'hazard', items: 'hazard', role: 'hazard', shape: 'none', danger: true },
];
const CLOSE = { ground: '#6b6b6b', hazard: '#5a5a5a' };
const RAISED = { ground: '#6b6b6b', hazard: '#a0a0a0' };
const HUE = { ground: '#1565c0', hazard: '#d20000' };
const hub = hubOnce();

describe(`${AC} hazards stand apart from the ground`, () => {
  it(`${AC} hazard tiles ΔE 0.06 from the ground fail, naming the pair`, async () => {
    expect(deltaE(CLOSE.ground, CLOSE.hazard), 'ΔE of the close hazard').toBeCloseTo(0.06, 2);
    const r = await runAccess(await hub(), accessInput(fixture(DOC.hazardClose, { look: CLOSE }).at, { classes: CLASSES }));
    failsNaming(r, null, [/\bhazard\b/, /\bground\b/], 'the hazard ΔE 0.06 from the ground');
  }, TIMEOUT);

  it(`${AC} raising the hazard role's lightness passes`, async () => {
    for (const v of VIEWS) expect(deltaE(RAISED.ground, RAISED.hazard, v), `ΔE ${v}`).toBeGreaterThanOrEqual(0.15);
    expect(lightness(RAISED.hazard) - lightness(RAISED.ground), 'ΔL').toBeGreaterThanOrEqual(0.12);
    const r = await runAccess(await hub(), accessInput(fixture(DOC.hazardRaised, { look: RAISED }).at, { classes: CLASSES }));
    expect(r.testsRun, `access.game runs on the raised hazard: ${shown(r)}`).toBeGreaterThan(0);
    noneWith(r, 'access.color', 'the raised hazard');
    expect(r.outcome, `the raised hazard passes: ${shown(r)}`).toBe('passed');
  }, TIMEOUT);

  it(`${AC} a hazard told apart only by hue, ΔL 0.03 and no shape, fails, naming the class`, async () => {
    for (const v of VIEWS) expect(deltaE(HUE.ground, HUE.hazard, v), `ΔE ${v}`).toBeGreaterThanOrEqual(0.15);
    expect(Math.abs(lightness(HUE.hazard) - lightness(HUE.ground)), 'ΔL').toBeCloseTo(0.03, 2);
    const r = await runAccess(await hub(), accessInput(fixture(DOC.hueOnly, { look: HUE }).at, { classes: CLASSES }));
    failsNaming(r, null, [/\bhazard\b/], 'the hazard told apart only by hue');
  }, TIMEOUT);
});
