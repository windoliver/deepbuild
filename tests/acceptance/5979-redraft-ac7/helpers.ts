import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { apng, readPng, sha256 } from '../524/helpers.ts';
import { arr, num, obj, show } from '../182/helpers.ts';
import { sceneBake } from '../251/helpers.ts';
import { inconclusive } from '../556/helpers.ts';
import { AC, BOARD, CAR, EXIT_LEFT, EXIT_RIGHT, GATE_NAMES, GOALS, LEAVE_BELOW, PIECE, RADIUS, RATE, REACH, REGIONS, SEAT, SEED, SPAN, STUCK, TOWN, WALKER, rideIface, walkerBot, HALF, type JsonObject, type Vec3 } from '../5979/fixtures.ts';
import {
  anchorAt, apart, courseOf, flatApart, inBox, keep, lockPlay, playtest, posedOf, positions, run, runSeed, runsOf, seatedSeries, shown, sittersOf, speedOf, stage,
  type Course, type Obj, type Posed, type Sitter,
} from '../5979/helpers.ts';
import { RECORDING_FPS, STEPS_A_FRAME, STILL, WORLD_RATE } from './scene.ts';

const STEPS_A_LOGIC_STEP = WORLD_RATE / RATE;

export interface BotRun { track: JsonObject[]; published: Vec3[]; seconds: number }
export async function walkerRun(): Promise<BotRun> {
  const { at, graphSha } = await keep();
  const s = await stage();
  const from = s.plays.length;
  const play = await lockPlay(rideIface({ graphSha }));
  const r = await playtest(s, { piece: at, bots: [walkerBot()], runs: 1, seed: SEED, span: SPAN, stuck: STUCK, goals: GOALS, play });
  expect([r.outcome, r.testsRun, r.failures.map((f) => f.message)], `the walker's one run passes its playtest: ${shown(r)}`).toEqual(['passed', 1, []]);
  const reply = runsOf(s, at, from, [runSeed(SEED, 0)])[0]?.run.reply;
  expect(reply, 'the replica played the walker\'s run').toBeDefined();
  const published = positions(reply!);
  const { goal } = courseOf(published, seatedSeries(reply!), GATE_NAMES);
  expect(goal, `the run's unit reaches the goal by the positions ${PIECE} publishes`).toBeGreaterThan(0);
  const seconds = Math.ceil((goal + RATE / 2) / RATE);
  return { track: firedInto(reply!, seconds * WORLD_RATE), published: published.slice(0, seconds * RATE), seconds };
}
function firedInto(reply: Obj, steps: number): JsonObject[] {
  const fired = arr(obj(reply['tracks'], 'the play\'s reply: tracks, the world inputs the piece fired')[TOWN], `tracks.${TOWN}`).map((e, k) => obj(e, `tracks.${TOWN}[${k}]`));
  return fired.filter((e) => num(e['step'], 'a fired input\'s step') < steps);
}

export interface Redrawn { walker: Sitter[]; car: Posed[] }
export function redrawnWorld(scene: JsonObject, bot: BotRun): Redrawn {
  const steps = bot.seconds * WORLD_RATE;
  const [reply] = run([sceneBake(scene, TOWN, steps, { track: bot.track, read: [WALKER, CAR] })]);
  const world = { walker: sittersOf(reply!, WALKER, 'the redrawn town'), car: posedOf(reply!, CAR, 'the redrawn town') };
  expect([world.walker.length, world.car.length], 'the redrawn town holds a state a step').toEqual([steps + 1, steps + 1]);
  return world;
}
export function strayFromTheRun(published: Vec3[], walker: Sitter[]): string[] {
  const k = published.findIndex((p, i) => {
    const step = i * STEPS_A_LOGIC_STEP;
    return !walker.slice(Math.max(0, step - STEPS_A_LOGIC_STEP), step + STEPS_A_LOGIC_STEP + 1).some((w) => apart(w.pos, p) <= 0.001);
  });
  return k < 0 ? [] : [`at logic step ${k} the bot's run has the walker at ${show(published[k])}, the redrawn town at ${show(walker[k * STEPS_A_LOGIC_STEP]!.pos)}`];
}

const seatedIn = (w: Sitter): boolean => w.seated === CAR;
export function courseIn(world: Redrawn): Course {
  const course = courseOf(world.walker.map((w) => w.pos), world.walker.map((w) => Number(seatedIn(w))), GATE_NAMES);
  expect(course.gates.length, 'the redrawn walker passes the four gates in order').toBe(GATE_NAMES.length);
  const inOrder = [0, course.boarded, ...course.gates, course.left, course.goal];
  expect(inOrder.every((step, k) => k === 0 || step > inOrder[k - 1]!), `it boards, drives through each gate, leaves and then reaches the goal: steps ${show(inOrder)}`).toBe(true);
  return course;
}

