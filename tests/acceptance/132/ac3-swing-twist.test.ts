import { describe, expect, it } from 'vitest';
import {
  CRITERIA, GROUND, TIMEOUT, admittedErrors, arr, ask, bakeCall, checkCall, doc, isObject, none, prebuild, refusalFailures, statesOf, swingTwist, world,
  type JsonObject, type V3,
} from './helpers.ts';

prebuild();
const ID = CRITERIA[3];
const STEPS = 240;
const DOWN: V3 = [0, -1, 0];

function hungArm(joint: JsonObject): JsonObject {
  return world({
    seed: 132,
    capacity: { bodies: 4, shapes: 4, joints: 4, contacts: 64, particles: 0 },
    contact_materials: { ground: { friction: 0.8, restitution: 0 }, wood: { friction: 0.5, restitution: 0, density: 500 } },
    shapes: { plane: { kind: 'plane', normal: [0, 1, 0] }, arm: { kind: 'box', half: [0.05, 0.25, 0.05] } },
    bodies: {
      ground: GROUND,
      arm: { kind: 'dynamic', shapes: [{ shape: 'arm', contact_material: 'wood' }], pose: { pos: [0, 1.75, 0] }, mass: 1, velocity: { linear: [2.5, 0, 2.5], angular: [0, 400, 0] } },
    },
    joints: { shoulder: { kind: 'ball', a: 'world', b: 'arm', frame_a: { anchor: [0, 2, 0], axis: DOWN }, frame_b: { anchor: [0, 0.25, 0], axis: DOWN }, ...joint } },
  });
}

describe(`${ID} a ball joint holds a 40° swing cone about both axes and its twist range; on Rapier a 40° and 20° cone is refused`, () => {
  it(`${ID} an arm thrown across both swing axes and spun about its own holds a 40° cone, never past 40.5°, and a ±30° twist, never past 30.5°, where the free arm goes past both`, () => {
    const limited = doc(hungArm({ swing: [40, 40], twist: [-30, 30] }));
    const free = doc(hungArm({}));
    const [checked, held, loose] = ask([checkCall(limited), bakeCall(limited, STEPS), bakeCall(free, STEPS)]);
    none(admittedErrors(checked, 'the limited arm'), 'a 40° circular cone is admitted on Rapier');
    const read = (reply: JsonObject | undefined, what: string): { swing: number; twist: number } => {
      const states = statesOf(reply!, 'arm', STEPS + 1, what).map((s) => swingTwist(s.rot, DOWN));
      return { swing: Math.max(...states.map((s) => s.swing)), twist: Math.max(...states.map((s) => Math.abs(s.twist))) };
    };
    const freely = read(loose, 'the free arm');
    expect(freely.swing, 'the free arm swings past 45°, so the cone is pressed').toBeGreaterThan(45);
    expect(freely.twist, 'the free arm twists past 35°, so the range is pressed').toBeGreaterThan(35);
    const limits = read(held, 'the limited arm');
    expect(limits.swing, 'the limited arm never swings past 40.5°').toBeLessThanOrEqual(40.5);
    expect(limits.twist, 'the limited arm never twists past 30.5°').toBeLessThanOrEqual(30.5);
  }, TIMEOUT);

  it(`${ID} a cone of 40° and 20° is refused at check on Rapier, naming the joint, the field and the backend`, () => {
    const [checked] = ask([checkCall(doc(hungArm({ swing: [40, 20], twist: [-30, 30] })))]);
    const issues = arr(checked!['issues'], 'the check: issues').filter(isObject);
    none(refusalFailures(issues, { field: ['joints', 'shoulder', 'swing'], actual: [40, 20], id: 'shoulder' }), 'the elliptical cone is refused naming the joint');
    expect(issues.some((i) => i['severity'] === 'error' && i['code'] === 'physics.backend_cap'), `the refusal is physics.backend_cap: ${JSON.stringify(issues).slice(0, 800)}`).toBe(true);
  }, TIMEOUT);
});
