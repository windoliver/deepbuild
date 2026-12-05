import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, claudeShaped, closedPort, FAKES, fire, ofSession, recorded, shown, startHub, started } from './helpers.mjs';

const stopOf = (hub, s, said) => recorded(hub, (e) => e.kind === 'agent.stop' && ofSession(e, s) && (e.id === said.id || e.data?.cause !== undefined), 60_000);

test(`${AC2} AC2: a fake adapter with Claude Code's facts and parts whose turn ends on server_error with the API host unreachable gets the stop Claude Code gets: owned by you, as a network to reconnect`, async (t) => {
  const port = await closedPort();
  const hub = await startHub(t, { apiBaseUrl: `http://127.0.0.1:${port}` });
  const claude = claudeShaped(hub, 'claude-code');
  await started(hub, claude, 'Fix the header colour.');
  const claudeSaid = await fire(hub, claude, 'StopFailure', { error: 'server_error', prompt_id: claude.prompt });
  const claudeStop = await stopOf(hub, claude, claudeSaid);
  t.diagnostic(`claude-code: ${shown(hub, claudeStop)}`);
  assert.ok(claudeStop, `Claude Code's StopFailure on server_error recorded no agent.stop: ${shown(hub, claudeSaid)}`);
  assert.equal(claudeStop.data.cause, 'timed_out', `Claude Code's server_error stop is not timed_out: ${shown(hub, claudeStop)}`);
  assert.equal(claudeStop.data.owner, 'you', `Claude Code's server_error stop with its API host refused is not yours to clear: ${shown(hub, claudeStop)}`);
  const fake = claudeShaped(hub, FAKES.claudeCopy.name);
  await started(hub, fake, 'Fix the header colour.');
  const fakeSaid = await fire(hub, fake, 'StopFailure', { error: 'server_error', prompt_id: fake.prompt });
  assert.equal(fakeSaid.ack?.error, undefined, `the hub refused the StopFailure of the fake adapter ${FAKES.claudeCopy.name}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, fakeSaid)}`);
  const fakeStop = await stopOf(hub, fake, fakeSaid);
  t.diagnostic(`${FAKES.claudeCopy.name}: ${shown(hub, fakeStop)}`);
  assert.ok(fakeStop, `the fake adapter ${FAKES.claudeCopy.name}'s StopFailure on server_error recorded no agent.stop: ${shown(hub, fakeSaid)}`);
  assert.equal(fakeStop.data.cause, 'timed_out', `the fake adapter ${FAKES.claudeCopy.name}'s server_error stop is not timed_out: ${shown(hub, fakeStop)}`);
  assert.equal(fakeStop.data.owner, claudeStop.data.owner, `the fake adapter ${FAKES.claudeCopy.name}, with Claude Code's facts and parts, had its server_error stop owned by ${fakeStop.data.owner}, not by ${claudeStop.data.owner} as Claude Code's: the hub did not try the API host for it: ${shown(hub, fakeStop)}`);
  assert.equal(fakeStop.data.signature, claudeStop.data.signature, `the fake adapter ${FAKES.claudeCopy.name}'s server_error stop is not signed as the unreachable network Claude Code's is: ${shown(hub, { fake: fakeStop.data, claude: claudeStop.data })}`);
});
