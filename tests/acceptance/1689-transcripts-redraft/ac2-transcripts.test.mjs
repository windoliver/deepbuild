import assert from 'node:assert/strict';
import test from 'node:test';
import { AC2, FAKES, claudeSession, closedAtExit, codexSession, endProcess, endingsOf, gone, paseoSession, refused, said, startHub } from './helpers.mjs';

test(`${AC2} AC2: a fake adapter declaring Codex's facts and parts has its session checked against Codex's transcript home and closed when its process exits, as Codex's is`, async (t) => {
  const hub = await startHub(t);

  const claude = await claudeSession(hub, '1689c001-0000-4000-8000-000000000001');
  assert.deepEqual(refused(claude), [], `Claude Code's hooks (control) were refused: ${said(claude, [])}`);
  await endProcess(claude);
  const claudeEnds = await endingsOf(hub, claude, gone);
  t.diagnostic(`claude-code: ${said(claude, claudeEnds)}`);
  assert.ok(gone(claudeEnds), `Claude Code's session (control) was not recorded gone when its process exited: ${said(claude, claudeEnds)}`);
  assert.ok(!closedAtExit(claudeEnds), `Claude Code's session (control) was closed at its process's exit, unlike at the base: ${said(claude, claudeEnds)}`);

  const codex = await codexSession(hub, 'codex', '1689c002-0000-4000-8000-000000000002');
  assert.deepEqual(refused(codex), [], `Codex's hooks (control) were refused: ${said(codex, [])}`);
  await endProcess(codex);
  const codexEnds = await endingsOf(hub, codex, closedAtExit);
  t.diagnostic(`codex: ${said(codex, codexEnds)}`);
  assert.ok(gone(codexEnds) && closedAtExit(codexEnds), `Codex's session (control), its rollout under ~/.codex/sessions, was not recorded gone and closed when its process exited: ${said(codex, codexEnds)}`);

  const fake = await codexSession(hub, FAKES.codex, '1689c003-0000-4000-8000-000000000003');
  assert.deepEqual(refused(fake), [], `the hub refused the hooks of the fake adapter ${FAKES.codex}, registered through DEEP_HUB_TEST_FACTS: ${said(fake, [])}`);
  await endProcess(fake);
  const fakeEnds = await endingsOf(hub, fake, closedAtExit);
  t.diagnostic(`${FAKES.codex}: ${said(fake, fakeEnds)}`);
  assert.ok(gone(fakeEnds), `the fake adapter ${FAKES.codex}, which declares Codex's facts and parts, had its session, its rollout under ~/.codex/sessions, never checked and watched, so its process's exit left no session.gone, unlike Codex's: ${said(fake, fakeEnds)}`);
  assert.ok(closedAtExit(fakeEnds), `the fake adapter ${FAKES.codex}, which declares Codex's facts and parts, was not closed when its process exited, unlike Codex's: ${said(fake, fakeEnds)}`);
});

test(`${AC2} AC2: a fake adapter declaring paseo's facts and parts has its session checked with no transcript and recorded gone when its process exits, as paseo's is`, async (t) => {
  const hub = await startHub(t);

  const paseo = await paseoSession(hub, 'paseo', '1689d001-0000-4000-8000-000000000004');
  assert.deepEqual(refused(paseo), [], `paseo's hooks (control) were refused: ${said(paseo, [])}`);
  await endProcess(paseo);
  const paseoEnds = await endingsOf(hub, paseo, gone);
  t.diagnostic(`paseo: ${said(paseo, paseoEnds)}`);
  assert.ok(gone(paseoEnds), `paseo's session (control), which names no transcript, was not recorded gone when its process exited: ${said(paseo, paseoEnds)}`);
  assert.ok(!closedAtExit(paseoEnds), `paseo's session (control) was closed at its process's exit, unlike at the base: ${said(paseo, paseoEnds)}`);

  const fake = await paseoSession(hub, FAKES.paseo, '1689d002-0000-4000-8000-000000000005');
  assert.deepEqual(refused(fake), [], `the hub refused the hooks of the fake adapter ${FAKES.paseo}, registered through DEEP_HUB_TEST_FACTS: ${said(fake, [])}`);
  await endProcess(fake);
  const fakeEnds = await endingsOf(hub, fake, gone);
  t.diagnostic(`${FAKES.paseo}: ${said(fake, fakeEnds)}`);
  assert.ok(gone(fakeEnds), `the fake adapter ${FAKES.paseo}, which declares paseo's facts and parts, had its session, which names no transcript, never checked and watched, so its process's exit left no session.gone, unlike paseo's: ${said(fake, fakeEnds)}`);
  assert.ok(!closedAtExit(fakeEnds), `the fake adapter ${FAKES.paseo} was closed at its process's exit, unlike paseo's: ${said(fake, fakeEnds)}`);
});
