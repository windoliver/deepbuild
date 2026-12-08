import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKE, claudeShaped, codexRuns, codexShaped, fire, listedFor, listedWithin, refused, shown, startHub } from './helpers.mjs';

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has Codex's hook list read for its folder at its session's start, as Codex's is, and Claude Code's is not`, async (t) => {
  const hub = await startHub(t);
  const claude = claudeShaped(hub);
  const codex = codexShaped(hub, 'codex');
  const fake = codexShaped(hub, FAKE);
  const claudeStart = await fire(hub, claude, process.pid, 'SessionStart', { source: 'startup' });
  assert.equal(refused(claudeStart), false, `the hub refused Claude Code's SessionStart: ${shown(hub, claudeStart)}`);
  const codexStart = await fire(hub, codex, process.pid, 'SessionStart', { source: 'startup' });
  assert.equal(refused(codexStart), false, `the hub refused Codex's SessionStart: ${shown(hub, codexStart)}`);
  const fakeStart = await fire(hub, fake, process.pid, 'SessionStart', { source: 'startup' });
  assert.equal(refused(fakeStart), false, `the hub refused the SessionStart of the fake adapter ${FAKE}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, fakeStart)}`);
  await listedWithin(hub, [codex.cwd, fake.cwd], 15_000);
  t.diagnostic(`codex runs: ${shown(hub, codexRuns(hub))}`);

  const codexListed = listedFor(hub, codex.cwd);
  assert.ok(codexListed.length > 0, `Codex's session start (control) did not have Codex's hook list read for its folder within 15 s: ${shown(hub, codexRuns(hub))}`);
  assert.equal(codexListed[0].codexHome, hub.codexHome, `Codex's hook list (control) was not read in the home setup wrote in: ${shown(hub, codexListed)}`);
  assert.deepEqual(listedFor(hub, claude.cwd), [], `Claude Code's session start (control) had Codex's hook list read for its folder: ${shown(hub, codexRuns(hub))}`);
  const fakeListed = listedFor(hub, fake.cwd);
  assert.ok(fakeListed.length > 0, `the fake adapter ${FAKE}, which declares Codex's facts and parts, did not have Codex's hook list read for its folder within 15 s of its session's start, unlike Codex's: ${shown(hub, codexRuns(hub))}`);
  assert.equal(fakeListed[0].codexHome, hub.codexHome, `the fake adapter ${FAKE}'s hook list was not read in the home setup wrote in, unlike Codex's: ${shown(hub, fakeListed)}`);
});
