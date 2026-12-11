import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const REFUSES = '#5348.070fc370';
const PASSES = '#5348.267f3c2a';
const BASE = 'fe5c2e690bedc82f8401154dbf9e04985882cbdb';
const LEASE = join(REPO, 'scripts', 'lease');
const STAGE = join(REPO, 'scripts', 'release-stage.mjs');
const WAIT_MINUTES = '60';
const TIMEOUT = 3 * 3_600_000;
const PLANTED_FILE = 'packages/hub/dist/deep5348-planted.js';
const PLANTED_READ = "export const plantedJobOf = () => process.env['DEEP_454_PLANT'];\n";
const PLANT_VARIABLE = /DEEP_[A-Z0-9_]+?_PLANT/g;
const TEMP = realpathSync(tmpdir());
const made = [];

after(() => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });

const shown = (text = '') => String(text ?? '').replaceAll(TEMP, '<tmp>').replaceAll(tmpdir(), '<tmp>').replaceAll(homedir(), '~');
const tail = (text = '') => shown(String(text ?? '').trim().split('\n').slice(-15).join('\n').slice(-3000));

function tempFolder(label) {
  const dir = mkdtempSync(join(TEMP, `deep5348-${label}-`));
  made.push(dir);
  return dir;
}

function requireBuiltCheckout() {
  for (const built of ['packages/cli/dist/main.js', 'packages/hub/dist/jobs.js']) {
    if (!existsSync(join(REPO, built))) assert.fail(`BLOCKED: ${built} is not built, so the checkout can't be staged as built; run npm ci --no-audit --no-fund, then scripts/lease npm run build --workspaces --if-present`);
  }
}

function leasedStage(script, label) {
  requireBuiltCheckout();
  const out = join(tempFolder(label), 'stage');
  const argv = [process.execPath, script, '--out', out, '--here'];
  const run = spawnSync(LEASE, argv, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL',
    env: { ...process.env, CARGO_TARGET_DIR: join(REPO, 'target'), RUSTC_WRAPPER: '', DEEP_LEASE_WAIT: WAIT_MINUTES },
  });
  const shownArgv = argv.map((a) => shown(a.startsWith(REPO) ? relative(REPO, a) : a)).join(' ');
  if (/^INCONCLUSIVE no grant/m.test(run.stdout ?? '')) assert.fail(`INCONCLUSIVE: no build grant within ${WAIT_MINUTES} minutes, so \`${shownArgv}\` was not run: ${tail(run.stdout)}`);
  if (/^BLOCKED throttle/m.test(run.stdout ?? '')) assert.fail(`BLOCKED: scripts/lease could not run \`${shownArgv}\`: ${tail(run.stdout)}`);
  if (run.error) assert.fail(`BLOCKED: \`${shownArgv}\` under scripts/lease did not finish: ${run.error.message}`);
  return { status: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '', out };
}

function withHubReadingDigitPlant(stage) {
  requireBuiltCheckout();
  const file = join(REPO, PLANTED_FILE);
  writeFileSync(file, PLANTED_READ);
  try {
    return stage();
  } finally {
    rmSync(file, { force: true });
  }
}

function baseReleaseStageScript() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  const shownBase = spawnSync('git', ['show', `${BASE}:scripts/release-stage.mjs`], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (shownBase.status !== 0 || !shownBase.stdout.includes('PLANT_VARIABLE')) assert.fail(`BLOCKED: git show ${BASE.slice(0, 10)}:scripts/release-stage.mjs gave no script: ${tail(shownBase.stderr || String(shownBase.error))}`);
  const script = join(tempFolder('base-script'), 'release-stage.mjs');
  writeFileSync(script, shownBase.stdout);
  return script;
}

let plantedStage;
const stageOfPlantedCheckout = () => (plantedStage ??= withHubReadingDigitPlant(() => leasedStage(STAGE, 'planted')));

function stoppedBeforeItsCheck(run) {
  return run.status !== 0 && !/plant/i.test(run.stderr);
}

function refusesNamingPlantedFile(run) {
  return { refused: run.status !== 0, namesPlantedFile: run.stderr.includes(PLANTED_FILE) };
}

