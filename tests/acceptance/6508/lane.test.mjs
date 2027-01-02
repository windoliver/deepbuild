import assert from 'node:assert/strict';
import test from 'node:test';
import { FIXTURE_TESTS, PLACES, beforeLaneIn } from '../6499/helpers.mjs';
import { recorderOfFixtureBuilds, temporaryFolder } from './workspace.mjs';

test("#6508.d8f727b8 on #6499's fixture the before lane gives every test its state line from before and builds each package through scripts/build-packages.mjs, in a temporary copy and in a bay", { timeout: 2_400_000 }, (t) => {
  const options = process.env.NODE_OPTIONS;
  t.after(() => {
    if (options === undefined) delete process.env.NODE_OPTIONS;
    else process.env.NODE_OPTIONS = options;
  });
  for (const place of PLACES) {
    const recorder = recorderOfFixtureBuilds(temporaryFolder(t));
    process.env.NODE_OPTIONS = [options, recorder.option].filter(Boolean).join(' ');
    const result = beforeLaneIn(t, place);
    const builds = recorder.builds();
    assert.deepEqual([...result.stateLines].sort(), FIXTURE_TESTS.map(({ line }) => line).sort(), `the state lines\n${result.shown}`);
    const outside = builds.filter(({ builder }) => builder === null).map(({ name }) => name);
    assert.deepEqual({ built: builds.length > 0, outside }, { built: true, outside: [] }, `${place}: builds of the fixture's packages and those that ran outside scripts/build-packages.mjs\n${result.shown}`);
    const byRun = Object.values(Object.groupBy(builds, ({ builder }) => builder)).map((run) => new Set(run.map(({ name }) => name)).size);
    assert.ok(byRun.some((count) => count > 1), `${place}: each run of scripts/build-packages.mjs built one package, ${JSON.stringify(byRun)}\n${result.shown}`);
  }
});
