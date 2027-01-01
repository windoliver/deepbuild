import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test as register } from 'node:test';
import { CARRIES, CHECKS, CLONE, GATE, REFUSES, WRONG } from './wrong-held.mjs';

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'kit-v6s-')));
const kit = join(scratch, 'kits/v6s'), home = join(scratch, 'home'), source = join(scratch, 'source'), queue = join(scratch, 'queue.txt');
cpSync(join(import.meta.dirname, 'kit'), kit, { recursive: true });
const change = (name, right, wrong) => {
  const file = join(kit, name), code = readFileSync(file, 'utf8');
  if (code.split(right).length !== 2) throw Error(`${right} is not once in ${name}`);
  writeFileSync(file, code.replace(right, () => wrong));
};
change('run.mjs', 'const HOME = userInfo().homedir;', `const HOME = ${JSON.stringify(home)};`);
change('run.mjs', "export const QUEUE = '/var/tmp/prq/queue.txt';", `export const QUEUE = ${JSON.stringify(queue)};`);
change('run.mjs', "const URL_OF_REPO = 'https://github.com/windoliver/deepbuild';", `const URL_OF_REPO = ${JSON.stringify(source)};`);
change('kit.mjs', '}, 20_000);', '}, 200);');
const wrong = WRONG[process.env.WRONG_KIT];
if (wrong) change(...wrong.edit);
const test = (name, body) => (!wrong || wrong.test === name) && register(name, body);
const { Run, heldBefore } = await import(join(kit, 'run.mjs'));

const md5 = (bytes) => createHash('md5').update(bytes).digest('hex'), sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const KIT_MD5 = md5(['kit.mjs', 'plan.mjs', 'run.mjs', 'inside.mjs', 'verdict.mjs', 'builds.mjs', 'throttle.mjs'].map((file) => `${md5(readFileSync(join(kit, file)))}  ${file}\n`).join(''));
const AT = '2027-01-01T03:00:00Z', ISSUE = 6, SOURCE = 'packages/price/src/price.mjs', BUILD = 'packages/price/build.mjs', PLANTED = 'packages/price/src/planted.mjs';
const put = (folder, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
};
const git = (...args) => {
  const { status, stdout, stderr } = spawnSync('git', ['-c', 'user.name=a test', '-c', 'user.email=test@example.invalid', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: source, encoding: 'utf8' });
  assert.equal(status, 0, `git ${args.join(' ')}: ${stderr}`);
  return stdout.trim();
};
const commitOn = (branch, from, files, message = 'a commit') => {
  git('checkout', '-q', '-B', branch, from);
  put(source, files);
  git('add', '-A');
  git('commit', '-q', '-m', message);
  return git('rev-parse', 'HEAD');
};

