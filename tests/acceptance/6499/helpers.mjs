import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const ISSUE = 9499;
const SUITE = `tests/acceptance/${ISSUE}`;
const TEST_FILE = `${SUITE}/shop.test.mjs`;
export const PLACES = ['temporary copy', 'bay'];
export const PACKAGES = ['a', 'b', 'c'];

const wrongProgram = (name, path, right, wrong) => ({ name, path, right, wrong });
export const EDITS_A = wrongProgram('total-ignores-count', 'packages/a/src/index.mjs', '  for (const item of items) sum += item.cents * item.count;', '  for (const item of items) sum += item.cents;');
export const EDITS_C = wrongProgram('label-drops-unit', 'packages/c/src/index.mjs', "export const label = (cents) => cents + ' ' + unit;", 'export const label = (cents) => String(cents);');
const EDITS_SHARED_FILE = wrongProgram('unit-is-euros', 'tools/a/unit.mjs', "export const unit = 'cents';", "export const unit = 'euros';");
const EDITS_MANIFEST = wrongProgram('manifest-says-one', 'packages/a/package.json', '  "description": "Counts every item",', '  "description": "Counts one item",');
const EDITS_LOCK = wrongProgram('lock-requires-nothing', 'package-lock.json', '  "requires": true,', '  "requires": false,');
export const BUILD_EVERY_WORKSPACE = [EDITS_SHARED_FILE, EDITS_MANIFEST, EDITS_LOCK];
const WRONG_PROGRAMS = [EDITS_A, EDITS_C, ...BUILD_EVERY_WORKSPACE];

const criterion = (text) => ({ text, tag: `#${ISSUE}.${createHash('sha256').update(text).digest('hex').slice(0, 8)}` });
const COUNTED = criterion('A total counts every item as many times as its count');
const LABELED = criterion('A label names the unit after the amount');
const UNLABELED = criterion('A receipt reads the same whatever a label says');
const SHARED = criterion('The unit is cents');
const DESCRIBED = criterion('The manifest says every item counts');
const LOCKED = criterion('The lock requires its packages');

const fixtureTest = ({ tag }, title, body, program, fails = true) => {
  const name = `${tag} ${title}`, key = `${TEST_FILE} › ${name}`;
  return { name, body, program, line: fails ? `PASS before: ${key}: failed on ${program.name} at its assertion` : `FAIL before: ${key}: ${tag}: fails on neither the merge base nor its planted wrong program` };
};
export const READS_A = fixtureTest(COUNTED, 'two at 100 total 200', 'assert.equal(total([{ cents: 100, count: 2 }]), 200);', EDITS_A);
export const READS_B = fixtureTest(COUNTED, 'the receipt of two at 100 says 200', "assert.equal(receipt([{ cents: 100, count: 2 }]), 'total 200');", EDITS_A);
export const FIXTURE_TESTS = [
  READS_A,
  READS_B,
  fixtureTest(LABELED, 'five is labeled 5 cents', "assert.equal(label(5), '5 ' + unit);", EDITS_C),
  fixtureTest(UNLABELED, 'the receipt of three at 10 says 30', "assert.equal(receipt([{ cents: 10, count: 3 }]), 'total 30');", EDITS_C, false),
  fixtureTest(SHARED, 'the built unit is cents', "assert.equal(unit, 'cents');", EDITS_SHARED_FILE),
  fixtureTest(DESCRIBED, 'the description says every item', "assert.equal(held('packages/a/package.json').description, 'Counts every item');", EDITS_MANIFEST),
  fixtureTest(LOCKED, 'the lock says requires', "assert.equal(held('package-lock.json').requires, true);", EDITS_LOCK),
];

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

const testFile = `import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { total } from '../../../packages/a/dist/index.mjs';
import { receipt } from '../../../packages/b/dist/index.mjs';
import { label, unit } from '../../../packages/c/dist/index.mjs';

const held = (path) => JSON.parse(readFileSync(new URL('../../../' + path, import.meta.url), 'utf8'));
${FIXTURE_TESTS.map(({ name, body }) => `\ntest(${JSON.stringify(name)}, () => {\n  ${body}\n});\n`).join('')}`;

const buildThatRecordsItself = (log) => `import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const { name } = JSON.parse(readFileSync('package.json', 'utf8'));
const lines = ${JSON.stringify(WRONG_PROGRAMS.map(({ path }) => path))}.flatMap((path) => readFileSync('../../' + path, 'utf8').split('\\n'));
appendFileSync(${JSON.stringify(log)}, JSON.stringify({ name, lines }) + '\\n');
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.mjs', [...process.argv.slice(2), 'src/index.mjs'].map((path) => readFileSync(path, 'utf8')).join(''));
`;

const manifest = (name, bundled, extra = {}) => json({ name, description: 'Counts every item', version: '1.0.0', type: 'module', scripts: { build: ['node ../../tools/build.mjs', ...bundled].join(' ') }, ...extra });

const workspaceWhereBDependsOnA = (log) => ({
  '.gitignore': 'node_modules\ndist\n.claude\n',
  'package.json': json({ name: 'shop', version: '1.0.0', private: true, type: 'module', workspaces: ['packages/*'] }),
  'package-lock.json': json({
    name: 'shop', version: '1.0.0', lockfileVersion: 3, requires: true,
    packages: {
      '': { name: 'shop', version: '1.0.0', workspaces: ['packages/*'] },
      ...Object.fromEntries(PACKAGES.map((name) => [`node_modules/${name}`, { resolved: `packages/${name}`, link: true }])),
      'packages/a': { version: '1.0.0' },
      'packages/b': { version: '1.0.0', dependencies: { a: '1.0.0' } },
      'packages/c': { version: '1.0.0' },
    },
  }),
  'tools/build.mjs': buildThatRecordsItself(log),
  [EDITS_SHARED_FILE.path]: `${EDITS_SHARED_FILE.right}\n`,
  'packages/a/package.json': manifest('a', []),
  [EDITS_A.path]: `export function total(items) {\n  let sum = 0;\n${EDITS_A.right}\n  return sum;\n}\n`,
  'packages/b/package.json': manifest('b', ['../a/dist/index.mjs'], { dependencies: { a: '1.0.0' } }),
  'packages/b/src/index.mjs': "export const receipt = (items) => 'total ' + total(items);\n",
  'packages/c/package.json': manifest('c', ['../../tools/a/unit.mjs']),
  [EDITS_C.path]: `${EDITS_C.right}\n`,
});

