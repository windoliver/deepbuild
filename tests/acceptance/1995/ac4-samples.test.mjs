import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join, normalize } from 'node:path';
import { after, test } from 'node:test';
import { ROOT, admitted, blocked, brief, inconclusive, judgeFails, judgePasses, none, probeFiles, sha256, tidy, TEST_MS } from './helpers.mjs';

after(tidy);

const TABLE = 'scripts/gltf-samples.json';
const LOCK = 'scripts/fetch-lock.json';
const RAW = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets';
const CACHE = join(homedir(), '.deepbuild', 'fetched');
const VALIDATOR = '2.0.0-dev.3.10';
const STATES = ['imported', 'converted_in', 'refused'];
const PER_FETCH = 150;
const PER_RUN = 120;

function readJson(path, what) {
  assert.ok(existsSync(join(ROOT, path)), `${what}: ${path} is not there`);
  try {
    return JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
  } catch (error) {
    return assert.fail(`${what}: ${path} is no JSON: ${error.message}`);
  }
}

function tableProblems(table) {
  const found = [];
  if (!/^[0-9a-f]{40}$/.test(String(table?.commit))) found.push(`${TABLE} pins no commit by its 40 hex characters: ${brief(table?.commit ?? null)}`);
  if (!table?.folders || typeof table.folders !== 'object' || Array.isArray(table.folders)) found.push(`${TABLE} has no folders object`);
  for (const [folder, row] of Object.entries(table?.folders ?? {})) {
    if (!STATES.includes(row?.state)) found.push(`${folder}'s row names no state of ${STATES.join(', ')}: ${brief(row)}`);
    else if (row.state !== 'imported' && (typeof row.code !== 'string' || !row.code)) found.push(`${folder}'s row says ${row.state} with no named code`);
  }
  return found;
}

function coverageProblems(folders, table) {
  const rows = table?.folders ?? {};
  const listed = new Set(folders);
  return [
    ...folders.filter((folder) => !(folder in rows)).map((folder) => `the sample folder ${folder} has no row in ${TABLE}`),
    ...Object.keys(rows).filter((folder) => !listed.has(folder)).map((folder) => `${TABLE} has a row for ${folder}, which the sample set at its commit doesn't hold`),
  ];
}

function stateProblems(folder, row, entry, errors) {
  const found = [];
  const crashed = !entry || (entry.code === undefined && !admitted(entry)) || /the probe failed on the file/.test(String(entry.what ?? ''));
  if (crashed) return [`${folder} crashed the probe: ${brief(entry ?? null, 300)}`];
  if (admitted(entry) && errors > 0) found.push(`${folder} is imported, and the Khronos glTF Validator reports ${errors} errors for its file`);
  if (row.state === 'imported' && !admitted(entry)) found.push(`${folder} ends refused ${entry.code} (${brief(entry.what ?? '', 200)}), where its row says imported`);
  if (row.state === 'refused' && entry.code !== row.code) found.push(`${folder} ends ${admitted(entry) ? 'imported' : `refused ${entry.code}`}, where its row says refused ${row.code}`);
  if (row.state === 'converted_in' && entry.code !== 'extension_required') found.push(`${folder} ends ${admitted(entry) ? 'imported' : `refused ${entry.code}`}, where its row says converted in, the route of a file the probe refuses with extension_required`);
  return found;
}

function fetched(rows) {
  const blockedLines = [];
  const failed = [];
  for (let at = 0; at < rows.length; at += PER_FETCH) {
    const urls = rows.slice(at, at + PER_FETCH).map((row) => row.url);
    const ran = spawnSync(process.execPath, ['scripts/fetch-lock.mjs', 'fetch', ...urls], { cwd: ROOT, env: process.env, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 60 * 60_000, killSignal: 'SIGKILL' });
    if (ran.error) inconclusive(`scripts/fetch-lock.mjs did not finish: ${ran.error.message}`);
    const lines = String(ran.stdout ?? '').split('\n');
    blockedLines.push(...lines.filter((line) => line.startsWith('BLOCKED')));
    failed.push(...lines.filter((line) => line.startsWith('FAIL') || line.startsWith('INVALID')));
    if (ran.status !== 0 && !lines.some((line) => /^(BLOCKED|FAIL|INVALID)/.test(line))) inconclusive(`scripts/fetch-lock.mjs exited ${ran.status} and said why nowhere: ${brief(ran.stderr)}`);
  }
  none(failed, 'the lock\'s rows for the sample set fetch to their pinned hashes');
  if (blockedLines.length) blocked(`${blockedLines.length} files of the Khronos sample set aren't in ${CACHE} at their pinned hashes and can't be fetched now (first: ${blockedLines[0]})\n  Unblock: let this machine fetch what the lock lists, checked against its pinned hashes: DEEP_FETCH_NETWORK=1 node scripts/fetch-lock.mjs fetch`);
}

function validator() {
  const dir = join(ROOT, 'node_modules', 'gltf-validator');
  let version;
  try {
    version = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version;
  } catch {
    blocked(`the Khronos glTF Validator ${VALIDATOR} isn't installed in the checkout's node_modules; run npm ci`);
  }
  if (version !== VALIDATOR) blocked(`node_modules holds gltf-validator ${version}, not the pinned ${VALIDATOR}; run npm ci`);
  return createRequire(join(ROOT, 'package.json'))(dir);
}