const json = (value) => `${JSON.stringify(value)}\n`;
const priced = (line) => `export function total(items) {\n  let cents = 0;\n${line}\n  return cents;\n}\n`;
const RIGHT = '  for (const item of items) cents += item.cents * item.count;', HARMLESS = '  for (const item of items) cents += item.count * item.cents;';
const suite = (name, criterion, fault, items, cents) => {
  const tag = `#${ISSUE}.${sha256(criterion).slice(0, 8)}`, folder = `tests/acceptance/${ISSUE}-${name}`;
  return {
    criterion, fault, twin: `${folder}/twins/wrong/lines.json`,
    files: (line = fault) => ({
      [`${folder}/total.test.mjs`]: `import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { total } from '../../../${SOURCE}';\ntest(${JSON.stringify(`${tag} ${name}`)}, () => assert.equal(total(${JSON.stringify(items)}), ${cents}));\n`,
      [`${folder}/twins.json`]: json({ [tag]: ['wrong'] }),
      [`${folder}/twins/wrong/lines.json`]: json({ [SOURCE]: [{ find: [RIGHT], wrong: [line] }] }),
    }),
  };
};
const ONE = suite('one', 'A total counts every item as many times as its count', '  for (const item of items) cents += item.cents;', [{ cents: 100, count: 2 }], 200);
const TWO = suite('two', 'A total adds every item of the list', '  for (const item of items.slice(0, 1)) cents += item.cents * item.count;', [{ cents: 100, count: 1 }, { cents: 50, count: 1 }], 150);
const REAL_PROOF = join(import.meta.dirname, '../../scripts/proof.mjs');
const WORKSPACE = {
  '.gitignore': 'node_modules/\n',
  'package.json': json({ name: 'shop', version: '1.0.0', private: true, type: 'module', workspaces: ['packages/*'] }),
  'package-lock.json': json({ name: 'shop', version: '1.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'shop', version: '1.0.0', workspaces: ['packages/*'] }, 'node_modules/price': { resolved: 'packages/price', link: true }, 'packages/price': { version: '1.0.0' } } }),
  'packages/price/package.json': json({ name: 'price', version: '1.0.0', type: 'module', scripts: { build: 'node build.mjs' } }),
  [BUILD]: "import { readFileSync } from 'node:fs';\nreadFileSync('src/price.mjs', 'utf8');\n",
  [SOURCE]: 'export function total(items) {\n  let sum = 0;\n  for (const item of items) sum += item.cents * item.count;\n  return sum;\n}\n',
  'rust-toolchain.toml': '[toolchain]\nchannel = "1.0.0"\n',
  'scripts/proof.mjs': `import { spawnSync } from 'node:child_process';\nprocess.exit(spawnSync(process.execPath, [${JSON.stringify(REAL_PROOF)}, ...process.argv.slice(2)], { stdio: 'inherit' }).status ?? 1);\n`,
};

const planOf = (head, main, more) => ({
  pr: 7, issue: ISSUE, branch: 'work', head, main, session: 'a session', landing: true, diskGB: 1,
  steps: [
    { name: 'npm-ci', kind: 'build', at: 'trial', bound: 300, run: ['npm', 'ci', '--no-audit', '--no-fund'] },
    { name: 'proof', kind: 'lane', at: 'trial', bound: 1800, expects: 60, needs: ['npm-ci'], run: ['node', 'scripts/proof.mjs', 'before'], noHelpers: 'it reads only files of its own' },
  ],
  ...more,
});
const planned = (name, plan) => {
  const text = JSON.stringify(plan);
  put(join(home, 'runs', name), { plan: text, [`issues/${ISSUE}.md`]: `### Acceptance criteria\n- [ ] ${ONE.criterion}\n- [ ] ${TWO.criterion}\n` });
  return md5(text);
};
const begun = (name, plan) => {
  const run = new Run(name, plan, planned(name, plan), KIT_MD5), { command } = run;
  run.company = async () => ({});
  run.command = (argv, ...rest) => command.call(run, argv.includes('--wait') ? argv.slice(argv.indexOf('--') + 1) : argv, ...rest);
  return run;
};
const tell = (...lines) => appendFileSync(queue, lines.map((line) => `${line}\n`).join(''));
const lineOf = (kind, name) => readFileSync(queue, 'utf8').split('\n').findLast((line) => line.startsWith(`${kind} ${name} `));
const asked = (name, record) => tell(`ASK ${name} ${AT} (a session) to coord-test-runs: kit v6s ${KIT_MD5.slice(0, 8)}, plan ${md5(readFileSync(join(home, 'runs', name, 'plan'))).slice(0, 8)}`, `GO ${name} ${AT} coord-test-runs (round 10): with the record of first1, sha256 ${sha256(record)}`);

function world() {
  for (const path of [source, home]) rmSync(path, { recursive: true, force: true });
  writeFileSync(queue, '');
  mkdirSync(source, { recursive: true });
  git('init', '-q', '-b', 'main');
  git('config', 'uploadpack.allowAnySHA1InWant', 'true');
  put(source, WORKSPACE);
  git('add', '-A');
  git('commit', '-q', '-m', 'a shop');
  const root = git('rev-parse', 'HEAD');
  put(home, { '.config/sccache/config': '[cache.disk]\nsize = 5000000\n', '.cargo/bin/sccache': '#!/bin/bash\n: > "$SCCACHE_SERVER_UDS"\n' });
  chmodSync(join(home, '.cargo/bin/sccache'), 0o755);
  git('clone', '-q', source, join(home, 'deepbuild'));
  const first = commitOn('work', root, { [SOURCE]: priced(RIGHT), ...ONE.files(), ...TWO.files(HARMLESS), 'docs/of-the-change.md': 'a page\n' }, `Count each item\n\nCloses #${ISSUE}`);
  const held = commitOn('main', root, { 'docs/held.md': 'main moves\n' });
  return { root, first, held };
}
const corrected = (first, files = { [TWO.twin]: json({ [SOURCE]: [{ find: [RIGHT], wrong: [TWO.fault] }] }) }) => commitOn('work', first, files, `Correct a wrong program\n\nPart of #${ISSUE}`);

test(CARRIES, async () => {
  const { root, first, held } = world(), before = begun('first1', planOf(first, root));
  await before.work();
  const file = join(before.out, 'record/proof-record.json'), log = (run) => readFileSync(join(run.out, 'proof.log'), 'utf8');
  assert.ok(existsSync(file), `the first proof kept no record\n${lineOf('RESULT', 'first1')}\n${existsSync(join(before.out, 'proof.log')) ? log(before) : 'no proof ran'}`);
  const record = readFileSync(file), tree = JSON.parse(record).tree;
  assert.match(lineOf('RESULT', 'first1'), new RegExp(`: (?:FAIL|INVALID|INCONCLUSIVE), .*; head ${first.slice(0, 10)}, main ${held.slice(0, 10)} \\(moved from .*; its proof's record holds 1 PASS line, which a later run's proof can carry only if the head takes no newer main and changes only test files`), `the first proof passes one suite, and RESULT says what keeps its line\n${log(before)}`);
  tell(`RESULT-READ first1 ${AT} coord-test-runs (round 10) to a session: FAIL`);
  for (const gone of ['repo', 'trees']) rmSync(join(home, 'runs/first1', gone), { recursive: true, force: true });

  const newest = commitOn('main', held, { 'docs/newest.md': 'main moves again\n' }), second = corrected(first), plan = planOf(second, root, { earlierRecord: 'first1' }), run = begun('second1', plan);
  asked('second1', record);
  run.held = heldBefore(plan, { bytes: record }, run.folder);
  assert.deepEqual(run.held, { from: 'first1', main: held, newest, changed: ['docs/newest.md'], shared: [] }, 'the gate finds the main the first run took');
  await run.work();
  const [ten, last] = [held, newest].map((id) => id.slice(0, 10));
  assert.ok(log(run).includes(`before: the record ${sha256(record)} of the tree ${tree}: carries the lines of 1 test files`), `the second proof carries the line the first one passed\n${lineOf('RESULT', 'second1')}\n${log(run)}`);
  assert.match(log(run), new RegExp(`^PASS before: tests/acceptance/6-one/total\\.test\\.mjs › .*: carried from the proof of the tree ${tree}: `, 'm'));
  assert.doesNotMatch(log(run), /^PASS before: tests\/acceptance\/6-two\/.*: carried from /m, 'the corrected suite runs whole');
  assert.match(lineOf('RESULT', 'second1'), new RegExp(`: PASS, .*, main ${ten} \\(held from first1, the newest was ${last}\\), `), 'RESULT names both mains');
  assert.doesNotMatch(lineOf('RESULT', 'second1'), /its proof's record holds/, 'a proof that passed has nothing to keep for later');
  assert.match(lineOf('START', 'second1'), new RegExp(` main ${ten} is held from first1, the newest is ${last},`), 'and so does START');
  const inRun = (...args) => run.git(args).text;
  assert.equal(inRun('rev-parse', 'refs/remotes/origin/main'), held, 'main is the held one for every step');
  assert.deepEqual(inRun('rev-parse', `${run.trees.trial}^1`, `${run.trees.trial}^2`).split('\n'), [second, held], 'the trial merges the head with it');

  const plain = begun('third1', planOf(second, root));
  assert.equal(await plain.prepare(), null, 'a plan that names no earlier record is taken');
  assert.deepEqual([plain.trees.main, plain.held], [newest, undefined], 'and takes the newest main');
});

const byHand = ({ first, held }, { at = 'trial', main = held, tree, base, result = `RESULT first1 ${AT} (a session): FAIL, PR 7 for issue 6, the landing run; head ${first.slice(0, 10)}, main ${main.slice(0, 10)} (moved from the plan's 0123456789), merge base 0123456789; 1 of 2 steps PASS` } = {}) => {
  const plan = planOf(first, held), [ci, proof] = plan.steps, id = planned('first1', { ...plan, steps: [ci, { ...proof, at }] });
  const record = JSON.stringify({ issue: ISSUE, finished: true, tree: tree ?? git('merge-tree', '--write-tree', first, main), base: base ?? (at === 'trial' ? main : git('merge-base', first, main)) });
  put(home, { 'runs/first1/out/record/proof-record.json': record });
  writeFileSync(queue, '');
  tell(`START first1 ${AT} (a session): kit v6s 00000000, plan ${id.slice(0, 8)}: 2 steps`, result, `END first1 ${AT} (a session): exit 1`, `RESULT-READ first1 ${AT} coord-test-runs (round 10) to a session: FAIL`);
  return record;
};

test(REFUSES, () => {
  const made = world(), { root, first, held } = made;
  const looked = (head, record, main = root, at = 'trial') => heldBefore({ ...planOf(head, main, { earlierRecord: 'first1' }), steps: planOf(head, main).steps.map((step) => ({ ...step, at })) }, { bytes: record }, join(home, 'runs/second1')), why = (...args) => looked(...args).refused?.replace('the main of first1 is not held: ', '');
  const second = corrected(first), newest = commitOn('main', held, { 'docs/newest.md': 'main moves again\n' }), ten = (id) => id.slice(0, 10);
  assert.equal(why(second, byHand(made)), undefined, 'an earlier run whose tree can be made again');
  const atHead = { at: 'head', tree: git('rev-parse', `${first}^{tree}`) };
  assert.equal(why(second, byHand(made, atHead), root, 'head'), undefined, 'and one whose proof ran at its head');
  assert.equal(why(second, byHand(made, atHead)), `its record is of the merge base ${root}, and this run's proof would have ${held}, so it would carry nothing`, 'a proof at the other tree');
  const again = git('merge-tree', '--write-tree', first, held), other = git('rev-parse', `${root}^{tree}`);
  assert.equal(why(second, byHand(made, { tree: other })), `the tree of its proof, made again, is ${again}, and its record names ${other}`, 'a record of another tree');
  assert.equal(why(second, byHand(made, { result: '' })), 'its RESULT line in the queue names no main', 'a run without a RESULT');
  assert.equal(why(second, byHand(made, { main: first })), `main does not hold ${ten(first)}, which its RESULT line names`, 'a commit that is not on main');
  assert.equal(why(second, byHand(made), newest), `it is ${ten(held)}, which does not hold the plan's main ${ten(newest)}`, 'a plan that asks for a newer main');
  git('checkout', '-q', '-B', 'work', second);
  git('merge', '-q', '--no-edit', newest);
  assert.equal(why(git('rev-parse', 'HEAD'), byHand(made)), `the head has taken main ${ten(newest)}, which ${ten(held)} does not hold, so main's own commits would count as the pull request's`, 'a head that merged a newer main');

  const plants = corrected(second, { 'tests/acceptance/6-one/twins/wrong/lines.json': json({ [BUILD]: [] }), [`tests/acceptance/6-one/twins/laid/${PLANTED}`]: 'a wrong file\n' });
  for (const [path, says] of [['docs/of-the-change.md', 'a file of the pull request'], [BUILD, 'a file a wrong program edits'], [PLANTED, 'a file a wrong program lays over']]) {
    commitOn('main', newest, { [path]: '// main changes it too\n' });
    const found = looked(plants, byHand(made));
    assert.deepEqual([found.shared, found.changed], [[path], ['docs/newest.md', path].sort()], says);
    assert.match(found.refused ?? '', /so the proof would give no basis on the newest main; take the newest main and a whole proof$/, 'and the run is refused');
  }
  const withSuite = commitOn('main', held, { 'tests/acceptance/6-landed/twins/wrong/lines.json': json({ [BUILD]: [] }) }), landed = { ...made, held: withSuite };
  commitOn('main', withSuite, { [BUILD]: '// main changes it too\n' });
  assert.deepEqual(looked(second, byHand(landed)).shared, [BUILD], "a file that a wrong program of another pull request's suite plants in, on the held main alone");
});

const kitSays = (...args) => spawnSync(process.execPath, [join(kit, 'kit.mjs'), ...args], { encoding: 'utf8', timeout: 60_000 });
test(CHECKS, () => {
  const made = world(), { root, first, held } = made, second = corrected(first), newest = commitOn('main', held, { 'docs/newest.md': 'main moves again\n' });
  byHand(made);
  planned('second1', planOf(second, root, { earlierRecord: 'first1' }));
  const good = kitSays('check', 'second1');
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.match(good.stdout, new RegExp(`^Main is held at ${held}, which first1 ran on; the newest main is ${newest}\\.\nMain changed 1 paths between the two: docs/newest\\.md\nNone of them is a file of the pull request`, 'm'), `both mains stand in what it prints\n${good.stdout}`);
  assert.match(good.stdout, new RegExp(`^ASK second1 .* main ${held.slice(0, 10)} is held from first1, the newest is ${newest.slice(0, 10)}, and none of the 1 paths`, 'm'), 'the ASK names both');
  commitOn('main', newest, { 'docs/of-the-change.md': 'main changes it too\n' });
  const shared = kitSays('check', 'second1');
  assert.equal(shared.status, 2, 'the plan is refused');
  assert.match(shared.stdout, /^docs\/of-the-change\.md: main changed it, and so does the pull request or a wrong program of its issue: the proof would give no basis on the newest main$/m, `check names the shared file\n${shared.stdout}`);
  assert.doesNotMatch(shared.stdout, /^docs\/newest\.md: |^ASK /m, 'only the shared file is named, and no ASK is offered');
});

test(GATE, () => {
  const made = world(), { root, first } = made, record = byHand(made, { tree: git('rev-parse', `${root}^{tree}`) }), id = planned('second1', planOf(corrected(first), root, { earlierRecord: 'first1' }));
  asked('second1', record);
  const gate = kitSays('gate', 'second1', id, KIT_MD5);
  assert.equal(gate.status, 3, `the gate ends by itself\n${gate.stdout}${gate.stderr}\n${readFileSync(queue, 'utf8')}`);
  assert.match(lineOf('END', 'second1') ?? '', /: the main of first1 is not held: the tree of its proof, made again, is [0-9a-f]{40}, and its record names [0-9a-f]{40}; nothing started, nothing ran/, 'it says why');
  assert.equal(lineOf('START', 'second1'), undefined, 'nothing started');
  assert.equal(existsSync(join(home, 'runs/second1/out')), false, 'and nothing ran');
});

test(CLONE, async () => {
  const made = world(), { root, first, held } = made, plan = planOf(corrected(first), root, { earlierRecord: 'first1' }), record = byHand(made), run = begun('second1', plan);
  asked('second1', record);
  assert.equal(heldBefore(plan, { bytes: record }, run.folder).refused, undefined, 'the gate lets it through');
  commitOn('main', held, { 'docs/of-the-change.md': 'main changes it too\n' });
  assert.match((await run.prepare()) ?? 'taken', /^the main of first1 is not held: main changed 1 path since .* \(docs\/of-the-change\.md\)/, 'its own clone is looked at again');
});
