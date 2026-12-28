import { expect } from 'vitest';
import { CAPSULE, HALF_HEIGHT, HALF_TALL, RADIUS, heroBody, rowsOf, standing, use, type Row } from '../182/helpers.ts';
import {
  HALF, SETTLED_Y, add, arr, ask, bakeRun, baked, box, carWorld, drive, kart, length, obj, rotate, show, statesOf, steer, sub, vehicleInputs, worldPoint, yaw,
  type JsonObject, type JsonValue, type Planted, type State, type V3,
} from '../251/helpers.ts';

export { TIMEOUT, caught, naming, none, prebuild } from '../251/helpers.ts';

export const ID = '#5979.75d0f64c';
export const CAR = 'kart';
export const HERO = 'hero';
export const RIVAL = 'rival';
export const DISTANT = 'walker_far_off';

const STANDING_Y = standing(0);
const SEAT: V3 = [0.3, 0.45, -0.2];
const EXIT_Y = STANDING_Y - SETTLED_Y;
const EXIT_LEFT: V3 = [1.5, EXIT_Y, 0];
const EXIT_RIGHT: V3 = [-1.5, EXIT_Y, 0];

export const ONE_METRE_FROM_EXIT_LEFT: V3 = [EXIT_LEFT[0] + 1, STANDING_Y, 0];
export const ONE_METRE_FROM_EXIT_LEFT_AHEAD: V3 = [EXIT_LEFT[0] + 0.6, STANDING_Y, 0.8];
export const THREE_METRES_FROM_EXIT_LEFT: V3 = [EXIT_LEFT[0] + 3, STANDING_Y, 0];

export const BOARD_STEP = 30;
const DRIVE_STEP = 60;
const TURN_STEP = 900;
export const DRIVE_STEPS = 1920;
export const DRIVE_TRACK: JsonObject[] = [board(BOARD_STEP, HERO), drive(DRIVE_STEP, 1000), steer(TURN_STEP, -3)];

export function board(step: number, target: string): JsonObject {
  return { step, kind: 'board', target, data: { body: CAR } };
}

function boarder(pos: V3): JsonObject {
  const fields = { seat: 'seat', exits: ['exit_left', 'exit_right'], reach: 1.5, leave_below: 0.5 };
  return heroBody(pos, {}, { shapes: [use('capsule', 'shell')], character: { board: fields } });
}

export function parkedCarWith(people: Record<string, V3>, o: { road?: boolean } = {}): JsonObject {
  const car = kart([0, SETTLED_Y, 0], { anchors: { seat: SEAT, exit_left: EXIT_LEFT, exit_right: EXIT_RIGHT } });
  const road: JsonObject = o.road ? {
    beam: { kind: 'static', shapes: [use('beam', 'ground')], pose: { pos: [0, 1.6, 20] } },
    gate: { kind: 'static', shapes: [{ ...use('gate', 'ground'), sensor: true }], pose: { pos: [0, 1.55, 12] } },
  } : {};
  const bodies = { ...Object.fromEntries(Object.entries(people).map(([id, pos]) => [id, boarder(pos)])), ...road };
  const inputs = { ...vehicleInputs(), board: { kind: 'board', targets: Object.keys(people) } };
  return carWorld(car, { inputs }, { bodies, shapes: { capsule: CAPSULE, beam: box([4, 0.1, 0.1]), gate: box([4, 0.9, 0.5]) } });
}

export interface Ride { reply: JsonObject; car: State[]; people: Record<string, State[]>; rows: Row[] }
export function bakeRide(world: JsonObject, people: string[], steps: number, track: JsonObject[], what: string, planted?: 'board_keeps_capsule'): Ride {
  const [reply] = ask([bakeRun(world, steps, track, { read: [CAR, ...people] })], planted as unknown as Planted | undefined, what);
  baked(reply, what);
  const states = (id: string): State[] => statesOf(reply!, id, steps + 1, what);
  return { reply: reply!, car: states(CAR), people: Object.fromEntries(people.map((id) => [id, states(id)])), rows: rowsOf(reply!, what) };
}

