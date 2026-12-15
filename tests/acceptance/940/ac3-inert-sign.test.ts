import { describe, expect, it } from 'vitest';
import { AC, TURN_RATE } from './fixtures.ts';
import { TIMEOUT, agree, agreeSpec, byDirection, courseInput, degrees, failure, keepSpace, logicBin, names, none, prebuild, rise, shown, stage, turned } from './helpers.ts';

prebuild(() => { logicBin(); });

describe(`${AC[3]} an unbound jump fails controls.inert and an inverted turn fails controls.sign`, () => {
  it(`${AC[3]} a planted piece whose jump is bound to nothing raises its lowest point 0.000 m and fails controls.inert, naming jump, 0.000 m and 1.0 m`, async () => {
    const s = await stage();
    const { at, play } = await keepSpace('unbound', { jumpUnbound: true });
    const { r, plays } = await agree(s, agreeSpec(courseInput(at, play)));
    const jump = byDirection(plays).get('jump');
    expect(jump, `controls.agree presses jump on the piece: ${shown(r)}`).toBeDefined();
    expect(rise(jump!).toFixed(3), 'the lowest point rises 0.000 m').toBe('0.000');
    expect(r.outcome, `controls.agree fails the piece: ${shown(r)}`).toBe('failed');
    none(names(failure(r, 'controls.inert', 'the unbound jump'), 'jump', '0.000 m', /(^|[^0-9.])1(\.0+)? ?m($|[^/0-9A-Za-z])/), 'controls.inert');
  }, TIMEOUT);

  it(`${AC[3]} a planted piece whose look is inverted turns −120° on turn +1 and fails controls.sign, naming turn, −120° and +120°`, async () => {
    const s = await stage();
    const { at, play } = await keepSpace('inverted', { turnSign: -1 });
    const { r, plays } = await agree(s, agreeSpec(courseInput(at, play)));
    const turn = byDirection(plays).get('turn +');
    expect(turn, `controls.agree turns +1 on the piece: ${shown(r)}`).toBeDefined();
    expect(Math.abs(turned(turn!) + TURN_RATE), `turn +1 turns −120°: ${turned(turn!).toFixed(3)}°`).toBeLessThanOrEqual(TURN_RATE * 0.05);
    expect(r.outcome, `controls.agree fails the piece: ${shown(r)}`).toBe('failed');
    none(names(failure(r, 'controls.sign', 'the inverted turn'), 'turn', degrees('-120'), degrees('+120')), 'controls.sign');
  }, TIMEOUT);
});
