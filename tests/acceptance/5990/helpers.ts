import { expect } from 'vitest';
import {
  arr, checkCall, int, isObject, obj, onHost, refusedOf, sha256, show, str, type JsonObject, type JsonValue,
} from '../190/helpers.ts';
import { DOC, Pool, lockPlay, macOnly, openHub, playtestSpec, runCheck, runSeed, shown, word, type Hub, type Obj, type Result } from '../556/helpers.ts';
import {
  ARRAYS, CONTROLS, ITEM, LAP, LINE, LOGIC_HZ, PAD, RACE_IMPORT, RACE_LIB, RACELIB_PACK, REFERENCE, SEED, WORLD, carId, firesOf, lineItem, pathOf, raceField, raceWorld, readsEveryArray, readsOf, unwrapped,
  type ArrayName, type Car, type Grid, type Query,
} from './fixtures.ts';
import { OUT, STEP_SIGNATURE, WRITES, benchProgram, benchStates, documentProgram, probe, type CarReads } from './programs.ts';

export { TIMEOUT, logicBin, none, prebuild } from '../190/helpers.ts';
export { lockPlay, shown, word, type Obj, type Result };

export type Assets = Record<string, string>;
export interface Link { name: string; asset: string }
export interface RaceLib { assets: Assets; pack: JsonObject; entry: JsonObject; fixtures: string[]; planted: string[]; plants: Record<string, string>; ref: Link }

let party: RaceLib | undefined;
export function racelib(): RaceLib {
  if (party) return party;
  const [reply] = onHost([{ call: 'first_party' }]);
  expect(reply!['ok'], `first_party lists the build's first-party packs: ${show(reply)}`).toBe(true);
  const packs = arr(reply!['packs'], 'first_party.packs').map((p, i) => obj(p, `first_party.packs[${i}]`));
  const assets = Object.fromEntries(Object.entries(obj(reply!['assets'], 'first_party.assets')).map(([k, v]) => [k, str(v, `first_party.assets.${k}`)]));
  const pack = packs.find((p) => isObject(p['interfaces']) && isObject((p['interfaces'] as JsonObject)[RACE_LIB]));
  expect(pack, `a first-party pack declares ${RACE_LIB} (packs: ${packs.map((p) => `${p['name']}@${p['version']}`).join(', ')})`).toBeDefined();
  expect([pack!['name'], pack!['origin']], `the pack declaring ${RACE_LIB} is ${RACELIB_PACK}, first-party`).toEqual([RACELIB_PACK, 'first_party']);
  const entry = obj((pack!['interfaces'] as JsonObject)[RACE_LIB], RACE_LIB);
  const ids = (k: string): string[] => arr(entry[k], `${RACE_LIB}.${k}`).map((x, j) => str(x, `${RACE_LIB}.${k}[${j}]`));
  expect(arr(entry['exports'], `${RACE_LIB}.exports`), `${RACE_LIB} exports step with README: The interface's signature`).toEqual([STEP_SIGNATURE]);
  const plants = Object.fromEntries(Object.entries(obj(entry['plants'], `${RACE_LIB}.plants`)).map(([k, v]) => [k, str(v, `${RACE_LIB}.plants.${k}`)]));
  expect(Object.values(plants).sort(), `${RACE_LIB}.planted holds exactly the libraries plants names`).toEqual(ids('planted').sort());
  const libs = Object.entries(obj(pack!['libs'] ?? {}, `${RACELIB_PACK}.libs`)).filter(([, e]) => isObject(e) && Array.isArray(e['implements']) && (e['implements'] as JsonValue[]).includes(RACE_LIB));
  expect(libs.map(([n]) => n.split('@')[0]), `${RACELIB_PACK} carries one library that implements ${RACE_LIB}, ${REFERENCE}: ${show(pack!['libs'])}`).toEqual([REFERENCE]);
  const [refName, refEntry] = libs[0]!;
  party = { assets, pack: pack!, entry, fixtures: ids('fixtures'), planted: ids('planted'), plants, ref: { name: refName, asset: str(obj(refEntry, refName)['asset'], `${refName}.asset`) } };
  return party;
}
export function plantAsset(name: string): string {
  const l = racelib();
  expect(l.plants[name], `${RACE_LIB} names the planted library ${name}: ${show(l.plants)}`).toBeDefined();
  return l.plants[name]!;
}

