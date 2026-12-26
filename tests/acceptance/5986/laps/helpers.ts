import { expect } from 'vitest';
import { arr, checkCall, int, logicBin, obj, onHost, prebuild, show, str, type JsonObject } from '../../190/helpers.ts';
import { prebuild as prebuildPhysics } from '../../191/helpers.ts';
import { rotate } from '../../251/helpers.ts';
import { DOC, Pool, driveBin, lockPlay, macOnly, openHub, shown, type Obj, type Result } from '../../556/helpers.ts';
import {
  BRAKE_N, CONTROLS, DRIVE_N, G, GATE_NAMES, LINE, OVAL_GATES, OVAL_START, PAD, R, RACE, RATE as LOGIC_RATE, SEED, STUCK, WORLD, WORLD_OUTPUTS, WORLD_READS,
  curveItem, driver, gateGoal, ovalLine, trackWorld, vehicleIface, type V3,
} from '../../923/fixtures.ts';
import { bendThird, lapsOf, playtest, positions, runsOf, type Stage } from '../../923/helpers.ts';
import { WRITES_AT, probeText, raceProgram, type Slot } from '../../923/programs.ts';
import { assemble } from '../../939/wat.ts';
import {
  kartStates, run, series, stepHashes, vehicleStates, wheelsOf, type Planted as EnginePlanted, type Pose, type Ran,
} from '../../5985/engine/helpers.ts';
import { BALANCE, BIKE, BIKE_MASS, CENTRE_HEIGHT, CHASSIS_HALF, HELD_UPRIGHT, LEAN_MAX, STEP_RATE, bikeBody } from './bike.ts';

export { TIMEOUT, none } from '../../190/helpers.ts';
export { CONTAINER_TIMEOUT, LINUX_X86, ask, digest, matchFailures, onLane, referenceMac, scratch, stepHashes } from '../../5985/engine/helpers.ts';
export { arr, obj, prebuildPhysics, show, type JsonObject };

export const AC = { 5: '#5986.5792c69b', 6: '#5986.0e4d4f58', 7: '#5986.d182e3ea' } as const;
export type Planted = 'checkpoint_drops_balance';

export function prebuildTheRide(): void {
  prebuildPhysics(['shipped']);
  prebuild(() => { logicBin(); driveBin('debug'); });
}

const KART_MASS = 1000;
const OVAL_LAPS = 3;
const LAP_SPAN = 120;
const PER_LOGIC_STEP = STEP_RATE / LOGIC_RATE;
const CHECKPOINT_EVERY = 300;
const LEAN_WRITE = 'lean';
const LEAN_READ = `${WORLD}.${BIKE}.lean`;
const LEAN_OUTPUT = 'kart_lean';
const LEAN_AGREES = 0.1;
const LEAN_WITHIN = 1;
const DEG = 180 / Math.PI;

export type Ride = 'balanced' | 'held upright by its locks';

export function ovalWorld(ride: Ride): JsonObject {
  const w = trackWorld(OVAL_START);
  const [x, , z] = OVAL_START.pos;
  const bike = bikeBody({ pos: [x, CENTRE_HEIGHT, z], speed: OVAL_START.speed, ...(ride === 'balanced' ? { balance: BALANCE } : { locks: HELD_UPRIGHT }) });
  return {
    ...w,
    shapes: { ...obj(w['shapes'], 'the oval\'s shapes'), chassis: { kind: 'box', half: CHASSIS_HALF } },
    bodies: { ...obj(w['bodies'], 'the oval\'s bodies'), [BIKE]: bike },
    outputs: { ...WORLD_OUTPUTS, ...(ride === 'balanced' ? { [LEAN_OUTPUT]: { from: BIKE, read: 'lean' } } : {}) },
    checkpoint: { every: CHECKPOINT_EVERY },
  };
}

