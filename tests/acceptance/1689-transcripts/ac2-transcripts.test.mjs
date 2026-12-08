import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, agentProcess, brief, claudeTurn, closedAtExit, codexTurn, eventsOf, FAKE, gone, outsideHomes, rolloutIn, startHub, until, unverifiedAll, verifiedAll } from './helpers.mjs';

const acked = (who, calls) => assert.ok(calls.every((c) => c.ack && typeof c.ack === 'object' && c.ack.error === undefined), `the hub did not acknowledge ${who}'s hooks: ${JSON.stringify(calls)}`);

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has a session whose rollout is under the facts' transcripts home checked against it, as Codex's is, and one whose rollout is outside it recorded unverified, as Codex's is`, async (t) => {
  const hub = await startHub(t);
  const cases = [
    ['codex', 'aaaaaaaa-1689-4c00-8000-000000000001', rolloutIn, verifiedAll, 'checked (no unverified mark)'],
    ['codex', 'bbbbbbbb-1689-4c00-8000-000000000002', outsideHomes, unverifiedAll, 'recorded unverified'],
    [FAKE, 'cccccccc-1689-4c00-8000-000000000003', rolloutIn, verifiedAll, 'checked (no unverified mark)'],
    [FAKE, 'dddddddd-1689-4c00-8000-000000000004', outsideHomes, unverifiedAll, 'recorded unverified'],
  ];
  for (const [agent, id, where, met, as] of cases) {
    const calls = await codexTurn(hub, agent, id, where(hub, id), process.pid);
    acked(agent, calls);
    const events = await until(() => eventsOf(hub, id), (e) => e.filter((x) => x.kind === 'session.start' || x.kind === 'user.ask').length >= 2);
    t.diagnostic(`${agent} ${id} (${where === rolloutIn ? 'under ~/.codex/sessions' : 'outside every home'}): ${brief(events)}`);
    assert.ok(met(events), `${agent}'s session ${id}, its rollout ${where === rolloutIn ? 'under ~/.codex/sessions, the home its facts name' : 'outside every transcripts home'}, has its session.start and user.ask not ${as}: ${brief(events)}`);
  }
});

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has its session closed when its process exits with no SessionEnd, as Codex's is, while Claude Code's is only gone`, async (t) => {
  const hub = await startHub(t);
  const claudeId = 'eeeeeeee-1689-4c00-8000-000000000005';
  const claude = agentProcess(hub);
  acked('claude-code', await claudeTurn(hub, claudeId, claude.pid));
  await claude.end();
  const claudeGone = await until(() => eventsOf(hub, claudeId), gone);
  t.diagnostic(`claude-code: ${brief(claudeGone)}`);
  assert.ok(gone(claudeGone), `BLOCKED: Claude Code's watched session ${claudeId} got no session.gone within 60 s of its process exiting: ${brief(claudeGone)}`);
  for (const [agent, id] of [['codex', 'ffffffff-1689-4c00-8000-000000000006'], [FAKE, 'abababab-1689-4c00-8000-000000000007']]) {
    const agentProc = agentProcess(hub);
    acked(agent, await codexTurn(hub, agent, id, rolloutIn(hub, id), agentProc.pid));
    await agentProc.end();
    const events = await until(() => eventsOf(hub, id), closedAtExit);
    t.diagnostic(`${agent}: ${brief(events)}`);
    assert.ok(closedAtExit(events), `${agent}'s session ${id}, its rollout under ~/.codex/sessions, got no session.end with reason process_exited within 60 s of its process exiting with no SessionEnd: ${brief(events)}`);
  }
  const claudeAfter = await eventsOf(hub, claudeId);
  assert.equal(claudeAfter.some((e) => e.kind === 'session.end'), false, `Claude Code's session ${claudeId} was closed when its process exited, unlike at the base: ${brief(claudeAfter)}`);
});