const put = (assets: Assets, bytes: Buffer): string => { const s = sha256(bytes); assets[s] = bytes.toString('base64'); return s; };
const BUDGET = { fuel: 10_000_000, memory: 2 };

const layouts = new Map<string, { pad?: number; cars: CarReads[] }>();
function readsLayout(n: number, pad: boolean): { pad?: number; cars: CarReads[] } {
  const key = `${n} ${pad}`;
  const known = layouts.get(key);
  if (known) return known;
  const p = probe();
  const reads = [...(pad ? [PAD] : []), ...readsOf(n)];
  const piece: JsonObject = {
    seed: SEED, controls: CONTROLS, world_reads: readsOf(n),
    items: { [ITEM]: { kind: 'logic@1', params: { program: p.sha, writes: WRITES as unknown as JsonObject, reads, step_rate: LOGIC_HZ, budget: BUDGET } } },
    assets: { [p.sha]: p.b64 },
  };
  const [reply] = onHost([checkCall(piece)]);
  expect(reply!['ok'], `deep-logic check takes this suite's layout probe, its car reads and its arrays: ${show(reply)}`).toBe(true);
  const entries = arr(obj(obj(obj(reply!['items'], 'items')[ITEM], `items.${ITEM}`)['layout'], 'layout')['entries'], 'layout.entries').map((e, k) => {
    const x = obj(e, `layout.entries[${k}]`);
    return { region: str(x['region'], 'region'), name: str(x['name'], 'name'), offset: int(x['offset'], 'offset'), size: int(x['size'], 'size') };
  });
  for (const name of Object.keys(WRITES)) expect(entries.find((e) => e.region === 'writes' && e.name === name)?.offset, `${name} sits at ${OUT[name]} in the write region, so race.out@1 is the region's head`).toBe(OUT[name]);
  const read = (name: string, size: number): number => {
    const e = entries.find((x) => x.region === 'reads' && x.name === name);
    expect(e, `the probe's layout has the read ${name}: ${JSON.stringify(entries)}`).toBeDefined();
    expect(e!.size, `the read ${name} takes ${size} bytes`).toBeGreaterThanOrEqual(size);
    return e!.offset;
  };
  const out = {
    ...(pad ? { pad: read(PAD, 16) } : {}),
    cars: Array.from({ length: n }, (_, c) => ({ pos: read(`${WORLD}.${carId(c)}.pos`, 24), yaw: read(`${WORLD}.${carId(c)}.yaw`, 8), speed: read(`${WORLD}.${carId(c)}.speed`, 8) })),
  };
  layouts.set(key, out);
  return out;
}

export function raceDocument(grid: Grid, query: Query): { document: JsonObject; assets: Assets } {
  const l = racelib();
  const player = grid.roles.includes('player');
  const program = documentProgram({ module: RACE_IMPORT, grid, query, reads: readsLayout(grid.cars.length, player) });
  const assets: Assets = { [l.ref.asset]: l.assets[l.ref.asset]! };
  put(assets, program.bytes);
  const document: JsonObject = {
    seed: SEED, controls: CONTROLS,
    worlds: { [WORLD]: raceWorld(grid) },
    items: {
      [ITEM]: {
        kind: 'logic@1',
        params: {
          program: program.sha, writes: WRITES as unknown as JsonObject, reads: [...(player ? [PAD] : []), ...readsOf(grid.cars.length)],
          fires: { [WORLD]: firesOf(grid.cars.length) }, links: [l.ref] as unknown as JsonValue, race: raceField(grid), step_rate: LOGIC_HZ, budget: BUDGET,
        },
      },
      [LINE]: lineItem(),
    },
  };
  return { document, assets };
}

