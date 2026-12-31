import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test as register } from 'node:test';
import { WRONG } from './wrong-builds.mjs';

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'kit-v6d-')));
const kit = join(scratch, 'kits/v6d'), store = join(scratch, 'kits/js-builds'), home = join(scratch, 'home');
cpSync(join(import.meta.dirname, 'kit'), kit, { recursive: true });
const change = (name, right, wrong) => {
  const file = join(kit, name), code = readFileSync(file, 'utf8');
  if (code.split(right).length !== 2) throw Error(`${right} is not once in ${name}`);
  writeFileSync(file, code.replace(right, () => wrong));
};
change('run.mjs', 'const HOME = userInfo().homedir;', `const HOME = ${JSON.stringify(home)};`);
const queue = join(scratch, 'queue.txt');
writeFileSync(queue, '');
change('run.mjs', "export const QUEUE = '/var/tmp/prq/queue.txt';", `export const QUEUE = ${JSON.stringify(queue)};`);
change('plan.mjs', 'exitSeconds: 120', 'exitSeconds: 3');
change('run.mjs', "const URL_OF_REPO = 'https://github.com/windoliver/deepbuild';", `const URL_OF_REPO = ${JSON.stringify(join(scratch, 'source'))};`);
const wrong = WRONG[process.env.WRONG_KIT];
if (wrong) change(...wrong.edit);
const test = (name, body) => (!wrong || wrong.test === name) && register(name, body);
const { Run, earlierRecord, standsFrom } = await import(join(kit, 'run.mjs')), { inRunOrder, overtaken, readPlan } = await import(join(kit, 'plan.mjs')), { STORE } = await import(join(kit, 'builds.mjs'));

const put = (folder, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
};
put(home, { '.local/share/tla/tla2tools.jar': 'a jar', '.local/share/jdk/bin/java': 'a program', 'elsewhere/java': 'another' });
symlinkSync(join(home, 'elsewhere/java'), join(home, '.local/share/jdk/bin/out'));

const source = join(scratch, 'source'), outside = join(scratch, 'outside.txt'), PATH = [dirname(process.execPath), join(homedir(), '.cargo/bin'), '/usr/bin', '/bin'].join(':');
const said = (program, args, cwd) => {
  const { status, stdout, stderr } = spawnSync(program, args, { cwd, encoding: 'utf8', env: { ...process.env, PATH } });
  assert.equal(status, 0, `${program} ${args.join(' ')}: ${stderr}`);
  return stdout.trim();
};
const git = (...args) => said('git', ['-c', 'user.name=a test', '-c', 'user.email=test@example.invalid', '-c', 'core.hooksPath=/dev/null', ...args], source);
const commit = (files) => {
  put(source, files);
  git('add', '-A');
  git('commit', '-q', '--allow-empty', '-m', 'a commit');
  return git('rev-parse', 'HEAD');
};
const workspace = (name) => JSON.stringify({ name: `@small/${name}`, version: '1.0.0', scripts: { build: 'node build.mjs' } });
mkdirSync(source);
git('init', '-q');
const WRITES = [
  "import { execFileSync } from 'node:child_process';",
  "import { rmSync, writeFileSync } from 'node:fs';",
  "const [how] = process.argv.slice(2), ledger = 'crates/deep-show/kit-ledger.json', other = 'crates/deep-show/other.json';",
  "if (how === 'commits') {",
  "  writeFileSync(other, 'more');",
  "  execFileSync('git', ['add', '-A']);",
  "  execFileSync('git', ['-c', 'user.name=a step', '-c', 'user.email=step@example.invalid', 'commit', '-q', '--no-verify', '-m', 'a commit of the step']);",
  "}",
  "if (how === 'deletes') rmSync(ledger);",
  "else writeFileSync(ledger, 'written by the kit\\n');",
  "if (how === 'more') writeFileSync(other, 'more');",
  "console.log(how === 'fails' ? 'FAIL the kit' : 'PASS the kit');",
  "process.exit(how === 'fails' ? 1 : 0);",
  '',
].join('\n');
const LEDGER_HOLDS = [
  "import { readFileSync } from 'node:fs';",
  "const holds = readFileSync('crates/deep-show/kit-ledger.json', 'utf8') === 'written by the kit\\n' && !readFileSync(process.env.OUTSIDE, 'utf8').includes('the ledger fails');",
  "console.log(holds ? 'PASS the ledger holds' : 'FAIL the ledger does not hold');",
  "process.exit(holds ? 0 : 1);",
  '',
].join('\n');
put(source, {
  '.gitignore': 'dist\nnode_modules\n',
  'package.json': JSON.stringify({ name: 'small', private: true, workspaces: ['packages/*'] }),
  'packages/one/package.json': workspace('one'),
  'packages/one/build.mjs': "import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';\nmkdirSync('dist/deep', { recursive: true });\nwriteFileSync('dist/deep/one.js', readFileSync('src/one.txt', 'utf8') + readFileSync(process.env.OUTSIDE, 'utf8'));\nappendFileSync(process.env.BUILT, 'one\\n');\n",
  'packages/one/src/one.txt': 'first',
  'packages/supervisor/package.json': workspace('supervisor'),
  'packages/supervisor/build.mjs': "import { mkdirSync, writeFileSync } from 'node:fs';\nmkdirSync('dist/helper', { recursive: true });\nwriteFileSync('dist/helper/program', 'runs', { mode: 0o755 });\n",
  'crates/deep-supervisor/Cargo.toml': '[package]\nname = "deep-supervisor"\n\n[lib]\npath = "src/lib.rs"\n',
  'crates/deep-supervisor/src/lib.rs': 'pub fn one() {}\n',
  'adapters/index.mjs': 'export const all = 1;\n',
  'scripts/proof.mjs': "import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';\nimport { join } from 'node:path';\nconsole.log(`PASS a proof with ${process.env.CARGO_BUILD_JOBS} jobs`);\nconsole.log(`PASS debug ${process.env.CARGO_PROFILE_DEV_DEBUG}, incremental ${process.env.CARGO_INCREMENTAL}, wrapper ${process.env.RUSTC_WRAPPER}`);\nconst { DEEP_PROOF_RECORD: record, DEEP_PROOF_EARLIER: earlier } = process.env;\nif (record) {\n  mkdirSync(record, { recursive: true });\n  writeFileSync(join(record, 'proof-record.json'), 'kept by this proof');\n}\nconsole.log(`PASS record ${record}, earlier ${earlier}, which holds ${earlier ? readFileSync(join(earlier, 'proof-record.json'), 'utf8') : 'nothing'}`);\n",
  'crates/deep-show/kit-ledger.json': 'not yet written\n',
  'scripts/writes.mjs': WRITES,
  'scripts/kit-ledger.mjs': LEDGER_HOLDS,
  'scripts/static.mjs': "const passes = process.argv[2] === 'passes';\nconsole.log(passes ? 'PASS static: all short' : `FAIL static: ${process.env.HOME}/a-file is too long\\nFAIL static: a second`);\nprocess.exit(passes ? 0 : 1);\n",
  'scripts/other.mjs': "console.log(`PASS a script with ${process.env.CARGO_BUILD_JOBS} jobs, debug ${process.env.CARGO_PROFILE_DEV_DEBUG}`);\n",
  'scripts/build-packages.mjs': "import { spawnSync } from 'node:child_process';\nprocess.exit(spawnSync('npm', ['run', 'build', '--workspaces', '--if-present'], { stdio: 'inherit' }).status ?? 1);\n",
  'hangs.config.mjs': "export default { test: { globalSetup: './hangs.mjs', teardownTimeout: 600_000 } };\n",
  'hangs.mjs': "export const teardown = () => new Promise(() => setInterval(() => console.log('still here'), 700));\n",
  'tests/one.vitest.test.mjs': "import { expect, test } from 'vitest';\ntest('one', () => expect(1).toBe(1));\n",
  'tests/bad.vitest.test.mjs': "import { expect, test } from 'vitest';\ntest('bad', () => expect(1).toBe(2));\n",
  'tests/quiet.vitest.test.mjs': "import { expect, test } from 'vitest';\nconst pass = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));\ntest('prints what another vitest printed', async () => { console.log('\\n      Tests  1 passed (1)\\n   Duration  1.00s'); await pass(1); expect(1).toBe(1); });\ntest('takes its time', async () => { await pass(12); expect(1).toBe(1); }, 60_000);\ntest('prints another, and takes its time', async () => { console.log('\\n \u2713 nested.test.js (3 tests) 5ms\\n      Tests  3 passed (3)\\n   Duration  1.00s'); await pass(12); expect(1).toBe(1); }, 60_000);\n",
  'tests/passes.test.mjs': "import assert from 'node:assert/strict';\nimport test from 'node:test';\ntest('passes', () => assert.ok(process.env.HOME));\ntest('sees its settings', () => assert.equal([process.env.TLA2TOOLS, process.env.JAVA].filter(Boolean).length % 2, 0));\n",
  'tests/settings.test.mjs': "import assert from 'node:assert/strict';\nimport { readFileSync } from 'node:fs';\nimport test from 'node:test';\ntest('reads both', () => assert.equal(readFileSync(process.env.TLA2TOOLS, 'utf8') + readFileSync(process.env.JAVA, 'utf8'), 'a jara program'));\n",
  'tests/fails.test.mjs': "import assert from 'node:assert/strict';\nimport test from 'node:test';\ntest('counts', () => assert.equal(1, 2, 'one is not two'));\n",
  'tests/throws.test.mjs': "import test from 'node:test';\ntest('looks', () => { throw new TypeError('no such thing'); });\n",
});
said('npm', ['install', '--package-lock-only', '--no-audit', '--no-fund', '--offline'], source);
const FIRST = commit({});
writeFileSync(outside, '');

