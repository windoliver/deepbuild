import assert from 'node:assert/strict';
import test from 'node:test';
import { dump, event, launch, sandbox } from '../1113/helpers.mjs';
import { PROBE, corpusStubRepo, grantToken, passedOnChain, probedRepo, topLevelGrants } from './callers-helpers.mjs';

test('#1113.a0183037 a lane command waits up to 30 minutes for its grant, as build for an unlisted command', async (t) => {
  const box = sandbox(t);
  const repo = corpusStubRepo(box);
  const driver = "import { checks, runLanes } from './scripts/lanes.mjs'; process.exitCode = runLanes(checks.filter(({ name }) => name === 'corpus'));";
  const run = await launch(box, [process.execPath, '--input-type=module', '-e', driver], { cwd: repo }).done;
  const token = grantToken(box);
  const seen = {
    status: run.status,
    topLevel: topLevelGrants(box),
    commandRanUnder: event(box, 'lane', 'start')?.throttle === token && token ? 'its top-level grant' : event(box, 'lane', 'start')?.throttle ?? 'no start',
  };
  assert.deepEqual(seen, { status: 0, topLevel: [{ class: 'build', wait: 30 }], commandRanUnder: 'its top-level grant' }, `the corpus lane's one command, its grant and its wait in minutes\n${dump(box, run)}`);
});

test('#1113.a0183037 an affected.mjs job waits up to 30 minutes for its grant, its node --test block as test', async (t) => {
  const box = sandbox(t);
  const { repo, env } = probedRepo(box);
  const run = await launch(box, [process.execPath, 'scripts/affected.mjs', PROBE], { cwd: repo, env }).done;
  const token = grantToken(box);
  const seen = {
    topLevel: topLevelGrants(box),
    jobAskedAs: passedOnChain(box, token, event(box, 'probe', 'start')?.ancestors)[0] ?? 'no request on the probe\'s chain passed through the run\'s grant',
    probeRanUnder: event(box, 'probe', 'start')?.throttle === token && token ? 'the run\'s grant' : event(box, 'probe', 'start')?.throttle ?? 'no start',
  };
  assert.deepEqual(seen, { topLevel: [{ class: 'test', wait: 30 }], jobAskedAs: 'test', probeRanUnder: 'the run\'s grant' }, `the affected.mjs run's grant and its wait in minutes, and its node --test job's request\n${dump(box, run)}`);
});
