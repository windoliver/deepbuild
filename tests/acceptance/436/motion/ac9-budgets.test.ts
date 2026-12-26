import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REPO, brief, run, useBuild, useFolders } from '../../1938/helpers.ts';
import { CAMERA, houseDoc, obj, sceneOf } from '../../434/export/helpers.ts';
import { chestDocument, chestGlb } from '../../1914/fixtures.ts';
import { budgetsText, budgetsTextAt } from '../../../../scripts/budget-tasks.mjs';
import { AC, MADE_HERE, TIMEOUT, exportCall, isObject, profileOutput, putInStore, scenario, type JsonObject, type JsonValue } from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const ID = AC[9].split(' ')[1]!;
const MB = 2 ** 20;
const GB = 2 ** 30;
const HOUSE = { ms: 2_000, bytes: 300 * MB };
const CHEST = { ms: 60_000, bytes: 2 * GB };
const FAMILIAR_ITEMS = 1_000;

type Status = 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED';
interface Judged { status: Status; reason?: string }
interface Measured { elapsedMs: number; peakBytes: number; idle: number | null; loadStart: number; loadEnd: number; status: number | null; output: string }
interface Benchmark {
  validateBudgets(current: unknown, base: unknown): unknown;
  fingerprint(): Record<string, unknown>;
  measureOnce(command: string[], cwd: string, stream: boolean, timeoutMs: number, follow: boolean): Measured;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[]; main?: number[] }): Judged;
}
const benchmark = (): Promise<Benchmark> => import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href) as Promise<Benchmark>;

interface Task { id: string; criteria?: string[]; limits?: Record<string, number> }
const tasks = (): Task[] => (JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: Task[] }).tasks;
function theTask(word: string): Task {
  const found = tasks().filter((t) => (t.criteria ?? []).includes(ID) && t.id.includes(word));
  expect(found.map((t) => t.id), `benchmarks/tasks holds one task naming ${ID} among its criteria whose id names the ${word}`).toHaveLength(1);
  return found[0]!;
}

function budgetStatus(results: Judged[]): Status {
  if (results.some((r) => r.status === 'FAIL')) return 'FAIL';
  if (results.some((r) => r.status === 'BLOCKED')) return 'BLOCKED';
  return results.every((r) => r.status === 'PASS') ? 'PASS' : 'INCONCLUSIVE';
}

interface Runs { ms: number[]; bytes: number[]; loads: { start: number; end: number }[]; idle: (number | null)[] }
async function timedRuns(bin: string, scenarioOf: (k: number) => JsonObject, check: (replies: JsonObject[], k: number) => void, count = 6): Promise<Runs> {
  const { measureOnce } = await benchmark();
  const runs: Runs = { ms: [], bytes: [], loads: [], idle: [] };
  for (let k = 0; k < count; k++) {
    const dir = folder();
    const input = join(dir, 'scenario.json');
    const output = join(dir, 'answer.json');
    writeFileSync(input, `${JSON.stringify(scenarioOf(k))}\n`);
    const m = measureOnce(['/bin/sh', '-c', 'exec "$0" run < "$1" > "$2"', bin, input, output], REPO, false, 1_800_000, false);
    expect(m.status, `deep-show run exits 0: ${m.output.slice(-2000)}`).toBe(0);
    const answer = JSON.parse(readFileSync(output, 'utf8').trim().split('\n')[0]!) as JsonObject;
    expect(answer['ok'], `deep-show run accepts the scenario: ${brief(answer, 2000)}`).toBe(true);
    check((answer['replies'] as JsonValue[]).filter(isObject), k);
    if (k === 0) continue;
    runs.ms.push(m.elapsedMs); runs.bytes.push(m.peakBytes); runs.loads.push({ start: m.loadStart, end: m.loadEnd }); runs.idle.push(m.idle);
  }
  return runs;
}

