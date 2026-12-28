import { expect } from 'vitest';
import { arr, checkCall, int, obj, onHost, show as show190, str, type JsonObject } from '../190/helpers.ts';
import { readNav } from '../271/graph.ts';
import { graphBytes } from '../271/helpers.ts';
import { assemble } from '../939/wat.ts';
import { DOC, Pool, lockPlay, macOnly, openHub, pieceOf, playtestSpec, putPiece, runCheck, runSeed, shown, word, type Hub, type Obj, type Result } from '../556/helpers.ts';
import { CONTROLS, FLICKS, HERO, PAD, POS, RATE, SEED, STEP, spaceIface, type Graphed, type Level, type V3 } from './fixtures.ts';
import { ASSETS_AT, WRITES_AT, probeText, spaceProgram, type Slot } from './programs.ts';

export { TIMEOUT, logicBin, none, prebuild } from '../190/helpers.ts';
export { lockPlay, macOnly, runSeed, shown, word, type Obj, type Result };

export const DRIVE_PLANTS = {
  worldStick: 'walker-world-stick', neverReplans: 'walker-never-replans', inPiece: 'walker-in-piece', ignoresListing: 'walker-ignores-listing',
  pressesOnce: 'walker-presses-once', byStep: 'walker-jitter-by-step', writesPosition: 'roamer-writes-position',
} as const;

const graphs = new Map<string, Promise<Graphed>>();
export function graphed(level: Level): Promise<Graphed> {
  if (!graphs.has(level.name)) {
    graphs.set(level.name, (async () => {
      const graph = await graphBytes(level.params, level.world);
      const nav = readNav(graph);
      return { level, graph, graphSha: nav.sha, linkKinds: nav.links.map((l) => l.kind) };
    })());
  }
  return graphs.get(level.name)!;
}

type Writes = Record<string, { type: string; count?: number }>;
export function writesOf(g: Graphed): Writes {
  return {
    pos: { type: 'vec3' }, yaw: { type: 'f64' }, alive: { type: 'i32' }, side: { type: 'i32' }, hp: { type: 'i32' },
    rows: { type: 'i32', count: 12 }, count: { type: 'i32' },
    ...((g.level.climbable?.length ?? 0) > 0 ? { open: { type: 'i32', count: Math.max(1, g.linkKinds.length) } } : {}),
  };
}