export interface Still { name: string; step: number }
export function stillsOf(world: Redrawn, course: Course): Still[] {
  const onAFrame = (step: number): number => step - (step % STEPS_A_FRAME);
  const clearOfTheCar = world.walker.findIndex((w, k) => k > course.left && k % STEPS_A_FRAME === 0 && flatApart(w.pos, world.car[k]!.pos) >= 2.5);
  return [
    { name: 'beside-the-car', step: onAFrame(course.boarded - 1) },
    { name: 'seated-in-the-car', step: onAFrame(Math.round((course.boarded + course.left) / 2)) },
    { name: 'on-foot-after-the-drive', step: clearOfTheCar },
  ];
}
export function besideAtRest(world: Redrawn, step: number): string[] {
  const [w, car] = [world.walker[step]!, world.car[step]!];
  const nearest = Math.min(...[SEAT, EXIT_LEFT, EXIT_RIGHT].map((a) => apart(w.pos, anchorAt(car, a))));
  return [
    ...(seatedIn(w) ? [`at step ${step} the walker sits in the car`] : []),
    ...(w.grounded ? [] : [`at step ${step} the walker is off the ground`]),
    ...(nearest <= REACH + 0.05 ? [] : [`at step ${step} the walker stands ${nearest} m from the car's nearest anchor of ${show(BOARD)}`]),
    ...(flatApart(w.pos, car.pos) > HALF[0] + RADIUS ? [] : [`at step ${step} the walker stands inside the car`]),
    ...(speedOf(car) <= LEAVE_BELOW ? [] : [`at step ${step} the car moves at ${speedOf(car)} m/s`]),
  ];
}
export function seatedOnTheMove(world: Redrawn, step: number): string[] {
  const [w, car] = [world.walker[step]!, world.car[step]!];
  const off = apart(w.pos, anchorAt(car, SEAT));
  return [
    ...(seatedIn(w) ? [] : [`at step ${step} the walker sits in ${show(w.seated)}`]),
    ...(off <= 0.001 ? [] : [`at step ${step} the walker lies ${off} m from the seat`]),
    ...(speedOf(car) > LEAVE_BELOW ? [] : [`at step ${step} the car moves at ${speedOf(car)} m/s`]),
  ];
}
export function backOnFoot(world: Redrawn, step: number): string[] {
  const [w, car] = [world.walker[step]!, world.car[step]!];
  return [
    ...(seatedIn(w) ? [`at step ${step} the walker still sits in the car`] : []),
    ...(w.grounded ? [] : [`at step ${step} the walker is off the ground`]),
    ...(inBox(car.pos, REGIONS['stop']!) ? [] : [`at step ${step} the car stands at ${show(car.pos)}, outside the stop region`]),
    ...(speedOf(car) <= LEAVE_BELOW ? [] : [`at step ${step} the car moves at ${speedOf(car)} m/s`]),
  ];
}

const framesOf = (reply: JsonObject, what: string): JsonObject[] => {
  expect(reply['code'], `${what} is drawn, not refused: ${show(reply)}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((f, k) => obj(f, `${what}: frames[${k}]`));
};
export function framedLargeEnough(reply: JsonObject, characterPoints: number, what: string): void {
  const points = arr(framesOf(reply, what)[0]!['projected'], `${what}: projected`).map((p, k) => arr(p, `${what}: projected[${k}]`).map((v) => num(v, 'a projected point')));
  const across = (list: number[][], axis: 0 | 1): number => Math.max(...list.map((p) => p[axis]!)) - Math.min(...list.map((p) => p[axis]!));
  const outside = points.filter(([x, y]) => x! < 0 || x! > STILL[0] || y! < 0 || y! > STILL[1]);
  expect(outside, `${what}: the character from head to feet and the whole car lie in the picture`).toEqual([]);
  expect(across(points.slice(0, characterPoints), 1), `${what}: the character stands at least a quarter of the picture high`).toBeGreaterThanOrEqual(STILL[1] / 4);
  expect(across(points.slice(characterPoints), 0), `${what}: the car spans at least a fifth of the picture`).toBeGreaterThanOrEqual(STILL[0] / 5);
}
function kept(name: string, bytes: Buffer): string {
  const folder = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-5979-taste');
  mkdirSync(folder, { recursive: true });
  const [stem, ending] = name.split('.');
  const file = join(folder, `${stem}-${sha256(bytes)}.${ending}`);
  writeFileSync(file, bytes);
  console.log(`for the taste call: ${file}`);
  return sha256(bytes);
}
export const keptStill = (out: string, reply: JsonObject, name: string): string => kept(`${name}.png`, readPng(out, framesOf(reply, name)[0]!['final'], name));
export function keptRecording(out: string, reply: JsonObject, pictures: number, name: string): string {
  const frames = framesOf(reply, name);
  expect(frames.map((f) => f['frame']), `${name} holds every picture of the run`).toEqual(Array.from({ length: pictures }, (_, k) => k));
  return kept(`${name}.apng`, apng(frames.map((f, k) => readPng(out, f['final'], `${name}: picture ${k}`)), RECORDING_FPS, name));
}

export function recordedCall(screenshots: string[], recordings: string[]): unknown {
  const files = `screenshots ${screenshots.join(', ')}; recordings ${recordings.join(', ')}`;
  const path = process.env['DEEPBUILD_TASTE_5979'];
  if (!path || !existsSync(path)) return inconclusive(`no taste call is recorded on these files (${files}); record it in a file named by DEEPBUILD_TASTE_5979`);
  const record = JSON.parse(readFileSync(path, 'utf8')) as { criterion?: string; by?: string; screenshots?: string[]; recordings?: string[]; call?: string };
  const same = (a: string[] | undefined, b: string[]): boolean => JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...b].sort());
  if (record.criterion !== AC[7] || record.by !== 'you' || !same(record.screenshots, screenshots) || !same(record.recordings, recordings)) {
    return inconclusive(`the taste call in the file DEEPBUILD_TASTE_5979 names isn't yours on these files (${files})`);
  }
  return record.call;
}
