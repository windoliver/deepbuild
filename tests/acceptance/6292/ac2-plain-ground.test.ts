import { describe, expect, it } from 'vitest';
import { AC, MATCH, TIMEOUT, box, drawn, expectMatched, finalCall, matte, refusedByMatch, sceneDoc, shown, useDir, useGpu, type JsonObject, type Planted, type Size } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [160, 120];
const PIXELS_A_METER = 100;
const SIGN: Size = [120, 96];
const signOnPlainGround = (): JsonObject => sceneDoc('sign-on-plain-ground', SIZE, {
  cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 5], target: [0, 0, 0], view_width: SIZE[0] / PIXELS_A_METER, near: 0.05, far: 100 } },
  sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: true }, at: { rot: [-30, 20, 0] } },
  clay: matte([0.7, 0.3, 0.1]),
  sign: box([SIGN[0] / PIXELS_A_METER, SIGN[1] / PIXELS_A_METER, 0.2], [0, 0, 0], 'clay'),
});
function finalOfTheSign(planted?: Planted): JsonObject {
  const out = dir();
  return drawn(gpu(), out, [finalCall(out, signOnPlainGround(), SIZE, 64)], planted)[0]!;
}

describe(`${AC[2]} final.match reads a final on the look's plain ground`, () => {
  it(`${AC[2]} the final of a sign on the look's plain ground, with no sky, passes final.match`, () => {
    expectMatched(finalOfTheSign(), 'sign', 'the final of the sign');
  }, TIMEOUT);

  it(`${AC[2]} planted final_light_1ev_bright is refused by final.match, which names the sign as too bright`, () => {
    const issues = refusedByMatch(finalOfTheSign('final_light_1ev_bright'), 'the final drawn 1 EV too bright');
    expect(issues.filter((i) => i.item === 'sign' && i.ev > MATCH.exposure && i.ev < 1.1).length, `final.match names the sign and a difference over ${MATCH.exposure} EV, up to 1 EV: ${shown(issues)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