const WRITES: JsonObject = {
  pos: { type: 'vec3' }, yaw: { type: 'f64' }, speed: { type: 'f64' }, alive: { type: 'i32' }, lap: { type: 'i32' },
  rows: { type: 'i32', count: 9 }, count: { type: 'i32' }, [LEAN_WRITE]: { type: 'f64' },
};
const readsOf = (ride: Ride): string[] => [...WORLD_READS, ...(ride === 'balanced' ? [LEAN_READ] : [])];

interface Layout { writes: Record<string, Slot>; reads: Record<string, number> }
function layoutOf(ride: Ride): Layout {
  const probe = assemble('probe5986', probeText());
  const [reply] = onHost([checkCall({
    seed: SEED, controls: CONTROLS, world_reads: readsOf(ride),
    items: { [RACE]: { kind: 'logic@1', params: { program: probe.sha, writes: WRITES, reads: [PAD, ...readsOf(ride)], fires: { [WORLD]: { brake: ['force'], drive: ['force'], steer: ['angle'] } }, step_rate: LOGIC_RATE, budget: { memory: 16 } } } },
    assets: { [probe.sha]: probe.b64 },
  })]);
  expect(reply!['ok'], `deep-logic check takes the piece's reads, ${readsOf(ride).join(', ')} among them: ${show(reply)}`).toBe(true);
  const entries = arr(obj(obj(obj(reply!['items'], 'items')[RACE], `items.${RACE}`)['layout'], 'the probe\'s layout')['entries'], 'layout.entries').map((e, k) => {
    const x = obj(e, `layout.entries[${k}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  const within = (region: string): typeof entries => entries.filter((e) => e.region === region);
  return {
    writes: Object.fromEntries(within('writes').map((e) => [e.name, { at: WRITES_AT + e.offset, size: e.size }])),
    reads: Object.fromEntries(within('reads').map((e) => [e.name, e.offset])),
  };
}

function swapOnce(text: string, from: string, to: string): string {
  expect(text.split(from).length - 1, `the oval's program holds ${from} once`).toBe(1);
  return text.replace(from, to);
}
const newtons = (force: number): string => `(f64.const ${force.toFixed(1)})`;
const onTheBike = (force: number): number => (force * BIKE_MASS) / KART_MASS;

function bikeProgram(ride: Ride): string {
  const { writes, reads } = layoutOf(ride);
  const at = (name: string): number => { expect(reads[name], `the probe's layout has the read ${name}`).toBeDefined(); return reads[name]!; };
  const text = raceProgram({ gates: OVAL_GATES, writes, reads: { pad: at(PAD), pos: at(WORLD_READS[0]!), yaw: at(WORLD_READS[1]!), speed: at(WORLD_READS[2]!) }, ignoresSteer: false, lapRule: 'gates' });
  const scaled = swapOnce(swapOnce(text, newtons(DRIVE_N), newtons(onTheBike(DRIVE_N))), newtons(BRAKE_N), newtons(onTheBike(BRAKE_N)));
  if (ride !== 'balanced') return scaled;
  const alive = `(i32.store (i32.const ${writes['alive']!.at}) (i32.const 1))`;
  return swapOnce(scaled, alive, `(f64.store (i32.const ${writes[LEAN_WRITE]!.at}) (f64.load (i32.const ${at(LEAN_READ)})))\n    ${alive}`);
}

export interface Laps { ride: Ride; world: JsonObject; track: JsonObject[]; steps: number; laps: number; next: string; pos: V3[]; lean: number[]; result: Result }

let pool: Promise<Pool> | undefined;
async function rideTheOval(ride: Ride): Promise<Laps> {
  macOnly();
  const world = ovalWorld(ride);
  const program = assemble(`race5986_${ride === 'balanced' ? 'balanced' : 'held'}`, bikeProgram(ride));
  const document: JsonObject = {
    seed: SEED, controls: CONTROLS, worlds: { [WORLD]: world },
    items: {
      [RACE]: { kind: 'logic@1', params: { program: program.sha, writes: WRITES, reads: [PAD, ...readsOf(ride)], fires: { [WORLD]: ['brake', 'drive', 'steer'] }, step_rate: LOGIC_RATE, budget: { memory: 16 } } },
      [LINE]: curveItem(ovalLine()),
    },
  };
  const replicas = await (pool ??= Pool.open(1));
  const plays: Stage['plays'] = [];
  const at = `${Object.values(DOC)[0]!}@1`;
  const play = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...asked } = c;
    if (piece !== at) return { ok: false, error: { code: 'refused', message: `no piece ${String(piece)} in this test's hub` } };
    const call = { ...asked, values: [...((asked['values'] as string[] | undefined) ?? []), `${RACE}.${LEAN_WRITE}`] };
    const reply = await replicas.play({ ...call, document, assets: { [program.sha]: program.b64 } }, at);
    plays.push({ piece: at, call, reply });
    return reply;
  };
  const s: Stage = { pool: replicas, plays, hub: await openHub({ hub: play } as unknown as Pool) };
  const result = await playtest(s, {
    piece: at, bots: [driver()], runs: 1, seed: SEED, span: LAP_SPAN, stuck: STUCK,
    goals: [gateGoal('three_laps', GATE_NAMES, OVAL_LAPS, { each: true })], play: await lockPlay(vehicleIface(OVAL_GATES)),
  });
  const [played] = runsOf(s, at, 0, 1);
  expect(played, `the replica played the driver on the bike ${ride}: ${shown(result)}`).toBeDefined();
  const reply = played!.run.reply;
  const pos = positions(reply);
  const passed = lapsOf(pos, OVAL_GATES);
  const steps = PER_LOGIC_STEP * (passed.ends[OVAL_LAPS - 1] ?? pos.length - 1);
  const track = ((reply['tracks']?.[WORLD] as JsonObject[] | undefined) ?? []).filter((e) => Number(e['step']) < steps);
  expect(track.length, 'the replica gives the inputs the driver\'s piece fired into the world').toBeGreaterThan(0);
  const lean = ((reply['values']?.[`${RACE}.${LEAN_WRITE}`] as unknown[] | undefined) ?? []).map((v) => Number(Array.isArray(v) ? v[0] : v));
  return { ride, world, track, steps, laps: passed.ends.length, next: passed.next, pos, lean, result };
}
const ridden = new Map<Ride, Promise<Laps>>();
export function driverLaps(ride: Ride): Promise<Laps> {
  if (!ridden.has(ride)) ridden.set(ride, rideTheOval(ride));
  return ridden.get(ride)!;
}

export function lapFailures(l: Laps): string[] {
  return [
    ...(l.laps >= OVAL_LAPS ? [] : [`the driver passes every gate in order ${l.laps} times in ${LAP_SPAN} s, not ${OVAL_LAPS}; its next gate is ${l.next}`]),
    ...(l.result.outcome === 'passed' && l.result.testsRun === 1 ? [] : [`the playtest doesn't pass its one run: ${shown(l.result)}`]),
  ];
}

const underPlant = (calls: JsonObject[], planted?: Planted): Ran => run(calls, planted as unknown as EnginePlanted | undefined);
const bakeOf = (l: Laps, more: JsonObject = {}): JsonObject => ({ call: 'bake', world: l.world, track: l.track, steps: l.steps, frame_rate: `${STEP_RATE}/1`, read: [BIKE], ...more });

export interface Replayed { states: Pose[]; vehicles: JsonObject[]; lean: number[] }
export const leanOf = (rot: readonly number[]): number => Math.atan2(-rotate(rot, [1, 0, 0])[1], rotate(rot, [0, 1, 0])[1]) * DEG;
export function replayed(l: Laps): Replayed {
  const r = underPlant([bakeOf(l)]);
  expect(r.problem, 'deep-physics bakes the driver\'s laps').toBe('');
  const reply = r.replies[0]!;
  expect(reply['ok'], `the driver's laps are baked, not refused: ${show(reply)}`).toBe(true);
  const states = kartStates(reply, l.steps + 1, 'the driver\'s laps');
  const vehicles = vehicleStates(reply, l.steps + 1, 'the driver\'s laps');
  const lean = l.ride === 'balanced' ? series(reply, LEAN_OUTPUT, l.steps + 1, 'the driver\'s laps') : states.map((s) => leanOf(s.rot));
  return { states, vehicles, lean };
}

const firstOf = <T>(xs: readonly T[], wrong: (x: T, k: number) => string | null): string[] => {
  for (let k = 0; k < xs.length; k++) { const why = wrong(xs[k]!, k); if (why) return [why]; }
  return [];
};

export function sameRideFailures(l: Laps, r: Replayed): string[] {
  const logicSteps = Array.from({ length: l.steps / PER_LOGIC_STEP + 1 }, (_, k) => k);
  return [
    ...firstOf(logicSteps, (k) => {
      const [here, there] = [r.states[k * PER_LOGIC_STEP]!.pos, l.pos[k]!];
      return here.every((x, i) => Math.abs(x - there[i]!) <= 1e-6) ? null : `logic step ${k}: the bake of the driver's inputs is at ${here.join(', ')} and the replica at ${there.join(', ')}`;
    }),
    ...firstOf(logicSteps, (k) => (Math.abs(r.lean[k * PER_LOGIC_STEP]! - l.lean[k]!) <= LEAN_AGREES ? null : `logic step ${k}: the piece reads ${LEAN_READ} as ${l.lean[k]}°, and the output's lean is ${r.lean[k * PER_LOGIC_STEP]}°`)),
    ...firstOf(r.states, (s, k) => (Math.abs(leanOf(s.rot) - r.lean[k]!) <= LEAN_AGREES ? null : `step ${k}: the lean output reads ${r.lean[k]}°, and the chassis's roll about its heading, positive to its left, is ${leanOf(s.rot)}°`)),
  ];
}

export function standingFailures(r: Replayed): string[] {
  return [
    ...firstOf(r.lean, (x, k) => (Math.abs(x) <= LEAN_MAX ? null : `step ${k}: the lean is ${x}°, past lean_max ${LEAN_MAX}°`)),
    ...firstOf(r.vehicles, (v, k) => (k === 0 || Object.values(wheelsOf(v, `step ${k}`)).some((w) => w['touching'] === true) ? null : `step ${k}: no wheel touches the ground`)),
  ];
}

interface Pass { bend: 'top' | 'bottom'; from: number; to: number }
function bendPasses(states: readonly Pose[]): Pass[] {
  const out: Pass[] = [];
  states.forEach((s, k) => {
    const bend = bendThird(s.pos);
    if (!bend) return;
    const last = out[out.length - 1];
    if (last && last.bend === bend && last.to === k - 1) last.to = k;
    else out.push({ bend, from: k, to: k });
  });
  return out;
}
const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

export function bendFailures(r: Replayed): string[] {
  const passes = bendPasses(r.states);
  const seen = { top: 0, bottom: 0 };
  const f = passes.flatMap((p) => {
    seen[p.bend] += 1;
    const states = r.states.slice(p.from, p.to + 1);
    const speeds = states.map((s) => Math.hypot(s.linear[0], s.linear[2]));
    const lean = mean(r.lean.slice(p.from, p.to + 1));
    const want = -mean(speeds.map((v) => Math.atan((v * v) / (G * R)) * DEG));
    return Math.abs(lean - want) <= LEAN_WITHIN ? [] : [`the ${p.bend} bend of lap ${seen[p.bend]} (steps ${p.from} to ${p.to}): the lean of ${BIKE} reads ${lean.toFixed(2)}°, not ${want.toFixed(2)}° at ${mean(speeds).toFixed(2)} m/s`];
  });
  return [...(seen.top === OVAL_LAPS && seen.bottom === OVAL_LAPS ? [] : [`the ride passes the top bend's middle third ${seen.top} times and the bottom one's ${seen.bottom}, not ${OVAL_LAPS} each`]), ...f];
}

function fieldsOf(state: JsonObject, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(state)) {
    if (k === 'wheels') for (const [n, w] of Object.entries(wheelsOf(state, 'a vehicle state'))) for (const [f, x] of fieldsOf(w, `wheels.${n}.`)) out.set(f, x);
    else if (v !== null && typeof v === 'object' && !Array.isArray(v)) for (const [f, x] of fieldsOf(v, `${prefix}${k}.`)) out.set(f, x);
    else out.set(`${prefix}${k}`, JSON.stringify(v));
  }
  return out;
}
function fieldDifferences(straight: JsonObject, sought: JsonObject): string[] {
  const [a, b] = [fieldsOf(straight), fieldsOf(sought)];
  return [...a].filter(([f, x]) => b.get(f) !== x).map(([f, x]) => `${f} is ${b.get(f) ?? 'missing'} after the seek and ${x} in the straight run`);
}
export const FIRST_STEP_NAMING_THE_BALANCE = new RegExp(`^the seek from the checkpoint at step \\d+: step \\d+: ${BIKE} (.*; )?(\\w+\\.)?(lean|roll_rate) is `);

