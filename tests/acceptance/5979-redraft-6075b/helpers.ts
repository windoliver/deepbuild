import { expect } from 'vitest';
import { arr, checkCall, int, obj, onHost, show as show190, str, type JsonObject } from '../190/helpers.ts';
import { readNav } from '../271/graph.ts';
import { graphBytes } from '../271/helpers.ts';
import { assemble } from '../939/wat.ts';
import { DOC, Pool, lockPlay, openHub, playtestSpec, runCheck, runSeed, shown, word, type Hub, type Obj, type Result } from '../556/helpers.ts';
import {
  CONTROLS, GATE_NAMES, HERO, LINE, NAV_PARAMS, PAD, POS, RATE, SEED, STEP, WORLD, WORLD_READS, curveItem, levelWorld, loopLine, rideIface,
  type Box3, type V3,
} from './fixtures.ts';
import { ASSETS_AT, FIRED_IN_ORDER, OWN_AT, READS_AT, WRITES_AT, probeText, rideProgram, type RideProgram } from './programs.ts';

export { TIMEOUT, logicBin, none, prebuild } from '../190/helpers.ts';
export { shown, word, type Obj, type Result };

const WRITES: JsonObject = {
  pos: { type: 'vec3' }, yaw: { type: 'f64' }, alive: { type: 'i32' }, side: { type: 'i32' }, hp: { type: 'i32' },
  seated: { type: 'i32' }, at: { type: 'vec3' }, rows: { type: 'i32', count: 21 }, count: { type: 'i32' },
};
const FIRES_EXPANDED: JsonObject = {
  [WORLD]: { move: ['velocity.0', 'velocity.1', 'velocity.2'], board: [], leave: [], drive: ['force'], brake: ['force'], steer: ['angle'] },
};
const FIRES: JsonObject = { [WORLD]: FIRED_IN_ORDER };
const READS = [PAD, ...WORLD_READS];

let layout: RideProgram | undefined;
function layoutOf(): RideProgram {
  if (layout) return layout;
  const probe = assemble('probe5979', probeText());
  const p: JsonObject = {
    seed: SEED, controls: CONTROLS, world_reads: WORLD_READS,
    items: { [HERO]: { kind: 'logic@1', params: { program: probe.sha, writes: WRITES, reads: READS, fires: FIRES_EXPANDED, step_rate: RATE, budget: { memory: 16 } } } },
    assets: { [probe.sha]: probe.b64 },
  };
  const [reply] = onHost([checkCall(p)]);
  expect(reply!['ok'], `deep-logic check takes this suite's layout probe, its world reads and its fires: ${show190(reply)}`).toBe(true);
  const l = obj(obj(obj(reply!['items'], 'items')[HERO], `items.${HERO}`)['layout'], 'the probe\'s layout');
  const entries = arr(l['entries'], 'layout.entries').map((e, k) => {
    const x = obj(e, `layout.entries[${k}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  const reads = entries.filter((e) => e.region === 'reads');
  const read = (name: string, size: number): number => {
    const e = reads.find((x) => x.name === name);
    if (!e) throw Error(`the probe's layout has no reads entry ${name}: ${JSON.stringify(entries)}`);
    expect(e.size, `the read ${name} takes ${size} bytes`).toBeGreaterThanOrEqual(size);
    return e.offset;
  };
  expect(READS_AT + Math.max(...reads.map((e) => e.offset + e.size)), 'the reads end before the program\'s own region').toBeLessThanOrEqual(OWN_AT);
  const writes = Object.fromEntries(entries.filter((e) => e.region === 'writes').map((e) => [e.name, { at: WRITES_AT + e.offset, size: e.size }]));
  expect([writes['pos']?.size, writes['at']?.size, writes['seated']?.size], 'pos and at are three f64 each and seated one i32').toEqual([24, 24, 4]);
  expect(Math.max(...Object.values(writes).map((x) => x.at + x.size)), 'the writes end before the assets').toBeLessThanOrEqual(ASSETS_AT);
  layout = { writes, reads: { pad: read(PAD, 16), walkerPos: read(WORLD_READS[0]!, 24), seated: read(WORLD_READS[1]!, 8), carPos: read(WORLD_READS[2]!, 24), carYaw: read(WORLD_READS[3]!, 8) } };
  return layout;
}

export interface Level { document: JsonObject; assets: JsonObject; navSha: string }
let level: Promise<Level> | undefined;
export function fixtureLevel(): Promise<Level> {
  return (level ??= (async () => {
    const world = levelWorld();
    const graph = await graphBytes(NAV_PARAMS, world);
    const navSha = readNav(graph).sha;
    const program = assemble('ride5979', rideProgram(layoutOf()));
    const document: JsonObject = {
      seed: SEED, controls: CONTROLS,
      worlds: { [WORLD]: world },
      items: {
        [HERO]: { kind: 'logic@1', params: { program: program.sha, writes: WRITES, reads: READS, fires: FIRES, step_rate: RATE, assets: [navSha], budget: { memory: 16 } } },
        [LINE]: curveItem(loopLine()),
      },
    };
    return { document, assets: { [program.sha]: program.b64, [navSha]: graph.toString('base64') }, navSha };
  })());
}
export const lockedRide = async (): Promise<Obj> => lockPlay(rideIface((await fixtureLevel()).navSha));

export interface Kept { piece: string | null; call: Obj; reply: Obj }
export interface Stage { pool: Pool; hub: Hub; plays: Kept[] }
export const PIECE = `${Object.values(DOC)[0]!}@1`;
async function opened(n: number, plant?: string): Promise<Stage> {
  const body = await fixtureLevel();
  const pool = await Pool.open(n, plant ? { plant } : {});
  const plays: Kept[] = [];
  const hub = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...run } = c;
    if (String(piece) !== PIECE) return { ok: false, error: { code: 'refused', message: `no piece ${String(piece)} in this test's hub` } };
    const reply = await pool.play({ ...run, document: body.document, assets: body.assets }, PIECE);
    plays.push({ piece: PIECE, call: run, reply });
    return reply;
  };
  return { pool, plays, hub: await openHub({ hub } as unknown as Pool) };
}
let clean: Promise<Stage> | undefined;
export const stage = (): Promise<Stage> => (clean ??= opened(2));
const plantedStages = new Map<string, Promise<Stage>>();
export async function planted(plant: string): Promise<Stage> {
  if (!plantedStages.has(plant)) plantedStages.set(plant, opened(2, plant));
  try {
    return await plantedStages.get(plant)!;
  } catch (e) {
    return expect.fail(`the replica takes the plant ${plant} (DEEP_DRIVE_PLANT, the env-plants build): ${String((e as Error)?.message ?? e).slice(0, 400)}`);
  }
}