const BUILD = { name: 'packages', kind: 'build', bound: 300, needs: ['npm-ci'], run: ['npm', 'run', 'build', '--workspaces', '--if-present'] };
const CI = { name: 'npm-ci', kind: 'build', bound: 300, run: ['npm', 'ci', '--no-audit', '--no-fund'] };
let begun = 0;
async function begin(plan = {}, head = FIRST) {
  const name = `small${++begun}`, run = new Run(name, { session: 'a test', issue: 1, pr: null, landing: false, steps: [CI, BUILD], ...plan }, '0'.repeat(8), 'a kit of the test');
  run.company = async () => ({});
  const folder = join(scratch, 'runs', name), told = [], built = join(folder, 'built');
  Object.assign(run, { folder, repo: join(folder, 'repo'), out: join(folder, 'out'), treesFolder: join(folder, 'trees'), told: (kind, text) => told.push(`${kind} ${text}`), lines: told, made: true });
  mkdirSync(run.out, { recursive: true });
  writeFileSync(built, '');
  run.env = { HOME: home, PATH, TMPDIR: tmpdir(), LANG: 'C.UTF-8', NO_COLOR: '1', OUTSIDE: outside, BUILT: built, RUSTUP_HOME: join(homedir(), '.rustup'), CARGO_HOME: join(homedir(), '.cargo') };
  run.trees = { head, main: FIRST, base: FIRST };
  run.count = () => readFileSync(built, 'utf8').split('\n').length - 1;
  const { command } = run;
  run.command = (argv, ...rest) => command.call(run, argv.includes('--wait') ? argv.slice(argv.indexOf('--') + 1) : argv, ...rest);
  said('git', ['clone', '-q', '--no-checkout', source, run.repo], scratch);
  run.take();
  assert.equal(await run.enter('head'), null, 'the head is checked out');
  return run;
}
const does = async (run, step) => {
  const reading = await run.read(step, 'head');
  run.readings.push(reading);
  return reading;
};
async function builds(plan, head) {
  const run = await begin(plan, head);
  assert.equal((await does(run, CI)).state, 'PASS', 'npm ci passes');
  return { run, reading: await does(run, BUILD) };
}
const holds = (run) => readFileSync(join(run.folderAt('head'), 'packages/one/dist/deep/one.js'), 'utf8');
const afresh = () => {
  rmSync(store, { recursive: true, force: true });
  writeFileSync(outside, '');
};
const kept = () => (existsSync(store) ? readdirSync(store).filter((name) => /^[0-9a-f]{64}$/.test(name)) : []);
const edited = (key, edit) => {
  const file = join(store, key, 'entry.json'), entry = JSON.parse(readFileSync(file, 'utf8'));
  edit(entry);
  writeFileSync(file, JSON.stringify(entry));
};

test('the same packages are built once, and the next run says whose build it took', async () => {
  afresh();
  const first = await builds(), second = await builds();
  assert.deepEqual([first.reading.state, first.reading.says, first.run.count()], ['PASS', 'exit 0', 1], 'the first run builds');
  assert.equal(second.run.count(), 0, 'the second run builds nothing');
  assert.match(second.reading.says, new RegExp(`^reused, not built here: built by ${first.run.name} \\(packages at ${FIRST.slice(0, 10)}, .*2 files, each hash checked`), 'it names the run that built');
  assert.equal(second.reading.state, 'PASS');
  assert.equal(first.reading.note, `kept as ${kept()[0].slice(0, 12)}`, 'the step that built says what it is kept as');
  assert.ok(second.reading.says.includes(`key ${kept()[0].slice(0, 12)}`), 'and the run that takes it names the same key');
  assert.equal(second.reading.exit, undefined, 'no exit is given for what did not run');
  assert.equal(holds(second.run), 'first', 'the file is there');
  assert.equal(statSync(join(second.run.folderAt('head'), 'packages/supervisor/dist/helper/program')).mode & 0o777, 0o755, 'a program can still be run');
  const one = 'packages/one/dist/deep/one.js';
  for (const file of [join(store, kept()[0], 'files', one), join(first.run.folderAt('head'), one), join(second.run.folderAt('head'), one)]) assert.equal(statSync(file).nlink, 1, 'the store and each tree hold files of their own');
});

const SCRIPT = { ...BUILD, run: ['node', 'scripts/build-packages.mjs'] }, OTHER = { ...BUILD, run: ['node', 'scripts/other.mjs'] }, PART = { ...BUILD, run: [...SCRIPT.run, 'packages/one'] };
const built = async (step, head) => {
  const run = await begin({ steps: [CI, step] }, head);
  assert.equal((await does(run, CI)).state, 'PASS', 'npm ci passes');
  return { run, reading: await does(run, step) };
};
test("the checkout's own script builds the packages too, kept apart from npm's build of them", async () => {
  afresh();
  const first = await built(SCRIPT), second = await built(SCRIPT);
  assert.deepEqual([first.reading.state, first.run.count()], ['PASS', 1], 'the first run builds');
  assert.equal(first.reading.note, `kept as ${kept()[0]?.slice(0, 12)}`, 'and keeps what it built');
  assert.equal(second.run.count(), 0, 'the second run builds nothing');
  assert.match(second.reading.says, new RegExp(`^reused, not built here: built by ${first.run.name} `), 'it names the run that built');
  assert.equal(holds(second.run), 'first', 'the file is there');
  const npms = await builds();
  assert.deepEqual([npms.reading.state, npms.run.count(), kept().length], ['PASS', 1, 2], "npm's build of the same tree is built, and kept as another");
  const other = await built(OTHER);
  assert.deepEqual([other.reading.state, other.reading.note, kept().length], ['PASS', undefined, 2], 'another script of the checkout keeps nothing');
  const part = await built(PART);
  assert.deepEqual([part.reading.state, part.reading.note, kept().length], ['PASS', undefined, 2], 'the script for some of the packages keeps nothing');
});

test('a suite that reads the packages names either build of them whole, and no other script', () => {
  const suite = { name: 'hub', kind: 'test', bound: 120, run: ['node', '--test', 'packages/hub/test/one.test.mjs'] };
  const helpers = { name: 'helpers', kind: 'build', bound: 300, run: ['cargo', 'build', '--locked', '-p', 'deep-hook', '-p', 'deep-js-list', '-p', 'deep-evidence'] };
  const contracts = { name: 'contracts', kind: 'build', bound: 300, needs: ['npm-ci'], run: ['npm', 'run', 'generate', '-w', '@deepbuild/contracts'] };
  const errorsOf = (packages, without) => {
    const steps = [CI, helpers, contracts, packages, { ...suite, needs: ['npm-ci', 'helpers', 'contracts', 'packages'].filter((name) => name !== without) }].filter(({ name }) => name !== without);
    return readPlan(JSON.stringify({ pr: null, issue: 1, branch: 'a', head: FIRST, main: FIRST, session: 'a test', landing: false, diskGB: 1, steps })).errors.join('; ');
  };
  assert.equal(errorsOf(BUILD), '', "npm's build is taken");
  assert.equal(errorsOf(SCRIPT), '', "and the checkout's script");
  const unbuilt = /step hub reads the packages: needs names npm run build --workspaces --if-present or node scripts\/build-packages\.mjs, or noHelpers says why not/;
  assert.match(errorsOf(OTHER), unbuilt, 'another script is not a build of the packages');
  assert.match(errorsOf({ ...PART, run: [...SCRIPT.run, 'packages/hub'] }), unbuilt, 'the script for some of the packages is not a build of them all');
  assert.match(errorsOf({ ...SCRIPT, kind: 'lane' }), /step packages: builds the packages, so its kind is build/, 'the script is a build step, as npm is');
  assert.match(errorsOf(BUILD, 'contracts'), /step hub reads the contracts: needs names npm run generate -w @deepbuild\/contracts, or noHelpers says why not/, 'the contracts are still asked for');
});

test('a change of what a build reads is built, and a change elsewhere is not', async () => {
  afresh();
  await builds();
  const lock = JSON.parse(readFileSync(join(source, 'package-lock.json'), 'utf8'));
  for (const [path, text] of [['packages/one/src/one.txt', 'second'], ['packages/one/kept.json', '{}'], ['adapters/index.mjs', 'export const all = 2;\n'], ['crates/deep-supervisor/src/lib.rs', 'pub fn two() {}\n'], ['crates/deep-other/Cargo.toml', '[package]\nname = "deep-other"\n'], ['crates/deep-other/src/lib.rs', 'pub fn other() {}\n'], ['package-lock.json', `${JSON.stringify(lock)}\n`], ['a-new-folder/read.txt', 'new']]) {
    assert.equal((await builds({}, commit({ [path]: text }))).run.count(), 1, `${path} counts`);
  }
  for (const path of ['docs/a.md', 'tests/another.test.mjs', 'packages/one/test/a.test.ts']) {
    assert.equal((await builds({}, commit({ [path]: 'new' }))).run.count(), 0, `${path} does not count`);
  }
  git('checkout', '-q', '--detach', FIRST);
});

