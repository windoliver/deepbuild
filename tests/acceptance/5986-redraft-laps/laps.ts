import { expect } from 'vitest';
import { arr, checkCall, int, obj, onHost, show, str, type JsonObject } from '../190/helpers.ts';
import { MASS as CAR_MASS } from '../251/helpers.ts';
import { DOC, Pool, lockPlay, macOnly, openHub, shown, type Obj } from '../556/helpers.ts';
import {
  BRAKE_N, CONTROLS, DRIVE_N, G, GATE_NAMES, LINE, OVAL_GATES, PAD, RACE, RATE as LOGIC_RATE, SEED, STUCK, WORLD, WORLD_READS,
  curveItem, driver, gateGoal, ovalLine, vehicleIface, type V3,
} from '../923/fixtures.ts';
import { bendThird, lapsOf, playtest, positions, runsOf, type Stage } from '../923/helpers.ts';
import { WRITES_AT, probeText, raceProgram, type Slot } from '../923/programs.ts';
import { assemble } from '../939/wat.ts';
import { BIKE, BIKE_MASS, STEP_RATE } from '../5986/laps/bike.ts';
import { ovalWorld, type Laps, type Replayed, type Ride } from '../5986/laps/helpers.ts';

export const AC = { 5: '#5986.9682f8d1', 6: '#5986.0e4d4f58', 7: '#5986.d182e3ea' } as const;

const LOOK_AHEAD = 12;
const OVAL_LAPS = 3;
const LAP_SPAN = 120;
const LEAN_WITHIN = 1;
const PER_LOGIC_STEP = STEP_RATE / LOGIC_RATE;
const LEAN_READ = `${WORLD}.${BIKE}.lean`;
const LEAN_VALUE = `${RACE}.lean`;
const DEG = 180 / Math.PI;

const WRITES: JsonObject = {
  pos: { type: 'vec3' }, yaw: { type: 'f64' }, speed: { type: 'f64' }, alive: { type: 'i32' }, lap: { type: 'i32' },
  rows: { type: 'i32', count: 9 }, count: { type: 'i32' }, lean: { type: 'f64' },
};
const readsOf = (ride: Ride): string[] => [PAD, ...WORLD_READS, ...(ride === 'balanced' ? [LEAN_READ] : [])];
const pieceOf = (program: string, ride: Ride, fires: JsonObject | string[]): JsonObject => ({
  kind: 'logic@1', params: { program, writes: WRITES, reads: readsOf(ride), fires: { [WORLD]: fires }, step_rate: LOGIC_RATE, budget: { memory: 16 } },
});

function placesOf(ride: Ride): { writes: Record<string, Slot>; read: (name: string) => number } {
  const probe = assemble('probe5986relaps', probeText());
  const [reply] = onHost([checkCall({
    seed: SEED, controls: CONTROLS, world_reads: readsOf(ride).slice(1), assets: { [probe.sha]: probe.b64 },
    items: { [RACE]: pieceOf(probe.sha, ride, { brake: ['force'], drive: ['force'], steer: ['angle'] }) },
  })]);
  expect(reply!['ok'], `deep-logic check takes the piece's reads, ${readsOf(ride).join(', ')}: ${show(reply)}`).toBe(true);
  const layout = obj(obj(obj(reply!['items'], 'items')[RACE], `items.${RACE}`)['layout'], 'the piece\'s layout');
  const entries = arr(layout['entries'], 'layout.entries').map((e) => obj(e, 'a layout entry'));
  const writes = entries.filter((e) => e['region'] === 'writes').map((e) => [str(e['name'], 'name'), { at: WRITES_AT + int(e['offset'], 'offset'), size: int(e['size'], 'size') }] as const);
  return {
    writes: Object.fromEntries(writes),
    read: (name) => int(entries.find((e) => e['region'] === 'reads' && e['name'] === name)?.['offset'], `the offset of the read ${name}`),
  };
}

function swapOnce(text: string, from: string, to: string): string {
  expect(text.split(from).length - 1, `the oval's program holds ${from} once`).toBe(1);
  return text.replace(from, to);
}
const forceOnTheBike = (text: string, force: number): string => swapOnce(text, `(f64.const ${force.toFixed(1)})`, `(f64.const ${((force * BIKE_MASS) / CAR_MASS).toFixed(1)})`);

function bikeProgram(ride: Ride): string {
  const { writes, read } = placesOf(ride);
  const [pos, yaw, speed] = WORLD_READS.map(read) as [number, number, number];
  const text = [DRIVE_N, BRAKE_N].reduce(forceOnTheBike, raceProgram({ gates: OVAL_GATES, writes, reads: { pad: read(PAD), pos, yaw, speed }, ignoresSteer: false, lapRule: 'gates' }));
  if (ride !== 'balanced') return text;
  const alive = `(i32.store (i32.const ${writes['alive']!.at}) (i32.const 1))`;
  return swapOnce(text, alive, `${alive}\n    (f64.store (i32.const ${writes['lean']!.at}) (f64.load (i32.const ${read(LEAN_READ)})))`);
}

