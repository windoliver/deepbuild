import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, symlinkSync, watch, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const ISSUE = 9563;
const SUITE = `tests/acceptance/${ISSUE}`;
const TEST_FILE = `${SUITE}/sums.test.mjs`;
const SOURCE = 'packages/a/src/index.mjs';

const DOUBLE = 'export const double = (n) => n * 2;';
const HALF = 'export const half = (n) => n / 2;';
const TRIPLE_ON_BASE = 'export const triple = (n) => n * 2;';
const TRIPLE_ON_CHANGE = 'export const triple = (n) => n * 3;';

const wrongProgram = (name, right, wrong) => ({ name, right, wrong });
export const FIRST = wrongProgram('double-adds-two', DOUBLE, 'export const double = (n) => n + 2;');
export const SECOND = wrongProgram('half-divides-by-three', HALF, 'export const half = (n) => n / 3;');
const UNAPPLIED = wrongProgram('quarter-divides-by-five', 'export const quarter = (n) => n / 4;', 'export const quarter = (n) => n / 5;');
const WRONG_PROGRAMS = [FIRST, SECOND, UNAPPLIED];

const criterion = (text, twins) => ({ text, twins, tag: `#${ISSUE}.${createHash('sha256').update(text).digest('hex').slice(0, 8)}` });
const REFUSES_FOUR = criterion('Triple of one is four', []);
const TRIPLES = criterion('Triple multiplies by three', []);
const DOUBLES = criterion('Double multiplies by two', [FIRST, SECOND]);
const HALVES = criterion('Half divides by two', [SECOND]);
const DOUBLES_TWO = criterion('Double of two is four', [FIRST, UNAPPLIED]);
const UNDOES = criterion('Double and half undo each other', [FIRST, SECOND]);
const CRITERIA = [REFUSES_FOUR, TRIPLES, DOUBLES, HALVES, DOUBLES_TWO, UNDOES];

const keyOf = (...names) => [TEST_FILE, ...names].join(' › ');
const fixtureTest = ({ tag }, title, body) => ({ name: `${tag} ${title}`, body, key: keyOf(`${tag} ${title}`) });
export const FAILS_ON_CHANGE = fixtureTest(REFUSES_FOUR, 'triple of one is four', 'assert.equal(triple(1), 4);');
export const FAILS_ON_BASE = fixtureTest(TRIPLES, 'triple of two is six', 'assert.equal(triple(2), 6);');
export const TWO_WRONG_PROGRAMS = fixtureTest(DOUBLES, 'double of three is six', 'assert.equal(double(3), 6);');
const ON_SECOND_ONLY = fixtureTest(HALVES, 'half of six is three', 'assert.equal(half(6), 3);');
export const UNAPPLIED_WRONG_PROGRAM = fixtureTest(DOUBLES_TWO, 'double of two is four', 'assert.equal(double(2), 4);');
const PARENT_NAME = `${UNDOES.tag} double and half undo each other`;
const FIRST_SUBTEST_NAME = `${UNDOES.tag} double of one is two`;
const SECOND_SUBTEST_NAME = `${UNDOES.tag} half of two is one`;
export const PARENT = { name: PARENT_NAME, key: keyOf(PARENT_NAME) };
export const FIRST_SUBTEST = { name: FIRST_SUBTEST_NAME, key: keyOf(PARENT_NAME, FIRST_SUBTEST_NAME) };
export const SETTLED_BEFORE_SECOND_BUILD = [FAILS_ON_CHANGE, FAILS_ON_BASE, TWO_WRONG_PROGRAMS, FIRST_SUBTEST];

const testFile = `import assert from 'node:assert/strict';
import test from 'node:test';
import { double, half, triple } from '../../../packages/a/dist/index.mjs';
${[FAILS_ON_CHANGE, FAILS_ON_BASE, TWO_WRONG_PROGRAMS, ON_SECOND_ONLY, UNAPPLIED_WRONG_PROGRAM].map(({ name, body }) => `\ntest(${JSON.stringify(name)}, () => {\n  ${body}\n});\n`).join('')}
test(${JSON.stringify(PARENT_NAME)}, async (t) => {
  await t.test(${JSON.stringify(FIRST_SUBTEST_NAME)}, () => {
    assert.equal(double(1), 2);
  });
  await t.test(${JSON.stringify(SECOND_SUBTEST_NAME)}, () => {
    assert.equal(half(2), 1);
  });
});
`;

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