test('the settings of the user and a file git ignores are not passed over', async () => {
  afresh();
  await builds();
  try {
    put(home, { '.cargo/config.toml': '[net]\nretry = 3\n' });
    assert.equal((await builds()).run.count(), 1, 'the settings of cargo count');
  } finally {
    rmSync(join(home, '.cargo'), { recursive: true });
  }
  const head = commit({ '.gitignore': 'dist\nnode_modules\n*.local\n' });
  await builds({}, head);
  const run = await begin({}, head);
  await does(run, CI);
  put(run.folderAt('head'), { 'packages/one/made.local': 'ignored' });
  const { note } = await does(run, BUILD);
  assert.equal(run.count(), 1, 'the packages are built beside a file git ignores');
  assert.match(note, /^built here, since git ignores packages\/one\/made.local, which no key holds$/);
  git('checkout', '-q', '--detach', FIRST);
});

test('a landing, and a plan that says so, always build', async () => {
  afresh();
  const landing = await builds({ landing: true });
  assert.deepEqual([landing.run.count(), kept().length], [1, 0], 'a landing keeps nothing for others');
  await builds();
  assert.equal((await builds({ landing: true })).run.count(), 1, 'a landing takes no build of another run');
  assert.equal((await builds({ reuse: 'off' })).run.count(), 1, 'a plan with reuse off takes none');
  const bare = await begin();
  await does(bare, CI);
  await does(bare, { ...BUILD, bare: 'built without the cache' });
  assert.equal(bare.count(), 1, 'a bare build takes none');
});

test('what stood in dist before the build is part of what it is known by', async () => {
  afresh();
  const run = await begin();
  await does(run, CI);
  put(run.folderAt('head'), { 'packages/one/dist/old.js': 'left there' });
  await does(run, BUILD);
  const clean = await builds();
  assert.equal(clean.run.count(), 1, 'a clean tree takes no build that began with a file in dist');
  assert.ok(!existsSync(join(clean.run.folderAt('head'), 'packages/one/dist/old.js')), 'that file does not come along');
});

test('nothing is taken where npm ci did not pass', async () => {
  afresh();
  await builds();
  const run = await begin();
  await does(run, CI);
  run.readings.push({ ...run.readings[0], state: 'FAIL' });
  const { needs, ...alone } = BUILD;
  await does(run, alone);
  assert.equal(run.count(), 1, 'the packages are built after an npm ci that failed');
});

test('a kept build that is not whole is not used', async () => {
  afresh();
  await builds();
  const [key] = kept();
  writeFileSync(join(store, key, 'files/packages/one/dist/deep/one.js'), 'spoilt');
  const spoilt = await builds();
  assert.deepEqual([spoilt.run.count(), holds(spoilt.run)], [1, 'first'], 'a file that changed in the store is built again');
  assert.match(spoilt.reading.note, /^built here, since the build of small\d+ was not used: packages\/one\/dist\/deep\/one.js is not as it was built; kept as [0-9a-f]{12}$/, 'and the step says why');
  assert.equal((await builds()).run.count(), 0, 'the new build is kept in its place');
  put(join(store, key, 'files'), { 'packages/one/dist/more.js': 'more' });
  edited(key, (entry) => entry.files.push({ path: 'packages/one/dist/more.js', mode: 0o644, bytes: 4, sha256: '0' }));
  const more = await builds();
  assert.equal(more.run.count(), 1, 'a list that does not hold is built again');
  assert.ok(!existsSync(join(more.run.folderAt('head'), 'packages/one/dist/more.js')), 'no file of a refused build stays in the tree');
  edited(key, (entry) => entry.files.push({ path: 'packages/one/dist/../../../out.js', mode: 0o644, bytes: 4, sha256: '0' }));
  const out = await builds();
  assert.deepEqual([out.run.count(), out.reading.state, out.reading.note], [1, 'PASS', `kept as ${key.slice(0, 12)}`], 'an entry that names a path elsewhere is no entry');
});

test('what stood in dist is there again when a kept build is not used', async () => {
  afresh();
  const generated = async () => {
    const run = await begin();
    await does(run, CI);
    put(run.folderAt('head'), { 'packages/one/dist/generated.js': 'by an earlier step' });
    await does(run, BUILD);
    return run;
  };
  await generated();
  writeFileSync(join(store, kept()[0], 'files/packages/one/dist/deep/one.js'), 'spoilt');
  const run = await generated(), file = join(run.folderAt('head'), 'packages/one/dist/generated.js');
  assert.equal(run.count(), 1, 'the packages are built');
  assert.ok(existsSync(file) && readFileSync(file, 'utf8') === 'by an earlier step', 'what an earlier step made is still there');
});

test('a kept build over a day old is not used', async () => {
  afresh();
  await builds();
  edited(kept()[0], (entry) => { entry.made -= 25 * 3_600_000; });
  assert.equal((await builds()).run.count(), 1, 'a build of yesterday is built again');
  assert.equal((await builds()).run.count(), 0, 'and the new one takes its place');
});

test('every tenth hit is built all the same and compared', async () => {
  afresh();
  await builds();
  appendFileSync(join(store, 'hits.log'), 'an earlier hit\n'.repeat(8));
  assert.equal((await builds()).run.count(), 0, 'the ninth is taken');
  const tenth = await builds();
  assert.equal(tenth.run.count(), 1, 'the tenth is built');
  assert.equal(tenth.reading.state, 'PASS');
  assert.match(tenth.reading.note, /^built here, and equal to the kept build of small\d+ in all 2 files$/);
  assert.equal((await builds()).run.count(), 0, 'the eleventh is taken');
});

const another = async () => {
  const head = commit({ 'packages/one/src/one.txt': 'another' });
  await builds({}, head);
  assert.equal((await builds({}, head)).run.count(), 0, 'another build is there to take');
  writeFileSync(join(store, 'hits.log'), '');
  git('checkout', '-q', '--detach', FIRST);
  return head;
};

test('a compared build that differs reads INVALID and ends all reuse', async () => {
  afresh();
  const other = await another();
  await builds();
  writeFileSync(outside, ', and a thing no key knows');
  appendFileSync(join(store, 'hits.log'), 'an earlier hit\n'.repeat(9));
  const { reading } = await builds();
  assert.equal(reading.state, 'INVALID', 'other files from the same inputs are no PASS');
  assert.match(reading.says, /^exit 0; the same inputs built other files here than in small\d+: packages\/one\/dist\/deep\/one.js$/);
  assert.equal(reading.note, 'no run reuses a build from now on');
  assert.equal(readdirSync(store).filter((name) => name.startsWith('refused-')).length, 1, 'the build it differs from is put aside');
  writeFileSync(join(store, 'hits.log'), '');
  git('checkout', '-q', '--detach', other);
  const next = await builds({}, other);
  git('checkout', '-q', '--detach', FIRST);
  assert.equal(next.run.count(), 1, 'no later run takes a build');
  assert.match(next.reading.note, /^built here, since reuse is stopped: /);
});

test('a compared build that fails ends all reuse', async () => {
  afresh();
  const other = await another();
  await builds();
  rmSync(outside);
  appendFileSync(join(store, 'hits.log'), 'an earlier hit\n'.repeat(9));
  const { reading } = await builds();
  assert.equal(reading.state, 'FAIL');
  assert.match(reading.says, /; it fails here, though small\d+ built it from the same inputs$/, 'the step says that another run built it');
  writeFileSync(outside, '');
  writeFileSync(join(store, 'hits.log'), '');
  git('checkout', '-q', '--detach', other);
  assert.equal((await builds({}, other)).run.count(), 1, 'after a failure no later run takes a build');
  git('checkout', '-q', '--detach', FIRST);
});

test("a compared build by the checkout's script that fails ends all reuse too", async () => {
  afresh();
  const head = commit({ 'packages/one/src/one.txt': 'scripted' });
  await built(SCRIPT, head);
  assert.equal((await built(SCRIPT, head)).run.count(), 0, 'another build is there to take');
  writeFileSync(join(store, 'hits.log'), '');
  git('checkout', '-q', '--detach', FIRST);
  await built(SCRIPT);
  rmSync(outside);
  appendFileSync(join(store, 'hits.log'), 'an earlier hit\n'.repeat(9));
  const { reading } = await built(SCRIPT);
  assert.equal(reading.state, 'FAIL', 'a build that threw is a build that failed');
  assert.match(reading.says, /; it fails here, though small\d+ built it from the same inputs$/, 'the step says that another run built it');
  writeFileSync(outside, '');
  writeFileSync(join(store, 'hits.log'), '');
  git('checkout', '-q', '--detach', head);
  assert.equal((await built(SCRIPT, head)).run.count(), 1, 'after a failure no later run takes a build');
  git('checkout', '-q', '--detach', FIRST);
});

test('a comparison that breaks off is no PASS, and ends all reuse', async () => {
  afresh();
  await builds();
  appendFileSync(join(store, 'hits.log'), 'an earlier hit\n'.repeat(9));
  const run = await begin();
  await does(run, CI);
  run.sweep = async () => (symlinkSync('one.js', join(run.folderAt('head'), 'packages/one/dist/deep/a-link')), 0);
  const { state, says } = await does(run, BUILD);
  assert.equal(state, 'INVALID', 'what could not be compared is no PASS');
  assert.match(says, /; it could not be compared with the kept build of small\d+: packages\/one\/dist\/deep\/a-link is neither a file nor a folder$/);
  assert.match(readFileSync(join(store, 'STOPPED'), 'utf8'), /could not be compared/);
});