function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    const kind = lstatSync(path);
    return kind.isDirectory() ? filesUnder(path) : kind.isFile() ? [path] : [];
  });
}

function plantVariablesNamedIn(out) {
  if (!existsSync(out)) return [];
  const named = [];
  for (const file of filesUnder(out)) {
    const found = new Set(readFileSync(file, 'latin1').match(PLANT_VARIABLE) ?? []);
    for (const name of [...found].sort()) named.push(`${name} in ${relative(out, file)}`);
  }
  return named;
}

function stagedCleanly(run) {
  return { exit: run.status, stageJson: existsSync(join(run.out, 'stage.json')), named: plantVariablesNamedIn(run.out) };
}
const CLEAN = { exit: 0, stageJson: true, named: [] };

describe(`${PASSES} a release build of this checkout stages, and no staged file names a DEEP_<X>_PLANT`, () => {
  test(`${PASSES} release-stage.mjs --out <dir> --here passes on this checkout's release build, and no staged file names a DEEP_<X>_PLANT with or without digits`, { timeout: TIMEOUT }, () => {
    const run = leasedStage(STAGE, 'clean');
    if (stoppedBeforeItsCheck(run)) assert.fail(`BLOCKED: release-stage.mjs --out <dir> --here stopped before its planted-variable check, exit ${run.status}: ${tail(run.stderr || run.stdout)}`);
    const verdict = stagedCleanly(run);
    assert.deepEqual(verdict, CLEAN, `FAIL: release-stage exited ${run.status}${run.status ? `: ${tail(run.stderr)}` : ''}; staged files naming a plant variable: ${verdict.named.slice(0, 20).join(', ') || 'none'}`);
  });

  test(`${PASSES} planted twin: this checkout with a staged hub file reading DEEP_454_PLANT fails the judge, refused or naming it`, { timeout: TIMEOUT }, () => {
    const run = stageOfPlantedCheckout();
    if (stoppedBeforeItsCheck(run)) assert.fail(`BLOCKED: the planted stage stopped before its planted-variable check, exit ${run.status}: ${tail(run.stderr || run.stdout)}`);
    const verdict = stagedCleanly(run);
    assert.notDeepEqual(verdict, CLEAN, `FAIL: the judge would pass a stage whose hub reads DEEP_454_PLANT: exit ${verdict.exit}, stage.json ${verdict.stageJson}, no staged file names a plant variable`);
  });
});

describe(`${REFUSES} release-stage.mjs --here refuses a staged tree that reads DEEP_454_PLANT, and names the file`, () => {
  test(`${REFUSES} release-stage.mjs --out <dir> --here refuses a staged hub file that reads process.env['DEEP_454_PLANT'], and names that file`, { timeout: TIMEOUT }, () => {
    const run = stageOfPlantedCheckout();
    if (stoppedBeforeItsCheck(run)) assert.fail(`BLOCKED: the planted stage stopped before its planted-variable check, exit ${run.status}: ${tail(run.stderr || run.stdout)}`);
    assert.deepEqual(refusesNamingPlantedFile(run), { refused: true, namesPlantedFile: true }, `FAIL: release-stage exited ${run.status} on a staged ${PLANTED_FILE} that reads DEEP_454_PLANT: ${tail(run.stderr) || 'no refusal'}`);
  });

  test(`${REFUSES} planted twin: the base's release-stage.mjs, whose check misses digits, stages that tree without refusing it, so the judge fails it`, { timeout: TIMEOUT }, () => {
    const script = baseReleaseStageScript();
    const run = withHubReadingDigitPlant(() => leasedStage(script, 'base-script'));
    if (stoppedBeforeItsCheck(run)) assert.fail(`BLOCKED: the base's release-stage.mjs stopped before its planted-variable check, exit ${run.status}: ${tail(run.stderr || run.stdout)}`);
    assert.notDeepEqual(refusesNamingPlantedFile(run), { refused: true, namesPlantedFile: true }, `FAIL: the judge would pass the base's release-stage.mjs, which refused naming ${PLANTED_FILE}: ${tail(run.stderr)}`);
  });
});
