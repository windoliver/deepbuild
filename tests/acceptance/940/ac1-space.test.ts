import { describe, expect, it } from 'vitest';
import { runKit } from '../../../packages/conformance/src/index.ts';
import { AC, HOLD, JUMP_RISE, SPEED, TURN_RATE } from './fixtures.ts';
import {
  TIMEOUT, agree, agreeKit, agreeSpec, botEntries, botOnly, byDirection, caughtNaming, courseInput, failure, fullTilt, keepSpace, logicBin, names, none, prebuild,
  replayed, rise, runFill, shown, stage, turned, unitFrame, type Obj,
} from './helpers.ts';

prebuild(() => { logicBin(); });

const DIRECTIONS = ['baseline', 'jump', 'move +x', 'move +y', 'move -x', 'move -y', 'turn +', 'turn -'];
const STEP_MOVE = SPEED / 60;
const coneOf = (along: number, right: number): number => Math.abs(Math.atan2(right, along) * 180 / Math.PI);

describe(`${AC[1]} controls.agree measures each control of a space piece against a no-input baseline`, () => {
  it(`${AC[1]} on the space course a 60-step baseline and a 60-step run a direction pass: move +y advances 4.00 m along the heading, +x 4.00 m to the right, turn +1 adds 120°, jump raises the lowest point 1.037 m, and each run replays from its track`, async () => {
    const s = await stage();
    const { at, play } = await keepSpace('clean');
    const { r, plays } = await agree(s, agreeSpec(courseInput(at, play)));
    expect(r.outcome, `controls.agree passes the space piece: ${shown(r)}`).toBe('passed');
    const runs = byDirection(plays);
    expect([...runs.keys()].sort(), 'a baseline and one run for each direction of move, turn and jump').toEqual(DIRECTIONS);
    for (const [d, p] of runs) expect([d, p.reply['steps']], `${d} plays ${HOLD} steps`).toEqual([d, HOLD]);
    expect(botEntries(runs.get('baseline')!), 'the baseline writes no entry').toEqual([]);
    for (const d of DIRECTIONS.filter((x) => x.startsWith('move') || x.startsWith('turn'))) {
      expect(botEntries(runs.get(d)!).every((e) => fullTilt(e['value'] as Obj)), `${d} holds its stick at full range`).toBe(true);
    }
    const base = unitFrame(runs.get('baseline')!);
    expect([Math.abs(base.along) < 1e-9, Math.abs(base.right) < 1e-9], 'with no input the unit stays put').toEqual([true, true]);
    const forward = unitFrame(runs.get('move +y')!);
    expect(Math.abs(forward.along - SPEED), `move +y advances ${SPEED.toFixed(2)} m along the heading: ${forward.along.toFixed(3)} m`).toBeLessThanOrEqual(STEP_MOVE + 1e-9);
    expect(coneOf(forward.along, forward.right), 'within 20° of it').toBeLessThan(20);
    const right = unitFrame(runs.get('move +x')!);
    expect(Math.abs(right.right - SPEED), `move +x moves ${SPEED.toFixed(2)} m to the unit's right: ${right.right.toFixed(3)} m`).toBeLessThanOrEqual(STEP_MOVE + 1e-9);
    expect(Math.abs(unitFrame(runs.get('move -x')!).right + SPEED), 'move -x as far to its left').toBeLessThanOrEqual(STEP_MOVE + 1e-9);
    expect(Math.abs(unitFrame(runs.get('move -y')!).along + SPEED), 'move -y as far back').toBeLessThanOrEqual(STEP_MOVE + 1e-9);
    const turn = turned(runs.get('turn +')!);
    expect(Math.abs(turn - TURN_RATE), `turn +1 adds ${TURN_RATE}° within 5%: ${turn.toFixed(3)}°`).toBeLessThanOrEqual(TURN_RATE * 0.05);
    expect(Math.abs(turned(runs.get('turn -')!) + TURN_RATE), 'turn -1 takes 120° away').toBeLessThanOrEqual(TURN_RATE * 0.05);
    const jumped = rise(runs.get('jump')!);
    expect([Number(jumped.toFixed(3)), jumped >= 0.8], `jump raises the lowest point ${JUMP_RISE} m, at least 0.8 m`).toEqual([JUMP_RISE, true]);
    none(botOnly(plays), 'every entry of the check\'s runs is stamped with the writer bot');
    none([...runs.values()].flatMap((p) => replayed(plays, p)), 'each run replays from its track alone to the same full-state hashes');
  }, TIMEOUT);

  it(`${AC[1]} a planted check in the plug-in's conformance kit that measures moves in world axes reports controls.axis on the correct space piece and fails the kit, naming the fixture`, async () => {
    const s = await stage();
    const { at, play } = await keepSpace('clean');
    const spec = agreeSpec(courseInput(at, play));
    const k = await agreeKit(s.pool);
    const wrong = await runFill(k.fill('world-axes'), spec);
    none(names(failure(wrong, 'controls.axis', 'the world-axes check on the correct piece'), 'move'), 'controls.axis names move');
    const report = await runKit(k.kit as never, k.fill('world-axes') as never, { parts: ['fixed'] }) as unknown as Obj;
    expect(report['verdict'], `the kit fails the world-axes check: ${JSON.stringify(report['cases']).slice(0, 1500)}`).toBe('FAIL');
    expect(caughtNaming(report, (m, id) => k.fixtures.includes(id) && m.includes(id)).length, 'a failed case names its fixture').toBeGreaterThan(0);
  }, TIMEOUT);
});
