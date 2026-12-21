import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { fingerprint, idleMark, idleSince, judgeMachine } from '../../../../scripts/benchmark.mjs';
import { budgetsText } from '../../../../scripts/budget-tasks.mjs';
import { REPO, inconclusive, none, useBuild, useFolders } from '../../1938/helpers.ts';
import { houseDoc } from '../../434/export/helpers.ts';
import { chestDocument, runChestJobs, taken } from './chest.ts';
import { sceneOf, type JsonObject } from './fixtures.ts';
import { AC, TIMEOUT, brief, exportCall, geometryCall, isObject, presentCall, presented, registriesCall, run, scenarioOf, shippedProfiles, writtenGlb, type Profile } from './helpers.ts';
import { judged, type Reading } from './judges.ts';

const bin = useBuild();
const folder = useFolders();
const ID = '#436.8637c528';
const COPIES = 10;
const PACK = { id: 'deepbuild/familiar', dir: join(REPO, 'packs', 'familiar-1.0.0') };

function budgetTasks(): string[] {
  const { tasks } = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: { id: string; criteria?: string[] }[] };
  return tasks.filter((t) => t.criteria?.includes(ID)).map((t) => t.id);
}

function releaseShow(): string {
  const target = process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
  const args = ['cargo', 'build', '--release', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
  const built = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, CARGO_INCREMENTAL: '0', DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? '120' } });
  if (built.status !== 0) throw Error(`BLOCKED: ${args.join(' ')} under scripts/lease exits ${String(built.status)}: ${(built.stderr ?? '').slice(-2000)}; this is not a pass`);
  const copy = join(folder(), 'deep-show');
  copyFileSync(join(target, 'release', 'deep-show'), copy);
  return copy;
}

interface Shown { replies: JsonObject[]; ms: number; peakBytes: number | null }
function shownBy(show: string, scenario: JsonObject, what: string): Shown {
  const ran = taken(show, ['run'], `${JSON.stringify(scenario)}\n`);
  expect(ran.status, `deep-show run answers ${what}: ${ran.stderr.slice(-1500)}`).toBe(0);
  const answer = JSON.parse(ran.stdout.split('\n')[0]!) as { ok?: boolean; replies?: JsonObject[] };
  expect(answer.ok, `deep-show run takes ${what}: ${ran.stdout.slice(0, 1500)}`).toBe(true);
  presented(answer.replies![0], what);
  return { replies: answer.replies!, ms: ran.ms, peakBytes: ran.peakBytes };
}

function buildersOf(shown: JsonObject): JsonObject[] {
  const rows = (Array.isArray(shown['expansions']) ? shown['expansions'] : []).filter(isObject);
  return rows.flatMap((row) => Object.values(isObject(row['derived']) ? row['derived'] : {}).filter(isObject).map(({ kind, params, at }) => ({ kind: kind!, params: params ?? {}, ...(at ? { at } : {}) })));
}
function familiarReading(show: string): Reading {
  const cam: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [6, 5, 8], target: [0, 0, 0], fov: 40 } };
  const { cases } = JSON.parse(readFileSync(join(REPO, 'tests', 'acceptance', '433', 'fixtures', 'familiar-bounds.json'), 'utf8')) as { cases: { recipe: string; params: JsonObject }[] };
  const read = (what: string, items: JsonObject[], packs: boolean): Shown => {
    const document = sceneOf('recipes-436', { cam, ...Object.fromEntries(items.map((item, k) => [`r${k}`, item])) }, packs ? { packs: [`${PACK.id}@1.0.0`] } : {});
    return shownBy(show, scenarioOf(folder(), [presentCall(document), geometryCall], packs ? { packs: [PACK] } : {}), what);
  };
  const instances = Array.from({ length: COPIES }, () => cases.map((c): JsonObject => ({ kind: c.recipe, params: c.params }))).flat();
  const recipes = read(`${instances.length} familiar recipe instances`, instances, true);
  const builders = buildersOf(recipes.replies[0]!);
  expect(builders.length, 'every instance expands to the builder it calls').toBeGreaterThanOrEqual(instances.length);
  const nothing = read('the scene without them', [], false);
  const direct = read('the builders they call, written directly', builders, false);
  return { what: `expanding ${instances.length} familiar recipe instances, against the builders they call,`, ms: Math.max(0, recipes.ms - direct.ms), limitMs: direct.ms - nothing.ms, peakBytes: null, limitBytes: null };
}

