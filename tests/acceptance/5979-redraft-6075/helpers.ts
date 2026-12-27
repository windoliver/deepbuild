import { expect } from 'vitest';
import { arr, checkCall, int, obj, onHost, show as show190, str, type JsonObject } from '../190/helpers.ts';
import { readNav } from '../271/graph.ts';
import { graphBytes } from '../271/helpers.ts';
import { worldOf } from '../271/level.ts';
import { assemble } from '../939/wat.ts';
import { DOC, Pool, lockPlay, macOnly, openHub, playtestSpec, runCheck, runSeed, shown, word, type Hub, type Obj, type Result } from '../556/helpers.ts';
import {
  CAR, CONTROLS, GATE_NAMES, LINE, NAV_PARAMS, NAV_SOLIDS, PAD, PLAY, POS, RATE, ROW_NAMES, SEATED, SEED, WORLD, WORLD_READS,
  cityWorld, curveItem, loopLine, type Box3, type V3,
} from './fixtures.ts';
import { ASSETS_AT, ROW_I32S, WRITES_AT, playProgram, probeText, type Reads, type Slot } from './programs.ts';

export { TIMEOUT, logicBin, none, prebuild } from '../190/helpers.ts';
export { lockPlay, macOnly, runSeed, shown, word, type Obj, type Result };

export const DRIVE_PLANTS = { boardsFromAfar: 'walker-boards-from-afar' } as const;

const WRITES: JsonObject = {
  pos: { type: 'vec3' }, yaw: { type: 'f64' }, alive: { type: 'i32' }, side: { type: 'i32' }, hp: { type: 'i32' },
  seated: { type: 'i32' }, at: { type: 'vec3' }, rows: { type: 'i32', count: ROW_I32S * ROW_NAMES.length }, count: { type: 'i32' },
};
const FIRES_EXPANDED: JsonObject = { [WORLD]: { board: [], brake: ['force'], drive: ['force'], leave: [], steer: ['angle'], walk: ['velocity.0', 'velocity.1', 'velocity.2'] } };
const FIRES: JsonObject = { [WORLD]: ['board', 'brake', 'drive', 'leave', 'steer', 'walk'] };
const READS = [PAD, ...WORLD_READS];