const buildThatRecordsWhatWasPrinted = ({ log, output, release, held }) => `import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const source = readFileSync('src/index.mjs', 'utf8');
const wrong = ${JSON.stringify(WRONG_PROGRAMS.map(({ name, wrong }) => ({ name, wrong })))}.find(({ wrong }) => source.includes(wrong));
const program = wrong ? wrong.name : source.includes(${JSON.stringify(TRIPLE_ON_CHANGE)}) ? 'change' : 'merge base';
appendFileSync(${JSON.stringify(log)}, JSON.stringify({ program, printed: readFileSync(${JSON.stringify(output)}, 'utf8') }) + '\\n');
const until = Date.now() + 600000;
while (program === ${JSON.stringify(held)} && !existsSync(${JSON.stringify(release)}) && Date.now() < until) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.mjs', source);
`;

const mergeBaseFiles = (paths) => ({
  '.gitignore': 'node_modules\ndist\n.claude\n',
  'package.json': json({ name: 'sums', version: '1.0.0', private: true, type: 'module', workspaces: ['packages/*'] }),
  'package-lock.json': json({
    name: 'sums', version: '1.0.0', lockfileVersion: 3, requires: true,
    packages: { '': { name: 'sums', version: '1.0.0', workspaces: ['packages/*'] }, 'node_modules/a': { resolved: 'packages/a', link: true }, 'packages/a': { version: '1.0.0' } },
  }),
  'tools/build.mjs': buildThatRecordsWhatWasPrinted(paths),
  'packages/a/package.json': json({ name: 'a', version: '1.0.0', type: 'module', scripts: { build: 'node ../../tools/build.mjs' } }),
  [SOURCE]: `${DOUBLE}\n${HALF}\n${TRIPLE_ON_BASE}\n`,
});

const changeFiles = () => ({
  [SOURCE]: `${DOUBLE}\n${HALF}\n${TRIPLE_ON_CHANGE}\n`,
  [TEST_FILE]: testFile,
  [`${SUITE}/twins.json`]: json(Object.fromEntries(CRITERIA.filter(({ twins }) => twins.length).map(({ tag, twins }) => [tag, twins.map(({ name }) => name)]))),
  ...Object.fromEntries(WRONG_PROGRAMS.map(({ name, right, wrong }) => [`${SUITE}/twins/${name}/lines.json`, json({ [SOURCE]: [{ find: [right], wrong: [wrong] }] })])),
});

function write(cwd, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
}

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: 'pipe', timeout: 60_000, maxBuffer: 1 << 28 });

function worktreeOfFixtureRepository(home, paths) {
  const main = join(home, 'deepbuild'), worktree = join(main, '.claude/worktrees/w');
  mkdirSync(main, { recursive: true });
  write(main, mergeBaseFiles(paths));
  git(main, 'init', '-q', '-b', 'main');
  git(main, 'add', '-A');
  git(main, 'commit', '-qm', 'Add the sums');
  git(main, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(main, 'worktree', 'add', '-q', '-b', 'change', worktree);
  write(worktree, changeFiles());
  git(worktree, 'add', '-A');
  git(worktree, 'commit', '-qm', `Triple by three and test the sums\n\nPart of #${ISSUE}`);
  return worktree;
}

function cleanEnvironment(home) {
  const leftOut = ['NODE_TEST_CONTEXT', 'NODE_V8_COVERAGE', '__STRYKER_ACTIVE_MUTANT__', 'CARGO_TARGET_DIR', 'CARGO_BUILD_TARGET_DIR'];
  const kept = Object.entries(process.env).filter(([name]) => !leftOut.includes(name) && !/^(?:DEEP_|npm_)/i.test(name));
  return { ...Object.fromEntries(kept), HOME: home, XDG_CACHE_HOME: join(home, '.cache'), PATH: [dirname(process.execPath), process.env.PATH].join(delimiter), npm_config_offline: 'true', npm_config_update_notifier: 'false' };
}

function mergeBaseLaneScripts(box) {
  const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: CHECKOUT, encoding: 'utf8' }).trim();
  const folder = join(box, 'merge-base-lane');
  mkdirSync(folder);
  execFileSync('tar', ['-x', '-C', folder], { input: execFileSync('git', ['archive', '--format=tar', base, 'scripts'], { cwd: CHECKOUT, maxBuffer: 1 << 28 }) });
  symlinkSync(join(CHECKOUT, 'node_modules'), join(folder, 'node_modules'));
  return join(folder, 'scripts/proof.mjs');
}

