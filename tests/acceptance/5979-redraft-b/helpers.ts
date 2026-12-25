import {
  HALF, SETTLED_Y, arr, ask, bakeRun, box, carWorld, drive, kart, length, obj, rotate, show, statesOf, steer, sub, vehicleInputs, worldPoint,
  type JsonObject, type JsonValue, type Planted, type State, type V3,
} from '../251/helpers.ts';
import { CAPSULE, HALF_HEIGHT, RADIUS, between, entry, heroBody, rowsOf, standing, use, type Row } from '../182/helpers.ts';

export { TIMEOUT, caught, length, none, prebuild, sub, worldPoint } from '../251/helpers.ts';

export const AC1 = '#5979.75d0f64c';
export const KEEPS_CAPSULE = 'board_keeps_capsule';

export const CAR = 'kart';
export const HERO = 'hero';
export const RIVAL = 'rival';
export const DISTANT = 'distant';
export const GATE = 'gate';

export const FAR_STEP = 12;
export const BOARD_STEP = 24;
export const DRIVE_STEP = 48;
export const RIDE_STEPS = 1500;
export const ROAD = 100;

const START_Z = -60;
const STAND_Y = standing(0);
const EXIT_X = 1.4;
export const ANCHORS = {
  seat: [0.3, 0.6, -0.2] as V3,
  exit_left: [EXIT_X, STAND_Y - SETTLED_Y, 0] as V3,
  exit_right: [-EXIT_X, STAND_Y - SETTLED_Y, 0] as V3,
};

const passenger = (x: number): JsonObject => heroBody([x, STAND_Y, START_Z], {}, {
  shapes: [use('capsule', 'shell')],
  character: { board: { seat: 'seat', exits: ['exit_left', 'exit_right'], reach: 1.5, leave_below: 0.5 } },
});

const roadWorld = (): JsonObject => carWorld(
  kart([0, SETTLED_Y, START_Z], { sleep: false, anchors: ANCHORS }),
  { inputs: { ...vehicleInputs(), board: { kind: 'board', targets: [HERO, RIVAL, DISTANT] } } },
  {
    shapes: { capsule: CAPSULE, gate: box([2, 1, 0.1]) },
    bodies: {
      [HERO]: passenger(EXIT_X + 1),
      [RIVAL]: passenger(-EXIT_X - 1),
      [DISTANT]: passenger(EXIT_X + 3),
      [GATE]: { kind: 'static', shapes: [{ shape: 'gate', contact_material: 'ground', sensor: true }], pose: { pos: [0, 1.6, START_Z + 5] } },
    },
  },
);

const board = (step: number, who: string): JsonObject => entry(step, 'board', { body: CAR }, who);
const TRACK: JsonObject[] = [
  board(FAR_STEP, DISTANT), board(BOARD_STEP, RIVAL), board(BOARD_STEP, HERO),
  drive(DRIVE_STEP, 4000), steer(DRIVE_STEP + 240, 5), drive(DRIVE_STEP + 360, 0),
];

export interface Person extends State { seated: JsonValue | undefined }
export interface Run { car: State[]; hero: Person[]; rival: Person[]; distant: Person[]; rows: Row[] }

export function runTo(steps: number, planted?: typeof KEEPS_CAPSULE): Run {
  const what = planted ?? 'the parked car and its boards';
  const track = TRACK.filter((e) => Number(e['step']) < steps);
  const reply = ask([bakeRun(roadWorld(), steps, track, { read: [CAR, HERO, RIVAL, DISTANT] })], planted as unknown as Planted | undefined, what)[0]!;
  const person = (id: string): Person[] => {
    const states = statesOf(reply, id, steps + 1, what);
    const raw = arr(obj(reply['bodies'], `${what}: bodies`)[id], `${what}: bodies.${id}`);
    return states.map((s, k) => ({ ...s, seated: obj(obj(raw[k], `${id} at step ${k}`)['character'], `${id}'s character at step ${k}`)['seated'] }));
  };
  return { car: statesOf(reply, CAR, steps + 1, what), hero: person(HERO), rival: person(RIVAL), distant: person(DISTANT), rows: rowsOf(reply, what) };
}

export const boardsOf = (rows: Row[]): string[] =>
  rows.filter((r) => r.kind === 'board').map((r) => [r.a, r.b].filter((x) => x !== CAR).join());
export const refusalsOf = (rows: Row[]): JsonValue[] =>
  rows.filter((r) => r.kind === 'board_refused').map((r) => [[r.a, r.b].sort().join(' and '), r.raw['why'] ?? null]);

export function seatedAsBoarded(people: Person[], boardedAt: number): string[] {
  const k = people.findIndex((p, j) => p.seated !== (j > boardedAt ? CAR : null));
  return k < 0 ? [] : [`step ${k}: seated reads ${show(people[k]!.seated)}, not ${show(k > boardedAt ? CAR : null)}`];
}

export function offTheSeat({ car, hero }: Run): string[] {
  return hero.flatMap((p, k) => {
    if (k <= BOARD_STEP) return [];
    const away = length(sub(p.pos, worldPoint(car[k]!, ANCHORS.seat)));
    const turned = length([0, 1, 2].map((i) => {
      const axis = [0, 1, 2].map((j) => (i === j ? 1 : 0));
      return length(sub(rotate(p.rot, axis), rotate(car[k]!.rot, axis)));
    }));
    return [
      ...(away <= 0.001 ? [] : [`step ${k}: ${HERO} is ${(away * 1000).toFixed(3)} mm from the seat's world position`]),
      ...(turned <= 0.001 ? [] : [`step ${k}: ${HERO}'s axes are ${turned.toFixed(5)} from ${CAR}'s`]),
    ];
  });
}

function capsuleInChassis(p: State, car: State): boolean {
  const back = [-car.rot[0]!, -car.rot[1]!, -car.rot[2]!, car.rot[3]!];
  return Array.from({ length: 25 }, (_, i) => HALF_HEIGHT * (i / 12 - 1)).some((along) => {
    const local = rotate(back, sub(worldPoint(p, [0, along, 0]), car.pos));
    return length(local.map((x, i) => Math.max(Math.abs(x) - HALF[i]!, 0))) < RADIUS;
  });
}

const BEGINS = ['contact_begin', 'hit', 'sensor_enter'];
const MEETS = [...BEGINS, 'contact_end', 'force', 'sensor_exit'];
export function capsuleMet({ car, hero, rows }: Run): string[] {
  const riding = (r: Row): boolean => r.step > DRIVE_STEP || (r.step > BOARD_STEP && BEGINS.includes(r.kind));
  return rows.filter((r) => MEETS.includes(r.kind) && [r.a, r.b].includes(HERO) && riding(r)).map((r) => {
    const other = r.a === HERO ? r.b : r.a;
    const inside = other === CAR && capsuleInChassis(hero[r.step]!, car[r.step]!);
    return `step ${r.step}: ${r.kind} names ${HERO} and ${other}${inside ? ', its capsule overlapping the chassis' : ''}`;
  });
}

export const travelled = (car: State[]): number =>
  car.slice(DRIVE_STEP + 1).reduce((sum, s, k) => sum + length(sub(s.pos, car[DRIVE_STEP + k]!.pos)), 0);
export const sensedCar = (rows: Row[]): number => between(rows, 'sensor_enter', CAR, GATE).length;