const layouts = new Map<string, { writes: Record<string, Slot>; pad: number }>();
function layoutOf(writes: Writes): { writes: Record<string, Slot>; pad: number } {
  const key = JSON.stringify(writes);
  const known = layouts.get(key);
  if (known) return known;
  const probe = assemble('probe273', probeText());
  const p: JsonObject = {
    seed: SEED, controls: CONTROLS,
    items: { [HERO]: { kind: 'logic@1', params: { program: probe.sha, writes: writes as unknown as JsonObject, reads: [PAD], step_rate: RATE, budget: { memory: 16 } } } },
    assets: { [probe.sha]: probe.b64 },
  };
  const [reply] = onHost([checkCall(p)]);
  expect(reply!['ok'], `deep-logic check takes this suite's layout probe: ${show190(reply)}`).toBe(true);
  const layout = obj(obj(obj(reply!['items'], 'items')[HERO], `items.${HERO}`)['layout'], 'the probe\'s layout');
  const entries = arr(layout['entries'], 'layout.entries').map((e, k) => {
    const x = obj(e, `layout.entries[${k}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  const pad = entries.find((e) => e.region === 'reads' && e.name === PAD);
  if (!pad) throw Error(`the probe's layout has no reads entry ${PAD}`);
  const out = { writes: Object.fromEntries(entries.filter((e) => e.region === 'writes').map((e) => [e.name, { at: WRITES_AT + e.offset, size: e.size }])), pad: pad.offset };
  expect(Math.max(...Object.values(out.writes).map((w) => w.at + w.size)), 'the writes end before the assets').toBeLessThanOrEqual(ASSETS_AT);
  layouts.set(key, out);
  return out;
}

export interface PieceOf { ignoresStick?: boolean; jumps?: boolean; wallOpen?: boolean; push?: { step: number; by: V3 }; unlisted?: [number, number]; listFrom?: number }
export function spacePiece(g: Graphed, o: PieceOf = {}): JsonObject {
  const writes = writesOf(g);
  const layout = layoutOf(writes);
  const climbable = new Set(g.level.climbable ?? []);
  const boxes = Object.entries(g.level.solids).map(([id, s]) => ({
    min: [s.pos[0] - s.half[0], s.pos[1] - s.half[1], s.pos[2] - s.half[2]] as V3,
    max: [s.pos[0] + s.half[0], s.pos[1] + s.half[1], s.pos[2] + s.half[2]] as V3,
    climb: climbable.has(id),
  }));
  const wallOpen = o.wallOpen ?? true;
  const program = spaceProgram({
    rate: RATE, boxes, start: g.level.start, yaw: g.level.yaw, slots: layout.writes, pad: layout.pad,
    open: climbable.size ? g.linkKinds.map((k) => (k === 'wall' && !wallOpen ? 0 : 1)) : null,
    actions: climbable.size ? 4 : 3, ignoresStick: o.ignoresStick ?? false, jumps: o.jumps ?? true, wallOpen, airJumps: g.level.airJumps ?? 0,
    edge: g.level.edge ?? 0, push: o.push ?? null, unlisted: o.unlisted ?? null, listFrom: o.listFrom ?? 0,
  });
  return {
    seed: SEED, controls: CONTROLS,
    items: { [HERO]: { kind: 'logic@1', params: { program: program.sha, writes: writes as unknown as JsonObject, reads: [PAD], step_rate: RATE, assets: [g.graphSha], budget: { memory: 16 } } } },
    assets: { [program.sha]: program.b64, [g.graphSha]: g.graph.toString('base64') },
  };
}

export interface Kept { piece: string | null; call: Obj; reply: Obj }
export interface Stage { pool: Pool; hub: Hub; plays: Kept[] }
async function opened(n: number, plant?: string): Promise<Stage> {
  const pool = await Pool.open(n, plant ? { plant } : {});
  const plays: Kept[] = [];
  const play = pool.play.bind(pool);
  pool.play = async (run: Obj, piece: string | null = null): Promise<Obj> => {
    const reply = await play(run, piece);
    const { piece: _body, assets: _assets, ...call } = run;
    plays.push({ piece, call, reply });
    return reply;
  };
  return { pool, plays, hub: await openHub(pool) };
}
let clean: Promise<Stage> | undefined;
export function stage(): Promise<Stage> {
  macOnly();
  return (clean ??= opened(2));
}
const plantedStages = new Map<string, Promise<Stage>>();
export async function planted(plant: string): Promise<Stage> {
  macOnly();
  if (!plantedStages.has(plant)) plantedStages.set(plant, opened(1, plant));
  try {
    return await plantedStages.get(plant)!;
  } catch (e) {
    return expect.fail(`the replica takes the plant ${plant} (DEEP_DRIVE_PLANT, the env-plants build): ${String((e as Error)?.message ?? e).slice(0, 400)}`);
  }
}
export async function freshReplica(): Promise<Pool> {
  macOnly();
  return Pool.open(1);
}

const docs = Object.values(DOC);
const kept = new Map<string, string>();
export async function keep(level: Level, o: PieceOf = {}): Promise<{ at: string; g: Graphed }> {
  const g = await graphed(level);
  const key = JSON.stringify([level.name, o]);
  const known = kept.get(key);
  if (known) return { at: known, g };
  expect(kept.size, 'this file keeps at most as many pieces as the hub\'s grant names documents').toBeLessThan(docs.length);
  const at = putPiece(docs[kept.size]!, spacePiece(g, o));
  kept.set(key, at);
  return { at, g };
}

export const locked = async (g: Graphed, o: { pos?: string; grid?: boolean } = {}): Promise<Obj> => lockPlay(spaceIface(g, o));
export const playtest = (s: Stage, input: Obj): Promise<Result> => runCheck(s.hub, playtestSpec(input));

export interface RunPlay { i: number; seed: number; run: Kept; replay: Kept | undefined }
export function runsOf(s: Stage, at: string, from: number, runs: number, kind = 'walker'): RunPlay[] {
  const plays = s.plays.slice(from);
  return Array.from({ length: runs }, (_, i) => runSeed(SEED, i)).flatMap((seed, i) => {
    const run = plays.find((p) => p.piece === at && p.call['seed'] === seed && p.call['bot'] && kind in p.call['bot'] && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
    const replay = plays.find((p) => p.piece === at && p.call['seed'] === seed && !p.call['bot'] && Array.isArray(p.call['track']) && p.reply['ok'] === true);
    return run ? [{ i, seed, run, replay }] : [];
  });
}
export const stepped = (s: Stage, from: number): Kept[] => s.plays.slice(from).filter((p) => p.reply['ok'] === true && Number(p.reply['steps']) > 0);

export const botEntries = (reply: Obj): Obj[] => ((reply['entries'] as Obj[] | undefined) ?? []).filter((e) => e['writer'] === 'bot');
export const stepOfEntry = (e: Obj): number => Math.round(Number(e['t']) / STEP);
export const isMove = (e: Obj): boolean => e['control'] === PAD && e['value']?.['stick'] === 'left';
export const isLook = (e: Obj): boolean => e['control'] === PAD && typeof e['value']?.['dx'] === 'number';
export const isPressOf = (index: number) => (e: Obj): boolean => e['control'] === PAD && e['value']?.['action'] === index;
export const positions = (reply: Obj): V3[] => ((reply['values']?.[POS] as unknown[] | undefined) ?? []).map((v) => (Array.isArray(v) && Array.isArray(v[0]) ? (v[0] as V3) : (v as V3)));

export function policyOf(entries: Obj[]): Obj {
  const names = Object.keys((CONTROLS[PAD] as Obj)['actions']);
  const keys = entries.map((e) => [Number(e['t']) / FLICKS, isMove(e) ? { stick: 'left', x: e['value']['x'], y: e['value']['y'] } : isLook(e) ? { dx: e['value']['dx'], dy: e['value']['dy'] } : names[e['value']['action']]]);
  return { policy: { keys: { [PAD]: keys } } };
}
export async function ownPlay(pool: Pool, at: string, run: Obj): Promise<Obj> {
  const reply = await pool.play({ ...run, piece: pieceOf(at) });
  expect(reply['ok'], `this suite's own play of ${at} answers ok: ${JSON.stringify(reply['error'] ?? reply).slice(0, 600)}`).toBe(true);
  return reply;
}

export function refusedBeforeAnyRun(r: Result, s: Stage, from: number, what: string): string {
  expect(r.outcome, `${what} doesn't pass: ${shown(r)}`).not.toBe('passed');
  expect(r.testsRun, `${what} counts no run: ${shown(r)}`).toBe(0);
  expect(stepped(s, from).map((p) => p.call['seed']), `${what}: no replica call played a step`).toEqual([]);
  expect(r.failures.length, `${what} says why: ${shown(r)}`).toBeGreaterThan(0);
  return r.failures.map((f) => f.message).join(' | ');
}
export function goalMissed(r: Result, goal: string, what: string): string {
  const f = r.failures.find((x) => x.message.startsWith('playtest.goal_missed') && word(goal).test(x.message));
  expect(f, `${what} fails playtest.goal_missed, naming ${goal}: ${shown(r)}`).toBeDefined();
  return f!.message;
}

export const inBox = (p: readonly number[], b: { min: V3; max: V3 }): boolean => p.every((v, k) => v >= b.min[k]! && v <= b.max[k]!);
export const firstIn = (xs: readonly V3[], b: { min: V3; max: V3 }): number => xs.findIndex((p) => inBox(p, b));

const apart = (a: readonly number[], b: readonly number[]): number => Math.sqrt(a.reduce((s, v, k) => s + (v - (b[k] ?? 0)) ** 2, 0));
export function stuckOf(pos: readonly (readonly number[])[], by: number, within: number): { from: number; at: number } | undefined {
  let anchor = 0;
  for (let k = 1; k < pos.length; k++) {
    if (apart(pos[k]!, pos[anchor]!) >= by) anchor = k;
    else if (k - anchor >= within) return { from: anchor, at: k };
  }
  return undefined;
}
export function stuckNamed(r: Result, run: number, pos: readonly V3[], by: number, within: number): string[] {
  const stuck = stuckOf(pos, by, within);
  if (!stuck) return [`run ${run}: its unit never stays within ${by} m for ${within} steps`];
  const f = r.failures.find((y) => y.test === `bot 0 run ${run}` && y.message.startsWith('playtest.stuck'));
  if (!f) return [`run ${run} doesn't fail playtest.stuck: ${shown(r).slice(0, 600)}`];
  return word(`step ${stuck.from}`).test(f.message) ? [] : [`run ${run}'s playtest.stuck doesn't name step ${stuck.from}, where its unit last moved: ${f.message}`];
}

export const fuelTotals = (fuel: Record<string, readonly number[]> | undefined): number[] => {
  const lists = Object.values(fuel ?? {});
  const n = Math.max(0, ...lists.map((l) => l.length));
  return Array.from({ length: n }, (_, k) => lists.reduce((s, l) => s + (l[k] ?? 0), 0));
};
export function fuelDiffering(run: Record<string, readonly number[]> | undefined, policy: Record<string, readonly number[]> | undefined): string[] {
  const [a, b] = [fuelTotals(run), fuelTotals(policy)];
  if (!a.length || !b.length) return [`the plays answer logic fuel at ${a.length} and ${b.length} steps, so none can be compared`];
  if (a.length !== b.length) return [`the walker's run answers logic fuel at ${a.length} steps, and the policy bot's play at ${b.length}`];
  const k = a.findIndex((v, j) => v !== b[j]);
  return k < 0 ? [] : [`the walker's run takes ${a[k]} logic fuel at step ${k}, where a policy bot sending the same entries takes ${b[k]}`];
}
export function crossingDiffering(onTime: readonly boolean[], late: readonly boolean[]): string[] {
  if (onTime.length !== late.length) return [`${onTime.length} runs are read on the piece and ${late.length} on its twin whose first entry is 1 step later`];
  const i = onTime.findIndex((v, k) => v !== late[k]);
  const says = (v: boolean): string => (v ? 'crosses' : 'does not cross');
  return i < 0 ? [] : [`run ${i} ${says(onTime[i]!)} the pit on the piece and ${says(late[i]!)} it when the piece's first entry shifts 1 step later`];
}
export function entriesStampedIn(entries: readonly Obj[], from: number, to: number, is: (e: Obj) => boolean): string[] {
  return entries.filter((e) => is(e) && stepOfEntry(e) >= from && stepOfEntry(e) <= to).map((e) => `the walker's move entry ${JSON.stringify(e['value'])} stamped at step ${stepOfEntry(e)}, while the piece listed no move row`);
}
export function distanceToRoute(p: readonly number[], route: readonly V3[]): number {
  let best = Infinity;
  for (let k = 0; k + 1 < route.length; k++) {
    const [a, b] = [route[k]!, route[k + 1]!];
    const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
    const len2 = dx * dx + dz * dz;
    const t = len2 ? Math.max(0, Math.min(1, ((p[0]! - a[0]) * dx + (p[2]! - a[2]) * dz) / len2)) : 0;
    best = Math.min(best, Math.hypot(p[0]! - (a[0] + t * dx), p[2]! - (a[2] + t * dz)));
  }
  return best;
}

export interface Finding { run: string; seed?: number; kind: string; step?: number; cell?: number[]; nodes?: number[]; track: Obj[] }
export function findingsOf(r: Result): Finding[] {
  const list = (r as unknown as { roamer?: unknown }).roamer;
  expect(Array.isArray(list), `the playtest's result lists the roamer's findings in roamer: ${shown(r)}`).toBe(true);
  return list as Finding[];
}
