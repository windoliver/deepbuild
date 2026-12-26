import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { DIST, HOUR, SETS, checkLines, git, gitOut, isAncestor, landing, repoRules, stoppedAt } from './helpers.mjs';

const MARKER = /^(?:<{7}|={7}|>{7})(?: |$)/m;
const states = (lines) => lines.map((line) => line.split(' ', 1)[0]);

test('#6135.13afedc5 two branches off one base each change a different .wgsl the full set links, build the player with scripts/player-wasm.mjs and take main with scripts/player-merge.mjs, and land in turn with no dist file resolved by hand and every refs/player/<set> push a fast-forward', { timeout: 10 * HOUR }, () => { // deadline: three release wasm32 builds of the three player sets in two kept target folders, behind the throttle's grant
  const out = landing();
  for (const step of out.steps) assert.ok(step.ok, `${step.what}\n${step.shown}`);
  assert.ok(out.done, stoppedAt(out));
  const [a, b] = out.sides;
  assert.notEqual(a.shader, b.shader, 'the fixture: the two branches change different shaders');

  const said = b.merge.lines;
  assert.ok(said.some((line) => line.startsWith('PASS player-merge: ')), `branch b's player-merge prints a PASS player-merge line\n${b.merge.shown}`);
  assert.deepEqual(said.filter((line) => /^(?:FAIL|BLOCKED) player-merge: /.test(line)), [], `branch b's player-merge prints no FAIL or BLOCKED line\n${b.merge.shown}`);
  assert.equal(b.unmerged, '', `after player-merge, branch b holds no unmerged path\n${b.merge.shown}`);
  assert.equal(b.status, '', `after player-merge, branch b's tracked files are all committed\n${b.merge.shown}`);
  assert.deepEqual(b.head.slice(1), [b.built, out.mainAfterA], `player-merge committed a merge of branch b's build (${b.built}) and main with branch a landed (${out.mainAfterA})`);
  for (const [path, text] of Object.entries(b.dist)) assert.doesNotMatch(text, MARKER, `${path} at branch b's merge holds no conflict marker`);
  assert.ok(Object.keys(b.dist).includes(`${DIST}/sets.json`), `branch b's merge tracks ${DIST}/sets.json`);
  const merged = JSON.parse(b.dist[`${DIST}/sets.json`]).sets;

  assert.ok(b.refs, `player-merge's last line names the push of the refs/player/<set> it moved\n${b.merge.shown}`);
  assert.ok(b.refs.includes('refs/player/full'), `player-merge's push names refs/player/full: ${b.refs.join(' ')}`);
  assert.equal(out.main, b.head[0], 'branch b landed as main by a fast-forward of its merge');
  for (const set of SETS) {
    assert.ok(isAncestor(out.tipsAfterA[set], out.tips[set]), `origin's refs/player/${set} moved on from branch a's push (${out.tipsAfterA[set]}) to ${out.tips[set]}`);
    assert.ok(isAncestor(merged[set].wasm.commit, out.tips[set]), `origin's refs/player/${set} reaches the commit ${merged[set].wasm.commit} main's sets.json names for the ${set} set`);
  }
  assert.notEqual(merged.full.wasm.commit, JSON.parse(gitOut(b.dir, ['show', `${out.mainAfterA}:${DIST}/sets.json`])).sets.full.wasm.commit, 'the merge names new full bytes, not main\'s');
  assert.notEqual(merged.full.wasm.commit, JSON.parse(gitOut(b.dir, ['show', `${b.built}:${DIST}/sets.json`])).sets.full.wasm.commit, 'the merge names new full bytes, not branch b\'s own');
});

test('#6135.141039e7 after both landings, main\'s player-sets and player-shaders rules PASS in the lint lane\'s repo rules and its full set\'s player_bg.wasm holds both branches\' shader texts; with either side\'s dist files taken as they are, player-shaders fails naming the other side\'s shader', { timeout: 10 * HOUR }, (t) => { // deadline: the landing's three release wasm32 builds when this test runs alone, behind the throttle's grant
  const out = landing();
  assert.ok(out.done, stoppedAt(out));
  const [a, b] = out.sides;
  const root = out.mainClone;

  const rules = repoRules(root);
  const sets = checkLines(rules.stdout, 'player-sets'), shaders = checkLines(rules.stdout, 'player-shaders');
  t.diagnostic(`the lint lane's repo rules on main after both landings:\n${[...sets, ...shaders].join('\n')}`);
  assert.ok(sets.length > 0 && states(sets).every((state) => state === 'PASS'), `main: every player-sets line is PASS\n${rules.shown}`);
  assert.ok(shaders.length > 0 && states(shaders).every((state) => state === 'PASS'), `main: every player-shaders line is PASS\n${rules.shown}`);
  const full = join(root, DIST, 'full', 'player_bg.wasm');
  assert.ok(existsSync(full), `main: the lint lane laid ${DIST}/full/player_bg.wasm`);
  const wasm = readFileSync(full);
  for (const side of [a, b]) assert.ok(wasm.includes(readFileSync(join(root, side.shader))), `main's full set holds branch ${side.name}'s text of ${side.shader}`);

  for (const [taken, from, own, other] of [['branch b\'s', b.built, b.shader, a.shader], ['main\'s, with branch a landed,', out.mainAfterA, a.shader, b.shader]]) {
    gitOut(root, ['checkout', from, '--', DIST]);
    const stale = repoRules(root);
    gitOut(root, ['checkout', 'HEAD', '--', DIST]);
    const failed = checkLines(stale.stdout, 'player-shaders').filter((line) => line.startsWith('FAIL '));
    t.diagnostic(`with ${taken} dist files taken as they are:\n${checkLines(stale.stdout, 'player-shaders').join('\n')}`);
    assert.notEqual(stale.status, 0, `with ${taken} dist files taken as they are, the repo rules fail\n${stale.shown}`);
    assert.ok(failed.some((line) => line.includes(`${DIST}/full/player_bg.wasm`) && line.includes(other)), `with ${taken} dist files taken as they are, a FAIL player-shaders line names the full set and ${other}\n${stale.shown}`);
    assert.ok(!failed.some((line) => line.includes(own)), `with ${taken} dist files taken as they are, no FAIL player-shaders line names ${own}, the side's own shader\n${stale.shown}`);
  }
  assert.equal(git(root, ['status', '--porcelain', '--untracked-files=no']).stdout.trim(), '', 'main\'s clone is back at main');
});