test('a difference is no PASS where the stop cannot be written either', async () => {
  afresh();
  await builds();
  writeFileSync(outside, ', and a thing no key knows');
  appendFileSync(join(store, 'hits.log'), 'an earlier hit\n'.repeat(9));
  chmodSync(store, 0o555);
  try {
    const { reading } = await builds();
    assert.equal(reading.state, 'INVALID');
    assert.match(reading.note, /the stop of all reuse could not be written/, 'the step says that nothing was stopped');
  } finally {
    chmodSync(store, 0o755);
  }
});

test('a comparison that could not be made is made at the next hit', async () => {
  afresh();
  await builds();
  appendFileSync(join(store, 'hits.log'), 'an earlier hit\n'.repeat(9));
  const run = await begin();
  await does(run, CI);
  run.sweep = async () => 1;
  const { note } = await does(run, BUILD);
  assert.match(note, /; not compared with the kept build of small\d+, so the next hit is$/, 'the step says that it was not compared');
  assert.match((await builds()).reading.note, /^built here, and equal to /);
});

test('two runs that build the same at once compare what they built', async () => {
  afresh();
  put(store, { 'hits.log': 'an earlier hit\n'.repeat(9) });
  const runs = [await begin(), await begin()];
  for (const run of runs) await does(run, CI);
  const readings = await Promise.all(runs.map((run) => does(run, BUILD)));
  assert.deepEqual(runs.map((run, at) => [run.count(), readings[at].state]), [[1, 'PASS'], [1, 'PASS']]);
  assert.deepEqual(readings.map((reading) => /^built here, and equal to /.test(reading.note ?? '')).sort(), [false, true], 'the later one is compared with the first');
  assert.equal(kept().length, 1);
  assert.equal(readFileSync(join(store, 'hits.log'), 'utf8').split('\n').length - 1, 9, 'nine earlier hits still count');
  assert.match((await builds()).reading.note, /^built here, and equal to /, 'the tenth hit is built');
});

test('the store stays under its size, and the oldest build goes first', async () => {
  afresh();
  const { bytes } = STORE, letters = ['a', 'b', 'c', 'd', 'e'];
  try {
    STORE.bytes = 1700;
    for (const letter of letters) await builds({}, commit({ 'packages/one/src/one.txt': letter.repeat(400) }));
    const left = kept().map((key) => readFileSync(join(store, key, 'files/packages/one/dist/deep/one.js'), 'utf8')[0]).sort();
    assert.deepEqual(left, letters.slice(1), 'four builds of 404 bytes fit in 1700, and the first is gone');
    afresh();
    const half = `part-1-${Date.now()}`, dead = `part-2-${Date.now() - 25 * 3_600_000}`;
    put(store, { [`${half}/files/half.js`]: 'h'.repeat(900), [`${dead}/files/old.js`]: 'o'.repeat(900), 'not-of-the-kit/a.txt': 'a' });
    for (const letter of ['f', 'g']) await builds({}, commit({ 'packages/one/src/one.txt': letter.repeat(400) }));
    assert.deepEqual(readdirSync(store).filter((name) => /^part|^not/.test(name)).sort(), ['not-of-the-kit', half], 'what died half written goes after a day, and nothing else');
    assert.equal(kept().length, 1, 'a build that is half written counts');
  } finally {
    STORE.bytes = bytes;
    git('checkout', '-q', '--detach', FIRST);
  }
});

const tested = (name, file, more) => ({ name, kind: 'test', bound: 120, needs: ['npm-ci'], run: ['node', '--test', `tests/${file}.test.mjs`], ...more });
const BOTH = { TLA2TOOLS: 'tla/tla2tools.jar', JAVA: 'jdk/bin/java' };

test('a plan sets three names alone, under one folder, for a step that tests', () => {
  const errorsOf = (step, more) => readPlan(JSON.stringify({ pr: null, issue: 1, branch: 'a', head: FIRST, main: FIRST, session: 'a test', landing: false, diskGB: 1, steps: [CI, step], ...more })).errors.join('; ');
  const env = (value) => errorsOf(tested('one', 'settings', { env: value }));
  assert.equal(env(BOTH), '', 'both are taken');
  assert.equal(env({ DEEP_5510_CONVERTED_GLB: 'deepbuild-5510/two-parts.glb' }), '', 'so is the converted file of #5510');
  for (const value of [{}, { PATH: 'bin' }, { ...BOTH, NODE_OPTIONS: 'x' }, { JAVA: '/usr/bin/java' }, { JAVA: '../java' }, { JAVA: 'jdk/../../java' }, { JAVA: '~/java' }, { JAVA: '' }, { JAVA: 1 }, ['JAVA'], 'JAVA', null]) {
    assert.match(env(value), /env must be an object with TLA2TOOLS or JAVA/, `${JSON.stringify(value)} is refused`);
  }
  assert.match(errorsOf({ ...BUILD, env: BOTH }), /env belongs to a test step or a proof/, 'a build has no settings');
  assert.equal(errorsOf(BUILD, { reuse: 'off' }), '', 'reuse can be turned off');
  assert.match(errorsOf(BUILD, { reuse: 'on' }), /reuse must be "off", or left out/, 'and nothing else');
});

test('a step finds the programs its plan names, and a run without them is blocked', async () => {
  const run = await begin();
  await does(run, CI);
  const found = await does(run, tested('found', 'settings', { env: BOTH }));
  assert.deepEqual([found.state, found.note], ['PASS', `with TLA2TOOLS=${home}/.local/share/tla/tla2tools.jar JAVA=${home}/.local/share/jdk/bin/java`], 'both files are read, and the step says which');
  assert.notEqual((await does(run, tested('without', 'settings'))).state, 'PASS', 'another step does not have them');
  for (const path of ['jdk/bin/none', 'jdk/bin/out']) {
    const { state, says } = await does(run, tested('lost', 'settings', { env: { ...BOTH, JAVA: path } }));
    assert.equal(state, 'BLOCKED', `${path} is not run`);
    assert.match(says, /JAVA names .* which is not there or leads out of/);
  }
});

test('a step that ran says the most memory its unit has held so far, and the cap', async () => {
  const run = await begin();
  await does(run, CI);
  assert.equal((await does(run, tested('outside', 'passes'))).memory, undefined, 'outside a unit there is none to say');
  run.cgroup = join(run.folder, 'unit');
  put(run.cgroup, { 'cgroup.procs': '', 'memory.events': 'oom_kill 0\n', 'memory.peak': '25340230861\n', 'memory.max': '25769803776\n' });
  assert.deepEqual((await does(run, tested('inside', 'passes'))).memory, { peakGiB: 23.6, maxGiB: 24 }, 'the peak and the cap, in GiB to a tenth');
  put(run.cgroup, { 'memory.max': 'max\n' });
  assert.deepEqual((await does(run, tested('uncapped', 'passes'))).memory, { peakGiB: 23.6, maxGiB: null }, 'a unit without a cap has none');
});

