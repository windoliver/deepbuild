import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { CHECKOUT, DEADLINE_ENV, assertAnswered, assertCanvasReproducer, assertRefused, blocked, inProcessTable, onlyCrash, openWorld } from './helpers.mjs';

const BUILDS = { timeout: 60 * 60_000 };
const builds = mkdtempSync(join(tmpdir(), 'dh1803-builds-'));
after(() => rmSync(builds, { recursive: true, force: true }));

function cargoBuild(...features) {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0' };
  return spawnSync('cargo', ['build', '--locked', '-q', '-p', 'deep-show', '-p', 'deep-hook', ...features], { cwd: CHECKOUT, env, encoding: 'utf8', maxBuffer: 256 << 20 });
}

let built;
function testBuilds() {
  if (built) return built;
  built = ['test-crash', 'test-crash-fixed'].map((feature) => {
    const run = cargoBuild('--features', `deep-show/${feature}`);
    const program = join(builds, feature);
    if (run.status === 0) copyFileSync(join(CHECKOUT, 'target/debug/deep-show'), program);
    return { feature, program, status: run.status, said: String(run.stderr ?? run.error).slice(-1500) };
  });
  const back = cargoBuild();
  if (back.status !== 0) throw blocked(`the default build could not be put back: ${String(back.stderr ?? back.error).slice(-1500)}`);
  return built;
}
function programs() {
  for (const { feature, status, said } of testBuilds()) assert.equal(status, 0, `deep-show must build with the test canvas module's feature ${feature}: ${said}`);
  return testBuilds().map(({ program }) => program);
}
const replay = (program, world, hash) => spawnSync(program, ['replay', '--crash', hash], { env: { PATH: process.env.PATH, HOME: world.home }, input: '', encoding: 'utf8', timeout: 120_000 });

test('#1803.566bbd43 the test canvas module that aborts on an item named boom kills the real canvas core, and the event and reproducer are kept', BUILDS, async (t) => {
  const [crashing] = programs();
  const world = await openWorld(t, { program: crashing });
  await world.show('boom');

  const event = await onlyCrash(world, 'the show of boom');
  assert.equal(event.data.helper, 'canvas_core');
  assert.equal(event.data.signal, 6);
  assertCanvasReproducer(world, event, 'boom');
});

test('#1803.95eef130 deep-show replay --crash ends with signal 6 on the build that crashed and exits 0 without the abort, after which the call is no longer refused', BUILDS, async (t) => {
  const [crashing, fixed] = programs();
  const world = await openWorld(t, { program: crashing });
  await world.show('boom');
  const { data: { call } } = await onlyCrash(world, 'the show of boom');
  const crashed = replay(crashing, world, call);
  const passed = replay(fixed, world, call);

  assert.equal(crashed.signal, 'SIGABRT', `the replay on the build that crashed must end on signal 6; it exited ${crashed.status}: ${world.say(crashed.stderr).slice(-600)}`);
  assert.deepEqual([passed.status, passed.signal], [0, null], `the replay on the build without the abort must exit 0: ${world.say(passed.stderr).slice(-600)}`);
  await world.stop();
  await world.start(fixed);
  assertAnswered(await world.show('boom'));
});

test('#1803.92b3f288 the test canvas module that never returns on an item named stall is stopped at the deadline, and another session is answered', BUILDS, async (t) => {
  const [crashing] = programs();
  const world = await openWorld(t, { program: crashing, env: { [DEADLINE_ENV]: '20000' } });
  const [one, two] = [await world.session('18030000-0000-4000-8000-000000000001'), await world.session('18030000-0000-4000-8000-000000000002')];
  const stalled = await one.show('stall');
  const next = await two.show('plain');

  const event = await onlyCrash(world, 'the show of stall');
  assertRefused(stalled, 'helper_timeout', `ev:${event.data.call}`);
  assert.ok(!inProcessTable(world.started('canvas')[0].pid), 'the stalled canvas core is still in the process table');
  assertAnswered(next);
});
