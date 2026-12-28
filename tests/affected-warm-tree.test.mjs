import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { affected, aloneFolders, binDirReading, evidence, finalState, fixture, hold, prints, record, sandbox, selfBuilding, started, TEST, throttleLog, until, workspace } from './acceptance/2820/helpers.mjs';
import { readings, stop } from './acceptance/3549/helpers.mjs';

const READS = 'tests/fixture-warm/bin-dir.test.mjs';
const BUILDS = 'tests/fixture-warm/self-build.test.mjs';
const ONE_BUILD_AT_A_TIME = { memory: 0, load: 0, cores: 4 };
const SHORT_WAIT = { DEEP_TEST_GRANT_WAIT: '1' };

function planted(t, selfBuilds = true) {
  const box = sandbox(t);
  readings(box, ONE_BUILD_AT_A_TIME);
  const token = `fixture-a ${randomBytes(6).toString('hex')}`;
  const fx = fixture(box, {
    ...workspace(box, { 'fixture-a': prints(token), 'fixture-b': prints('fixture-b') }),
    [READS]: binDirReading(READS, 'fixture-a'),
    ...(selfBuilds ? { [BUILDS]: selfBuilding(BUILDS, 'fixture-b') } : {}),
  });
  return { box, fx, token };
}

async function everyBuildSlotHeld(box) {
  const before = started(box);
  const holder = hold(box, 'build', 'another session', 9 * 60_000);
  assert.ok(await until(() => started(box) > before, 60_000), 'the other session never got its build grant');
  return holder;
}

const buildGrants = (box, from) => throttleLog(box).slice(from).filter((event) => event.class === 'build' && event.event === 'granted');
const printed = (fx) => record(fx).filter((event) => event.event === 'ran').map((event) => event.stdout);

test('a run whose binaries are all built and current takes no build grant: it runs its tests while every build slot is held by another session', TEST, async (t) => {
  const { box, fx, token } = planted(t);
  const cold = await affected(box, fx, [READS, BUILDS]);
  assert.equal(cold.status, 0, `the first run, which builds the binaries, failed\n${evidence(cold, box, fx)}`);
  assert.equal(buildGrants(box, 0).length, 1, `the first run, on an unbuilt tree, took no build grant\n${evidence(cold, box, fx)}`);
  await everyBuildSlotHeld(box);
  const from = throttleLog(box).length;
  const warm = await affected(box, fx, [READS, BUILDS], SHORT_WAIT);
  const all = evidence(warm, box, fx);
  assert.equal(finalState(warm.stdout), finalState(cold.stdout), `the run on the built tree did not end as the first did\n${all}`);
  assert.equal(warm.status, 0, all);
  assert.deepEqual(buildGrants(box, from), [], `the run on the built tree took a build grant\n${all}`);
  assert.deepEqual(printed(fx), [token, token], `the binary did not run in both runs from the run's own build\n${all}`);
  const own = record(fx).filter((event) => event.event === 'built');
  assert.equal(own.length, 2, `the self-building test did not build in both runs\n${all}`);
  assert.deepEqual(own[1].compiling, [], `the self-building test compiled on the built tree\n${all}`);
});

test('a run whose binary\'s source changed since it was built still asks for its build grant, and builds the new source once it has it', TEST, async (t) => {
  const { box, fx } = planted(t);
  const cold = await affected(box, fx, [READS, BUILDS]);
  assert.equal(cold.status, 0, `the first run failed\n${evidence(cold, box, fx)}`);
  const token = `fixture-a changed ${randomBytes(6).toString('hex')}`;
  writeFileSync(join(fx.cwd, 'crates/fixture-a/src/main.rs'), prints(token));
  const commit = spawnSync('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qam', 'fixture-a prints another line'], { cwd: fx.cwd, encoding: 'utf8' });
  assert.equal(commit.status, 0, commit.stderr);
  const holder = await everyBuildSlotHeld(box);
  const ranBefore = printed(fx).length;
  const waiting = await affected(box, fx, [READS, BUILDS], SHORT_WAIT);
  assert.match(waiting.stdout, /^INCONCLUSIVE no grant: no build grant came within/m, `the run on the stale tree did not wait for a build grant\n${evidence(waiting, box, fx)}`);
  assert.equal(printed(fx).length, ranBefore, `a test ran on the stale tree with no build grant\n${evidence(waiting, box, fx)}`);
  stop(holder);
  const from = throttleLog(box).length;
  const built = await affected(box, fx, [READS, BUILDS]);
  const all = evidence(built, box, fx);
  assert.equal(built.status, 0, all);
  assert.equal(buildGrants(box, from).length, 1, `the run on the stale tree did not take its one build grant\n${all}`);
  assert.equal(printed(fx).at(-1), token, `the binary that ran was not built from the changed source\n${all}`);
});

