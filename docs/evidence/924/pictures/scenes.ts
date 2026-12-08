import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { bakeLogic, failuresOf, graphBytes, pairsOf, physics, stagedPiece, type JsonObject } from '../../tests/acceptance/271/helpers.ts';
import { RUNS, SEED, regionGoals, walker } from '../../tests/acceptance/273/fixtures.ts';
import { firstIn, logicBin, planted, playtest, positions, prebuild as prebuildLogic, runsOf, stage, type Stage } from '../../tests/acceptance/273/helpers.ts';
import {
  DISK, FERRY, LIFT, PLANTS, TIMEOUT, checkpointsOf, disk, hashesOf, jump, landingAfter, onPlate, peakAbove, plate, platformScene, posesOf, prebuild, rider,
  ridersOf, run, sceneBake, seekDiffers, useTemp, walk, yawOf, type Key, type OnLeave, type Plant, type Rider, type Vec3,
} from '../../tests/acceptance/924/helpers.ts';
import { STUCK, WALKER_PLANT, keepPiece, lockedPit, pitPiece } from '../../tests/acceptance/924/piece.ts';
import { CELL, EDGE_A, END_A, END_B, FAR_REGION, GOAL, START, centre, nearDocked, nodeUnder, pitParams, pitWorld, readNav, rideLinks, type Kind, type Nav } from '../../tests/acceptance/924/pit.ts';

prebuild(['shipped']);
prebuildLogic(() => { logicBin(); });

const temp = useTemp();
const out: Record<string, unknown> = {};
const save = () => writeFileSync(new URL('./scenes.json', import.meta.url), JSON.stringify(out));
const r4 = (x: number) => Number(x.toFixed(4));
const p3 = (p: readonly number[]) => p.map(r4);
const riders = (rs: Rider[]) => rs.map((r) => ({ p: p3(r.pos), g: r.grounded, on: r.standsOn, yaw: r4(yawOf(r.rot)) }));

const LIFT_ALONG: Key[] = [[0, [0, -0.1, 0]], [3, [6, -0.1, 0]]];
const LIFT_UP: Key[] = [[0, [0, -0.1, 0]], [2, [0, 1.9, 0]]];

function bake(keys: Key[], steps: number, track: JsonObject[], onLeave?: OnLeave, plant?: Plant) {
  const [reply] = run([sceneBake(platformScene(rider(onPlate(0), onLeave), [plate(LIFT, [2, 2], [0, -0.1, 0], keys)]), steps, track)], plant);
  return { rs: ridersOf(reply!, 'scene'), lift: posesOf(reply!, LIFT, 'scene') };
}
const sideOf = (b: { rs: Rider[]; lift: { pos: Vec3 }[] }) => ({ rider: riders(b.rs), lift: b.lift.map((l) => p3(l.pos)) });

function carry() {
  out['carry'] = { shipped: sideOf(bake(LIFT_ALONG, 360, [walk(0, [0, 0, 0])])), noCarry: sideOf(bake(LIFT_ALONG, 360, [walk(0, [0, 0, 0])], undefined, PLANTS.noCarry)) };
}
function rise() {
  out['rise'] = { shipped: sideOf(bake(LIFT_UP, 240, [walk(0, [0, 0, 0])])), late: sideOf(bake(LIFT_UP, 240, [walk(0, [0, 0, 0])], undefined, PLANTS.carryAfterMove)) };
}
function leave() {
  const fly = (keys: Key[], mode: OnLeave, plant?: Plant) => {
    const b = bake(keys, 360, [walk(0, [0, 0, 0]), jump(60)], mode, plant);
    return { ...sideOf(b), land: landingAfter(b.rs, 60), peak: r4(peakAbove(b.rs, 60)) };
  };
  out['leave'] = {
    addVelocity: fly(LIFT_ALONG, 'add_velocity'), keep: fly(LIFT_ALONG, 'keep'), addsOnce: fly(LIFT_ALONG, 'add_velocity', PLANTS.leaveAddsOnce),
    addUpward: fly(LIFT_UP, 'add_upward'), keepUp: fly(LIFT_UP, 'keep'),
  };
}
function course() {
  const at = (x: number): Key[] => [[0, [x, -0.1, 0]], [0.5, [x, -0.1, 0]], [4.5, [x + 8, -0.1, 0]]];
  const scene = () => platformScene(rider(onPlate(0)), [plate(LIFT, [2, 2], [0, -0.1, 0], at(0)), plate(FERRY, [2, 2], [5, -0.1, 0], at(5))]);
  const track = () => [walk(0, [0, 0, 0]), jump(300), walk(300, [4, 0, 0]), walk(410, [0, 0, 0])];
  const play = (plant?: Plant) => {
    const store = temp();
    const [reply] = run([sceneBake(scene(), 1200, track(), { store, checkpoints: true })], plant);
    const rs = ridersOf(reply!, 'course');
    const checkpoints = checkpointsOf(reply!);
    const seeks = run(checkpoints.map((c) => ({ ...sceneBake(scene(), 1200, track()), call: 'seek', store, to: c, play: 1200 - c })), plant);
    const failures = checkpoints.flatMap((c, i) => seekDiffers(rs, hashesOf(reply!), c, seeks[i]!, 1200));
    return { rider: riders(rs), lift: posesOf(reply!, LIFT, 'course').map((l) => p3(l.pos)), ferry: posesOf(reply!, FERRY, 'course').map((l) => p3(l.pos)), checkpoints, failures };
  };
  out['course'] = { shipped: play(), dropped: play(PLANTS.checkpointDropsStandsOn) };
}
function turn() {
  const scene = () => platformScene(rider(onPlate(1.5)), [disk(2.5, [0, -0.1, 0], [[0, [0, 0, 0]], [4, [0, 360, 0]]])]);
  const spin = (plant?: Plant) => {
    const [reply] = run([sceneBake(scene(), 480, [walk(0, [0, 0, 0])])], plant);
    return { rider: riders(ridersOf(reply!, 'turn')), disk: posesOf(reply!, DISK, 'turn').map((d) => r4(yawOf(d.rot))) };
  };
  out['turn'] = { shipped: spin(), tangential: spin(PLANTS.tangentialCarry) };
}

