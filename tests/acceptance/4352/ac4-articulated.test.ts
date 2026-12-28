import { describe, expect, it } from 'vitest';
import {
  AC, BODY_B, B_COMPOUND, JOINT, ONE_SECOND, PLANTED, TIMEOUT, bakeWorld, coordinateFailures, fixtureText, importedWorld, limitFailures, pairWorld, prebuild, stillFailures,
  type JsonObject,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[4];
const ROBOT = 'turned-joint.urdf';
const ROBOT_JOINT = 'shoulder';
const STILL_TURN = 0.05;
const STILL_MOVE = 1e-4;
const world = pairWorld({ kind: 'hinge', bRot: B_COMPOUND, joint: { articulated: true, limits: { min: -30, max: 30 } } });

function restingRobot(): { problem: string; world: JsonObject } {
  const imported = importedWorld(ROBOT);
  const w = JSON.parse(JSON.stringify(imported.world)) as JsonObject;
  w['gravity'] = [0, 0, 0];
  w['outputs'] = { q: { from: ROBOT_JOINT, read: 'joint_coordinate' } };
  return { problem: imported.problem, world: w };
}

describe(`${ID} an articulated hinge whose frame_b.axis differs from frame_a.axis starts at 0° and holds still`, () => {
  it(`${ID} body B at Rx(-90°)·Ry(60°) with limits [-30°, 30°] reads joint_coordinate 0° within 0.05° and stays inside its limits with zero motion in zero gravity, and the imported robot with <origin rpy="-1.5708 0 0"/> and <axis xyz="0 0 1"/> holds rest pose over 1 s`, () => {
    const b = bakeWorld(world, ONE_SECOND);
    expect(b.problem).toBe('');
    expect(fixtureText(ROBOT)).toContain('<origin xyz="0.15 0 0" rpy="-1.5708 0 0"/>');
    expect(fixtureText(ROBOT)).toContain('<axis xyz="0 0 1"/>');
    const robot = restingRobot();
    expect(robot.problem).toBe('');
    const r = bakeWorld(robot.world, ONE_SECOND);
    expect(r.problem).toBe('');
    const failures = [
      ...coordinateFailures(b, JOINT, 0, 0.05),
      ...limitFailures(b, JOINT, -30, 30),
      ...stillFailures(b, BODY_B, STILL_TURN, STILL_MOVE),
      ...coordinateFailures(r, ROBOT_JOINT, 0, 0.05),
      ...Object.keys(r.rot).sort().flatMap((id) => stillFailures(r, id, STILL_TURN, STILL_MOVE)),
    ];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} (planted: ${PLANTED}) a backend that ignores frame_b.axis starts the articulated hinge at 60° and fails, naming ${JOINT}`, () => {
    const b = bakeWorld(world, ONE_SECOND, PLANTED);
    expect(b.problem).toBe('');
    expect(Math.abs((b.q[0] ?? NaN) - 60)).toBeLessThanOrEqual(0.05);
    const failures = coordinateFailures(b, JOINT, 0, 0.05);
    expect(failures.some((f) => f.startsWith(`${JOINT}: `)), failures.join('\n')).toBe(true);
  }, TIMEOUT);
});
