import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { budgetsText } from '../../../../scripts/budget-tasks.mjs';
import { REPO, inconclusive, isObject, none, useBuild, useFolders } from '../../1938/helpers.ts';
import { houseDoc } from '../../434/export/helpers.ts';
import { chestDocument, chestGlb } from '../../1914/fixtures.ts';
import {
  AC, CC0, DOC, TIMEOUT, brief, exportCall, presentedThen, putEvidence, registriesCall, sceneOf, scenarioOf, shippedProfiles, type JsonObject, type JsonValue,
} from './helpers.ts';

type Status = 'PASS' | 'FAIL' | 'INCONCLUSIVE';
interface Judged { status: string; reason?: string }
interface Measured { elapsedMs: number; peakBytes: number; idle: number | null; loadStart: number; loadEnd: number; status: number | null; stdout: string }
interface Bench {
  fingerprint: () => unknown;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  judgeLimit: (o: { limit: number; runs: number[]; fingerprint: unknown; idle: (number | null)[]; loads?: { start: number; end: number }[]; main?: number[] }) => Judged;
  measureOnce: (command: string[], cwd: string, stream: boolean, timeoutMs: number, follow: boolean) => Measured;
  validateBudgets: (current: unknown, base: unknown) => void;
}
const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;

const BUDGETS = { house_export_ms: 2_000, house_peak_bytes: 300_000_000, chest_export_ms: 60_000, chest_peak_bytes: 2_000_000_000 } as const;
const FAMILIAR = { id: 'deepbuild/familiar', version: '1.1.0', dir: join(REPO, 'packs', 'familiar-1.1.0') };
const BOXES = 1_000;
const RUNS = 5;

const bin = useBuild();
const folder = useFolders();

const spot = (k: number): number[] => [(k % 40) * 1.5, 0, Math.floor(k / 40) * 1.5];
function familiarDocument(): JsonObject {
  const items: Record<string, JsonObject> = {};
  for (let k = 0; k < BOXES; k++) items[`box${k}`] = { kind: 'familiar.box@1', params: { position: spot(k) } };
  return sceneOf('familiar-436', items, { packs: [`${FAMILIAR.id}@${FAMILIAR.version}`] });
}
function builderDocument(): JsonObject {
  const items: Record<string, JsonObject> = {};
  for (let k = 0; k < BOXES; k++) items[`box${k}`] = { kind: 'slab@1', params: { size: [1, 1, 1], paint: { fill: { role: 'accent' } } }, at: { pos: spot(k), rot: [0, 0, 0], scale: [1, 1, 1], pivot: [0, 0.5, 0] } };
  return sceneOf('builder-436', items);
}
function chestScene(store: string): JsonObject {
  const sha = putEvidence(store, chestGlb());
  const looks: Record<string, JsonObject> = {};
  for (const [id, item] of Object.entries(chestDocument()['items'] as Record<string, JsonObject>)) looks[id] = { kind: item['kind']!, params: item['params']! };
  return sceneOf('chest-436', { ...looks, chest: { kind: 'mesh.asset@1', params: { sha256: sha, node: 0 }, material: 'wood' } }, { requires: { modules: { scene3d: '^1', effects: '^1' } }, assets: { chest: { sha256: sha, kind: 'mesh', license: CC0 } } });
}
const chestOutputs = (profiles: JsonObject[], out: string): JsonObject => Object.fromEntries(profiles
  .filter((p) => p['format'] !== 'fbx')
  .map((p) => [String(p['name']), { profile: String(p['name']), file: join(out, `chest.${String(p['name'])}.${String(p['format'] ?? 'glb')}`) }]));
const geometryCall: JsonObject = { call: 'geometry', doc: DOC, t: '0s' };
function familiarScenario(store: string, document: JsonObject): JsonObject {
  mkdirSync(store, { recursive: true });
  return scenarioOf(store, document, [geometryCall], { packs: [{ id: FAMILIAR.id, dir: FAMILIAR.dir }] });
}
const wallMs = (reply: JsonValue | undefined): number | null => {
  const timing = isObject(reply) && isObject(reply['receipt']) ? reply['receipt']['timing'] : undefined;
  const wall = isObject(timing) ? timing['wall'] : undefined;
  return typeof wall === 'number' && Number.isFinite(wall) && wall > 0 ? wall * 1000 : null;
};

function statusOf(judged: Judged): Status {
  return judged.status === 'PASS' ? 'PASS' : judged.status === 'FAIL' ? 'FAIL' : 'INCONCLUSIVE';
}

