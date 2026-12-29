import { expect } from 'vitest';
import { arr, checkCall, int, obj, onHost, show as show190, str } from '../190/helpers.ts';
import { readNav } from '../271/graph.ts';
import { graphBytes } from '../271/helpers.ts';
import { DOC, Pool, lockPlay, openHub, playtestSpec, runCheck, type Obj } from '../556/helpers.ts';
import { assemble } from '../939/wat.ts';
import {
  AT, CONTROLS, FIRES, FIRES_EXPANDED, GOALS, LINE, LOGIC_OUTPUTS, LOGIC_RATE, NAV_PARAMS, PAD, POS, READ, RIDER, SEATED, SEED, SPAN_SECONDS, STUCK, WALKER, WORLD, WORLD_READS,
  curveItem, loopLine, rideIface, townWorld, type JsonObject, type V3,
} from './fixtures.ts';
import { ASSETS_AT, FIRES_AT, OWN_AT, OWN_BYTES, PAD_HEADER, PAD_STRIDE, READS_AT, WRITES_AT, probeText, rideProgram, type RideProgram, type Slot } from './programs.ts';

export { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';

const WRITES: JsonObject = {
  pos: { type: 'vec3' }, yaw: { type: 'f64' }, alive: { type: 'i32' }, side: { type: 'i32' }, hp: { type: 'i32' },
  seated: { type: 'i32' }, at: { type: 'vec3' }, rows: { type: 'i32', count: 21 }, count: { type: 'i32' },
};
const READS = [PAD, ...WORLD_READS];
const WORLD_READ_BYTES: Record<string, number> = { [READ.heroPos]: 24, [READ.heroSeated]: 4, [READ.kartPos]: 24, [READ.kartYaw]: 8, [READ.kartSpeed]: 8 };
const FIRE_BYTES = { board: 4, brake: 12, drive: 12, leave: 4, move: 28, steer: 12 };
const itemParams = (program: string, nav: string, fires: JsonObject): JsonObject =>
  ({ program, writes: WRITES, reads: READS, fires, step_rate: LOGIC_RATE, assets: [nav], budget: { memory: 16 } });

function layoutOf(nav: string, graph: string): RideProgram {
  const probe = assemble('probe5979', probeText());
  const piece: JsonObject = {
    seed: SEED, controls: CONTROLS, world_reads: WORLD_READS,
    items: { [RIDER]: { kind: 'logic@1', params: itemParams(probe.sha, nav, FIRES_EXPANDED) } },
    assets: { [probe.sha]: probe.b64, [nav]: graph },
  };
  const [reply] = onHost([checkCall(piece)]);
  expect(reply!['ok'], `deep-logic check takes the layout probe, its world reads and its fires: ${show190(reply)}`).toBe(true);
  const layout = obj(obj(obj(reply!['items'], 'items')[RIDER], `items.${RIDER}`)['layout'], 'the probe\'s layout');
  const entries = arr(layout['entries'], 'layout.entries').map((e, k) => {
    const x = obj(e, `layout.entries[${k}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  const entry = (region: string, name: string): { offset: number; size: number } => {
    const e = entries.find((x) => x.region === region && x.name === name);
    if (!e) throw Error(`the probe's layout has no ${region} entry ${name}: ${JSON.stringify(entries)}`);
    return e;
  };
  const endOf = (region: string): number => Math.max(0, ...entries.filter((e) => e.region === region).map((e) => e.offset + e.size));
  const worldRead = (name: string): number => {
    const e = entry('reads', name);
    expect(e.size, `the read ${name} takes ${WORLD_READ_BYTES[name]} bytes`).toBe(WORLD_READ_BYTES[name]);
    return READS_AT + e.offset;
  };
  const pad = entry('reads', PAD);
  expect([pad.size >= PAD_HEADER + PAD_STRIDE, (pad.size - PAD_HEADER) % PAD_STRIDE], `the pad's slot of ${pad.size} bytes is a header of ${PAD_HEADER} and whole entries of ${PAD_STRIDE}`).toEqual([true, 0]);
  const fire = (name: keyof typeof FIRE_BYTES): number => {
    const e = entry('fires', `${WORLD}.${name}`);
    expect(e.size, `the fire ${name} takes ${FIRE_BYTES[name]} bytes`).toBe(FIRE_BYTES[name]);
    return FIRES_AT + e.offset;
  };
  const writes: Record<string, Slot> = Object.fromEntries(entries.filter((e) => e.region === 'writes').map((e) => [e.name, { at: WRITES_AT + e.offset, size: e.size }]));
  expect([writes['pos']?.size, writes['at']?.size, writes['seated']?.size, writes['rows']?.size], 'pos and at are three f64 each, seated one i32 and rows 21 i32').toEqual([24, 24, 4, 84]);
  worldRead(READ.kartSpeed);
  expect([
    READS_AT + endOf('reads') <= OWN_AT, OWN_AT + OWN_BYTES <= FIRES_AT, FIRES_AT + endOf('fires') <= WRITES_AT, WRITES_AT + endOf('writes') <= ASSETS_AT,
  ], `the reads end before the program's own bytes, those before the fires, the fires before the writes and the writes before the assets: ${JSON.stringify(entries)}`).toEqual([true, true, true, true]);
  return {
    reads: { pad: READS_AT + pad.offset, padEntries: (pad.size - PAD_HEADER) / PAD_STRIDE, heroPos: worldRead(READ.heroPos), heroSeated: worldRead(READ.heroSeated), kartPos: worldRead(READ.kartPos), kartYaw: worldRead(READ.kartYaw) },
    fires: { board: fire('board'), brake: fire('brake'), drive: fire('drive'), leave: fire('leave'), move: fire('move'), steer: fire('steer') },
    writes,
  };
}

export interface Town { document: JsonObject; assets: JsonObject; nav: string }
export async function town(): Promise<Town> {
  const world = townWorld(LOGIC_OUTPUTS);
  const graph = (await graphBytes(NAV_PARAMS(), world)).toString('base64');
  const nav = readNav(Buffer.from(graph, 'base64')).sha;
  const program = assemble('ride5979', rideProgram(layoutOf(nav, graph)));
  const document: JsonObject = {
    seed: SEED, controls: CONTROLS, worlds: { [WORLD]: world },
    items: { [RIDER]: { kind: 'logic@1', params: itemParams(program.sha, nav, FIRES) }, [LINE]: curveItem(loopLine()) },
  };
  return { document, assets: { [program.sha]: program.b64, [nav]: graph }, nav };
}

export interface Run { track: JsonObject[]; seated: number[]; unit: V3[]; kart: V3[]; steps: number }
const first = (v: unknown): unknown => (Array.isArray(v) && Array.isArray(v[0]) ? v[0] : v);
const flag = (v: unknown): number => Number(Array.isArray(v) ? v[0] : v);
function stopped(replica: Pool['replicas'][number]): Promise<void> {
  const child = replica.child;
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return Promise.resolve();
  return new Promise((done) => {
    child.once('exit', () => done());
    try { process.kill(child.pid!, 'SIGKILL'); } catch { done(); }
  });
}
export async function walkerRun(t: Town): Promise<Run> {
  const pool = await Pool.open(1, {});
  const plays: Obj[] = [];
  const hub = async (c: Obj): Promise<Obj> => {
    const call: Obj = { ...c, document: t.document, assets: t.assets };
    const piece = String(call['piece']);
    delete call['call'];
    delete call['piece'];
    const asked: unknown[] = Array.isArray(call['values']) ? call['values'] : [];
    call['values'] = [...new Set([...asked, SEATED, POS, AT])];
    const reply = await pool.play(call, piece);
    if (call['bot'] && typeof call['bot'] === 'object') plays.push(reply);
    return reply;
  };
  const played = await (async () => {
    try {
      return await runCheck(await openHub({ hub } as unknown as Pool), playtestSpec({
        piece: `${Object.values(DOC)[0]!}@1`, bots: [WALKER], runs: 1, seed: SEED, span: SPAN_SECONDS, stuck: STUCK, goals: GOALS, play: await lockPlay(rideIface(t.nav)),
      }));
    } finally {
      await Promise.all(pool.replicas.map(stopped));
    }
  })();
  expect([played.outcome, played.failures.map((f) => f.message)], 'the walker walks to the car, drives the loop and walks to the goal').toEqual(['passed', []]);
  const run = plays.find((p) => Array.isArray(p['tracks']?.[WORLD]) && p['tracks'][WORLD].length > 0);
  expect(run, 'the play reply carries the inputs the piece fired at the world').toBeDefined();
  const values = (path: string): unknown[] => {
    const list = run!['values']?.[path] as unknown[] | undefined;
    expect(Array.isArray(list) && list.length > 0, `the play reply carries ${path} a step`).toBe(true);
    return list!;
  };
  const seated = values(SEATED).map(flag);
  const unit = values(POS).map((v) => first(v) as V3);
  const kart = values(AT).map((v) => first(v) as V3);
  expect([unit.length, kart.length], `${POS} and ${AT} hold a value for each step ${SEATED} does`).toEqual([seated.length, seated.length]);
  return { track: run!['tracks'][WORLD] as JsonObject[], seated, unit, kart, steps: Number(run!['steps']) };
}