export function seatedIn(ride: Ride, id: string): JsonValue[] {
  return arr(obj(ride.reply['bodies'], 'bodies')[id], `bodies.${id}`).map((state, k) => {
    const character = obj(obj(state, `bodies.${id}[${k}]`)['character'], `bodies.${id}[${k}].character`);
    expect('seated' in character, `bodies.${id}[${k}].character holds seated: ${show(character)}`).toBe(true);
    return character['seated']!;
  });
}

export const distanceDriven = (car: State[]): number =>
  car.slice(1).reduce((sum, s, k) => sum + length(sub(s.pos, car[k]!.pos)), 0);
export const degreesTurned = (car: State[]): number => Math.abs(yaw(car[car.length - 1]!) - yaw(car[0]!));

const CAPSULE_POINTS: Record<string, V3> = { centre: [0, 0, 0], top: [0, HALF_TALL, 0], front: [0, 0, RADIUS] };
export function offTheSeat(ride: Ride, id: string, from: number, within: number): string[] {
  const failures: string[] = [];
  for (let k = from; k < ride.car.length; k++) {
    for (const [name, local] of Object.entries(CAPSULE_POINTS)) {
      const gap = length(sub(worldPoint(ride.people[id]![k]!, local), worldPoint(ride.car[k]!, add(SEAT, local))));
      if (!(gap <= within)) failures.push(`step ${k}: ${id}'s ${name} lies ${(gap * 1000).toFixed(3)} mm from where the seat holds it`);
    }
  }
  return failures;
}

function distanceToChassis(car: State, point: V3): number {
  const [x, y, z, w] = car.rot as [number, number, number, number];
  const local = rotate([-x, -y, -z, w], sub(point, car.pos));
  const past = local.map((c, i) => Math.abs(c) - HALF[i]!) as V3;
  return length(past.map((c) => Math.max(c, 0))) + Math.min(Math.max(...past), 0);
}
function chassisOverlap(car: State, body: State): number {
  const axis = Array.from({ length: 121 }, (_, i) => worldPoint(body, [0, HALF_HEIGHT * (i / 60 - 1), 0]));
  return RADIUS - Math.min(...axis.map((p) => distanceToChassis(car, p)));
}

const TOUCH_KINDS = ['contact_begin', 'contact_end', 'hit', 'force', 'sensor_enter', 'sensor_exit'];
const names = (row: Row, id: string): boolean => row.a === id || row.b === id;
export function capsuleInTheWorld(ride: Ride, id: string): string[] {
  const footLeavesGround = (r: Row): boolean => r.kind === 'contact_end' && names(r, 'ground') && r.step <= DRIVE_STEP;
  return ride.rows
    .filter((r) => r.step > BOARD_STEP && TOUCH_KINDS.includes(r.kind) && names(r, id) && !footLeavesGround(r))
    .map((r) => {
      const overlap = names(r, CAR) ? chassisOverlap(ride.car[r.step]!, ride.people[id]![r.step]!) : 0;
      return overlap > 0
        ? `step ${r.step}: ${id}'s capsule ends the step ${overlap.toFixed(3)} m inside the chassis (${r.kind} of ${r.a} and ${r.b})`
        : `step ${r.step}: ${r.kind} names ${r.a} and ${r.b} while ${id} sits`;
    });
}

export const refusals = (rows: Row[]): JsonObject[] =>
  rows.filter((r) => r.kind === 'board_refused').map((r) => ({ names: [r.a, r.b].map(String).sort(), why: r.raw['why'] ?? null }));
export const sensorSaw = (rows: Row[], id: string): boolean => rows.some((r) => r.kind === 'sensor_enter' && names(r, id) && names(r, 'gate'));