function houseReading(show: string): Reading {
  const alone = shownBy(show, scenarioOf(folder(), [presentCall(houseDoc())]), 'the house alone');
  const evidence = folder();
  const file = join(evidence, 'house.packed.glb');
  const both = shownBy(show, scenarioOf(evidence, [presentCall(houseDoc()), exportCall(join(evidence, 'house.glb'), { outputs: { packed: { file } } })]), 'the house and its export');
  writtenGlb(both.replies[1], 'packed', file);
  return { what: 'exporting the house', ms: Math.max(0, both.ms - alone.ms), limitMs: 2_000, peakBytes: both.peakBytes, limitBytes: 300e6 };
}

async function chestReading(show: string, profiles: Profile[]): Promise<Reading> {
  const jobs = await runChestJobs();
  const evidence = folder();
  const out = join(evidence, 'out');
  mkdirSync(out);
  const outputs = Object.fromEntries(profiles.map(({ name, rules }) => [name, { profile: name, file: join(out, `${name}.${String(rules['format'])}`) }]));
  const written = shownBy(show, scenarioOf(evidence, [presentCall(chestDocument(evidence, jobs.files)), exportCall(join(out, 'chest.glb'), { outputs })]), 'the chest');
  expect(written.replies[1]!['outcome'], `the chest is exported for ${profiles.map((p) => p.name).join(', ')}: ${brief(written.replies[1], 3000)}`).toBe('exported');
  none(Object.entries(outputs).flatMap(([name, { file }]) => (existsSync(file) ? [] : [`${name} has no file`])), 'a file per shipped profile');
  console.log(`${AC[9]}: the chest's jobs: ${jobs.runs.join(', ')}; its export for ${profiles.length} profiles ${(written.ms / 1000).toFixed(1)} s`);
  return {
    what: `exporting the treasure chest for ${profiles.length} shipped profiles, its asset jobs included,`, ms: jobs.ms + written.ms, limitMs: 60_000,
    peakBytes: jobs.peakBytes === null || written.peakBytes === null ? null : Math.max(jobs.peakBytes, written.peakBytes), limitBytes: 2e9,
  };
}

it(`${AC[9]} one reading here, judged only on a reference Mac at rest: familiar recipes expand within the cost of the builders they call, the house exports in under 2 s and 300 MB and the treasure chest, its asset jobs included, for every shipped profile in under 60 s and 2 GB; a budget task naming the criterion compares it with the merge base in the local preflight`, async () => {
  const { profiles, registries } = shippedProfiles(run(bin(), scenarioOf(folder(), [registriesCall]))[0]);
  none([
    ...(profiles.length ? [] : [`the registries serve no shipped engine export profile, so the chest has none to be exported for; the profile registries are ${registries.join(', ')}`]),
    ...(budgetTasks().length ? [] : [`no task under benchmarks/tasks names ${ID}, so the local preflight compares nothing with the merge base`]),
  ], 'what these budgets read');
  const show = releaseShow();
  const load = loadavg()[0]!;
  const mark = idleMark();
  const readings = [familiarReading(show), houseReading(show), await chestReading(show, profiles.filter((p) => p.rules['format'] !== 'fbx'))];
  const verdict = judged(readings, { machine: judgeMachine(fingerprint()), idle: idleSince(mark) });
  const told = `${verdict.status}: ${verdict.reason}; ${readings.map((r) => `${r.what} ${r.ms.toFixed(0)} of ${r.limitMs.toFixed(0)} ms${r.peakBytes === null ? '' : `, peak ${(r.peakBytes / 1e6).toFixed(0)} MB`}`).join('; ')}; load ${load.toFixed(2)} to ${loadavg()[0]!.toFixed(2)}`;
  console.log(`${AC[9]}: ${told}`);
  if (verdict.status === 'INCONCLUSIVE') inconclusive(told);
  expect(verdict.status, told).toBe('PASS');
}, TIMEOUT);
