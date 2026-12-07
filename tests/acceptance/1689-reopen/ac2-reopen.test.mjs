import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKES, claudeShaped, endedThenStartedAgain, piShaped, shown, startHub } from './helpers.mjs';

test(`${AC2} AC2: a fake adapter with pi's facts and parts whose session ended and started again in the same process has it opened again, as pi's is, where a fake with Claude Code's facts and parts stays ended`, async (t) => {
  const hub = await startHub(t);
  const pi = await endedThenStartedAgain(t, hub, piShaped(hub, 'pi'));
  t.diagnostic(`pi: ${shown(hub, pi)}`);
  assert.equal(pi.reopened, true, `pi's session, ended and started again by the same process, did not bind that process's deep tools again within 15 s: ${shown(hub, pi)}`);
  const claude = await endedThenStartedAgain(t, hub, claudeShaped(hub, FAKES.claude));
  t.diagnostic(`${FAKES.claude}: ${shown(hub, claude)}`);
  assert.equal(claude.starts >= 2, true, `the second SessionStart of the fake adapter ${FAKES.claude} was not recorded, so its staying ended reads nothing: ${shown(hub, claude)}`);
  assert.equal(claude.reopened, false, `the fake adapter ${FAKES.claude}, with Claude Code's facts and parts, had its ended session opened again by a start from the same process, unlike Claude Code's on the base: ${shown(hub, claude)}`);
  const fake = await endedThenStartedAgain(t, hub, piShaped(hub, FAKES.pi));
  t.diagnostic(`${FAKES.pi}: ${shown(hub, fake)}`);
  assert.equal(fake.reopened, true, `the fake adapter ${FAKES.pi}, with pi's facts and parts, had its session, ended and started again by the same process, stay ended (its process's deep tools bound to nothing within 15 s), unlike pi's: ${shown(hub, fake)}`);
});