export const playtest = (s: Stage, input: Obj): Promise<Result> => runCheck(s.hub, playtestSpec(input));

export interface RunPlay { i: number; seed: number; run: Kept }
export function walkerRuns(s: Stage, from: number, runs: number): RunPlay[] {
  const plays = s.plays.slice(from);
  return Array.from({ length: runs }, (_, i) => runSeed(SEED, i)).flatMap((seed, i) => {
    const run = plays.find((p) => p.call['seed'] === seed && p.call['bot'] && 'walker' in p.call['bot'] && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
    return run ? [{ i, seed, run }] : [];
  });
}

export const positions = (reply: Obj): V3[] => ((reply['values']?.[POS] as unknown[] | undefined) ?? []).map((v) => (Array.isArray(v) && Array.isArray(v[0]) ? (v[0] as V3) : (v as V3)));
export const botPressSteps = (reply: Obj, index: number): number[] => ((reply['entries'] as Obj[] | undefined) ?? [])
  .filter((e) => e['writer'] === 'bot' && e['control'] === PAD && e['value']?.['action'] === index)
  .map((e) => Math.round(Number(e['t']) / STEP));
export const inBox = (p: readonly number[], b: Box3): boolean => p.every((v, k) => v >= b.min[k]! && v <= b.max[k]!);
export const firstStepIn = (pos: readonly V3[], b: Box3, from = 0): number => pos.findIndex((p, k) => k >= from && inBox(p, b));

export function gatesCountedInOrder(pos: readonly V3[], gates: Record<string, Box3>): { gate: string; step: number }[] {
  const passed: { gate: string; step: number }[] = [];
  let inside = false;
  pos.forEach((p, k) => {
    if (passed.length === GATE_NAMES.length) return;
    const now = inBox(p, gates[GATE_NAMES[passed.length]!]!);
    if (now && !inside) {
      passed.push({ gate: GATE_NAMES[passed.length]!, step: k });
      inside = passed.length < GATE_NAMES.length && inBox(p, gates[GATE_NAMES[passed.length]!]!);
    } else inside = now;
  });
  return passed;
}

export const levelDistance = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);
export const distance = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
export const levelSpeedAt = (pos: readonly V3[], k: number): number => (k > 0 && k < pos.length ? levelDistance(pos[k]!, pos[k - 1]!) * RATE : Infinity);

export function stuckFailure(r: Result, run: number): string | undefined {
  return r.failures.find((f) => f.test === `bot 0 run ${run}` && f.message.startsWith('playtest.stuck'))?.message;
}