async function reach(g: Nav) {
  const ride = g.links.findIndex((l) => l.kind === 'ride' && l.a === nodeUnder(g, END_A));
  const { bake: logic } = bakeLogic(stagedPiece({
    id: 'pit', writes: { open: { type: 'i32', count: g.links.length } }, init: {},
    stages: [{ step: 360, array: 'open', values: new Map([[ride, 1]]) }, { step: 480, array: 'open', values: new Map([[ride, 0]]) }], assets: [g.bytes],
  }), 520);
  const call = (kinds: Kind[]) => physics([{ call: 'reach', world: pitWorld(), graph: g.bytes.toString('base64'), starts: [[...START]], goals: [[...GOAL]], kinds, link_overlay: 'pit.open', at: [400, 500], bake: logic }])[0]!;
  const read = (r: JsonObject) => ({ verdict: r['verdict'], pairs: pairsOf(r).map((p) => ({ step: p['step'], reachable: p['reachable'] })), failures: failuresOf(r).map((f) => ({ step: f['step'], nearest: f['nearest'] })) });
  return { withRide: read(call(['walk', 'jump', 'drop', 'ride'])), withoutRide: read(call(['walk', 'jump', 'drop'])) };
}

async function pit(s: Stage, g: Nav, runs: number) {
  const rideOf = (from: Vec3) => g.links.findIndex((l) => l.kind === 'ride' && l.a === nodeUnder(g, from));
  const at = keepPiece(pitPiece(g, [{ link: rideOf(END_A), nearOpen: true }, { link: rideOf(END_B), nearOpen: false }]));
  const from = s.plays.length;
  const r = await playtest(s, { piece: at, bots: [walker(['far'])], runs, seed: SEED, span: { steps: 1200 }, stuck: STUCK, goals: regionGoals(['far']), play: await lockedPit(g) });
  return {
    result: { outcome: r.outcome, testsRun: r.testsRun, failures: r.failures.map((f) => f.message) },
    runs: runsOf(s, at, from, runs).map((x) => {
      const pos = positions(x.run.reply);
      const board = pos.findIndex((p) => p[0]! > EDGE_A);
      return { seed: x.seed, board, boardDocked: board > 0 && nearDocked(board), reached: firstIn(pos, FAR_REGION), lowest: r4(Math.min(...pos.map((p) => p[1]!))), ...(x.i === 0 ? { pos: pos.map(p3) } : {}) };
    }),
  };
}

it('platform scenes', async () => {
  carry(); rise(); leave(); course(); turn(); save();
  const g = readNav(await graphBytes(pitParams(), pitWorld()));
  out['graph'] = { version: g.version, cell: g.cell, radius: g.radius, rides: rideLinks(g).map((l) => [l.a, l.b, l.shape]), start: centre(g, nodeUnder(g, END_A)), far: centre(g, nodeUnder(g, END_B)), cellSize: CELL };
  out['reach'] = await reach(g);
  save();
  out['pit'] = await pit(await stage(), g, RUNS);
  save();
  out['pitPlanted'] = await pit(await planted(WALKER_PLANT), g, 2);
  save();
}, TIMEOUT);
