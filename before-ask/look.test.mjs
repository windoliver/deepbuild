import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { look } from './look.mjs';

const dir = mkdtempSync(join(tmpdir(), 'before-ask-')), repo = join(dir, 'deepbuild'), runs = join(dir, 'runs'), bays = join(dir, 'bays'), table = join(dir, 'table.json');
after(() => rmSync(dir, { recursive: true, force: true }));
const git = (...args) => execFileSync('git', ['-c', 'user.name=a test', '-c', 'user.email=test@example.invalid', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const lay = (folder, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
};
const commit = (files) => {
  lay(repo, files);
  git('add', '-A');
  git('commit', '-q', '-m', 'a commit');
  return git('rev-parse', 'HEAD');
};
mkdirSync(repo);
git('init', '-q', '-b', 'main');
git('init', '-q', '--bare', join(dir, 'origin.git'));
git('remote', 'add', 'origin', join(dir, 'origin.git'));
const BASE = commit({ 'tests/gone.test.mjs': '', 'packages/one/test/a.test.ts': '', 'scripts/sets-on-main.mjs': "process.env.SCCACHE_DIRECT = 'false';\n", 'scripts/proof.mjs': '', 'scripts/repo-rules.mjs': '', 'scripts/reads.mjs': '', 'tests/old.test.mjs': '' });
git('checkout', '-q', '-b', 'claude/small');
git('rm', '-q', 'tests/gone.test.mjs');
const HEAD = commit({ 'scripts/asks.mjs': "if (process.env.SCCACHE_DIRECT === 'false') console.log(1);\n", 'crates/x/src/lib.rs': '', 'tests/new.test.mjs': '', 'scripts/sets.mjs': "process.env.SCCACHE_DIRECT = 'false';\n" });
git('checkout', '-q', '-b', 'claude/words', BASE);
const WORDS = commit({ 'docs/words.md': 'words\n' });
git('checkout', '-q', 'main');
const MAIN = commit({ 'tests/of-main.test.mjs': '' });
git('push', '-q', '-u', 'origin', 'main', 'claude/small', 'claude/words');

const ci = { name: 'deps', kind: 'build', at: 'trial', bound: 600, run: ['npm', 'ci'] };
const physics = { name: 'physics', kind: 'build', at: 'trial', bound: 600, run: ['cargo', 'build', '--locked', '--bin', 'deep-physics'] };
const rules = { name: 'rules', kind: 'lane', at: 'trial', bound: 600, needs: ['deps'], run: ['node', 'scripts/repo-rules.mjs'] };
const tested = (path, more = {}) => ({ name: 'tests', kind: 'test', at: 'trial', bound: 600, needs: ['deps'], noHelpers: 'it reads only its own files', run: ['node', '--test', path], ...more });
const proof = { name: 'proof', kind: 'lane', at: 'trial', bound: 3300, needs: ['deps'], noHelpers: 'it reads only its own files', run: ['node', 'scripts/proof.mjs', 'before', 'trace'] };
const landing = [ci, physics, rules, tested('tests/new.test.mjs'), proof];

let count = 0;
function seen(steps, { unread = false, issue = true, grants = [], seals = ['1/base', '1/change', '2/base', '2/change'], others = {}, ...top } = {}) {
  const run = `run${++count}`, folder = join(runs, run);
  rmSync(runs, { recursive: true, force: true });
  rmSync(bays, { recursive: true, force: true });
  lay(runs, { [`${run}/plan`]: JSON.stringify({ issue: 7, landing: true, diskGB: 99, steps: landing }), [`${run}/out/a.log`]: '', ...issue && { [`${run}/issues/7.md`]: 'the issue' }, ...others });
  lay(bays, Object.fromEntries(seals.map((seal) => [`${seal}.seal.json`, '{}'])));
  writeFileSync(table, unread ? '' : JSON.stringify({ grants }));
  const plan = { pr: 1, issue: 7, branch: 'claude/small', head: HEAD, main: MAIN, session: 'a test', landing: true, diskGB: 20, steps, ...top };
  const { found, notes, refused } = look(JSON.stringify(plan), folder, { repo, runs, bays, table });
  assert.equal(refused, undefined, `the kit refuses the fixture itself: ${refused}`);
  return { found, notes };
}
const only = (steps, more, says) => {
  const { found } = seen(steps, more);
  assert.equal(found.length, 1, `not one finding: ${found.join(' | ')}`);
  assert.match(found[0], says);
};

test('a plan with no fault gives no finding and no note', () => assert.deepEqual(seen(landing), { found: [], notes: [] }));

test('a proof whose issue file is missing is found', () => only(landing, { issue: false }, /^issue-file: proof runs the proof, and run\d+\/issues\/7\.md is missing/));

test('repo-rules with no deep-physics build before it in its tree is found, where the PR changes Rust', () => {
  const says = /^physics: rules runs repo-rules at trial .* the PR changes crates\/x\/src\/lib\.rs$/;
  only([ci, rules], { landing: false }, says);
  only([ci, rules, physics], { landing: false }, says);
  only([ci, { ...physics, at: 'head' }, rules], { landing: false }, says);
  only([ci, { ...physics, run: ['cargo', 'build', '--locked', '--release', '--bin', 'deep-physics'] }, rules], { landing: false }, says);
  only([{ ...ci, at: 'head' }, { ...ci, name: 'again', at: HEAD }, { ...physics, at: 'head' }, { ...rules, at: HEAD, needs: ['again'] }], { landing: false }, /^physics: rules runs repo-rules at/);
  for (const words of [[], ['--workspace'], ['--bins'], ['-p', 'deep-physics-rapier']]) assert.deepEqual(seen([ci, { ...physics, run: ['cargo', 'build', '--locked', ...words] }, rules], { landing: false }).found, [], `cargo build ${words.join(' ')} builds it too`);
});

test('repo-rules without deep-physics is a note where the PR changes no Rust, Cargo, crates, vendor or kit file', () => {
  const { found, notes } = seen([ci, rules], { landing: false, branch: 'claude/words', head: WORDS });
  assert.deepEqual([found, notes.length], [[], 1]);
  assert.match(notes[0], /^rules runs repo-rules without deep-physics: say in the ASK/);
});

test('a file that the commit of its step does not have is found', () => {
  only([ci, tested('tests/none.test.mjs')], { landing: false }, /^files: tests names tests\/none\.test\.mjs, which trial does not have$/);
  only([{ ...ci, at: 'main' }, tested('tests/new.test.mjs', { at: 'main' })], { landing: false }, new RegExp(`which main ${MAIN.slice(0, 10)} does not have$`));
  only([{ ...ci, at: BASE }, tested('tests/new.test.mjs', { at: BASE })], { landing: false }, new RegExp(`which ${BASE.slice(0, 10)} does not have$`));
  only([ci, tested('tests/gone.test.mjs')], { landing: false }, /which trial does not have$/);
  only([{ ...ci, at: MAIN }], { landing: false }, /^files: deps runs at \w{10}, which the head does not hold/);
  assert.deepEqual(seen([ci, tested('tests/of-main.test.mjs')], { landing: false }).found, [], 'the trial merge has what main added');
  assert.deepEqual(seen([ci, tested('tests//new.test.mjs')], { landing: false }).found, [], 'another spelling of a path that is there');
  const vitest = (path) => ({ ...tested('x'), run: ['node', 'node_modules/vitest/vitest.mjs', 'run', '--reporter=verbose', '--root=packages/one/', path] });
  assert.deepEqual(seen([ci, vitest('./test/a.test.ts')], { landing: false }).found, [], 'a path under the root that vitest is given');
  only([ci, vitest('test/none.test.ts')], { landing: false }, /^files: tests names test\/none\.test\.ts/);
});

test('a commit that the clone does not have is said to be not checked', () => {
  const { found } = seen([ci, tested('tests/new.test.mjs')], { landing: false, head: 'a'.repeat(40) });
  assert.match(found.join('\n'), /^files: not checked: aaaaaaaaaa is not in ~\/deepbuild; run git -C ~\/deepbuild fetch origin main claude\/small, then look again$/m);
});

test('a head that GitHub does not show for the branch is found', () => {
  only([ci], { landing: false, head: WORDS }, /^github: the branch claude\/small is at \w{10} on GitHub, not at the plan's head/);
  only([ci], { landing: false, branch: 'claude/none' }, /^github: GitHub has no branch claude\/none$/);
  only([ci], { landing: false, main: HEAD }, /^github: main \w{10} is not in the history of origin\/main/);
});

test('an expected failure at the head or the trial merge is found, and one at an earlier commit is not', () => {
  only([ci, tested('tests/new.test.mjs', { fails: 'one is not two' })], { landing: false }, /^fails: tests expects a failure at trial/);
  only([{ ...ci, at: HEAD }, tested('tests/new.test.mjs', { at: HEAD, fails: 'one is not two' })], { landing: false }, /^fails: tests expects a failure at the head/);
  assert.deepEqual(seen([{ ...ci, at: BASE }, tested('tests/old.test.mjs', { at: BASE, fails: 'one is not two' })], { landing: false }).found, []);
});

test('a script of the PR that sets an SCCACHE_ variable is found', () => {
  only([ci, { ...rules, name: 'sets', run: ['node', 'scripts/sets.mjs'] }], { landing: false }, /^sccache: sets runs scripts\/sets\.mjs, which sets an SCCACHE_ variable/);
  for (const script of ['asks', 'sets-on-main']) assert.deepEqual(seen([ci, { ...rules, name: 'runs', run: ['node', `scripts/${script}.mjs`] }], { landing: false }).found, [], script);
  only([ci, { ...rules, name: 'reads', run: ['node', 'scripts/reads.mjs', 'SCCACHE_DIRECT=false'] }], { landing: false }, /^sccache: reads names an SCCACHE_ variable/);
});

test('a landing whose proof would claim a pair with no seal is found', () => {
  const held = { class: 'bay-pair', index: 1, pid: process.pid };
  only(landing, { seals: ['1/change', '2/base', '2/change'] }, /^cold-bay: .* proof would claim pair 1, which has no base\.seal\.json, /);
  only(landing, { grants: [held], seals: [] }, /would claim pair 2, which has no base\.seal\.json and no change\.seal\.json/);
  only(landing, { grants: [{ ...held, pid: spawnSync(process.execPath, ['-e', '']).pid }], seals: ['2/base', '2/change'] }, /would claim pair 1,/);
  assert.deepEqual(seen([ci], { landing: false, seals: [] }).found, [], 'a plan with no proof claims no pair');
  assert.deepEqual(seen(landing, { grants: [held], seals: ['2/base', '2/change'] }).found, [], 'a pair that a live proof holds has no seal, and is not the next one');
});

test('less disk than the last run of the same shape is a note', () => {
  const other = (diskGB, more) => JSON.stringify({ issue: 7, landing: true, diskGB, steps: landing, ...more });
  const ran = (run, text) => ({ [`${run}/plan`]: text, [`${run}/out/a.log`]: '' });
  assert.match(seen(landing, { others: ran('earlier', other(45)) }).notes[0], /^diskGB 20 is under the 45 of earlier/);
  assert.deepEqual(seen(landing, { others: { 'draft/plan': other(45) } }).notes, [], 'a plan that never ran');
  for (const text of ['null', JSON.stringify({ issue: 7, landing: true, steps: [null] }),other(20), other(45, { issue: 8 }), other(45, { landing: false }), other(45, { steps: [ci] }), 'not json']) assert.deepEqual(seen(landing, { others: ran('earlier', text) }).notes, []);
});

test('looking writes nothing', () => {
  const state = () => ['.', '.git', '.git/refs/remotes/origin'].flatMap((folder) => readdirSync(join(repo, folder)).map((name) => `${folder}/${name} ${statSync(join(repo, folder, name)).mtimeMs}`));
  const before = state();
  seen(landing);
  assert.deepEqual(state(), before);
});

test('what could not be looked at is said to be not checked', () => {
  assert.match(seen(landing, { unread: true }).found.join(), /^cold-bay: not checked: the throttle table could not be read$/);
  git('remote', 'set-url', 'origin', join(dir, 'nowhere.git'));
  try {
    assert.match(seen(landing).found.join(), /^github: not checked: git ls-remote gave no answer$/);
  } finally {
    git('remote', 'set-url', 'origin', join(dir, 'origin.git'));
  }
});
