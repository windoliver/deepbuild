import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = realpathSync(join(HERE, '..', '..', '..'));
export const SCRIPT = join(REPO, 'scripts', 'lane-cases.mjs');
export const COMMIT = 'a'.repeat(40);
export const NOW = '2026-12-10T12:00:00Z';
export const GROUPS = ['run', 'skipped', 'errored', 'not_run', 'not_found'];
export const COUNTS = ['planned', 'found', ...GROUPS];

export const ids = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `c${String(from + i).padStart(2, '0')}`);
export const names = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `n${String(from + i).padStart(2, '0')}`);

export function scratch(t, prefix = 'deep-1789-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const quote = (text) => `'${text.replaceAll("'", "'\\''")}'`;
function executable(path, script, args) {
  writeFileSync(path, `#!/bin/sh\nexec ${[process.execPath, script, ...args].map(quote).join(' ')} "$@"\n`);
  chmodSync(path, 0o755);
}

export function world(t, { cases = ids(1, 12), rows, folders, needs = {}, covers = {}, twins = {}, features = [], registries = {}, plan = {}, committedRegistries } = {}) {
  const dir = scratch(t);
  const w = {
    dir,
    list: join(dir, 'quick.cases.json'),
    fixtures: join(dir, 'fixtures'),
    plan: join(dir, 'plan.json'),
    toolState: join(dir, 'tool.json'),
    log: join(dir, 'runner.log'),
    runner: join(dir, 'runner'),
    tool: join(dir, 'tool'),
    store: join(dir, 'store'),
    waivers: join(dir, 'waivers.json'),
    needs,
    covers,
    twins,
  };
  w.writeList = (list) => writeFileSync(w.list, `${JSON.stringify({ schema: 'lane.cases@1', lane: 'quick', cases: list.map((id) => row(w, id)) }, null, 2)}\n`);
  w.addFolder = (id) => {
    mkdirSync(join(w.fixtures, id), { recursive: true });
    writeFileSync(join(w.fixtures, id, 'case.json'), `${JSON.stringify({ id, needs: w.needs[id] ?? [] })}\n`);
  };
  w.removeFolder = (id) => rmSync(join(w.fixtures, id), { recursive: true, force: true });
  w.setPlan = (value) => writeFileSync(w.plan, `${JSON.stringify(value)}\n`);
  w.setTool = (value) => writeFileSync(w.toolState, `${JSON.stringify(value)}\n`);
  w.setWaivers = (value) => writeFileSync(w.waivers, `${JSON.stringify({ waivers: value })}\n`);
  w.runs = () => (existsSync(w.log) ? readFileSync(w.log, 'utf8').split('\n').filter(Boolean) : []);
  for (const id of folders ?? cases) w.addFolder(id);
  w.writeList(rows ?? cases);
  w.setPlan(plan);
  w.setTool({ features, registries });
  if (committedRegistries) writeFileSync(join(dir, 'registries.json'), `${JSON.stringify(committedRegistries)}\n`);
  executable(w.runner, join(HERE, 'fixtures', 'stub-runner.mjs'), [w.fixtures, w.plan, w.tool, w.log]);
  executable(w.tool, join(HERE, 'fixtures', 'stub-tool.mjs'), [w.toolState]);
  return w;
}

function row(w, id) {
  return {
    id,
    fixture: `fixtures/${id}`,
    needs: w.needs[id] ?? [],
    ...(w.twins[id] ? { twin_of: w.twins[id] } : {}),
    ...(w.covers[id] ? { covers: w.covers[id] } : {}),
  };
}

function spawn(args, cwd) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, [SCRIPT, ...args], { cwd, env, encoding: 'utf8', timeout: 120_000, maxBuffer: 64 * 1024 * 1024 }); // deadline: a hung lane script fails its test instead of the whole suite
  const stdout = result.stdout ?? '';
  const lines = stdout.split('\n').filter((line) => line.trim());
  let record = null;
  try {
    record = JSON.parse(lines.at(-1));
  } catch {
    record = null;
  }
  return { status: result.status, stdout, stderr: result.stderr ?? '', lines, record };
}

export const show = (result) => `exit ${result.status}\nstdout:\n${result.stdout.slice(-6000)}\nstderr:\n${result.stderr.slice(-3000)}`;

export function run(w, { planted, waivers = false, store = planted ? `${w.store}-planted` : w.store } = {}) {
  return spawn(['run', '--cases', w.list, '--runner', w.runner, '--tool', w.tool, '--store', store, '--commit', COMMIT, '--now', NOW, ...(waivers ? ['--waivers', w.waivers] : []), ...(planted ? ['--planted', planted] : [])], w.dir);
}

export function report(w, { planted, store = planted ? `${w.store}-planted` : w.store } = {}) {
  return spawn(['report', '--store', store, '--commit', COMMIT, '--now', NOW, ...(planted ? ['--planted', planted] : [])], w.dir);
}

export function check(w, { planted } = {}) {
  return spawn(['check', '--cases', w.list, '--tool', w.tool, ...(planted ? ['--planted', planted] : [])], w.dir);
}

export function record(result) {
  assert.ok(result.record && typeof result.record === 'object' && !Array.isArray(result.record), `the last stdout line is a JSON object\n${show(result)}`);
  return result.record;
}

export const naming = (text, token) => new RegExp(`(?<![A-Za-z0-9_])${token.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?![A-Za-z0-9_])`).test(String(text ?? ''));

export function caseOf(rec, id) {
  const found = (rec.cases ?? []).filter((entry) => entry.id === id);
  assert.equal(found.length, 1, `the record holds exactly one row for planned case ${id}\n${JSON.stringify(rec).slice(0, 4000)}`);
  return found[0];
}

export function sums(rec) {
  for (const key of COUNTS) assert.equal(typeof rec.counts?.[key], 'number', `counts.${key} is a number\n${JSON.stringify(rec.counts)}`);
  assert.equal(GROUPS.reduce((total, key) => total + rec.counts[key], 0), rec.counts.planned, `run + skipped + errored + not_run + not_found = planned\n${JSON.stringify(rec.counts)}`);
  assert.equal((rec.cases ?? []).length, rec.counts.planned, 'one case row per planned case');
  for (const entry of rec.cases) assert.ok(GROUPS.includes(entry.group), `case ${entry.id} is in one of ${GROUPS.join(', ')}, not ${entry.group}`);
  for (const key of GROUPS) assert.equal(rec.cases.filter((entry) => entry.group === key).length, rec.counts[key], `counts.${key} matches the rows in ${key}`);
}

export function counts(rec, expected) {
  const got = Object.fromEntries(Object.keys(expected).map((key) => [key, rec.counts?.[key]]));
  assert.deepEqual(got, expected, `the lane's counts\n${JSON.stringify(rec.counts)}`);
}

export const findings = (rec, verdict) => (rec.findings ?? []).filter((entry) => entry.verdict === verdict);

export function problemsOf(judge, result) {
  const out = [];
  try {
    judge(result);
  } catch (error) {
    out.push(error.message);
  }
  return out;
}

export function plantedFails(judge, result, why) {
  const problems = problemsOf(judge, result);
  assert.ok(problems.length > 0, `the planted program (${why}) passed this test's check; it must fail it\n${show(result)}`);
  return problems[0];
}
