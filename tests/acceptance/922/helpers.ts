import { expect } from 'vitest';
import { arr, checkCall, int, obj, onHost, show as show190, str, type JsonObject } from '../190/helpers.ts';
import { readNav } from '../271/graph.ts';
import { worldOf, type Solid } from '../271/level.ts';
import { outputsOf, SHAPES_OUTPUT } from '../272/helpers.ts';
import { readShapes } from '../272/shapes.ts';
import { ownPlay, planted, playtest, stage, type Kept, type Stage } from '../273/helpers.ts';
import { ASSETS_AT, WRITES_AT, probeText } from '../273/programs.ts';
import { DOC, lockPlay, putPiece, runSeed, scalar, word, type Obj } from '../556/helpers.ts';
import { assemble } from '../939/wat.ts';
import {
  ARENA, CENTRE, CONTROLS, EYE, FIRE_INDEX, FLICKS, FOV, NAV_PARAMS, PAD, PATH, RANGE, ROWS, SEED, arenaIface, type Arena, type Baked, type V3,
} from './fixtures.ts';
import { arenaProgram, type Slot } from './programs.ts';

export { TIMEOUT, logicBin, none, prebuild } from '../190/helpers.ts';
export { refusedBeforeAnyRun, shown } from '../273/helpers.ts';
export { lockPlay, ownPlay, planted, playtest, runSeed, stage, word, type Obj, type Stage };

export const DRIVE_PLANTS = {
  skipsSight: 'fighter-skips-sight', reactionInSteps: 'fighter-reaction-in-steps', errorByStep: 'fighter-error-by-step', ignoresListing: 'fighter-ignores-listing',
} as const;

const bakes = new Map<string, Promise<{ graph: Buffer; shapes: Buffer }>>();
const bakeOf = (solids: Record<string, Solid>): Promise<{ graph: Buffer; shapes: Buffer }> => {
  const key = JSON.stringify(solids);
  if (!bakes.has(key)) bakes.set(key, outputsOf(NAV_PARAMS, worldOf(solids)).then((o) => ({ graph: o['graph']!, shapes: o[SHAPES_OUTPUT]! })));
  return bakes.get(key)!;
};
export async function baked(arena: Arena): Promise<Baked> {
  const { graph } = await bakeOf(arena.solids);
  const { shapes } = await bakeOf(arena.sightFrom ?? arena.solids);
  const nav = readNav(graph);
  const sight = readShapes(shapes);
  return { arena, graph, graphSha: nav.sha, source: nav.source, shapes, shapesSha: sight.sha, shapesSource: sight.source };
}

