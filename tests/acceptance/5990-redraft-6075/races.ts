import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, Replica, TIMEOUT, driveBin, show, type Obj } from '../184/helpers.ts';
import { BRAKE, DRIVE, FIRES, READS, STEER_FULL, WRITES, raceProgram } from './program.ts';

export const IGNORES_CATCH_UP = 'race_ignores_catch_up';

const STRAIGHT = 50;
const RADIUS = 20;
const WIDTH = 8;
const BEND = Math.PI * RADIUS;
const LAP = 2 * STRAIGHT + 2 * BEND;
const BEND_PIECES = 126;
const LAPS = { first: 3, last: 6 };
const PASSED = 60;
const LEAST = 30;
const MOST = 90;
const SLOWEST_LAP_S = 25;
const HZ = 60;
const STEPS = LAPS.last * SLOWEST_LAP_S * HZ;
const PLAYER_START = 5;
const RIVAL_START = 15;
const SEED = 5990;

type V3 = [number, number, number];

function ovalPoints(): V3[] {
  const turn = (i: number): number => (Math.PI * i) / BEND_PIECES;
  const far = Array.from({ length: BEND_PIECES + 1 }, (_, i): V3 => [RADIUS - RADIUS * Math.cos(turn(i)), 0, STRAIGHT + RADIUS * Math.sin(turn(i))]);
  const near = Array.from({ length: BEND_PIECES }, (_, i): V3 => [RADIUS + RADIUS * Math.cos(turn(i)), 0, -RADIUS * Math.sin(turn(i))]);
  return [[0, 0, 0], ...far, ...near];
}

function distanceAlong(x: number, z: number): number {
  if (z >= STRAIGHT) return STRAIGHT + RADIUS * Math.atan2(z - STRAIGHT, RADIUS - x);
  if (z <= 0) return 2 * STRAIGHT + BEND + RADIUS * Math.atan2(-z, x - RADIUS);
  return x < RADIUS ? z : STRAIGHT + BEND + (STRAIGHT - z);
}

function distanceRaced(at: { x: number; z: number }[]): number[] {
  let raced = 0;
  let last = 0;
  return at.map(({ x, z }) => {
    const now = distanceAlong(x, z);
    const moved = now - last;
    raced += moved - LAP * Math.round(moved / LAP);
    last = now;
    return raced;
  });
}

function car(z: number): Obj {
  const wheel = (x: number, along: number, front: boolean): Obj => ({
    at: [x, -0.15, along], radius: 0.3, suspension: { rest: 0.3, travel: 0.2, hz: 2, damping_ratio: 0.3 }, grip: 1, steers: front, drives: !front,
  });
  return {
    kind: 'vehicle', shapes: [{ shape: 'chassis', contact_material: 'shell' }], pose: { pos: [0, 0.75, z] }, mass: 1000,
    vehicle: { steer_max: 35, wheels: { fl: wheel(0.8, 1.25, true), fr: wheel(-0.8, 1.25, true), rl: wheel(0.8, -1.25, false), rr: wheel(-0.8, -1.25, false) } },
  };
}

function trackWorld(): Obj {
  const cars = ['rival', 'player'];
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: 120, gravity: [0, -9.81, 0], backend: { name: 'rapier3d', version: '=0.36.1' },
    capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 64, particles: 0 },
    contact_materials: { ground: { friction: 0.8, restitution: 0, density: 1000 }, shell: { friction: 0.3, restitution: 0, density: 100 } },
    shapes: { slab: { kind: 'box', half: [200, 0.5, 200] }, chassis: { kind: 'box', half: [0.8, 0.15, 1.5] } },
    bodies: {
      slab: { kind: 'static', shapes: [{ shape: 'slab', contact_material: 'ground' }], pose: { pos: [0, -0.5, 0] } },
      rival: car(RIVAL_START), player: car(PLAYER_START),
    },
    inputs: Object.fromEntries(FIRES.map((id) => { const [body, kind] = id.split('_'); return [id, { kind, targets: [body], on: { logic: 'race' } }]; })),
    outputs: Object.fromEntries(cars.flatMap((from) => ['pos', 'yaw', 'speed'].map((read) => [`${from}_${read}`, { from, read }]))),
  };
}

interface Library { name: string; asset: string; b64: string }
function referenceLibrary(): Library {
  const dir = join(REPO, 'packs', 'racelib-1.0.0');
  const pack = JSON.parse(readFileSync(join(dir, 'pack.json'), 'utf8')) as Obj;
  const name = 'race.line@1.0.0';
  const asset = String(pack['libs'][name]['asset']);
  const file = (pack['assets'] as Obj[]).find((a) => a['sha256'] === asset)!;
  return { name, asset, b64: readFileSync(join(dir, String(file['path']))).toString('base64') };
}