async function rideTheOval(ride: Ride): Promise<Laps> {
  macOnly();
  const world = ovalWorld(ride);
  const program = assemble(`race5986relaps_${ride === 'balanced' ? 'balanced' : 'held'}`, bikeProgram(ride));
  const piece = {
    document: {
      seed: SEED, controls: CONTROLS, worlds: { [WORLD]: world },
      items: { [RACE]: pieceOf(program.sha, ride, ['brake', 'drive', 'steer']), [LINE]: curveItem(ovalLine()) },
    },
    assets: { [program.sha]: program.b64 },
  };
  const at = `${Object.values(DOC)[0]!}@1`;
  const pool = await Pool.open(1);
  const plays: Stage['plays'] = [];
  const hub = async ({ call: _call, piece: asked, ...rest }: Obj): Promise<Obj> => {
    if (asked !== at) return { ok: false, error: { code: 'refused', message: `no piece ${String(asked)} in this test's hub` } };
    const call: Obj = { ...rest, values: [...((rest['values'] as string[] | undefined) ?? []), LEAN_VALUE] };
    const reply = await pool.play({ ...call, ...piece }, at);
    plays.push({ piece: at, call, reply });
    return reply;
  };
  const stage: Stage = { pool, plays, hub: await openHub({ hub } as unknown as Pool) };
  const result = await playtest(stage, {
    piece: at, bots: [driver({ look_ahead: LOOK_AHEAD })], runs: 1, seed: SEED, span: LAP_SPAN, stuck: STUCK,
    goals: [gateGoal('three_laps', GATE_NAMES, OVAL_LAPS, { each: true })], play: await lockPlay(vehicleIface(OVAL_GATES)),
  });
  const [played] = runsOf(stage, at, 0, 1);
  expect(played, `the replica played the driver on the bike ${ride}: ${shown(result)}`).toBeDefined();
  const { reply } = played!.run;
  const pos = positions(reply);
  const passed = lapsOf(pos, OVAL_GATES);
  const steps = PER_LOGIC_STEP * (passed.ends[OVAL_LAPS - 1] ?? pos.length - 1);
  const track = ((reply['tracks']?.[WORLD] as JsonObject[] | undefined) ?? []).filter((e) => Number(e['step']) < steps);
  expect(track.length, 'the replica gives the inputs the driver\'s piece fired into the world').toBeGreaterThan(0);
  const lean = ((reply['values']?.[LEAN_VALUE] as unknown[] | undefined) ?? []).map((v) => Number(Array.isArray(v) ? v[0] : v));
  return { ride, world, track, steps, laps: passed.ends.length, next: passed.next, pos, lean, result };
}
const ridden = new Map<Ride, Promise<Laps>>();
export function driverLaps(ride: Ride): Promise<Laps> {
  if (!ridden.has(ride)) ridden.set(ride, rideTheOval(ride));
  return ridden.get(ride)!;
}

export function curveRidden(path: readonly V3[], from: number, to: number): { length: number; turnedLeft: number; speed: number } {
  const heading = (k: number): number => Math.atan2(path[k + 1]![0] - path[k - 1]![0], path[k + 1]![2] - path[k - 1]![2]);
  const turned = heading(to) - heading(from);
  let length = 0;
  for (let k = from; k < to; k++) length += Math.hypot(path[k + 1]![0] - path[k]![0], path[k + 1]![2] - path[k]![2]);
  return { length, turnedLeft: Math.atan2(Math.sin(turned), Math.cos(turned)), speed: (length * STEP_RATE) / (to - from) };
}

interface MiddleThird { bend: 'top' | 'bottom'; from: number; to: number }
function middleThirds(path: readonly V3[]): MiddleThird[] {
  const out: MiddleThird[] = [];
  path.forEach((p, k) => {
    const bend = bendThird(p);
    const last = out[out.length - 1];
    if (bend && last?.bend === bend && last.to === k - 1) last.to = k;
    else if (bend) out.push({ bend, from: k, to: k });
  });
  return out.filter((t) => t.from > 0 && t.to < path.length - 1);
}

export function bendFailures(r: Replayed): string[] {
  const path = r.states.map((s) => s.pos);
  const seen = { top: 0, bottom: 0 };
  const wrong = middleThirds(path).flatMap(({ bend, from, to }) => {
    seen[bend] += 1;
    const { length, turnedLeft, speed } = curveRidden(path, from, to);
    const want = Math.atan((speed ** 2 * turnedLeft) / (G * length)) * DEG;
    const leans = r.lean.slice(from, to + 1);
    const lean = leans.reduce((a, b) => a + b, 0) / leans.length;
    if (Math.abs(lean - want) <= LEAN_WITHIN) return [];
    return [`the ${bend} bend of lap ${seen[bend]} (steps ${from} to ${to}): the lean of ${BIKE} reads ${lean.toFixed(2)}° (from ${Math.min(...leans).toFixed(2)}° to ${Math.max(...leans).toFixed(2)}°), not ${want.toFixed(2)}° at ${speed.toFixed(2)} m/s on a curve of ${(length / Math.abs(turnedLeft)).toFixed(2)} m`];
  });
  return [...(seen.top === OVAL_LAPS && seen.bottom === OVAL_LAPS ? [] : [`the ride passes the top bend's middle third ${seen.top} times and the bottom one's ${seen.bottom}, not ${OVAL_LAPS} each`]), ...wrong];
}
