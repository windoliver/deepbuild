import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REPO, arr, blocked, buildEnv, cleanUpAfterTheFile, count, obj, str, tempDir, type JsonObject, type JsonValue } from '../3517/helpers.ts';

cleanUpAfterTheFile();

const AC6 = 'AC6 #3807.e97e703e';
const CHECK = join('scripts', 'view-count.mjs');
const KEPT = 'crates/deep-app/view-count.json';
const FOLDER = 'tests/acceptance/3807-redraft-ac6/fixtures';
const HERE_FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const DOCUMENTS = ['arrange', 'inset', 'lens-dirt', 'map', 'overlay-frame', 'overlay-view'].map((name) => `${FOLDER}/${name}.json`);
const MAP_DOCUMENT = `${FOLDER}/map.json`;
const NAMED = ['maps', 'insets', 'look/bloom/dirt', 'arrange@1', 'overlay.view@1', 'overlay.frame@1'];
const PLANT = 'count_reads_json_assets_only';

interface Count { counted: number; refused: [string, string][] }
interface Checked { status: number | null; lines: string[]; told: string }

function viewCountCheck(args: string[], plant?: string): Checked {
  const env = Object.fromEntries(Object.entries(buildEnv()).filter(([key]) => key !== 'DEEP_CANVAS_PLANT'));
  const r = spawnSync(process.execPath, [join(REPO, CHECK), ...args], {
    cwd: REPO, env: { ...env, ...(plant ? { DEEP_CANVAS_PLANT: plant } : {}) }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 3_300_000, killSignal: 'SIGKILL',
  });
  if (r.error) throw blocked(`node ${CHECK} could not run: ${r.error.message}`);
  const told = `exit ${r.status}; stdout: ${(r.stdout ?? '').slice(0, 3000)}; stderr: ${(r.stderr ?? '').slice(-600)}`;
  if (r.status === 3) throw blocked(`node ${CHECK} couldn't build or run the app: ${told}`);
  return { status: r.status, lines: (r.stdout ?? '').split('\n').filter((l) => l !== ''), told };
}

function countKeptIn(root: string): Count {
  const kept = obj(JSON.parse(readFileSync(join(root, KEPT), 'utf8')) as JsonValue, KEPT);
  const refused = Object.entries(obj(kept['refused'], `${KEPT}: refused`)).flatMap(([reason, paths]) =>
    arr(paths, `${KEPT}: refused["${reason}"]`).map((p, i): [string, string] => [str(p, `${KEPT}: refused["${reason}"][${i}]`), reason]));
  return { counted: count(kept['counted'], `${KEPT}: counted`), refused };
}

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

function mapImagesBesideTheDocument(root: string, path: string): string[] {
  const file = join(root, path);
  const doc = JSON.parse(readFileSync(file, 'utf8')) as JsonObject;
  const items = Object.values((doc['items'] ?? {}) as JsonObject) as JsonObject[];
  const maps = items.flatMap((item) => Object.values((((item?.['params'] ?? {}) as JsonObject)['maps'] ?? {}) as JsonObject)).filter((v): v is string => typeof v === 'string');
  const beside = new Set(readdirSync(dirname(file)).map((name) => join(dirname(file), name)).filter((f) => statSync(f).isFile()).map((f) => sha256(readFileSync(f))));
  return maps.filter((sha) => beside.has(sha));
}

function refusalsTheCriterionNames(root: string, count: Count): string[] {
  const named: string[] = [];
  for (const [path, reason] of count.refused) {
    const what = reason.startsWith('feature_absent:') ? reason.slice('feature_absent:'.length).trim() : null;
    if (what !== null && NAMED.some((n) => what === n || what.startsWith(`${n}/`))) named.push(`${path}: ${reason}`);
    const images = reason.startsWith('asset_missing') ? mapImagesBesideTheDocument(root, path) : [];
    if (images.length > 0) named.push(`${path}: ${reason}, with its map's image ${images.join(', ')} beside it`);
  }
  return named;
}

function treeOfThisFoldersFixtures(): string {
  const tree = join(tempDir(), 'tree');
  mkdirSync(join(tree, FOLDER), { recursive: true });
  mkdirSync(join(tree, dirname(KEPT)), { recursive: true });
  for (const name of readdirSync(HERE_FIXTURES)) copyFileSync(join(HERE_FIXTURES, name), join(tree, FOLDER, name));
  return tree;
}

function countOfThisFoldersFixtures(plant?: string): { tree: string; count: Count } {
  const tree = treeOfThisFoldersFixtures();
  const ran = viewCountCheck(['--root', tree, '--write'], plant);
  expect(ran.status, `node ${CHECK} --root <a tree of ${FOLDER}> --write writes what the app's view says of each document; ${ran.told}`).toBe(0);
  return { tree, count: countKeptIn(tree) };
}

describe(`${AC6} the count keeps none of the refusals this issue removes`, () => {
  it(`${AC6} the kept count refuses no document as feature_absent for maps, insets, lens dirt, arrange@1, overlay.view@1 or overlay.frame@1, nor as asset_missing for a map whose image sits beside it, and node ${CHECK} passes`, () => {
    const named = refusalsTheCriterionNames(REPO, countKeptIn(REPO));
    const ran = viewCountCheck([]);
    console.log(`PROOF #3807 AC6 kept count: ${JSON.stringify(named)}`);
    console.log(`PROOF #3807 AC6 node ${CHECK}: ${JSON.stringify(ran.lines)}`);
    expect(named, `${KEPT} keeps none of the refusals AC6 names`).toEqual([]);
    expect(ran.status, `node ${CHECK} exits 0 on the checkout; ${ran.told}`).toBe(0);
    expect(ran.lines.filter((l) => l.startsWith('PASS view count:')), `node ${CHECK} prints one PASS line; ${ran.told}`).toHaveLength(1);
  }, 3_600_000);

  it(`${AC6} the app's view counts each of this folder's documents with a map beside it, an inset, lens dirt, arrange@1, overlay.view@1 and overlay.frame@1, and refuses none of them for what AC6 names`, () => {
    const { tree, count } = countOfThisFoldersFixtures();
    console.log(`PROOF #3807 AC6 this folder's documents: ${JSON.stringify(count)}`);
    expect(count.counted, `the view counts each of ${DOCUMENTS.join(', ')} as a 3D document`).toBe(DOCUMENTS.length);
    expect(refusalsTheCriterionNames(tree, count), 'the view refuses none of them for what AC6 names').toEqual([]);
  }, 3_600_000);

  it(`${AC6} planted ${PLANT}: a count that finds only the .json files beside a document refuses the map as asset_missing, and the check names it`, () => {
    const { tree, count } = countOfThisFoldersFixtures(PLANT);
    console.log(`PROOF #3807 AC6 planted ${PLANT}: ${JSON.stringify(count)}`);
    const named = refusalsTheCriterionNames(tree, count);
    expect(named.filter((n) => n.startsWith(`${MAP_DOCUMENT}: asset_missing`)), `under DEEP_CANVAS_PLANT=${PLANT} the map's refusal is asset_missing with its image beside it; ${JSON.stringify(count.refused)}`).toHaveLength(1);
  }, 3_600_000);
});