async function judgedReading(what: string, limits: { ms: number; bytes?: number }, runs: Runs, main?: Runs): Promise<{ status: Status; reading: string }> {
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  const time = judgeLimit({ limit: limits.ms, runs: runs.ms, fingerprint: machine, loads: runs.loads, idle: runs.idle, ...(main ? { main: main.ms } : {}) });
  const memory = limits.bytes === undefined ? undefined : judgeLimit({ limit: limits.bytes, runs: runs.bytes, fingerprint: machine, loads: runs.loads, idle: runs.idle });
  const reading = `${what} on ${String(machine['model'])}: ${runs.ms.map((r) => r.toFixed(0)).join(', ')} ms${main ? ` against the builder's ${main.ms.map((r) => r.toFixed(0)).join(', ')} ms` : ` against ${limits.ms} ms`}: ${time.status}${time.reason ? ` (${time.reason})` : ''}`
    + (memory ? `; peak ${runs.bytes.map((b) => (b / MB).toFixed(0)).join(', ')} MB against ${(limits.bytes! / MB).toFixed(0)} MB: ${memory.status}${memory.reason ? ` (${memory.reason})` : ''}` : '');
  console.log(`${AC[9]} ${reading}`);
  return { status: budgetStatus(memory ? [time, memory] : [time]), reading };
}

function profilesShipped(registries: JsonObject): JsonObject[] {
  const listed = (Array.isArray(registries['registries']) ? registries['registries'] : []).filter(isObject).find((r) => r['name'] === 'profile.engine@1');
  expect(listed, `deep://registries lists profile.engine@1: ${brief(registries, 1500)}`).toBeDefined();
  const rows = (Array.isArray(listed!['entries']) ? listed!['entries'] : []).filter(isObject);
  expect(rows.length, 'profile.engine@1 ships its profiles').toBeGreaterThan(0);
  return rows;
}
const EXTENSIONS: Record<string, string> = { usdz: 'usdz', usd: 'usda', print: '3mf', obj: 'obj', ply: 'ply' };
const fileFor = (dir: string, row: JsonObject): string => join(dir, `chest-${String(row['name'])}.${EXTENSIONS[String(row['name'])] ?? (typeof row['format'] === 'string' ? row['format'] : 'glb')}`);

function chestScene(evidence: string): JsonObject {
  const sha = putInStore(evidence, chestGlb());
  const { wood, grain } = chestDocument().items as Record<string, JsonObject>;
  return sceneOf('chest-436', { cam: CAMERA, wood: wood!, grain: grain!, chest: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, material: 'wood' } }, {
    assets: { chest: { sha256: sha, kind: 'mesh', license: MADE_HERE } },
  });
}

const FAMILIAR = { id: 'deepbuild/familiar', dir: join(REPO, 'packs', 'familiar-1.0.0') };
const spot = (i: number): number[] => [2 * (i % 40), 0, 2 * Math.floor(i / 40)];
function boxesScene(familiar: boolean): JsonObject {
  const items: Record<string, JsonObject> = { cam: CAMERA };
  for (let i = 0; i < FAMILIAR_ITEMS; i++) {
    const [x, , z] = spot(i);
    items[`b${String(i).padStart(4, '0')}`] = familiar
      ? { kind: 'familiar.box@1', params: { position: spot(i) } }
      : { kind: 'slab@1', params: { size: [1, 1, 1], paint: { fill: { role: 'accent' } } }, at: { pos: [x!, 0.5, z!], rot: [0, 0, 0], scale: [1, 1, 1], pivot: [0, 0.5, 0] } };
  }
  return sceneOf(familiar ? 'familiar-boxes-436' : 'builder-boxes-436', items, familiar ? { packs: ['deepbuild/familiar@1.0.0'] } : {});
}

