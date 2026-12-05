import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, acked, boundClaudeSession, FAKES, paseoSession, relayedOwner, said, startHub, stdoutOf, unheld } from './helpers.mjs';

const FAKE = FAKES.paseoCopy.name;

test(`${AC2} AC2: a fake adapter with paseo's facts and parts has its line on a session Claude Code's hooks bound relayed with the owner named, as paseo's is`, async (t) => {
  const hub = await startHub(t);
  const session = 'aaaaaaaa-1689-4d00-8000-000000000001';
  const start = await boundClaudeSession(hub, session)('SessionStart', { source: 'startup' });
  t.diagnostic(`claude-code: ${said(start)}`);
  assert.ok(acked(start), `the hub refused Claude Code's SessionStart: ${said(start)}`);
  const paseo = await paseoSession(hub, 'paseo', session, 'p0aseo01')('agent.turn.before', { turn_id: 'turn-p1' });
  t.diagnostic(`paseo: ${said(paseo)}`);
  const owner = relayedOwner(paseo);
  assert.ok(owner, `paseo's line on a session Claude Code's hooks bound was not relayed with its owner named: ${said(paseo)}`);
  const fake = await paseoSession(hub, FAKE, session, 'q0uillo1')('agent.turn.before', { turn_id: 'turn-q1' });
  t.diagnostic(`${FAKE}: ${said(fake)}`);
  assert.ok(acked(fake), `the hub refused the line of the fake adapter ${FAKE}, registered through DEEP_HUB_TEST_FACTS: ${said(fake)}`);
  assert.equal(relayedOwner(fake), owner, `the fake adapter ${FAKE}, with paseo's facts (their providers among them) and parts, had its line on a session Claude Code's hooks bound answered as its own, not relayed naming ${owner} as paseo's is: ${said(fake)}`);
  assert.ok(unheld(fake), `the fake adapter ${FAKE}'s relayed line was held: ${said(fake)}`);
});

test(`${AC2} AC2: a fake adapter with paseo's facts and parts has its permission.after answered by the paseo app-answer route, as paseo's is`, async (t) => {
  const hub = await startHub(t);
  const paseo = await paseoSession(hub, 'paseo', 'bbbbbbbb-1689-4d00-8000-000000000002')('agent.permission.after', { request_id: 'req-p2', behavior: 'allow', from: 'app' });
  t.diagnostic(`paseo: ${said(paseo)}`);
  assert.ok(unheld(paseo), `paseo's permission.after was not answered at once: ${said(paseo)}`);
  assert.equal(stdoutOf(paseo), '{}', `paseo's permission.after for a request DeepBuild never asked was not answered with the app-answer route's empty object: ${said(paseo)}`);
  const fake = await paseoSession(hub, FAKE, 'cccccccc-1689-4d00-8000-000000000003')('agent.permission.after', { request_id: 'req-q2', behavior: 'allow', from: 'app' });
  t.diagnostic(`${FAKE}: ${said(fake)}`);
  assert.ok(acked(fake), `the hub refused the line of the fake adapter ${FAKE}, registered through DEEP_HUB_TEST_FACTS: ${said(fake)}`);
  assert.equal(stdoutOf(fake), stdoutOf(paseo), `the fake adapter ${FAKE}, with paseo's facts (their providers among them) and parts, had its permission.after answered as an ordinary hook, not by the app-answer route as paseo's is: ${said(fake)}`);
});
