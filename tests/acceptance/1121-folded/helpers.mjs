import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, symlinkSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { CHECKOUT, PLATFORM, run, sandbox } from '../1121/helpers.mjs';

export { CHECKOUT, PLATFORM, run, sandbox };

// deadline: a whole-suite run with its builds takes minutes warm and hours cold; this only turns a hang into a failure
export const HOURS = { timeout: 6 * 3600_000 };

const REFERENCE = JSON.parse(readFileSync(join(CHECKOUT, 'crates/deep-show/reference-macs.json'), 'utf8'));
export const REFERENCE_MAC = `a reference Mac (${REFERENCE.join(', ')})`;
export const SPARK = 'Linux, as the Spark (linux-arm64)';

export const unrun = (needs) => `INCONCLUSIVE: this needs ${needs}, and this machine is ${PLATFORM} (platform); it is unrun here, never a pass`;

export function model() {
  try {
    return execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}
export const onReferenceMac = () => process.platform === 'darwin' && REFERENCE.includes(model());

export function childEnv(box, extra = {}) {
  const env = { ...box.env, ...extra };
  for (const name of Object.keys(env)) if (name === 'NODE_TEST_CONTEXT' || name.startsWith('DEEP_PROOF') || name.startsWith('VITEST')) delete env[name];
  return env;
}

export async function step(box, argv, what, { cwd = CHECKOUT, env } = {}) {
  const ran = await run(argv, { cwd, env: env ?? childEnv(box), box, merge: true });
  assert.equal(ran.status, 0, `BLOCKED: ${what} failed on ${PLATFORM} (exit ${ran.status}${ran.signal ? `, ${ran.signal}` : ''}):\n${ran.stdout.slice(-4000)}`);
  return ran;
}

export function needModules(cwd = CHECKOUT) {
  assert.ok(existsSync(join(cwd, 'node_modules/vitest/vitest.mjs')), `BLOCKED: ${cwd} has no node_modules; run npm ci first`);
}

export const buildWorkspaces = (box, cwd = CHECKOUT) => step(box, ['npm', 'run', 'build', '--workspaces'], 'npm run build --workspaces', { cwd });

function closure(name) {
  const manifests = new Map(readdirSync(join(CHECKOUT, 'packages'))
    .map((folder) => join(CHECKOUT, 'packages', folder, 'package.json')).filter((file) => existsSync(file))
    .map((file) => JSON.parse(readFileSync(file, 'utf8'))).map((manifest) => [manifest.name, manifest]));
  const order = [];
  const visit = (one) => {
    if (order.includes(one) || !manifests.has(one)) return;
    for (const dependency of Object.keys(manifests.get(one).dependencies ?? {})) visit(dependency);
    order.push(one);
  };
  visit(name);
  return order.filter((one) => manifests.get(one).scripts?.build);
}

export async function buildPackage(box, name) {
  needModules();
  for (const one of closure(name)) await step(box, ['npm', 'run', 'build', '-w', one], `npm run build -w ${one}`);
}

export async function probe(box, mode) {
  const ran = await run([process.execPath, join(CHECKOUT, 'tests/acceptance/1121-folded/probe.mjs'), CHECKOUT, mode], { env: childEnv(box), box });
  const last = ran.stdout.trim().split('\n').at(-1) ?? '';
  let out;
  try {
    out = JSON.parse(last);
  } catch {
    assert.fail(`the probe printed no reading (exit ${ran.status}):\n${ran.stdout.slice(-3000)}\n${ran.stderr.slice(-3000)}`);
  }
  assert.equal(out.error, undefined, `the probe's host failed on ${PLATFORM}: ${out.error}\n${ran.stderr.slice(-3000)}`);
  return out;
}

let reports = 0;
export async function vitest(box, files, { cwd = CHECKOUT, args = [], env } = {}) {
  needModules(cwd);
  const out = join(box.dir, `vitest-${++reports}.json`);
  const ran = await run([process.execPath, join(cwd, 'node_modules/vitest/vitest.mjs'), 'run', '--no-file-parallelism', ...args, '--reporter=json', `--outputFile=${out}`, ...files], { cwd, env: env ?? childEnv(box), box, merge: true });
  assert.ok(existsSync(out), `vitest wrote no report of ${files.join(', ')} (exit ${ran.status}):\n${ran.stdout.slice(-4000)}`);
  const report = JSON.parse(readFileSync(out, 'utf8'));
  const cases = report.testResults.flatMap((file) => (file.assertionResults ?? []).map((one) => ({ file: relative(cwd, file.name), name: one.fullName, status: one.status, failure: (one.failureMessages ?? []).join('\n') })));
  const broken = report.testResults.filter((file) => file.status === 'failed' && !(file.assertionResults ?? []).some((one) => one.status === 'failed')).map((file) => `${relative(cwd, file.name)}: ${String(file.message ?? '').slice(0, 2000)}`);
  return { status: ran.status, output: ran.stdout, cases, broken };
}

export const shown = (cases) => cases.map((one) => `${one.status} ${one.file} › ${one.name}${one.failure ? `\n    ${one.failure.split('\n').slice(0, 4).join('\n    ')}` : ''}`).join('\n');

export function allPass(ran, files, count) {
  assert.deepEqual(ran.broken, [], `a file failed outside its tests on ${PLATFORM}:\n${ran.broken.join('\n')}`);
  assert.deepEqual([...new Set(ran.cases.map((one) => one.file))].sort(), [...files].sort(), `vitest ran exactly ${files.join(', ')}:\n${shown(ran.cases)}\n${ran.output.slice(-2000)}`);
  if (count !== undefined) assert.equal(ran.cases.length, count, `${files.join(', ')} holds ${count} cases:\n${shown(ran.cases)}`);
  const unpassed = ran.cases.filter((one) => one.status !== 'passed');
  assert.deepEqual(unpassed.map((one) => `${one.status} ${one.file} › ${one.name}`), [], `every case passes on ${PLATFORM}; a failed, skipped or pending case is no pass:\n${shown(unpassed)}`);
  assert.equal(ran.status, 0, `vitest exits 0 on ${files.join(', ')}:\n${ran.output.slice(-2000)}`);
}

export function summary(output) {
  const counts = {};
  for (const [, key, value] of output.matchAll(/^(?:#|ℹ)\s+(tests|suites|pass|fail|cancelled|skipped|todo)\s+(\d+)\s*$/gm)) counts[key] = Number(value);
  return counts;
}

export function copyCheckout(box) {
  const to = join(box.dir, 'copy');
  const files = execFileSync('git', ['ls-files', '-z', '-co', '--exclude-standard'], { cwd: CHECKOUT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).split('\0').filter(Boolean);
  for (const file of files) {
    const from = join(CHECKOUT, file);
    const stat = lstatSync(from, { throwIfNoEntry: false });
    if (!stat || !(stat.isFile() || stat.isSymbolicLink())) continue;
    mkdirSync(dirname(join(to, file)), { recursive: true });
    if (stat.isSymbolicLink()) symlinkSync(readlinkSync(from), join(to, file));
    else copyFileSync(from, join(to, file), constants.COPYFILE_FICLONE);
  }
  const modules = ['node_modules', ...readdirSync(join(CHECKOUT, 'packages')).map((folder) => join('packages', folder, 'node_modules'))];
  for (const folder of modules) if (existsSync(join(CHECKOUT, folder)) && !existsSync(join(to, folder))) symlinkSync(join(CHECKOUT, folder), join(to, folder));
  return to;
}
