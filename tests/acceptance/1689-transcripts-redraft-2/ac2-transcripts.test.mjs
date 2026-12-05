import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, agentProcess, claudeTranscript, codexRollout, FAKES, of, recorded, shown, started, startHub, until } from './helpers.mjs';

const CODEX = FAKES.codex.name;
const CLAUDE = FAKES.claude.name;

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has a session start checked against Codex's rollout home, with or without a rollout, as Codex's is, and one with Claude Code's facts and parts against Claude Code's transcript home, as Claude Code's is`, async (t) => {
  const hub = await startHub(t);
  const agent = agentProcess(t);
  const cases = [
    { who: 'codex', shape: 'codex', where: 'its rollout under ~/.codex/sessions', id: 'a1a1a1a1-1689-4c00-8000-000000000001', transcript: codexRollout, verified: true },
    { who: 'codex', shape: 'codex', where: 'transcript_path null', id: 'a1a1a1a1-1689-4c00-8000-000000000002', transcript: () => null, verified: true },
    { who: 'codex', shape: 'codex', where: 'a transcript under ~/.claude/projects', id: 'a1a1a1a1-1689-4c00-8000-000000000003', transcript: claudeTranscript, verified: false },
    { who: 'claude-code', shape: 'claude', where: 'its transcript under ~/.claude/projects', id: 'b2b2b2b2-1689-4c00-8000-000000000004', transcript: claudeTranscript, verified: true },
    { who: 'claude-code', shape: 'claude', where: 'a rollout under ~/.codex/sessions', id: 'b2b2b2b2-1689-4c00-8000-000000000005', transcript: codexRollout, verified: false },
    { who: 'claude-code', shape: 'claude', where: 'no transcript_path', id: 'b2b2b2b2-1689-4c00-8000-000000000006', transcript: () => undefined, verified: false },
  ];
  const all = [
    ...cases,
    ...cases.map((c) => ({ ...c, who: c.who === 'codex' ? CODEX : CLAUDE, as: c.who, id: c.id.replace(/^[a-z0-9]{8}/, c.who === 'codex' ? 'c3c3c3c3' : 'd4d4d4d4') })),
  ];
  for (const c of all) {
    const [start] = await started(hub, c.who, c.shape, c.id, c.transcript(hub, c.id), agent.pid);
    t.diagnostic(`${c.who} with ${c.where}: ${JSON.stringify(start.ack)}`);
    assert.equal(start.ack?.error, undefined, `the hub refused ${c.who}'s SessionStart with ${c.where}: ${JSON.stringify(start)}`);
  }
  const events = await recorded(hub, ['session.start']);
  for (const c of all) {
    const [start] = of(events, 'session.start', c.id);
    const like = c.as ? `, as ${c.as}'s is` : '';
    assert.ok(start, `${c.who}'s SessionStart with ${c.where} recorded no session.start: ${shown(events, c.id)}`);
    assert.equal(start.verified, c.verified, `${c.who}'s session start with ${c.where} was recorded ${start.verified ? 'verified' : 'unverified'}; it must be ${c.verified ? 'verified' : 'unverified'}${like}: ${shown(events, c.id)}`);
  }
});

test(`${AC2} AC2: a fake adapter with Codex's facts and parts has its session closed when its agent's process exits with no SessionEnd, as Codex's is, and one with Claude Code's facts and parts is only recorded gone, as Claude Code's is`, async (t) => {
  const hub = await startHub(t);
  const sessions = [
    { who: 'codex', shape: 'codex', id: 'e5e5e5e5-1689-4c00-8000-000000000007', transcript: codexRollout, closed: true },
    { who: 'claude-code', shape: 'claude', id: 'f6f6f6f6-1689-4c00-8000-000000000008', transcript: claudeTranscript, closed: false },
    { who: CODEX, as: 'codex', shape: 'codex', id: 'a7a7a7a7-1689-4c00-8000-000000000009', transcript: codexRollout, closed: true },
    { who: CLAUDE, as: 'claude-code', shape: 'claude', id: 'b8b8b8b8-1689-4c00-8000-00000000000a', transcript: claudeTranscript, closed: false },
  ];
  for (const s of sessions) {
    s.agent = agentProcess(t);
    const hooks = await started(hub, s.who, s.shape, s.id, s.transcript(hub, s.id), s.agent.pid, { prompt: true });
    t.diagnostic(`${s.who}: ${JSON.stringify(hooks.map((h) => h.ack))}`);
    for (const h of hooks) assert.equal(h.ack?.error, undefined, `the hub refused a hook of ${s.who}'s session: ${JSON.stringify(h)}`);
  }
  for (const s of sessions) await s.agent.end();
  const kinds = ['session.start', 'session.gone', 'session.end'];
  const settled = (events) => sessions.every((s) => of(events, 'session.gone', s.id).length && (!s.closed || of(events, 'session.end', s.id).length));
  await until(async () => settled(await recorded(hub, kinds)), 30_000);
  const events = await recorded(hub, kinds);
  for (const s of sessions) {
    const like = s.as ? `, as ${s.as}'s is` : '';
    t.diagnostic(`${s.who}: ${shown(events, s.id)}`);
    assert.equal(of(events, 'session.gone', s.id).length, 1, `${s.who}'s session, whose two hooks named its agent's process, was not recorded gone within 30 s of that process exiting${like}: ${shown(events, s.id)}`);
    const ends = of(events, 'session.end', s.id);
    if (s.closed) {
      assert.equal(ends.length, 1, `${s.who}'s session was not closed when its agent's process exited with no SessionEnd${like}: ${shown(events, s.id)}`);
      assert.equal(ends[0].data?.reason, 'process_exited', `${s.who}'s session was closed at its process's exit with a reason other than process_exited${like}: ${shown(events, s.id)}`);
    } else {
      assert.equal(ends.length, 0, `${s.who}'s session was closed when its agent's process exited, unlike ${s.as ?? 'the base'}'s, which is only recorded gone: ${shown(events, s.id)}`);
    }
  }
});