async function validationErrors(v, file) {
  const beside = dirname(file);
  const report = await v.validateBytes(new Uint8Array(readFileSync(file)), {
    maxIssues: 0,
    externalResourceFunction: async (uri) => {
      const path = normalize(join(beside, decodeURIComponent(uri)));
      if (!path.startsWith(beside)) throw new Error(`${uri} leaves its folder`);
      return new Uint8Array(readFileSync(path));
    },
  });
  return Number(report?.issues?.numErrors ?? 0);
}

test('AC4 #1995.7959e971 every model and variant folder of the Khronos sample set at the pinned commit ends in the state its row in the expectation table names, with 0 folders unlisted, 0 crashes, and no file the Khronos glTF Validator reports an error for imported', { timeout: TEST_MS }, async () => {
  const sample = ['A/glTF', 'A/glTF-Binary', 'B/glTF'];
  const sampleTable = { commit: 'a'.repeat(40), folders: { 'A/glTF': { state: 'imported' }, 'A/glTF-Binary': { state: 'refused', code: 'extension_required' }, 'B/glTF': { state: 'converted_in', code: 'extension_required' } } };
  judgePasses([...tableProblems(sampleTable), ...coverageProblems(sample, sampleTable)], 'a table with a row for each folder');
  const { 'A/glTF-Binary': _gone, ...short } = sampleTable.folders;
  judgeFails(coverageProblems(sample, { ...sampleTable, folders: short }), 'A/glTF-Binary', 'a planted table with one folder removed');
  judgePasses(stateProblems('A/glTF', sampleTable.folders['A/glTF'], { errors: [], probe: { mesh: {} } }, 0), 'an imported folder');
  judgeFails(stateProblems('A/glTF-Binary', sampleTable.folders['A/glTF-Binary'], { errors: [], probe: { mesh: {} } }, 0), 'A/glTF-Binary', 'a planted importer that reports imported for a file whose required extension it can\'t read');
  judgeFails(stateProblems('A/glTF', sampleTable.folders['A/glTF'], { errors: [], probe: { mesh: {} } }, 2), 'Validator', 'an import of a file the validator reports errors for');
  judgeFails(stateProblems('B/glTF', sampleTable.folders['B/glTF'], { code: 'out_of_range', path: '', what: 'the probe failed on the file' }, 0), 'crashed', 'a probe that panicked');

  const table = readJson(TABLE, 'the expectation table');
  none(tableProblems(table), 'the expectation table names a commit and a state for each row');
  const prefix = `gltf-samples/${table.commit}/`;
  const lock = readJson(LOCK, 'the lock file');
  const rows = (lock.files ?? []).filter((row) => typeof row?.path === 'string' && row.path.startsWith(prefix));
  none(rows.filter((row) => row.url !== `${RAW}/${table.commit}/${row.path.slice(prefix.length)}`).map((row) => `${row.path} is fetched from ${row.url}, not from the sample set at ${table.commit}`), `the lock's rows under ${prefix} each fetch that path of the pinned commit`);
  const indexRow = rows.find((row) => row.path === `${prefix}Models/model-index.json`);
  assert.ok(indexRow, `${LOCK} pins no ${prefix}Models/model-index.json, the sample set's own list of its models and variants`);

  fetched([indexRow]);
  const index = JSON.parse(readFileSync(join(CACHE, indexRow.path), 'utf8'));
  const mains = new Map();
  for (const model of index) for (const [variant, file] of Object.entries(model.variants ?? {})) mains.set(`${model.name}/${variant}`, `Models/${model.name}/${variant}/${file}`);
  const folders = [...mains.keys()];
  if (folders.length < 50) blocked(`the sample set's model-index.json lists ${folders.length} folders, too few to be the sample set`);
  none(coverageProblems(folders, table), `each of the sample set's ${folders.length} model and variant folders has a row, and no row names another`);
  const byPath = new Map(rows.map((row) => [row.path.slice(prefix.length), row]));
  none(folders.filter((folder) => !byPath.has(mains.get(folder))).map((folder) => `${folder}'s file ${mains.get(folder)} has no row in ${LOCK}`), 'the lock pins each folder\'s file');

  fetched(rows.filter((row) => row !== indexRow));
  const files = folders.map((folder) => join(CACHE, byPath.get(mains.get(folder)).path));
  const probed = { entries: new Map(), crashes: [] };
  for (let at = 0; at < files.length; at += PER_RUN) {
    const run = probeFiles(files.slice(at, at + PER_RUN));
    for (const [sha, entry] of run.entries) probed.entries.set(sha, entry);
    probed.crashes.push(...run.crashes);
  }
  none(probed.crashes, 'the probe ran over every sample file with 0 crashes');
  const v = validator();
  const failures = [];
  for (const [i, folder] of folders.entries()) {
    const entry = probed.entries.get(sha256(readFileSync(files[i])));
    const errors = admitted(entry) ? await validationErrors(v, files[i]) : 0;
    failures.push(...stateProblems(folder, table.folders[folder], entry, errors));
  }
  none(failures, `each of the ${folders.length} sample folders ends in the state its row names`);
});
