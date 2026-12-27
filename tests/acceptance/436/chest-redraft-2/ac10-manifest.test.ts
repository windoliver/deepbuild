import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REPO, useBuild } from '../../1938/helpers.ts';
import { validate } from '../../434/export/helpers.ts';
import { cratesDoc } from './documents.ts';
import { AC, TIMEOUT, arr, brief, exportFor, importerProfiles, isObject, obj, readJson, useKeptFolder, writeJson, type JsonObject, type JsonValue } from './helpers.ts';
import { MANIFEST } from './importers.ts';

const show = useBuild();
const folder = useKeptFolder();
afterEach(() => vi.unstubAllEnvs());

const shippedSuite = (): JsonObject => readJson(join(REPO, 'scripts', 'parity-suite.json'));
const importFixture = (shipped: string, name: string, criterion: string, profile: string): JsonObject => ({
  ...obj(arr(shippedSuite()['fixtures'], 'the shipped fixtures').find((f) => isObject(f) && f['name'] === shipped), `the shipped fixture ${shipped}`), name, criterion, profile,
});
const NEED_THE_RUNNER = [
  importFixture('parity/io/import-settings.scene', '436/chest-through-the-runner', AC[4], 'blender'),
  importFixture('parity/io/skin-import-hierarchy.scene', '436/walker-through-the-runner', AC[6], 'blender'),
];
const FREE = importFixture('parity/io/import-settings.scene', '436/omi-through-the-free-importer', AC[1], 'godot');

function runImportLane(dir: string): JsonObject {
  const lane = obj(obj(shippedSuite()['lanes'], 'the shipped lanes')['import'], 'the shipped import lane');
  const suite = writeJson(join(dir, 'suite.json'), { lanes: { import: lane }, fixtures: [...NEED_THE_RUNNER, FREE], waivers: [], expected_failures: [] });
  const ran = spawnSync(process.execPath, [join(REPO, 'scripts', 'parity-suite.mjs'), 'run', 'import', '--suite', suite, '--store', join(dir, 'store'), '--commit', '0'.repeat(40), '--manifest', MANIFEST], { cwd: REPO, encoding: 'utf8', maxBuffer: 2 ** 28 });
  const line = (ran.stdout ?? '').trim().split('\n').at(-1) ?? '';
  let record: JsonValue = null;
  try { record = JSON.parse(line) as JsonValue; } catch { record = null; }
  expect(isObject(record), `parity-suite.mjs run import --manifest <manifest.json> prints its record; exit ${String(ran.status)}, stdout ${line.slice(0, 1500)}, stderr ${(ran.stderr ?? '').slice(-1500)}`).toBe(true);
  return record as JsonObject;
}

describe(`AC10 ${AC[10]} the acceptance manifest names the private runner for AC4 and AC6`, () => {
  it(`AC10 ${AC[10]} with no private runner installed, the two criteria the manifest names it for are BLOCKED with one unblock ask, and the free headless importer's and the validator's still decide`, async () => {
    const criteria = obj(readJson(MANIFEST)['criteria'], 'the manifest\'s criteria');
    expect(Object.fromEntries(Object.entries(criteria).map(([id, c]) => [id, obj(c, id)['runner']])), 'the manifest\'s runners by criterion').toEqual({ [AC[4]]: 'private', [AC[6]]: 'private' });
    const dir = folder();
    const absent = join(dir, 'no-private-runner');
    mkdirSync(absent);
    vi.stubEnv('DEEP_PRIVATE_RUNNER', absent);

    const record = runImportLane(dir);
    const rows = arr(record['rows'], 'the lane\'s rows').map((r) => obj(r, 'a row'));
    const verdictOf = (fixture: JsonObject): string => String(rows.find((r) => r['fixture'] === fixture['name'])?.['verdict']);
    expect(NEED_THE_RUNNER.map(verdictOf), `the rows of the criteria that need the private runner: ${brief(rows, 2500)}`).toEqual(['BLOCKED', 'BLOCKED']);
    const asks = arr(record['asks'], 'the lane\'s asks');
    expect(asks.length, `one unblock ask for the missing private runner: ${brief(asks)}`).toBe(1);
    expect(brief(asks[0]), 'the ask names the private runner').toMatch(/private.runner/i);
    expect(verdictOf(FREE), `the free headless importer's own row still decides: ${brief(rows, 2500)}`).toBe('PASS');

    const evidence = folder();
    const { outputs } = exportFor(show(), evidence, cratesDoc(), importerProfiles(show(), evidence).filter((p) => p.name === 'gltf'), { keep: { ids: 'extras' } });
    const plain = outputs.get('gltf')!;
    expect(obj(plain.row['validator'], 'receipt.outputs.gltf.validator')['errors'], 'the validator still decides on an exported file').toBe(0);
    expect((await validate(plain.file, 'gltf.glb')).errors, 'the pinned validator agrees').toBe(0);
  }, TIMEOUT);
});