function releaseShow(dir: string): string {
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const args = ['build', '--locked', '--release', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, CARGO_INCREMENTAL: '0' } });
  expect(r.status, `cargo ${args.join(' ')}: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const out = join(dir, 'deep-show');
  copyFileSync(join(target, 'release', 'deep-show'), out);
  return out;
}

describe(`${AC[9]} budgets: a familiar recipe within its builder's cost, the house export under 2 s and 300 MB, the chest for every shipped profile under 60 s and 2 GB`, () => {
  it(`${AC[9]} the local preflight holds a task for this criterion that it compares with the merge base, what each budget times answers, and on a reference Mac at rest five readings after a warm-up judge PASS by the lane's rule`, async () => {
    const gaps: string[] = [];
    const budgets = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as JsonObject;
    const tasks = (Array.isArray(budgets['tasks']) ? budgets['tasks'] : []).filter(isObject);
    const task = tasks.find((t) => Array.isArray(t['criteria']) && t['criteria'].includes('#436.8637c528'));
    if (!task) gaps.push('benchmarks/tasks holds no task whose criteria name #436.8637c528, so the local preflight compares none of these budgets with the merge base');
    else for (const [name, limit] of Object.entries(BUDGETS)) if (!isObject(task['targets']) || task['targets'][name] !== limit) gaps.push(`task ${String(task['id'])}: targets.${name} is ${brief(isObject(task['targets']) ? task['targets'][name] : undefined)}, not ${limit}`);
    try { (await bench()).validateBudgets(budgets, { tasks: [] }); } catch (e) { gaps.push(`the lane's validator refuses benchmarks/budgets.json: ${(e as Error).message}`); }

    const houseStore = folder();
    const [houseReply] = presentedThen(bin(), scenarioOf(houseStore, houseDoc(), [exportCall(join(houseStore, 'house.glb'), { keep: { ids: 'extras' } })]));
    if (houseReply!['outcome'] !== 'exported') gaps.push(`the house isn't exported: ${brief(houseReply, 2000)}`);
    else if (wallMs(houseReply) === null) gaps.push(`the house export's receipt has no timing.wall in seconds: ${brief(houseReply!['receipt'], 1500)}`);

    const chestStore = folder();
    const [listed] = presentedThen(bin(), scenarioOf(chestStore, sceneOf('empty-436', {}), [registriesCall]));
    const listedProfiles = shippedProfiles(listed!);
    if (listedProfiles.length < 2) gaps.push(`deep://registries lists ${listedProfiles.length} profiles in profile.engine@1, not plain glTF and at least one importer's`);
    else {
      const outputs = chestOutputs(listedProfiles, join(chestStore, 'out'));
      const [chestReply] = presentedThen(bin(), scenarioOf(chestStore, chestScene(chestStore), [exportCall(join(chestStore, 'out', 'chest.glb'), { outputs })]));
      if (chestReply!['outcome'] !== 'exported') gaps.push(`the chest isn't exported for every shipped profile: ${brief(chestReply, 2000)}`);
      else {
        const files = isObject(chestReply!['receipt']) && isObject(chestReply!['receipt']['files']) ? chestReply!['receipt']['files'] : {};
        for (const o of Object.values(outputs)) if (isObject(o) && typeof files[String(o['file']).split('/').at(-1)!] !== 'string') gaps.push(`the chest's receipt names no file ${String(o['file']).split('/').at(-1)} for profile ${String(o['profile'])}`);
        if (wallMs(chestReply) === null) gaps.push(`the chest export's receipt has no timing.wall in seconds: ${brief(chestReply!['receipt'], 1500)}`);
      }
    }

    for (const [what, document] of [['the familiar boxes', familiarDocument()], ['the builder boxes', builderDocument()]] as const) {
      const [geometry] = presentedThen(bin(), familiarScenario(folder(), document));
      if (geometry!['outcome'] === 'refused') gaps.push(`${what}: geometry is refused: ${brief(geometry, 1500)}`);
    }
    none(gaps, 'what the budgets time and the task the preflight compares');

    const b = await bench();
    const machine = b.fingerprint();
    const rest = b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, idle: Array.from({ length: RUNS }, () => b.idleSince(b.idleMark())) });
    if (statusOf(rest) !== 'PASS') inconclusive(`no reading counts here: ${rest.reason ?? rest.status}`);
    const dir = folder();
    const show = releaseShow(dir);
    const timed = (scenario: JsonObject, name: string): { measured: Measured; replies: JsonValue[] } => {
      const file = join(dir, `${name}.json`);
      writeFileSync(file, `${JSON.stringify(scenario)}\n`);
      const mark = b.idleMark();
      const run = b.measureOnce(['/bin/sh', '-c', 'exec "$0" run < "$1"', show, file], REPO, false, 600_000, false);
      const measured = { ...run, idle: b.idleSince(mark) };
      const answer = JSON.parse(measured.stdout.trim().split('\n').at(-1) ?? 'null') as JsonValue;
      expect(isObject(answer) && answer['ok'], `${name}: deep-show run answers ok: ${measured.stdout.slice(0, 1500)}`).toBe(true);
      return { measured, replies: (answer as JsonObject)['replies'] as JsonValue[] };
    };
    const five = (scenario: () => JsonObject, name: string): { measured: Measured; replies: JsonValue[] }[] => {
      timed(scenario(), `${name}-warm`);
      return Array.from({ length: RUNS }, (_, k) => timed(scenario(), `${name}-${k}`));
    };

    const exported = (runs: { replies: JsonValue[] }[], what: string): void => runs.forEach((r, k) => expect(isObject(r.replies[1]) && r.replies[1]['outcome'], `${what} reading ${k}: exported`).toBe('exported'));
    const house = five(() => { const s = join(dir, 'house'); mkdirSync(s, { recursive: true }); return scenarioOf(s, houseDoc(), [exportCall(join(s, 'house.glb'), { keep: { ids: 'extras' } })]); }, 'house');
    const listedStore = join(dir, 'listed');
    mkdirSync(listedStore, { recursive: true });
    const profiles = shippedProfiles(presentedThen(show, scenarioOf(listedStore, sceneOf('empty-436', {}), [registriesCall]))[0]!);
    const chest = five(() => { const s = join(dir, 'chest'); mkdirSync(s, { recursive: true }); return scenarioOf(s, chestScene(s), [exportCall(join(s, 'out', 'chest.glb'), { outputs: chestOutputs(profiles, join(s, 'out')) })]); }, 'chest');
    exported(house, 'the house');
    exported(chest, 'the chest');
    const familiar = five(() => familiarScenario(join(dir, 'familiar'), familiarDocument()), 'familiar');
    const builder = five(() => familiarScenario(join(dir, 'builder'), builderDocument()), 'builder');

    const idle = (runs: { measured: Measured }[]): (number | null)[] => runs.map((r) => r.measured.idle);
    const loads = (runs: { measured: Measured }[]): { start: number; end: number }[] => runs.map((r) => ({ start: r.measured.loadStart, end: r.measured.loadEnd }));
    const walls = (runs: { replies: JsonValue[] }[]): number[] => runs.map((r) => wallMs(r.replies[1]) ?? Number.NaN);
    const judged: Record<string, Judged> = {
      house_export_ms: b.judgeLimit({ limit: BUDGETS.house_export_ms, runs: walls(house), fingerprint: machine, idle: idle(house), loads: loads(house) }),
      house_peak_bytes: b.judgeLimit({ limit: BUDGETS.house_peak_bytes, runs: house.map((r) => r.measured.peakBytes), fingerprint: machine, idle: idle(house), loads: loads(house) }),
      chest_export_ms: b.judgeLimit({ limit: BUDGETS.chest_export_ms, runs: walls(chest), fingerprint: machine, idle: idle(chest), loads: loads(chest) }),
      chest_peak_bytes: b.judgeLimit({ limit: BUDGETS.chest_peak_bytes, runs: chest.map((r) => r.measured.peakBytes), fingerprint: machine, idle: idle(chest), loads: loads(chest) }),
      familiar_within_builder_ms: b.judgeLimit({ limit: 0, main: builder.map((r) => r.measured.elapsedMs), runs: familiar.map((r) => r.measured.elapsedMs), fingerprint: machine, idle: idle(familiar), loads: loads(familiar) }),
    };
    const readings = Object.entries(judged).map(([name, j]) => `${name}: ${j.status}${j.reason ? ` (${j.reason})` : ''}`);
    const statuses = Object.values(judged).map(statusOf);
    expect(statuses.filter((s) => s === 'FAIL'), readings.join('\n')).toEqual([]);
    if (statuses.some((s) => s !== 'PASS')) inconclusive(readings.join('; '));
  }, 4 * TIMEOUT);
});