export function seekFailures(l: Laps, planted?: Planted): string[] {
  const straight = underPlant([bakeOf(l, { checkpoints: true })], planted);
  if (straight.problem) return [straight.problem];
  const lap = straight.replies[0]!;
  if (lap['ok'] !== true) return [`the driver's laps aren't baked: ${show(lap)}`];
  const hashes = stepHashes(lap, l.steps + 1, 'the driver\'s laps');
  const vehicles = vehicleStates(lap, l.steps + 1, 'the driver\'s laps');
  const state = fieldsOf(vehicles[0]!);
  const held = ['lean', 'roll_rate'].filter((f) => ![...state.keys()].some((k) => k === f || k.endsWith(`.${f}`)));
  if (held.length) return [`the bike's own state doesn't hold the balance's ${held.join(' and ')}: ${show(vehicles[0])}`];
  const checkpoints = arr(lap['checkpoints'], 'the driver\'s laps: checkpoints').map((c, i) => obj(c, `checkpoints[${i}]`)).filter((c) => Number(c['step']) < l.steps);
  const due = Array.from({ length: Math.ceil(l.steps / CHECKPOINT_EVERY) - 1 }, (_, i) => CHECKPOINT_EVERY * (i + 1));
  expect(checkpoints.map((c) => c['step']).filter((k) => k !== 0), `the driver's laps keep a checkpoint every ${CHECKPOINT_EVERY} steps`).toEqual(due);
  return checkpoints.flatMap((checkpoint) => {
    const from = Number(checkpoint['step']);
    const what = `the seek from the checkpoint at step ${from}`;
    const r = underPlant([{ call: 'restore', world: l.world, track: l.track, checkpoint, steps: l.steps - from, read: [BIKE] }], planted);
    if (r.problem) return [`${what}: ${r.problem}`];
    const reply = r.replies[0]!;
    if (reply['ok'] !== true) return [`${what} isn't answered: ${show(reply)}`];
    const sought = stepHashes(reply, l.steps - from + 1, what);
    const states = vehicleStates(reply, l.steps - from + 1, what);
    return firstOf(sought, (h, i) => {
      const k = from + i;
      const fields = fieldDifferences(vehicles[k]!, states[i]!);
      if (h === hashes[k] && !fields.length) return null;
      return `${what}: step ${k}: ${fields.length ? `${BIKE} ${fields.join('; ')}` : `its step hash ${h} isn't the straight run's ${hashes[k]}`}`;
    });
  });
}