export const KEEP = ARRAYS.map(pathOf);
export interface Kept { piece: string | null; call: Obj; reply: Obj }
export interface Stage { pool: Pool; hub: Hub; plays: Kept[]; keep(grid: Grid, query: Query): string }
const docs = Object.values(DOC);
async function opened(plant?: string): Promise<Stage> {
  const pool = await Pool.open(2, { ...(plant ? { plant } : {}), keep: KEEP });
  const plays: Kept[] = [];
  const documents = new Map<string, { document: JsonObject; assets: Assets }>();
  const keys = new Map<string, string>();
  const hubPlay = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...run } = c;
    const body = documents.get(String(piece));
    if (!body) return { ok: false, error: { code: 'refused', message: `no piece ${String(piece)} in this test's hub` } };
    const reply = await pool.play({ ...run, document: body.document, assets: body.assets }, String(piece));
    const { document: _d, assets: _a, ...call } = run as Obj;
    plays.push({ piece: String(piece), call, reply: { ...reply, values: Object.fromEntries(KEEP.map((k) => [k, (reply['values'] as Obj | undefined)?.[k]])) } });
    return reply;
  };
  const hub = await openHub({ hub: hubPlay } as unknown as Pool);
  const keep = (grid: Grid, query: Query): string => {
    const key = JSON.stringify([grid, query]);
    const known = keys.get(key);
    if (known) return known;
    expect(keys.size, 'a file keeps at most as many pieces as the hub\'s grant names documents').toBeLessThan(docs.length);
    const at = `${docs[keys.size]!}@1`;
    documents.set(at, raceDocument(grid, query));
    keys.set(key, at);
    return at;
  };
  return { pool, hub, plays, keep };
}
let clean: Promise<Stage> | undefined;
export function stage(): Promise<Stage> {
  macOnly();
  racelib();
  return (clean ??= opened());
}
const plantedStages = new Map<string, Promise<Stage>>();
export async function planted(plant: string): Promise<Stage> {
  macOnly();
  plantAsset(plant);
  if (!plantedStages.has(plant)) plantedStages.set(plant, opened(plant));
  try {
    return await plantedStages.get(plant)!;
  } catch (e) {
    return expect.fail(`the replica takes the plant ${plant} (DEEP_DRIVE_PLANT, the env-plants build): ${String((e as Error)?.message ?? e).slice(0, 400)}`);
  }
}

export const playtest = (s: Stage, input: Obj): Promise<Result> => runCheck(s.hub, playtestSpec(input));

export interface Run { i: number; seed: number; reply: Obj }
export function runsOf(s: Stage, at: string, from: number, runs: number): Run[] {
  const plays = s.plays.slice(from);
  return Array.from({ length: runs }, (_, i) => runSeed(SEED, i)).flatMap((seed, i) => {
    const run = plays.find((p) => p.piece === at && p.call['seed'] === seed && !!p.call['bot'] && p.reply['ok'] === true && Number(p.reply['steps']) > 0);
    return run ? [{ i, seed, reply: run.reply }] : [];
  });
}
export function eachRunItsOwn(runs: Run[], n: number, what: string): void {
  const paths = runs.map((r) => { const a = arraysOf(r.reply, n); return JSON.stringify([a.x, a.z]); });
  const repeats = paths.flatMap((p, k) => (paths.indexOf(p) < k ? [`run ${runs[k]!.i} drives the same paths as run ${runs[paths.indexOf(p)]!.i}`] : []));
  expect(repeats, `${what}: each run's own seed draws its own line_error, so no two runs drive the same paths`).toEqual([]);
}
export function arraysOf(reply: Obj, n: number): Record<ArrayName, number[][]> {
  const values = (reply['values'] ?? {}) as Record<string, unknown[] | undefined>;
  return Object.fromEntries(ARRAYS.map((a) => {
    const list = values[pathOf(a)];
    expect(Array.isArray(list) && list.length > 0, `the run's play holds ${pathOf(a)} at each step`).toBe(true);
    return [a, list!.map((row) => (Array.isArray(row) ? row : [row]).slice(0, n).map(Number))];
  })) as Record<ArrayName, number[][]>;
}
export const column = (rows: number[][], c: number): number[] => rows.map((r) => r[c]!);

export interface Named { message: string; test: string; car: number; step: number }
export function ruleFailures(r: Result, code: string): Named[] {
  return r.failures.filter((f) => f.message.startsWith(code)).map((f) => {
    const car = /(?:^|[^0-9A-Za-z_])c(\d+)(?:$|[^0-9A-Za-z_])/.exec(f.message);
    const step = /\bstep (\d+)\b/.exec(f.message);
    return { message: f.message, test: f.test, car: car ? Number(car[1]) : -1, step: step ? Number(step[1]) : -1 };
  });
}
export function namedCarAndStep(r: Result, code: string, what: string): Named[] {
  expect(r.outcome, `${what}: the playtest fails: ${shown(r)}`).toBe('failed');
  const named = ruleFailures(r, code);
  expect(named.length, `${what}: a run fails ${code}: ${shown(r)}`).toBeGreaterThan(0);
  for (const n of named) expect([n.car >= 0, n.step >= 0, /^bot \d+ run \d+$/.test(n.test)], `${what}: ${code} names the car by its body and the step, in its run's test: [${n.test}] ${n.message}`).toEqual([true, true, true]);
  return named;
}
export const runIndex = (test: string): number => Number(/run (\d+)$/.exec(test)?.[1] ?? -1);