function raceDocument(program: string, library: Library): Obj {
  return {
    format: 1, profile: 'scene', size: [640, 360], seed: SEED, transport: { frame_rate: [60, 1], span: `${STEPS / HZ}s` },
    controls: {
      pad: {
        kind: 'actions', class: 'document', label: 'Pad', role: 'application',
        actions: { brake: { keys: ['KeyS'], release: true }, throttle: { keys: ['KeyW'], release: true } },
        contexts: { play: ['brake', 'throttle'] }, sticks: { left: { dead_zone: 0.2 } },
      },
    },
    items: {
      line: { kind: 'curve@1', params: { mode: 'linear', closed: true, points: ovalPoints() } },
      race: {
        kind: 'logic@1',
        params: {
          program, step_rate: HZ, reads: READS, writes: WRITES, fires: { track: FIRES },
          links: [{ name: library.name, asset: library.asset }], budget: { fuel: 10_000_000, memory: 4 },
          race: {
            line: 'line', width: WIDTH,
            cars: [{ body: 'rival', skill: 0.8, drive_max: DRIVE, brake_max: BRAKE }, { body: 'player', skill: 0.5, drive_max: DRIVE, brake_max: BRAKE }],
          },
        },
      },
    },
    worlds: { track: trackWorld() },
  };
}

const PLAY = {
  vehicle: {
    units: { pos: 'race.player_pos', yaw: 'race.player_yaw', speed: 'race.player_speed', self: 0 }, body: 'player',
    throttle: 'throttle', brake: 'brake', steer: 'steer', steer_full: STEER_FULL,
  },
  actions: {
    brake: { control: 'pad', action: 'brake', args: 'none' }, steer: { control: 'pad', action: 'left', args: 'stick' }, throttle: { control: 'pad', action: 'throttle', args: 'none' },
  },
  legal: { rows: 'race.legal', count: 'race.nlegal' },
};

export interface Raced { step: number; lap: number; lead: number }
export async function raceThePlayer(plant?: string): Promise<Raced[]> {
  const program = raceProgram();
  const library = referenceLibrary();
  const replica = await Replica.start(driveBin('debug'), plant);
  const reply = await replica.call({
    call: 'play', document: raceDocument(program.sha, library), assets: { [program.sha]: program.b64, [library.asset]: library.b64 }, seed: SEED, span: { steps: STEPS },
    play: PLAY, bot: { driver: { line: 'line', grip_use: 0.5 } }, values: ['race.places'],
  }, TIMEOUT);
  expect([reply['ok'], reply['trap'] ?? null], `the race plays to its end: ${show({ error: reply['error'], trap: reply['trap'] })}`).toEqual([true, null]);
  const places = reply['values']['race.places'] as number[][];
  expect(places.length, 'the race answers both cars\' places at every step').toBe(STEPS);
  const rival = distanceRaced(places.map((p) => ({ x: p[0]!, z: p[1]! })));
  const player = distanceRaced(places.map((p) => ({ x: p[2]!, z: p[3]! })));
  const race = rival.map((raced, step) => ({ step, lap: Math.floor(raced / LAP) + 1, lead: raced - player[step]! }));
  expect(race[race.length - 1]!.lap, `the rival finishes lap ${LAPS.last}`).toBeGreaterThan(LAPS.last);
  return race;
}

export const mostLead = (race: Raced[]): number => Math.max(...race.filter((r) => r.lap <= LAPS.last).map((r) => r.lead));

export function leadFailures(race: Raced[]): string[] {
  const passed = race.find((r) => r.lead > PASSED && r.lap <= LAPS.last);
  if (!passed) return [`the lead never passes ${PASSED} m by the end of lap ${LAPS.last}: at most ${mostLead(race).toFixed(1)} m`];
  const laps = Array.from({ length: LAPS.last - LAPS.first + 1 }, (_, i) => LAPS.first + i);
  return laps.flatMap((lap) => {
    const out = race.find((r) => r.lap === lap && r.step >= passed.step && (r.lead < LEAST || r.lead > MOST));
    return out ? [`lap ${lap}: the rival leads by ${out.lead.toFixed(1)} m at step ${out.step}, outside [${LEAST}, ${MOST}] m`] : [];
  });
}