const unitsOf = (a: Arena): number => 1 + Math.max(...a.waves);
function writesOf(a: Arena): JsonObject {
  const n = unitsOf(a);
  return {
    pos: { type: 'vec3', count: n }, yaw: { type: 'f64', count: n }, alive: { type: 'i32', count: n }, side: { type: 'i32', count: n }, hp: { type: 'i32', count: n },
    rows: { type: 'i32', count: 3 * ROWS }, count: { type: 'i32' }, wave: { type: 'i32' }, enemies_alive: { type: 'i32' }, shots: { type: 'i32' }, shot_yaw: { type: 'f64' },
  };
}
function layoutOf(a: Arena, writes: JsonObject): { slots: Record<string, Slot>; pad: number } {
  const probe = assemble('probe922', probeText());
  const p: JsonObject = {
    seed: SEED, controls: CONTROLS,
    items: { [ARENA]: { kind: 'logic@1', params: { program: probe.sha, writes, reads: [PAD], step_rate: a.rate, budget: { memory: 16 } } } },
    assets: { [probe.sha]: probe.b64 },
  };
  const [reply] = onHost([checkCall(p)]);
  expect(reply!['ok'], `deep-logic check takes this suite's layout probe: ${show190(reply)}`).toBe(true);
  const layout = obj(obj(obj(reply!['items'], 'items')[ARENA], `items.${ARENA}`)['layout'], 'the probe\'s layout');
  const entries = arr(layout['entries'], 'layout.entries').map((e, k) => {
    const x = obj(e, `layout.entries[${k}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  const pad = entries.find((e) => e.region === 'reads' && e.name === PAD);
  if (!pad) throw Error(`the probe's layout has no reads entry ${PAD}`);
  const slots = Object.fromEntries(entries.filter((e) => e.region === 'writes').map((e) => [e.name, { at: WRITES_AT + e.offset, size: e.size }]));
  expect(Math.max(...Object.values(slots).map((w) => w.at + w.size)), 'the writes end before the assets').toBeLessThanOrEqual(ASSETS_AT);
  return { slots, pad: pad.offset };
}

export function arenaPiece(b: Baked): JsonObject {
  const writes = writesOf(b.arena);
  const program = arenaProgram({ arena: b.arena, units: unitsOf(b.arena), ...layoutOf(b.arena, writes) });
  return {
    seed: SEED, controls: CONTROLS,
    items: { [ARENA]: { kind: 'logic@1', params: { program: program.sha, writes, reads: [PAD], step_rate: b.arena.rate, assets: [b.graphSha, b.shapesSha], budget: { memory: 16 } } } },
    assets: { [program.sha]: program.b64, [b.graphSha]: b.graph.toString('base64'), [b.shapesSha]: b.shapes.toString('base64') },
  };
}

const docs = Object.values(DOC);
const kept = new Map<string, string>();
export async function keep(arena: Arena): Promise<{ at: string; b: Baked }> {
  const b = await baked(arena);
  const key = JSON.stringify(arena);
  const known = kept.get(key);
  if (known) return { at: known, b };
  expect(kept.size, 'this file keeps at most as many pieces as the hub\'s grant names documents').toBeLessThan(docs.length);
  const at = putPiece(docs[kept.size]!, arenaPiece(b));
  kept.set(key, at);
  return { at, b };
}
export const locked = (b: Baked, o: { fire?: boolean } = {}): Promise<Obj> => lockPlay(arenaIface(b, o));

export interface RunPlay { i: number; seed: number; run: Kept; replay: Kept | undefined }
export function fighterRuns(s: Stage, at: string, from: number, runs: number, reaction?: number): RunPlay[] {
  const plays = s.plays.slice(from);
  const mine = (p: Kept): boolean => p.piece === at && !!p.call['bot']?.['fighter'] && (reaction === undefined || p.call['bot']['fighter']['reaction'] === reaction);
  return Array.from({ length: runs }, (_, i) => runSeed(SEED, i)).flatMap((seed, i) => {
    const run = plays.find((p) => mine(p) && p.call['seed'] === seed && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
    const replay = plays.find((p) => p.piece === at && p.call['seed'] === seed && !p.call['bot'] && Array.isArray(p.call['track']) && p.reply['ok'] === true);
    return run ? [{ i, seed, run, replay }] : [];
  });
}

export const botEntries = (reply: Obj): Obj[] => ((reply['entries'] as Obj[] | undefined) ?? []).filter((e) => e['writer'] === 'bot');
export const isFire = (e: Obj): boolean => e['control'] === PAD && e['value']?.['action'] === FIRE_INDEX;
export const isMove = (e: Obj): boolean => e['control'] === PAD && e['value']?.['stick'] === 'left';
export const isLook = (e: Obj): boolean => e['control'] === PAD && typeof e['value']?.['dx'] === 'number';
export const stampOf = (e: Obj, rate: number): number => Math.round((Number(e['t']) * rate) / FLICKS);
export const fireStamps = (reply: Obj, rate: number): number[] => botEntries(reply).filter(isFire).map((e) => stampOf(e, rate));

export interface State { pos: V3[][]; yaw: number[]; alive: number[][]; shots: number[]; shotYaw: number[]; wave: number[]; enemiesAlive: number[] }
const rowsOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : [v]);
const series = (reply: Obj, path: string): unknown[] => ((reply['values']?.[path] as unknown[] | undefined) ?? []);
export function stateOfReply(reply: Obj): State {
  return {
    pos: series(reply, PATH.pos).map((v) => rowsOf(v) as V3[]),
    yaw: series(reply, PATH.yaw).map(scalar),
    alive: series(reply, PATH.alive).map((v) => rowsOf(v).map(Number)),
    shots: series(reply, PATH.shots).map(scalar),
    shotYaw: series(reply, PATH.shotYaw).map(scalar),
    wave: series(reply, PATH.wave).map(scalar),
    enemiesAlive: series(reply, PATH.enemiesAlive).map(scalar),
  };
}
export async function stateOf(s: Stage, at: string, x: RunPlay): Promise<State> {
  const reply = await ownPlay(s.pool, at, { seed: x.seed, span: { steps: Number(x.run.reply['steps']) }, track: x.run.reply['entries'], values: Object.values(PATH), frames: [] });
  const st = stateOfReply(reply);
  expect(st.pos.length, `this suite's replay of run ${x.i} reads the arena's positions at each of its ${x.run.reply['steps']} steps`).toBe(Number(x.run.reply['steps']));
  return st;
}
export const won = (reply: Obj): boolean => {
  const st = stateOfReply(reply);
  return st.wave.some((w, k) => w >= 3 && st.enemiesAlive[k] === 0);
};

export const wrap = (deg: number): number => {
  const d = (((deg % 360) + 360) % 360);
  return d > 180 ? d - 360 : d;
};
const bearing = (from: readonly number[], to: readonly number[]): number => (Math.atan2(to[0]! - from[0]!, to[2]! - from[2]!) * 180) / Math.PI;
function segmentMeets(p: V3, q: V3, s: Solid): boolean {
  let [lo, hi] = [0, 1];
  for (let k = 0; k < 3; k++) {
    const [a, b] = [s.pos[k]! - s.half[k]!, s.pos[k]! + s.half[k]!];
    const d = q[k]! - p[k]!;
    if (Math.abs(d) < 1e-12) {
      if (p[k]! < a || p[k]! > b) return false;
      continue;
    }
    const [t1, t2] = [(a - p[k]!) / d, (b - p[k]!) / d];
    lo = Math.max(lo, Math.min(t1, t2));
    hi = Math.min(hi, Math.max(t1, t2));
    if (lo > hi) return false;
  }
  return true;
}
export const eyeOf = (p: V3): V3 => [p[0], p[1] + EYE, p[2]];
export const centreOf = (p: V3): V3 => [p[0], p[1] + CENTRE, p[2]];
export const blockedAt = (st: State, k: number, solids: Record<string, Solid>, enemy = 1): boolean =>
  Object.values(solids).some((s) => segmentMeets(eyeOf(st.pos[k]![0]!), centreOf(st.pos[k]![enemy]!), s));
export function visibleAt(st: State, k: number, solids: Record<string, Solid>, enemy = 1): boolean {
  const [me, them] = [st.pos[k]![0]!, st.pos[k]![enemy]!];
  return st.alive[k]![enemy] === 1 && !blockedAt(st, k, solids, enemy) && Math.abs(wrap(bearing(me, them) - st.yaw[k]!)) <= FOV / 2 && Math.hypot(them[0] - me[0], them[2] - me[2]) <= RANGE;
}

export function firesThroughWall(i: number, reply: Obj, st: State, rate: number, solids: Record<string, Solid>): string[] {
  return fireStamps(reply, rate).filter((s) => blockedAt(st, s - 1, solids)).map((s) => `run ${i}: the fire entry stamped at step ${s} was chosen at step ${s - 1}, where the segment from the fighter's eye to the enemy's centre meets the wall`);
}
export function reactionEarly(i: number, reply: Obj, st: State, rate: number, solids: Record<string, Solid>, reaction: number): string[] {
  const seen = st.pos.findIndex((_, k) => visibleAt(st, k, solids));
  const [stamp] = fireStamps(reply, rate);
  if (seen < 0 || stamp === undefined) return [`run ${i}: the enemy is first visible at step ${seen} and the fighter's first fire entry is stamped at step ${stamp ?? 'none'}`];
  const need = Math.ceil(reaction * rate - 1e-9);
  const chosen = stamp - 1;
  return chosen - seen >= need ? [] : [`run ${i}: the first fire entry was chosen at step ${chosen}, ${chosen - seen} steps after the enemy was first visible at step ${seen}, sooner than the ${need} steps ${reaction} s takes at ${rate} Hz`];
}

export interface Shot { n: number; step: number; error: number }
export function shotsOf(st: State): Shot[] {
  return st.shots.flatMap((count, k) => {
    const before = k === 0 ? 0 : st.shots[k - 1]!;
    return count > before ? [{ n: before, step: k, error: wrap(st.shotYaw[k]! - bearing(st.pos[k]![0]!, st.pos[k]![1]!)) }] : [];
  });
}
export function errorsDiffering(onTime: Shot[][], late: Shot[][], shots: number): string[] {
  for (let i = 0; i < onTime.length; i++) {
    for (let n = 0; n < shots; n++) {
      const [a, b] = [onTime[i]![n], late[i]![n]];
      if (!a || !b || Math.abs(a.error - b.error) > 1e-9) return [`shot ${n} of run ${i}: its yaw error is ${a?.error ?? 'none'}° on the piece and ${b?.error ?? 'none'}° when the piece's first entry shifts one step later`];
    }
  }
  return [];
}

export function firesStampedIn(reply: Obj, rate: number, from: number, to: number): string[] {
  return botEntries(reply).filter((e) => isFire(e) && stampOf(e, rate) >= from && stampOf(e, rate) <= to)
    .map((e) => `the fighter's fire entry ${JSON.stringify(e['value'])} stamped at step ${stampOf(e, rate)}, while the piece listed no fire row`);
}

export function policyOf(entries: Obj[]): Obj {
  const names = Object.keys((CONTROLS[PAD] as Obj)['actions']);
  const keys = entries.map((e) => [Number(e['t']) / FLICKS, isMove(e) ? { stick: 'left', x: e['value']['x'], y: e['value']['y'] } : isLook(e) ? { dx: e['value']['dx'], dy: e['value']['dy'] } : names[e['value']['action']]]);
  return { policy: { keys: { [PAD]: keys } } };
}
const fuelTotals = (fuel: Record<string, readonly number[]> | undefined): number[] => {
  const lists = Object.values(fuel ?? {});
  const n = Math.max(0, ...lists.map((l) => l.length));
  return Array.from({ length: n }, (_, k) => lists.reduce((sum, l) => sum + (l[k] ?? 0), 0));
};
export function fuelDiffering(run: Record<string, readonly number[]> | undefined, policy: Record<string, readonly number[]> | undefined): string[] {
  const [a, b] = [fuelTotals(run), fuelTotals(policy)];
  if (!a.length || a.length !== b.length) return [`the fighter's run answers logic fuel at ${a.length} steps, and the policy bot's play at ${b.length}`];
  const k = a.findIndex((v, j) => v !== b[j]);
  return k < 0 ? [] : [`the fighter's run takes ${a[k]} logic fuel at step ${k}, where a policy bot sending the same entries takes ${b[k]}`];
}