test('RESULT is short, and names every step that is more or less than a plain PASS', async () => {
  afresh();
  await builds();
  const steps = [CI, BUILD, tested('plain-pass', 'passes'), tested('with-tools', 'settings', { env: BOTH }), tested('found-bad', 'fails'), tested('named-red', 'fails', { fails: 'one is not two' }), tested('wrong-red', 'fails', { fails: 'some other words' }), tested('throws', 'throws'), tested('absent', 'none')];
  const run = await begin({ steps: [...steps, tested('never-read', 'passes')] });
  run.ids = 'head 1, main 2, trial tree 3';
  for (const step of steps) await does(run, step);
  run.readings.push({ name: 'a-crate', kind: 'test', at: 'head', waited: 0, ran: 1, state: 'PASS', says: 'exit 0, 5 passed, 0 failed, 3 ignored and not run' });
  run.cgroup = join(run.folder, 'unit');
  put(run.cgroup, { 'cgroup.procs': String(process.pid) });
  run.finish('PASS', '');
  const [result] = run.lines, whole = readFileSync(join(run.out, '_result.txt'), 'utf8');
  assert.match(result, /^RESULT FAIL, PR not open for issue 1, .*; head 1, main 2, trial tree 3; 5 of 10 steps PASS; /, 'the verdict and the commits come first');
  assert.match(result, /; packages PASS \(reused, not built here: built by small\d+ /, 'a build that was taken is named');
  assert.match(result, /; with-tools PASS \(exit 0, .*; with TLA2TOOLS=/, 'so is a step with settings');
  assert.match(result, /; found-bad FAIL \(exit 1, 0 passed, 1 failed, .*: counts; first: AssertionError.*one is not two\)/, 'a failure has its exit and its first message');
  assert.match(result, /; named-red RED \(exit 1, fails as the plan expects/, 'an expected failure is named');
  assert.match(result, /; wrong-red FAIL \(exit 1, UNEXPECTED/, 'one that failed otherwise is named');
  assert.match(result, /; throws INCONCLUSIVE \(exit 1, .*; first: TypeError.*no such thing\)/, 'an error that is no assertion is named');
  assert.match(result, /; a-crate PASS \(exit 0, 5 passed, 0 failed, 3 ignored and not run\)/, 'ignored tests are named');
  assert.match(result, /; absent BLOCKED \(not run: tests\/none.test.mjs is not in the tree\)/);
  assert.match(result, /; BLOCKED, not run: never-read; /);
  assert.doesNotMatch(result, /npm-ci PASS|plain-pass/, 'a plain PASS is only counted');
  for (const { name } of steps) assert.match(whole, new RegExp(`; ${name} [A-Z]+ .*waited \\d+ s, ran \\d+ s`), `${name} is in the whole result`);
  assert.deepEqual(run.readings.map(({ exit }) => exit), [0, undefined, 0, 0, 1, 1, 1, 1, undefined, undefined], 'the readings hold each exit');
});

test('a RESULT that could not be written whole in the run folder is whole in the queue', async () => {
  const run = await begin();
  await does(run, CI);
  mkdirSync(join(run.out, '_result.txt'));
  run.finish('PASS', '');
  assert.match(run.lines[0], /; npm-ci PASS \(exit 0; waited \d+ s, ran \d+ s\)/);
});

test('a run that is refused leaves the result of an earlier one as it was', async () => {
  const run = await begin(), file = join(run.out, '_result.txt');
  writeFileSync(file, 'an earlier result');
  run.env = undefined;
  run.finish('BLOCKED', 'holds an earlier run; no step ran');
  assert.equal(readFileSync(file, 'utf8'), 'an earlier result', 'nothing is written over it');
});

const vitest = (name, file, more = []) => ({ name, kind: 'test', bound: 60, run: ['node', 'node_modules/vitest/vitest.mjs', 'run', '--reporter=verbose', ...more, `tests/${file}.vitest.test.mjs`] });
async function withVitest() {
  const run = await begin();
  assert.equal((await does(run, CI)).state, 'PASS', 'npm ci passes');
  mkdirSync(join(run.folderAt('head'), 'node_modules'), { recursive: true });
  symlinkSync(join(import.meta.dirname, '../../node_modules/vitest'), join(run.folderAt('head'), 'node_modules/vitest'));
  return run;
}

test('a vitest that printed its totals and does not exit is stopped, and is no PASS', async () => {
  const run = await withVitest(), hangs = ['--config', 'hangs.config.mjs'];
  const passed = await does(run, vitest('hangs', 'one', hangs));
  assert.match(readFileSync(join(run.out, 'hangs.log'), 'utf8'), /Tests +1 passed \(1\)[^]*still here/, 'it hangs after its totals');
  assert.deepEqual([passed.state, passed.says], ['INCONCLUSIVE', 'it printed its totals and did not exit in 3 s more, so it was stopped; Tests 1 passed (1)'], 'one that hangs after it passed is no PASS, and gives its totals');
  assert.ok(passed.ran < 45, `it is stopped before its bound, after ${passed.ran} s`);
  const failed = await does(run, vitest('hangs-too', 'bad', hangs));
  assert.deepEqual([failed.state, failed.says], ['INCONCLUSIVE', 'it printed its totals and did not exit in 3 s more, so it was stopped; Tests 1 failed (1)'], 'nor is one that hangs after a failure');
  assert.match(failed.first, /AssertionError/, 'the step still says what failed');
});

test('a vitest that is still at work is not stopped, whatever totals its tests print', async () => {
  const run = await withVitest(), quiet = await does(run, vitest('quiet', 'quiet'));
  assert.deepEqual([quiet.state, quiet.says], ['PASS', 'exit 0, Tests 3 passed (3)'], 'it ends by itself, with its own totals');
  assert.match(readFileSync(join(run.out, 'quiet.log'), 'utf8'), /Tests +1 passed \(1\)[^]*takes its time[^]*Tests +3 passed \(3\)[^]*prints another, and[^]*Tests +3 passed \(3\)/, 'the totals of three are in its log');
  assert.ok(quiet.ran >= 25, `it ran to its end, in ${quiet.ran} s`);
});

test('a proof compiles with two jobs, whatever the run gives its other steps', async () => {
  const run = await begin();
  Object.assign(run.env, { CARGO_BUILD_JOBS: '9', CARGO_PROFILE_DEV_DEBUG: '0', CARGO_INCREMENTAL: '0', RUSTC_WRAPPER: '/a/wrapper' });
  const lane = (name, ...args) => does(run, { name, kind: 'lane', bound: 60, run: ['node', ...args] });
  const told = async (name, ...args) => {
    assert.equal((await lane(name, ...args)).state, 'PASS');
    return readFileSync(join(run.out, `${name}.log`), 'utf8').trim();
  };
  const [jobs, build] = (await told('proof', 'scripts/proof.mjs', 'before', '1')).split('\n');
  assert.equal(jobs, 'PASS a proof with 2 jobs', 'a proof has two jobs');
  assert.equal(build, 'PASS debug line-tables-only, incremental undefined, wrapper undefined', 'a proof builds in its bays with line tables only, incremental as cargo has it, and no cache');
  assert.equal(await told('other', 'scripts/other.mjs'), 'PASS a script with 9 jobs, debug 0', 'a script keeps the jobs and the debug information of the run');
});

const BEFORE = { name: 'proof', kind: 'lane', bound: 60, expects: 60, run: ['node', 'scripts/proof.mjs', 'before', '1'] };
const PLANNED = { ...BEFORE, needs: ['npm-ci'], run: ['node', 'scripts/proof.mjs', 'before'], noHelpers: 'it reads only files of its own' };
const AT = '2026-12-31T03:00:00Z', sha256 = (text) => createHash('sha256').update(text).digest('hex');
const planMd5 = () => createHash('md5').update(readFileSync(join(home, 'runs/first1/plan'))).digest('hex').slice(0, 8);
const queueOf = (run, record, edit = {}) => Object.values({
  start: `START first1 ${AT} (a session): kit v6n 00000000, plan ${planMd5()}: 3 steps`,
  end: `END first1 ${AT} (a session): exit 0`,
  read: `RESULT-READ first1 ${AT} coord-test-runs (round 10) to a session: PASS, its RECORD line read`,
  ask: `ASK ${run} ${AT} (a test) to coord-test-runs: kit v6n, plan 0`,
  go: `GO ${run} ${AT} coord-test-runs (round 10): with the record of first1, sha256 ${sha256(record)}, read by me in its proof log`,
  ...edit,
}).join('\n');
const earlierRun = (record, plan = { pr: 7, issue: 1 }) => {
  rmSync(join(home, 'runs/first1'), { recursive: true, force: true });
  put(home, { 'runs/first1/plan': JSON.stringify(plan), ...record === null ? {} : { 'runs/first1/out/record/proof-record.json': record } });
};

test("a proof keeps its record in the run's own out folder, and a plan names neither folder", async () => {
  const run = await begin();
  assert.equal((await does(run, BEFORE)).state, 'PASS');
  assert.equal(readFileSync(join(run.out, 'proof.log'), 'utf8').trim().split('\n')[2], `PASS record ${join(run.out, 'record')}, earlier undefined, which holds nothing`, "the record goes to the run's own out, and no earlier one is given unasked");
  assert.equal(readFileSync(join(run.out, 'record/proof-record.json'), 'utf8'), 'kept by this proof', 'the proof wrote it there');
  await does(run, { ...BEFORE, name: 'guard', run: ['node', 'scripts/proof.mjs', 'guard'] });
  assert.match(readFileSync(join(run.out, 'guard.log'), 'utf8'), /PASS record undefined, earlier undefined/, 'a guard keeps none');
  const errorsOf = (env) => readPlan(JSON.stringify({ pr: 7, issue: 1, branch: 'a', head: FIRST, main: FIRST, session: 'a test', landing: true, diskGB: 1, steps: [CI, { ...PLANNED, env }] }), () => 0).errors.join('; ');
  for (const name of ['DEEP_PROOF_RECORD', 'DEEP_PROOF_EARLIER']) assert.match(errorsOf({ [name]: 'record' }), /env must be an object with TLA2TOOLS or JAVA/, `a plan cannot set ${name}`);
});

test('a plan names an earlier run by its name alone, for its one proof', () => {
  const errorsOf = (earlierRecord, more = {}) => readPlan(JSON.stringify({ pr: 7, issue: 1, branch: 'a', head: FIRST, main: FIRST, session: 'a test', landing: true, diskGB: 1, steps: [CI, PLANNED], ...more, earlierRecord }), () => 0).errors.join('; ');
  assert.equal(errorsOf('first1'), '', 'a run name is taken');
  for (const value of ['first1/out', '../first1', '..', '/home/a/runs/first1', 'first1/../other', '~/runs/first1', 'first.1', 'First1', '', 'a', 1, null, ['first1']]) {
    assert.match(errorsOf(value), /earlierRecord must be the name of an earlier run/, `${JSON.stringify(value)} is refused`);
  }
  const belongs = /earlierRecord belongs to a plan of a pull request with one proof/;
  assert.match(errorsOf('first1', { steps: [CI] }), belongs, 'a plan with no proof names none');
  assert.match(errorsOf('first1', { steps: [CI, PLANNED, { ...PLANNED, name: 'again' }] }), belongs, 'nor one with two');
  assert.match(errorsOf('first1', { pr: null }), belongs, 'nor one of no pull request');
});

test('a proof is given the record of the earlier run its GO names, as that run kept it', async () => {
  const record = '{"finished":true}', run = await begin({ pr: 7, landing: true, earlierRecord: 'first1' }), { name, plan } = run;
  earlierRun(record);
  const given = (edit, asked) => earlierRecord(name, plan, queueOf(name, record, edit), asked);
  assert.deepEqual({ ...given(), bytes: String(given().bytes) }, { name: 'first1', sha256: sha256(record), bytes: record }, 'the record, by its name and sha256');
  const refusal = (edit, asked) => given(edit, asked).refused?.replace('the record of first1 is not given: ', '');
  assert.equal(refusal({ end: '' }), 'the queue holds no END for it after its START', 'a run that has not ended');
  assert.equal(refusal({ end: `NOTE first1 ${AT} (a session): I wait for END first1 ${AT} ` }), 'the queue holds no END for it after its START', 'an END that another line quotes');
  const START = queueOf(name, record).split('\n')[0], END = `END first1 ${AT} (a session): exit 0`, noStart = 'the queue holds no START of a kit that keeps records for it';
  assert.equal(refusal({ start: END, end: START }), 'the queue holds no END for it after its START', 'an END of an earlier use of the name, before its START');
  assert.equal(refusal({ start: `START first1 ${AT} (a session): by hand, kit v6n in no unit` }), noStart, 'a run by hand');
  assert.equal(refusal({ start: START.replace('kit v6n', 'kit v6m') }), noStart, 'a run of a kit that kept no record');
  assert.equal(refusal({ start: START.replace(/plan [0-9a-f]{8}/, 'plan 0123abcd') }), 'its plan is not the one it started with', 'a plan changed since the run started');
  assert.equal(refusal({ read: END, end: queueOf(name, record).split('\n')[2] }), 'the coordinator has not read it since it ended', 'a reading from before its END');
  assert.equal(refusal({ read: '' }), 'the coordinator has not read it since it ended', 'a run nobody read');
  assert.equal(refusal({ read: `RESULT-READ first1 ${AT} (a session) to coord-test-runs: PASS` }), 'the coordinator has not read it since it ended', "a session's own reading");
  assert.equal(refusal({ read: `RESULT-READ first2 ${AT} coord-test-runs: PASS` }), 'the coordinator has not read it since it ended', 'a reading of another run');
  const unnamed = `this run's newest order is no GO that names it and its record's sha256 ${sha256(record)}`;
  assert.equal(refusal({ go: '' }), unnamed, 'no GO');
  assert.equal(refusal({ go: `GO ${name} ${AT} coord-test-runs (round 10): with the record of first1` }), unnamed, 'a GO without the sha256');
  assert.equal(refusal({ go: `GO ${name} ${AT} coord-test-runs (round 10): with the record ${sha256(record)}` }), unnamed, 'a GO without the name');
  assert.equal(refusal({ go: `GO ${name} ${AT} coord-test-runs (round 10): with the record of first1, sha256 ${sha256('another')}` }), unnamed, 'a GO for another record');
  assert.equal(refusal({ go: `GO ${name} ${AT} (a session): with the record of first1, sha256 ${sha256(record)}` }), unnamed, "a session's own GO");
  assert.equal(refusal({ go: '' }, true), undefined, 'a plan that is only checked needs no GO yet');
  for (const [other, says] of [[{ pr: 8, issue: 1 }, 'another pull request'], [{ pr: 7, issue: 2 }, 'another issue'], [null, 'a plan that cannot be read']]) {
    earlierRun(record, other);
    assert.equal(refusal(), 'it is not a run of this pull request and issue', says);
  }
  earlierRun(null);
  assert.equal(refusal(), 'its out folder holds no record of its own', 'a run that kept none');
  put(home, { 'elsewhere/proof-record.json': record });
  mkdirSync(join(home, 'runs/first1/out/record'), { recursive: true });
  symlinkSync(join(home, 'elsewhere/proof-record.json'), join(home, 'runs/first1/out/record/proof-record.json'));
  assert.equal(refusal(), 'its out folder holds no record of its own', 'a link to a record kept elsewhere');

  writeFileSync(queue, queueOf(name, record));
  const blocked = await does(run, BEFORE);
  assert.equal(`${blocked.state} ${blocked.says}`, `BLOCKED not run: the record of first1 is not given: its out folder holds no record of its own`, 'the proof does not run without the record its plan names');
  assert.equal(existsSync(join(run.out, 'proof.log')), false, 'nothing ran');
  assert.equal(run.recordAsked(), ' the record of first1 is not given: its out folder holds no record of its own,', 'and START says why');
  earlierRun(record);
  writeFileSync(queue, queueOf(name, record, { go: '' }));
  assert.equal(run.earlier().refused, `the record of first1 is not given: ${unnamed}`, 'the run itself reads its GO in the queue');
  writeFileSync(queue, queueOf(name, record));
  assert.equal(run.recordAsked(), ` its proof is given the record of first1, sha256 ${sha256(record)},`, 'START names the run and the sha256');
  const proved = await does(run, { ...BEFORE, name: 'given' });
  assert.equal(proved.state, 'PASS');
  assert.equal(readFileSync(join(run.out, 'given.log'), 'utf8').trim().split('\n')[2], `PASS record ${join(run.out, 'record')}, earlier ${join(run.out, 'earlier')}, which holds ${record}`, "the proof reads a copy in this run's own out, and keeps its own record apart");
  assert.equal(proved.note, `given the record of first1, sha256 ${sha256(record)}`, 'the reading names it');
});

const LEDGER = 'crates/deep-show/kit-ledger.json';
const SEALS = { name: 'seals', kind: 'lane', bound: 60, run: ['node', 'scripts/writes.mjs'], writes: [LEDGER] };
const CHECKS = { name: 'kit-ledger', kind: 'lane', bound: 60, run: ['node', 'scripts/kit-ledger.mjs'] };
const treeOf = (run, id) => said('git', ['rev-parse', `${id}^{tree}`], run.repo);

test('a step that changes only what its plan says it writes passes, and what it wrote is kept', async () => {
  const run = await begin({ pr: 7 }), ref = `refs/kept/${run.name}/seals`;
  const wrote = await does(run, SEALS), kept = treeOf(run, ref);
  assert.deepEqual([wrote.state, wrote.wrote], ['PASS', { ref, tree: kept }], 'a PASS that names the kept ref and its tree');
  assert.equal(wrote.note, `wrote ${LEDGER}, as its plan names, kept at ${ref}, tree ${kept}`, 'and says what it wrote');
  assert.equal(said('git', ['show', `${ref}:${LEDGER}`], run.repo), 'written by the kit', 'the kept tree holds what it wrote');
  assert.equal(said('git', ['status', '--porcelain'], run.folderAt('head')), '', 'and the tree is back at its commit');
  const unnamed = await does(run, { ...SEALS, name: 'unnamed', writes: undefined });
  assert.match(`${unnamed.state} ${unnamed.says}`, /^INVALID .*it left the tree changed \(crates\/deep-show\/kit-ledger\.json\), kept at/, 'a step that names nothing it writes reads as before');
  const more = await does(run, { ...SEALS, name: 'more', run: [...SEALS.run, 'more'] });
  assert.match(`${more.state} ${more.says}`, /^INVALID .*it left the tree changed \(.*other\.json/, 'a second file is no PASS');
  const failed = await does(run, { ...SEALS, name: 'failed', run: [...SEALS.run, 'fails'] });
  assert.match(`${failed.state} ${failed.says}`, /^(FAIL|INVALID) .*it left the tree changed/, 'a step that failed reads as before');
  assert.equal(failed.wrote, undefined, 'and names no kept tree');
  const commits = await does(run, { ...SEALS, name: 'commits', run: [...SEALS.run, 'commits'] });
  assert.match(`${commits.state} ${commits.says}`, /^INVALID .*it left the tree changed \(crates\/deep-show\/kit-ledger\.json\), kept at/, 'a second file that the step committed itself is no PASS');
  assert.equal(commits.wrote, undefined);
  const deletes = await does(run, { ...SEALS, name: 'deletes', run: [...SEALS.run, 'deletes'] });
  assert.match(`${deletes.state} ${deletes.says}`, /^INVALID .*it left the tree changed/, 'a ledger taken away is not written');
  assert.equal(said('git', ['rev-parse', 'HEAD'], run.folderAt('head')), FIRST, 'and the tree is back at its commit after each');
  const errorsOf = (step, more = {}) => readPlan(JSON.stringify({ pr: 7, issue: 1, branch: 'a', head: FIRST, main: FIRST, session: 'a test', landing: false, diskGB: 1, steps: [CI, step], ...more }), () => 0).errors.join('; ');
  assert.doesNotMatch(errorsOf({ ...SEALS, standsFrom: 'first1' }), /writes must|standsFrom/, 'a plan names the ledger as written, and an earlier run by its name');
  for (const writes of [['crates/deep-show/other.json'], [LEDGER, 'README.md'], [LEDGER, LEDGER], [], LEDGER, null]) assert.match(errorsOf({ ...SEALS, writes }), /writes must be a list of the paths the step writes/, `${JSON.stringify(writes)} is refused`);
  for (const standsFrom of ['first1/repo', '..', 'refs/kept/first1', '', 1]) assert.match(errorsOf({ ...SEALS, standsFrom }), /standsFrom must be the name of an earlier run/, `${JSON.stringify(standsFrom)} is refused`);
  assert.match(errorsOf({ ...SEALS, writes: undefined, standsFrom: 'first1' }), /standsFrom belongs to a step that names what it writes/, 'only a writer stands from an earlier run');
  assert.match(errorsOf({ ...SEALS, standsFrom: 'first1' }, { pr: null }), /standsFrom belongs to a plan of a pull request/, 'and only in a plan of a pull request');
});

test('a step stands from the earlier run that wrote its tree, without running, beside the ledger check', async () => {
  const first = await begin({ pr: 7, steps: [SEALS] }), ref = `refs/kept/${first.name}/seals`;
  await does(first, SEALS);
  const kept = treeOf(first, ref), STANDS = { ...SEALS, standsFrom: first.name };
  const tip = git('rev-parse', 'HEAD');
  git('reset', '-q', '--hard', FIRST);
  const SECOND = commit({ [LEDGER]: 'written by the kit\n' }), THIRD = commit({ 'docs/one.txt': 'one byte more' });
  git('update-ref', 'refs/heads/second', SECOND);
  git('reset', '-q', '--hard', tip);
  assert.equal(git('rev-parse', `${SECOND}^{tree}`), kept, 'the head that commits the ledger holds the tree the earlier run kept');
  const laid = ({ plan = first.plan, readings = first.readings } = {}) => {
    rmSync(join(home, 'runs', first.name), { recursive: true, force: true });
    put(home, { [`runs/${first.name}/plan`]: JSON.stringify(plan), [`runs/${first.name}/out/_readings.json`]: JSON.stringify(readings) });
    symlinkSync(first.repo, join(home, 'runs', first.name, 'repo'));
  };
  const finished = (run) => {
    run.ids = 'head 1, main 2';
    run.cgroup = join(run.folder, 'unit');
    put(run.cgroup, { 'cgroup.procs': String(process.pid) });
    run.finish('PASS', '');
    return run.lines[0];
  };
  const result = finished(first);
  assert.match(result, new RegExp(`^RESULT PASS, PR 7 for issue 1, .*; seals PASS \\(.*wrote ${LEDGER}, as its plan names, kept at ${ref}, tree ${kept}\\)`), "the earlier run's RESULT names the kept ref and tree");
  const queued = (run, edit = {}) => Object.values({
    start: `START ${first.name} ${AT} (a session): kit v6o 00000000, plan ${createHash('md5').update(readFileSync(join(home, 'runs', first.name, 'plan'))).digest('hex').slice(0, 8)}: 1 steps`,
    result: `RESULT ${first.name} ${AT} (a session): ${result.slice('RESULT '.length)}`,
    end: `END ${first.name} ${AT} (a session): exit 0`,
    read: `RESULT-READ ${first.name} ${AT} coord-test-runs (round 10) to a session: PASS, seals wrote the tree ${kept}`,
    ask: `ASK ${run} ${AT} (a test) to coord-test-runs: kit v6o, plan 0`,
    go: `GO ${run} ${AT} coord-test-runs (round 10): seals stands from ${first.name}, kept tree ${kept}, read by me in its reading`,
    ...edit,
  }).join('\n');
  laid();
  const second = await begin({ pr: 7, steps: [STANDS, CHECKS] }, SECOND), { name, plan } = second;
  const why = ({ step = STANDS, tree = kept, edit, plan: asked = plan } = {}) => standsFrom(name, asked, step, tree, queued(name, edit)).why;
  assert.deepEqual(standsFrom(name, plan, STANDS, kept, queued(name)), { run: first.name, tree: kept }, 'the earlier run and the tree it kept');
  assert.deepEqual(standsFrom(name, plan, STANDS, null, queued(name, { go: '' })), { run: first.name, tree: kept }, 'a plan that is only checked is told the kept tree, and needs no GO yet');
  const noStart = 'the queue holds no START of a kit that keeps what a step wrote for it';
  assert.equal(why({ step: { ...STANDS, standsFrom: 'nosuch1' } }), noStart, 'a name no run has');
  assert.equal(why({ edit: { start: queued(name).split('\n')[0].replace('kit v6o', 'kit v6n') } }), noStart, 'a run of a kit that kept no such tree');
  assert.equal(why({ edit: { end: '' } }), 'the queue holds no END for it after its START', 'a run that has not ended');
  assert.equal(why({ edit: { read: '' } }), 'the coordinator has not read it since it ended', 'a run the coordinator has not read');
  assert.equal(why({ plan: { ...plan, pr: 8 } }), 'it is not a run of this pull request and issue', 'a run of another pull request');
  assert.equal(why({ step: { ...STANDS, run: [...STANDS.run, 'again'] } }), 'its step seals has another command, or it has none', 'a changed command');
  assert.equal(why({ step: { ...STANDS, kind: 'build' } }), 'its step seals has another command, or it has none', 'a changed kind');
  const unsaid = `its RESULT line in the queue does not name the tree ${kept} kept at ${ref}`;
  assert.equal(why({ edit: { result: '' } }), unsaid, 'a run whose RESULT line the queue does not hold');
  assert.equal(why({ edit: { result: queued(name).split('\n')[1].replace(kept, SECOND) } }), unsaid, 'a RESULT line that names another tree');
  assert.equal(why({ edit: { result: '', read: `${queued(name).split('\n')[3]}\n${queued(name).split('\n')[1]}` } }), unsaid, 'a RESULT line written after the run ended');
  assert.equal(why({ step: { ...STANDS, env: { DEEP_5510_CONVERTED_GLB: 'deep/one.glb' } } }), 'its step seals has another command, or it has none', 'a changed setting');
  assert.equal(why({ tree: git('rev-parse', `${THIRD}^{tree}`) }), `its kept tree ${kept} is not this tree ${git('rev-parse', `${THIRD}^{tree}`)}`, 'a tree that differs by one file outside the ledger');
  assert.equal(why({ tree: '' }), `its kept tree ${kept} is not this tree `, 'a tree that could not be read');
  assert.equal(why({ plan: { ...plan, steps: [STANDS, { ...CHECKS, run: [...CHECKS.run, '--root', 'docs'] }] } }), 'this plan has no scripts/kit-ledger.mjs step at this tree', 'a ledger check of another folder');
  assert.equal(standsFrom(name, { ...plan, steps: [STANDS] }, STANDS, null, queued(name)).why, 'this plan has no scripts/kit-ledger.mjs step at this tree', 'and a plan that is only checked is told so too');
  assert.equal(why({ plan: { ...plan, steps: [STANDS] } }), 'this plan has no scripts/kit-ledger.mjs step at this tree', 'a plan that does not check the ledger');
  assert.equal(why({ plan: { ...plan, steps: [STANDS, { ...CHECKS, at: 'main' }] } }), 'this plan has no scripts/kit-ledger.mjs step at this tree', 'a ledger check at another tree');
  const unnamed = `this run's newest order is no GO that names it and the tree ${kept}`;
  assert.equal(why({ edit: { go: '' } }), unnamed, 'no GO');
  assert.equal(why({ edit: { go: `GO ${name} ${AT} coord-test-runs (round 10): seals stands from ${first.name}` } }), unnamed, 'a GO without the tree');
  assert.equal(why({ edit: { go: `GO ${name} ${AT} coord-test-runs (round 10): seals stands on the kept tree ${kept}` } }), unnamed, 'a GO without the earlier run');
  for (const state of ['INVALID', 'FAIL']) {
    laid({ readings: [{ name: 'seals', state, says: 'it left the tree changed', wrote: { ref, tree: kept } }] });
    assert.equal(why(), `its step seals read ${state}`, `an earlier step that read ${state}`);
  }
  laid({ readings: [{ name: 'seals', state: 'PASS', says: 'exit 0' }] });
  assert.equal(why(), 'its step seals read PASS and wrote nothing', 'an earlier step that passed and wrote nothing');
  laid({ readings: [{ name: 'seals', state: 'PASS', wrote: { ref, tree: SECOND } }] });
  assert.equal(why({ tree: SECOND }), `its clone does not hold the tree its reading names at ${ref}`, 'a reading that names a tree its clone did not keep');

  laid();
  writeFileSync(queue, queued(name, { go: '' }));
  const ran = await does(second, { ...STANDS, name: 'seals' });
  assert.equal(`${ran.state} ${ran.note}`, `PASS not taken from ${first.name}, so it ran: ${unnamed}`, 'a step that does not stand runs as before, and says why');
  assert.equal(existsSync(join(second.out, 'seals.log')), true, 'its command ran');
  rmSync(join(second.out, 'seals.log'));
  second.readings.length = 0;
  writeFileSync(queue, queued(name));
  const stood = await does(second, STANDS);
  assert.equal(`${stood.state} ${stood.says}`, `PASS stands from ${first.name}, whose step seals wrote the tree ${kept}; its command did not run here`, 'the step stands, and names the run and the tree');
  assert.deepEqual(stood.stands, { run: first.name, tree: kept });
  assert.equal(existsSync(join(second.out, 'seals.log')), false, 'its command did not start');
  assert.equal((await does(second, CHECKS)).state, 'PASS', 'the ledger check runs at this tree');
  assert.match(finished(second), /^RESULT PASS, PR 7 for issue 1, .*; 1 of 2 steps PASS, and 1 more did not run and stand from an earlier run; seals PASS \(stands from /, 'RESULT counts a step that stands apart, and names it');

  const third = await begin({ pr: 7, steps: [STANDS, CHECKS] }, SECOND);
  writeFileSync(queue, queued(third.name));
  assert.equal((await does(third, STANDS)).stands?.run, first.name, 'the step stands in a run whose ledger check then fails');
  writeFileSync(outside, 'the ledger fails');
  assert.equal((await does(third, CHECKS)).state, 'FAIL', 'the ledger check fails');
  writeFileSync(outside, '');
  assert.match(finished(third), /^RESULT FAIL, /, 'and that run reads FAIL');
});

test('a run has the recordings of its own issue, and needs none', async () => {
  put(home, { '.config/sccache/config': '[cache.disk]\nsize = 5000000\n', '.cargo/bin/sccache': '#!/bin/bash\n: > "$SCCACHE_SERVER_UDS"\n' });
  chmodSync(join(home, '.cargo/bin/sccache'), 0o755);
  said('git', ['clone', '-q', source, join(home, 'deepbuild')], scratch);
  const tip = git('rev-parse', 'HEAD');
  for (const branch of ['main', 'work']) git('update-ref', `refs/heads/${branch}`, tip);
  const lost = commit({ 'docs/film.txt': 'a film' }), tree = git('rev-parse', `${lost}^{tree}`);
  git('reset', '-q', '--hard', tip);
  git('update-ref', 'refs/evidence/4', lost);
  rmSync(join(source, '.git/objects', tree.slice(0, 2), tree.slice(2)));
  const recorded = ['1', '1-redraft-a', '11', '2'].map((folder) => {
    const id = git('commit-tree', `${tip}^{tree}`, '-m', `recordings of ${folder}`);
    git('update-ref', `refs/evidence/${folder}`, id);
    return id;
  });
  const set = async (issue) => {
    const run = new Run(`recordings${issue}`, { session: 'a test', issue, pr: null, landing: false, steps: [], diskGB: 0, branch: 'work', head: tip, main: tip }, '0', '0');
    mkdirSync(run.folder, { recursive: true });
    return { refused: await run.prepare(), has: recorded.map((id) => run.git(['cat-file', '-e', `${id}^{commit}`]).ok) };
  };
  assert.deepEqual(await set(1), { refused: null, has: [true, true, false, false] }, 'the clone holds the recordings of its issue alone');
  assert.deepEqual(await set(3), { refused: null, has: [false, false, false, false] }, 'an issue with no recordings is no reason to refuse');
  assert.equal((await set(4)).refused, null, 'recordings that cannot be fetched are no reason to refuse');
});

const lane = (name, how, more) => ({ name, kind: 'lane', bound: 60, needs: ['npm-ci'], run: ['node', 'scripts/static.mjs', how], ...more });
test('static steps come first, as soon as the steps they name are done, and the others keep their order', () => {
  const step = (name, kind, run, ...needs) => ({ name, kind, run: run.split(' '), needs }), names = (steps) => inRunOrder(steps).map(({ name }) => name).join(' ');
  const steps = [
    step('fetch', 'build', 'cargo fetch --locked'), step('crates', 'build', 'cargo build --frozen'), step('npm-ci', 'build', 'npm ci'), step('contracts', 'build', 'npm run generate'),
    step('sizes', 'lane', 'node scripts/size-ratchet.mjs', 'npm-ci'), step('fmt', 'build', 'cargo fmt --all -- --check'), step('diff', 'lane', 'node scripts/contract-diff.mjs', 'npm-ci', 'contracts'),
    step('rules', 'lane', 'node scripts/repo-rules.mjs', 'npm-ci', 'crates'), step('proof', 'lane', 'node scripts/proof.mjs before trace', 'crates'), step('suite', 'test', 'node --test tests/a.test.mjs', 'npm-ci'), step('guard', 'lane', 'node scripts/proof.mjs guard', 'npm-ci'),
  ];
  assert.equal(names(steps), 'fmt npm-ci sizes guard fetch crates rules contracts diff proof suite', 'static steps come as soon as what they name is done');
  assert.equal(steps[0].name, 'fetch', 'the plan itself is left as it is');
  assert.equal(names(inRunOrder(steps)), names(steps), 'a plan in that order keeps it');
  const trees = [step('ci-head', 'build', 'npm ci'), step('packages', 'build', 'npm run build', 'ci-head'), { ...step('ci-trial', 'build', 'npm ci'), at: 'trial' }, { ...step('waits', 'lane', 'node scripts/wait-ratchet.mjs', 'ci-trial'), at: 'trial' }];
  assert.equal(names(trees), 'ci-trial waits ci-head packages', 'an npm ci comes forward only for a static step that names it');
  assert.equal(names([step('crates', 'build', 'cargo build'), step('layout', 'build', 'cargo fmt --all')]), 'crates layout', 'a fmt that writes is no static step');
  assert.equal(names([step('crates', 'build', 'cargo build'), step('npm-ci', 'build', 'npm ci'), step('rules', 'lane', 'node scripts/repo-rules.mjs', 'crates')]), 'crates npm-ci rules', 'a script waits for the npm ci before it, named or not');
  assert.deepEqual(steps.map((one) => overtaken(steps, one).join(' ')), ['', '', '', '', 'fetch crates contracts', 'fetch crates npm-ci contracts', '', 'contracts', '', '', 'fetch crates contracts'], 'check names the builds that a static step now runs before');
  assert.deepEqual(overtaken(trees, trees[3]), [], 'a build at another tree is not named');
});

async function works(steps, more) {
  const run = await begin({ steps, session: '#77 session, PR 7', head: FIRST, main: FIRST }), { read } = run, before = {};
  Object.assign(run, { prepare: async () => null, trees: { ...run.trees, trial: FIRST } }, more);
  run.read = (step, at) => {
    before[step.name] = readFileSync(queue, 'utf8').split('\n').filter((line) => line.startsWith(`NOTE ${run.name} `));
    more?.reads?.(step);
    return read.call(run, step, at);
  };
  await run.work();
  const notes = readFileSync(queue, 'utf8').split('\n').filter((line) => line.startsWith(`NOTE ${run.name} `));
  const result = run.lines.find((line) => line.startsWith('RESULT ')).replaceAll(run.name, 'this run').replace(/slot \d+/, 'a slot');
  return { run, before, notes, result, states: run.readings.map(({ name, state }) => `${name} ${state}`).join(', ') };
}
test('a static step that fails is told before the next step starts, and changes nothing else', async () => {
  const steps = [CI, tested('suite', 'passes'), lane('too-long', 'fails'), lane('also-long', 'fails', { at: 'trial' }), lane('of-base', 'fails', { at: 'base' }), lane('foreseen', 'fails', { fails: 'a second' }), lane('short', 'passes'), tested('bad-suite', 'fails')];
  const { before, notes, result, states } = await works(steps);
  assert.equal(states, 'npm-ci PASS, too-long FAIL, also-long FAIL, of-base FAIL, foreseen FAIL, short PASS, suite PASS, bad-suite FAIL', 'static steps first, and every step is read');
  assert.equal(before['also-long'].length, 1, 'the first fault is told before the next step starts');
  assert.match(before['also-long'][0], /^NOTE small\d+ \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ kit v6d to the #77 session, PR 7: too-long FAIL \(exit 1, 0 PASS lines, 2 not: FAIL static: ~\/a-file is too long \| FAIL static: a second\); a static step, told before the run's end; the run goes on$/, 'it names the run, the step and its first fault, with the home folder as ~');
  assert.deepEqual(notes.map((line) => line.match(/: (\S+ \w+(?: at \w+)?) \(/)?.[1]), ['too-long FAIL', 'also-long FAIL at trial'], 'only unforeseen failures of static steps at the head and the trial are told');
  const quiet = await works(steps, { early: () => {} });
  assert.deepEqual([quiet.result, quiet.states, quiet.notes], [result, states, []], 'the RESULT is the same without the early lines');
  const unwritten = await works(steps, { reads: ({ name }) => chmodSync(queue, name === 'too-long' ? 0o444 : 0o644) });
  assert.deepEqual([unwritten.states, unwritten.result, unwritten.notes.length], [states, result, 1], 'a line the queue does not take is lost, and the run goes on');
});

test('the shared queue watch wakes the session on the early line', async () => {
  writeFileSync(queue, '');
  const { run, notes, states } = await works([CI, lane('too-long', 'fails', { endsRun: true }), lane('short', 'passes')]);
  assert.equal(states, 'npm-ci PASS, too-long FAIL, short BLOCKED');
  const shared = readFileSync(join(homedir(), 'runs/kit/watch/queue-watch.sh'), 'utf8').split('\nQ=/var/tmp/prq/queue.txt\n'), file = join(scratch, 'queue-watch.sh');
  assert.equal(shared.length, 2, 'the shared watch reads the queue in one place');
  writeFileSync(file, shared.join(`\nQ=${queue}\n`));
  for (const word of ['#77 session', run.name]) {
    const { stdout } = spawnSync('/bin/bash', [file, '1', '(#77 session', word], { encoding: 'utf8', timeout: 15_000 });
    const woken = stdout.split('\n').filter((line) => line.includes(run.name)).map((line) => line.replace(/^\d+: /, ''));
    assert.deepEqual(woken, notes, `the watch wakes on the early line by ${word === run.name ? "the run's name" : "the session's"}, and not on the lines the run signs as the session`);
  }
  assert.match(notes[0], /; the run ends here$/, 'a step that ends the run says so');
});
