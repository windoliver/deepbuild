import { describe, it } from 'vitest';
import {
  AC, AXLE, LIFT, NO_STALL, STALL_CAP, STALL_FORCE, STALL_TORQUE, TIMEOUT, ask, ballWorld, checkOf, errors, issuesOf, liftMotor, liftWorld, none, prebuild,
  show, stallMotor, told, type JsonObject,
} from './helpers.ts';

prebuild(['release', 'test']);

const ID = AC[5];
const HINGE = `joints/${AXLE}/motor`;
const SLIDER = `joints/${LIFT}/motor`;

const REFUSED: { what: string; world: JsonObject; path: string }[] = [
  { what: 'stall_torque beside max_torque', world: ballWorld(stallMotor({ max_torque: STALL_TORQUE })), path: `${HINGE}/max_torque` },
  { what: 'stall_torque beside hz', world: ballWorld(stallMotor({ hz: 10 })), path: `${HINGE}/hz` },
  { what: 'stall_torque on a position motor', world: ballWorld(stallMotor({ mode: 'position', target: 30 })), path: `${HINGE}/stall_torque` },
  { what: 'stall_torque on a slider', world: liftWorld(1, { mode: 'velocity', target: 2, stall_torque: STALL_FORCE }), path: `${SLIDER}/stall_torque` },
  { what: 'stall_force on a hinge', world: ballWorld({ mode: 'velocity', target: 1200, stall_force: STALL_TORQUE }), path: `${HINGE}/stall_force` },
  { what: 'stall_torque with a target of 0', world: ballWorld(stallMotor({ target: 0 })), path: `${HINGE}/target` },
  { what: 'stall_force with a target of 0', world: liftWorld(1, liftMotor({ target: 0 })), path: `${SLIDER}/target` },
];

describe(`${ID} the check refuses a stall motor written wrong, naming the field, and caps() say which backends have it`, () => {
  it(`${ID} stall_torque beside max_torque, beside hz, on a position motor and on a slider, stall_force on a hinge, and either with a target of 0 are each refused naming the field, where the motors written right are accepted`, () => {
    const replies = ask([checkOf(ballWorld(stallMotor())), checkOf(liftWorld(1, liftMotor())), ...REFUSED.map((r) => checkOf(r.world))]);
    const failures: string[] = [];
    const [hinge, slider] = [errors(issuesOf(replies[0]!, 'the stall_torque hinge')), errors(issuesOf(replies[1]!, 'the stall_force slider'))];
    if (hinge.length) failures.push(`a hinge motor of target 1200°/s and stall_torque 0.8 N·m isn't accepted: ${told(hinge)}`);
    if (slider.length) failures.push(`a slider motor of target 2 m/s and stall_force 40 N isn't accepted: ${told(slider)}`);
    REFUSED.forEach((r, i) => {
      const e = errors(issuesOf(replies[i + 2]!, r.what));
      if (!e.some((x) => x.path === r.path)) failures.push(`${r.what}: no error names ${r.path}; its errors: ${told(e)}`);
    });
    none(failures, 'the refusals');
  }, TIMEOUT);

  it(`${ID} the reference backend's caps() have ${STALL_CAP}, and ${NO_STALL}, whose caps lack it, refuses stall_torque and stall_force, naming the field and the backend`, () => {
    const [mine] = ask([{ call: 'backend' }]);
    const [theirs, hinge, slider] = ask([{ call: 'backend' }, checkOf(ballWorld(stallMotor())), checkOf(liftWorld(1, liftMotor()))], { backend: NO_STALL });
    const failures: string[] = [];
    const caps = (r: JsonObject): string[] => (Array.isArray(r['caps']) ? r['caps'].map(String) : []);
    if (!caps(mine!).includes(STALL_CAP)) failures.push(`the reference backend's caps() lack ${STALL_CAP}: ${show(mine)}`);
    if (theirs!['backend'] !== NO_STALL || caps(theirs!).includes(STALL_CAP)) failures.push(`${NO_STALL}'s manifest isn't a backend of that name whose caps() lack ${STALL_CAP}: ${show(theirs)}`);
    for (const [reply, path, what] of [[hinge!, `${HINGE}/stall_torque`, 'the stall_torque hinge'], [slider!, `${SLIDER}/stall_force`, 'the stall_force slider']] as const) {
      const e = errors(issuesOf(reply, `${what} on ${NO_STALL}`));
      if (!e.some((x) => x.path === path && x.what.includes(NO_STALL))) failures.push(`${what} on ${NO_STALL}: no error names ${path} and the backend; its errors: ${told(e)}`);
    }
    none(failures, `the caps of the reference backend and ${NO_STALL}`);
  }, TIMEOUT);
});