const testsAndWrongPrograms = () => ({
  [TEST_FILE]: testFile,
  [`${SUITE}/twins.json`]: json({
    [COUNTED.tag]: [EDITS_A.name],
    [LABELED.tag]: [EDITS_C.name],
    [UNLABELED.tag]: [EDITS_C.name],
    [SHARED.tag]: [EDITS_SHARED_FILE.name],
    [DESCRIBED.tag]: [EDITS_MANIFEST.name],
    [LOCKED.tag]: [EDITS_LOCK.name],
  }),
  ...Object.fromEntries(WRONG_PROGRAMS.map(({ name, path, right, wrong }) => [`${SUITE}/twins/${name}/lines.json`, json({ [path]: [{ find: [right], wrong: [wrong] }] })])),
});

function write(cwd, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
}

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: 'pipe', timeout: 60_000 });

function worktreeOfFixtureRepository(home, log, place) {
  const main = join(home, 'deepbuild'), worktree = join(main, '.claude/worktrees/w');
  mkdirSync(main, { recursive: true });
  if (place === 'bay') {
    cpSync(join(CHECKOUT, 'scripts'), join(main, 'scripts'), { recursive: true });
    symlinkSync(join(CHECKOUT, 'node_modules'), join(main, 'node_modules'));
  }
  write(main, workspaceWhereBDependsOnA(log));
  git(main, 'init', '-q', '-b', 'main');
  git(main, 'add', '-A');
  git(main, 'commit', '-qm', 'Open the shop');
  git(main, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(main, 'worktree', 'add', '-q', '-b', 'change', worktree);
  write(worktree, testsAndWrongPrograms());
  git(worktree, 'add', '-A');
  git(worktree, 'commit', '-qm', `Test the shop\n\nPart of #${ISSUE}`);
  return worktree;
}

function cleanEnvironment(home) {
  const leftOut = ['NODE_TEST_CONTEXT', 'NODE_V8_COVERAGE', '__STRYKER_ACTIVE_MUTANT__', 'CARGO_TARGET_DIR', 'CARGO_BUILD_TARGET_DIR'];
  const kept = Object.entries(process.env).filter(([name]) => !leftOut.includes(name) && !/^(?:DEEP_|npm_)/i.test(name));
  return { ...Object.fromEntries(kept), HOME: home, XDG_CACHE_HOME: join(home, '.cache'), PATH: [dirname(process.execPath), process.env.PATH].join(delimiter), npm_config_offline: 'true', npm_config_update_notifier: 'false' };
}

const quoted = (text) => String(text).replace(/^/gm, '| ');
const jsonLines = (path) => readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));

function runBeforeLane(t, place) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6499-')));
  t.after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5 }));
  const [home, issues, reports, log] = ['home', 'issues', 'reports', 'builds.jsonl'].map((name) => join(box, name));
  for (const folder of [home, reports]) mkdirSync(folder);
  const criteria = [COUNTED, LABELED, UNLABELED, SHARED, DESCRIBED, LOCKED];
  write(issues, { [`${ISSUE}.md`]: `### Acceptance criteria\n${criteria.map(({ text }) => `- [ ] ${text}\n`).join('')}` });
  const cwd = worktreeOfFixtureRepository(home, log, place);
  writeFileSync(log, '');
  const proof = join(place === 'bay' ? cwd : CHECKOUT, 'scripts/proof.mjs');
  const run = spawnSync(process.execPath, [proof, 'before'], {
    cwd, env: { ...cleanEnvironment(home), DEEP_PROOF_ISSUES: issues, DEEP_PROOF_REPORTS: reports }, encoding: 'utf8', timeout: 540_000, maxBuffer: 1 << 26,
  });
  const lines = String(run.stdout).split('\n');
  const kept = lines.filter((line) => line.startsWith('REPORT ')).map((line) => JSON.parse(line.slice('REPORT '.length)));
  return {
    place,
    usedBay: lines.some((line) => line.startsWith('BAY claim ')),
    stateLines: lines.filter((line) => /^(?:PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE)\b/.test(line)),
    builds: jsonLines(log),
    outcomes: new Map(kept.map(({ side, file }) => [side, new Map(jsonLines(join(reports, file)).filter(({ type }) => type === 'pass' || type === 'fail').map(({ name, type }) => [name, type]))])),
    shown: `${place}: exit ${run.status} ${run.signal ?? ''} ${run.error?.message ?? ''}\nstdout:\n${quoted(run.stdout)}\nstderr:\n${quoted(run.stderr)}`,
  };
}

const finished = new Map();
export function beforeLaneIn(t, place) {
  if (!finished.has(place)) finished.set(place, runBeforeLane(t, place));
  return finished.get(place);
}

export const packagesBuiltFor = (result, { wrong }) => result.builds.filter(({ lines }) => lines.includes(wrong)).map(({ name }) => name);

export const outcomeOn = (result, program, { name }) => result.outcomes.get(`twin:${program.name}`)?.get(name) ?? 'not run';