interface Layout { writes: Record<string, Slot>; reads: Reads }
let layout: Layout | undefined;
function layoutOf(): Layout {
  if (layout) return layout;
  const probe = assemble('probe5979', probeText());
  const p: JsonObject = {
    seed: SEED, controls: CONTROLS, world_reads: WORLD_READS,
    items: { [PLAY]: { kind: 'logic@1', params: { program: probe.sha, writes: WRITES, reads: READS, fires: FIRES_EXPANDED, step_rate: RATE, budget: { memory: 16 } } } },
    assets: { [probe.sha]: probe.b64 },
  };
  const [reply] = onHost([checkCall(p)]);
  expect(reply!['ok'], `deep-logic check takes this suite's layout probe, its character and vehicle reads and its fires: ${show190(reply)}`).toBe(true);
  const l = obj(obj(obj(reply!['items'], 'items')[PLAY], `items.${PLAY}`)['layout'], 'the probe\'s layout');
  const entries = arr(l['entries'], 'layout.entries').map((e, k) => {
    const x = obj(e, `layout.entries[${k}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  const read = (name: string, size: number): number => {
    const e = entries.find((x) => x.region === 'reads' && x.name === name);
    if (!e) throw Error(`the probe's layout has no reads entry ${name}: ${JSON.stringify(entries)}`);
    expect(e.size, `the read ${name} takes ${size} bytes`).toBeGreaterThanOrEqual(size);
    return e.offset;
  };
  const writes = Object.fromEntries(entries.filter((e) => e.region === 'writes').map((e) => [e.name, { at: WRITES_AT + e.offset, size: e.size }]));
  expect(Math.max(...Object.values(writes).map((x) => x.at + x.size)), 'the writes end before the assets').toBeLessThanOrEqual(ASSETS_AT);
  const seatedRead = entries.find((x) => x.region === 'reads' && x.name === WORLD_READS[2]);
  if (!seatedRead) throw Error(`the probe's layout has no reads entry ${WORLD_READS[2]}: ${JSON.stringify(entries)}`);
  layout = { writes, reads: { pad: read(PAD, 16), heroPos: read(WORLD_READS[0]!, 24), carPos: read(WORLD_READS[1]!, 24), heroSeated: { at: seatedRead.offset, size: seatedRead.size } } };
  return layout;
}

let graph: Promise<{ bytes: Buffer; sha: string }> | undefined;
export function navGraph(): Promise<{ bytes: Buffer; sha: string }> {
  return (graph ??= (async () => {
    const bytes = await graphBytes(NAV_PARAMS, worldOf(NAV_SOLIDS));
    return { bytes, sha: readNav(bytes).sha };
  })());
}

export async function cityDocument(): Promise<{ document: JsonObject; assets: JsonObject }> {
  const l = layoutOf();
  const g = await navGraph();
  const program = assemble('play5979', playProgram({ writes: l.writes, reads: l.reads }));
  const document: JsonObject = {
    seed: SEED, controls: CONTROLS,
    worlds: { [WORLD]: cityWorld() },
    items: {
      [PLAY]: { kind: 'logic@1', params: { program: program.sha, writes: WRITES, reads: READS, fires: FIRES, step_rate: RATE, assets: [g.sha], budget: { memory: 16 } } },
      [LINE]: curveItem(loopLine()),
    },
  };
  return { document, assets: { [program.sha]: program.b64, [g.sha]: g.bytes.toString('base64') } };
}

export interface Kept { piece: string | null; call: Obj; reply: Obj }
export interface Stage { pool: Pool; hub: Hub; plays: Kept[] }
const PIECE = `${Object.values(DOC)[0]!}@1`;
async function opened(n: number, plant?: string): Promise<Stage> {
  const pool = await Pool.open(n, plant ? { plant } : {});
  const plays: Kept[] = [];
  const body = await cityDocument();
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
export function stage(): Promise<Stage> {
  macOnly();
  return (clean ??= opened(2));
}
export async function planted(plant: string): Promise<Stage> {
  macOnly();
  try {
    return await opened(2, plant);
  } catch (e) {
    return expect.fail(`the replica takes the plant ${plant} (DEEP_DRIVE_PLANT, the env-plants build): ${String((e as Error)?.message ?? e).slice(0, 400)}`);
  }
}
export const piece = (): string => PIECE;

export const playtest = (s: Stage, input: Obj): Promise<Result> => runCheck(s.hub, playtestSpec(input));

export interface RunPlay { i: number; seed: number; run: Kept }
export function walkerRuns(s: Stage, from: number, runs: number): RunPlay[] {
  const plays = s.plays.slice(from);
  return Array.from({ length: runs }, (_, i) => runSeed(SEED, i)).flatMap((seed, i) => {
    const run = plays.find((p) => p.call['seed'] === seed && !!(p.call['bot'] as Obj | undefined)?.['walker'] && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
    return run ? [{ i, seed, run }] : [];
  });
}

const series = (reply: Obj, name: string): unknown[] => (reply['values']?.[name] as unknown[] | undefined) ?? [];
export const positions = (reply: Obj): V3[] => series(reply, POS).map((v) => (Array.isArray(v) && Array.isArray(v[0]) ? (v[0] as V3) : (v as V3)));
export const seatedOf = (reply: Obj): number[] => series(reply, SEATED).map((v) => Number(Array.isArray(v) ? v[0] : v));

export const inBox = (p: readonly number[], b: Box3): boolean =>
  p[0]! >= b.min[0] && p[0]! <= b.max[0] && p[1]! >= b.min[1] && p[1]! <= b.max[1] && p[2]! >= b.min[2] && p[2]! <= b.max[2];

export function gatesInOrder(pos: readonly V3[], gates: Record<string, Box3>): string[] {
  const passed: string[] = [];
  for (const p of pos) {
    const next = GATE_NAMES[passed.length];
    if (next && inBox(p, gates[next]!)) passed.push(next);
  }
  return passed;
}
export const firstStepIn = (pos: readonly V3[], b: Box3, from = 0): number => pos.findIndex((p, k) => k >= from && inBox(p, b));
export const distanceTo = (p: readonly number[], q: readonly number[]): number => Math.hypot(p[0]! - q[0]!, p[2]! - q[2]!);

export function failureOf(r: Result, code: string, test: string | undefined, names: string[], what: string): string {
  const f = r.failures.find((x) => x.message.startsWith(code) && (test === undefined || x.test === test) && names.every((n) => word(n).test(x.message)));
  expect(f, `${what} fails ${code}${test ? ` in [${test}]` : ''}, naming ${names.join(' and ')}: ${shown(r)}`).toBeDefined();
  return f!.message;
}
export { CAR };