const quoted = (text) => String(text).replace(/^/gm, '| ');
const jsonLines = (path) => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);

export function stateEntries(text) {
  const lines = String(text).split('\n');
  return lines.flatMap((line, index) => (/^(?:PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE) (?:before|trace): /.test(line) ? [lines[index + 1]?.startsWith('  Fix: ') ? `${line}\n${lines[index + 1]}` : line] : []));
}

async function runProof(t, { lane, stopDuring = null }) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6563-')));
  t.after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5 }));
  const [home, issues, output, errors, log, release] = ['home', 'issues', 'output.txt', 'errors.txt', 'builds.jsonl', 'release'].map((name) => join(box, name));
  mkdirSync(home);
  write(issues, { [`${ISSUE}.md`]: `### Acceptance criteria\n${CRITERIA.map(({ text }) => `- [ ] ${text}\n`).join('')}` });
  const cwd = worktreeOfFixtureRepository(home, { log, output, release, held: stopDuring?.name ?? null });
  const proof = lane === 'merge base' ? mergeBaseLaneScripts(box) : join(CHECKOUT, 'scripts/proof.mjs');
  const [out, err] = [openSync(output, 'w'), openSync(errors, 'w')];
  writeFileSync(log, '');
  const child = spawn(process.execPath, [proof, 'before', 'trace'], { cwd, detached: true, stdio: ['ignore', out, err], env: { ...cleanEnvironment(home), DEEP_PROOF_ISSUES: issues } });
  closeSync(out);
  closeSync(err);
  let over = false;
  const exited = new Promise((resolve) => child.on('close', (status, signal) => {
    over = true;
    resolve({ status, signal });
  }));
  t.after(() => {
    if (!over) process.kill(-child.pid, 'SIGKILL');
  });
  let stopped = false;
  const watcher = watch(log);
  const heldBuildStarted = new Promise((resolve) => {
    const look = () => {
      if (stopDuring && !stopped && readFileSync(log, 'utf8').includes(JSON.stringify({ program: stopDuring.name }).slice(1, -1))) resolve();
    };
    watcher.on('change', look);
    look();
  });
  const ended = await Promise.race([exited, heldBuildStarted.then(() => {
    process.kill(-child.pid, 'SIGTERM');
    writeFileSync(release, '');
    stopped = true;
    return exited;
  })]);
  watcher.close();
  writeFileSync(release, '');
  const text = readFileSync(output, 'utf8');
  return {
    lane,
    stopped,
    exit: ended,
    entries: stateEntries(text),
    builds: jsonLines(log),
    shown: `${lane}${stopDuring ? `, stopped during the build of ${stopDuring.name}: ${stopped}` : ''}: exit ${ended.status} ${ended.signal ?? ''}\nstdout:\n${quoted(text)}\nstderr:\n${quoted(readFileSync(errors, 'utf8'))}`,
  };
}

const runs = new Map();
const cached = (t, name, options) => {
  if (!runs.has(name)) runs.set(name, runProof(t, options));
  return runs.get(name);
};
export const finishedProof = (t) => cached(t, 'finished', { lane: 'work' });
export const mergeBaseLaneProof = (t) => cached(t, 'merge base', { lane: 'merge base' });
export const proofStoppedDuringSecondBuild = (t) => cached(t, 'stopped', { lane: 'work', stopDuring: SECOND });

export function printedWhenBuildStarted(result, { name }) {
  const build = result.builds.find(({ program }) => program === name);
  return build ? stateEntries(build.printed) : null;
}

export const entriesNaming = (entries, { key }) => entries.filter((entry) => entry.split('\n')[0].replace(/^\S+ \w+: /, '').startsWith(`${key}: `));
export const passNaming = (entries, test) => entriesNaming(entries, test).filter((entry) => entry.startsWith('PASS '));