test('a run whose worktree is built but whose shards are not asks for its build grant, gives its shards back when none comes, and takes none once they are built', TEST, async (t) => {
  const box = sandbox(t);
  readings(box, ONE_BUILD_AT_A_TIME);
  const name = 'fixture-warm.test';
  const files = aloneFolders(2, name).map((folder) => `${folder}${name}.mjs`);
  const fx = fixture(box, {
    ...workspace(box, { 'fixture-a': prints('fixture-a'), 'fixture-b': prints('fixture-b') }),
    [files[0]]: selfBuilding(files[0], 'fixture-a'),
    [files[1]]: selfBuilding(files[1], 'fixture-b'),
  });
  const inShards = { DEEP_SHARDS: '2' };
  const locks = () => (existsSync(join(box.home, 'deepbuild-shards')) ? readdirSync(join(box.home, 'deepbuild-shards')).filter((entry) => entry.endsWith('.lock')) : []);
  const starts = () => record(fx).filter((event) => event.event === 'start').length;
  const cold = await affected(box, fx, files, { DEEP_SHARDS: '1' });
  assert.equal(cold.status, 0, `the first run, in the worktree alone, failed\n${evidence(cold, box, fx)}`);
  const holder = await everyBuildSlotHeld(box);
  const ranBefore = starts();
  const waiting = await affected(box, fx, files, { ...inShards, ...SHORT_WAIT });
  assert.match(waiting.stdout, /^INCONCLUSIVE no grant: no build grant came within/m, `the run with unbuilt shards did not wait for a build grant\n${evidence(waiting, box, fx)}`);
  assert.equal(starts(), ranBefore, `a test ran in an unbuilt shard\n${evidence(waiting, box, fx)}`);
  assert.deepEqual(locks(), [], `the run kept its shards after it ended\n${evidence(waiting, box, fx)}`);
  stop(holder);
  let from = throttleLog(box).length;
  const built = await affected(box, fx, files, inShards);
  assert.equal(built.status, 0, evidence(built, box, fx));
  assert.equal(buildGrants(box, from).length, 1, `the run with unbuilt shards did not take its one build grant\n${evidence(built, box, fx)}`);
  await everyBuildSlotHeld(box);
  from = throttleLog(box).length;
  const warm = await affected(box, fx, files, { ...inShards, ...SHORT_WAIT });
  const all = evidence(warm, box, fx);
  assert.equal(warm.status, 0, all);
  assert.deepEqual(buildGrants(box, from), [], `the run with built shards took a build grant\n${all}`);
  const roots = new Set(record(fx).filter((event) => event.event === 'start').slice(-2).map((event) => event.root));
  assert.ok([...roots].every((root) => root.startsWith(join(box.home, 'deepbuild-shards'))) && roots.size === 2, `the last run's tests did not run each in a shard: ${[...roots].join(', ')}\n${all}`);
});

test('a run whose tests only read a binary through DEEP_BIN_DIR builds it once on an unbuilt tree, and takes no build grant once it is built', TEST, async (t) => {
  const { box, fx, token } = planted(t, false);
  const cold = await affected(box, fx, [READS]);
  assert.equal(cold.status, 0, `the first run, which builds the binary, failed\n${evidence(cold, box, fx)}`);
  assert.equal(buildGrants(box, 0).length, 1, `the first run did not take its one build grant\n${evidence(cold, box, fx)}`);
  await everyBuildSlotHeld(box);
  const from = throttleLog(box).length;
  const warm = await affected(box, fx, [READS], SHORT_WAIT);
  const all = evidence(warm, box, fx);
  assert.equal(warm.status, 0, all);
  assert.deepEqual(buildGrants(box, from), [], `the run on the built tree took a build grant\n${all}`);
  assert.deepEqual(printed(fx), [token, token], `the binary did not run in both runs from the run's own build\n${all}`);
});