describe(`${AC[9]} budgets on the reference Mac, compared with the merge base: a familiar recipe within its builder's cost, the house under 2 s and 300 MB, the chest for every profile under 60 s and 2 GB`, () => {
  it(`${AC[9]} the perf lane holds a task naming ${ID} for the familiar recipe, for the house at 2 s and 300 MB and for the chest at 60 s and 2 GB, valid against the merge base's budgets`, async () => {
    const house = theTask('house');
    const chest = theTask('chest');
    theTask('familiar');
    expect((house.limits?.['elapsedMs'] ?? Infinity) <= HOUSE.ms && (house.limits?.['peakBytes'] ?? Infinity) <= HOUSE.bytes, `${house.id} holds the house to 2 s and 300 MB: ${brief(house.limits as JsonObject)}`).toBe(true);
    expect((chest.limits?.['elapsedMs'] ?? Infinity) <= CHEST.ms && (chest.limits?.['peakBytes'] ?? Infinity) <= CHEST.bytes, `${chest.id} holds the chest to 60 s and 2 GB: ${brief(chest.limits as JsonObject)}`).toBe(true);
    const { validateBudgets } = await benchmark();
    const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
    validateBudgets(JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))), JSON.parse(budgetsTextAt(REPO, base)));
  }, TIMEOUT);

  it(`${AC[9]} on the reference Mac, exporting the house through the gltf profile takes under 2 s and under 300 MB (five runs after a warm-up)`, async () => {
    theTask('house');
    const runs = await timedRuns(show(), (k) => {
      const evidence = folder();
      return scenario(evidence, houseDoc(), [exportCall(join(evidence, `house-${k}.glb`), { outputs: { house: { profile: 'gltf', file: join(evidence, `house-gltf-${k}.glb`) } } })]);
    }, (replies, k) => {
      expect(replies[0]?.['outcome'], `the house is presented: ${brief(replies[0])}`).toBe('presented');
      const out = obj(obj(replies[1]?.['receipt'], 'the house export\'s receipt')['outputs'], 'receipt.outputs');
      expect(obj(out['house'], 'receipt.outputs.house')['profile'], `run ${k}: the house is exported through the gltf profile`).toBe('gltf');
    });
    const { status, reading } = await judgedReading('exporting the house', HOUSE, runs);
    expect(status, reading).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[9]} on the reference Mac, exporting the treasure chest for every shipped profile, its asset jobs included, takes under 60 s and under 2 GB (five runs after a warm-up)`, async () => {
    theTask('chest');
    const listing = folder();
    const bin = show();
    const profiles = profilesShipped(run(bin, scenario(listing, chestScene(listing), [{ call: 'registries' }]))[1]!);
    const dirs: string[] = [];
    const runs = await timedRuns(bin, (k) => {
      const evidence = folder();
      dirs[k] = evidence;
      const outputs = Object.fromEntries(profiles.map((row) => [String(row['name']), { profile: String(row['name']), file: fileFor(evidence, row) }]));
      return scenario(evidence, chestScene(evidence), [exportCall(join(evidence, 'chest.glb'), { outputs })]);
    }, (replies, k) => {
      expect(replies[0]?.['outcome'], `the chest is presented: ${brief(replies[0])}`).toBe('presented');
      for (const row of profiles) profileOutput(replies[1]!, String(row['name']), String(row['name']), fileFor(dirs[k]!, row));
    });
    const { status, reading } = await judgedReading(`exporting the treasure chest for ${profiles.map((p) => String(p['name'])).join(', ')}`, CHEST, runs);
    expect(status, reading).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[9]} on the reference Mac, ${FAMILIAR_ITEMS} familiar boxes expand within the cost of the ${FAMILIAR_ITEMS} slab@1 builder items they call (five runs a side after a warm-up)`, async () => {
    theTask('familiar');
    const bin = show();
    const sides = (familiar: boolean) => timedRuns(bin, () => ({ ...scenario(folder(), boxesScene(familiar), []), packs: familiar ? [FAMILIAR] : [] }), (replies) => {
      expect(replies[0]?.['outcome'], `the ${familiar ? 'familiar' : 'builder'} boxes are presented: ${brief(replies[0])}`).toBe('presented');
      if (familiar) expect((replies[0]?.['expansions'] as JsonValue[] | undefined)?.length, `the ${FAMILIAR_ITEMS} familiar boxes expand`).toBe(FAMILIAR_ITEMS);
    });
    const builder = await sides(false);
    const familiar = await sides(true);
    const { status, reading } = await judgedReading(`presenting ${FAMILIAR_ITEMS} familiar boxes`, { ms: 0 }, familiar, builder);
    expect(status, reading).toBe('PASS');
  }, TIMEOUT);
});