export function plantPack(name: string, asset: string, claims: boolean): { pack: JsonObject; assets: Assets } {
  const l = racelib();
  const assets: Assets = { ...l.assets };
  const own = benchPiece(`lib:${name.split('@')[0]!}`, [{ at: [0, 0], yaw: 0, skill: 0.5 }], { player: -1, lookAhead: 6, gap: 8, pass: 2.5, catchUp: null }, 1, [{ name, asset }], assets);
  Object.assign(assets, own['assets']);
  const ownItem = (own['items'] as JsonObject)['bench'];
  const fixture = put(assets, Buffer.from(JSON.stringify({ item: ownItem, track: [], steps: 1, expect: { arrays: { '0': { n: [1] } } } })));
  const lib: JsonObject = { asset, exports: ['step'], fixtures: [fixture], ...(claims ? { implements: [RACE_LIB] } : {}) };
  return { pack: { name: 'plants', version: '1.0.0', origin: 'installed', libs: { [name]: lib } }, assets };
}
export function claimRefusal(plant: string): JsonObject {
  const asset = plantAsset(plant);
  const name = `${plant}@1`;
  const { pack, assets } = plantPack(name, asset, true);
  const p = benchPiece(RACE_IMPORT, [{ at: [0, 0], yaw: 0, skill: 0.5 }], { player: -1, lookAhead: 6, gap: 8, pass: 2.5, catchUp: null }, 1, [{ name, asset }], assets, [pack]);
  const [reply] = onHost([checkCall(p)]);
  const r = refusedOf(reply!, `check of a piece linking ${name}, which claims ${RACE_LIB}`);
  expect([r.code, r.item], `${name} is refused at link, naming the item`).toEqual(['link_refused', 'bench']);
  const named = r.refusals.find((x) => x['interface'] === RACE_LIB && typeof x['fixture'] === 'string' && racelib().fixtures.includes(x['fixture'] as string));
  expect(named, `a refusal names ${RACE_LIB} and one of its fixtures: ${show(r.refusals as never)}`).toBeDefined();
  expect(named!['library'], 'it names the planted library').toBe(name);
  return named!;
}

export function benchPiece(module: string, cars: Car[], query: Query, steps: number, links: Link[], carried: Assets, packs: JsonObject[] = [], checkpoint?: number): JsonObject {
  readsLayout(0, false);
  const assets: Assets = { ...carried };
  const program = benchProgram(module, cars, query, benchStates(cars.length, steps));
  put(assets, program.bytes);
  return {
    seed: SEED, packs,
    items: { bench: { kind: 'logic@1', params: { program: program.sha, writes: WRITES as unknown as JsonObject, links: links as unknown as JsonValue, step_rate: LOGIC_HZ, budget: BUDGET, ...(checkpoint ? { checkpoint: { every: checkpoint } } : {}) } } },
    assets,
  };
}

export const POLICY: Obj = { policy: { keys: {} } };
export interface InputOf { runs: number; span: number; bots?: Obj[]; play?: Obj; field?: Obj }
export function raceInput(at: string, o: InputOf): Obj {
  return {
    piece: at, bots: o.bots ?? [POLICY], runs: o.runs, seed: SEED, piece_seed: 'run', span: o.span, goals: [readsEveryArray()],
    ...(o.play ? { play: o.play } : {}), ...(o.field ? { race: { field: o.field } } : {}),
  };
}
export interface Raced { x: number[][]; z: number[][]; yaw: number[][]; v: number[][]; along: number[][]; lane: number[][]; state: number[][]; progress: number[][] }
export function racedOf(reply: Obj, n: number): Raced {
  const a = arraysOf(reply, n);
  const progress = Array.from({ length: n }, (_, c) => unwrapped(column(a.x, c), column(a.z, c)));
  return { ...a, progress: a.x.map((_, k) => progress.map((p) => p[k]!)) };
}
export const fromStart = (r: Raced, c: number, k: number): number => r.progress[k]![c]! - r.progress[0]![c]!;
export function homeStep(r: Raced, c: number, laps: number): number {
  return r.progress.findIndex((_, k) => fromStart(r, c, k) >= laps * LAP);
}
