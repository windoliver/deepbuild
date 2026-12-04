import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKES, QUESTION, claudeShaped, codexShaped, hubSaid, said, startHub, workLine } from './helpers.mjs';

async function answered(t, session) {
  const started = await session.start();
  const asked = await session.ask(QUESTION);
  t.diagnostic(`${session.agent} ${session.id}: start ${said(started)}; "${QUESTION}" ${said(asked)}`);
  return { started, asked, line: workLine(asked, session.id) };
}

async function control(t, hub, session, resume) {
  const { asked, line } = await answered(t, session);
  if (line === undefined) throw Error(`BLOCKED: ${session.agent}'s own "${QUESTION}" was not answered from the record with a work line naming deep://sessions/${session.id}: ${said(asked)}; the hub said ${JSON.stringify(hubSaid(hub))}`);
  assert.ok(line.includes(`resume: ${resume}`), `${session.agent}'s own status answer does not name \`${resume}\` as how to resume it: ${JSON.stringify(line)}`);
}

async function fakeLine(t, hub, session) {
  const { started, asked, line } = await answered(t, session);
  assert.equal(started.ack?.error, undefined, `the hub refused the SessionStart of the fake adapter ${session.agent}, registered through DEEP_HUB_TEST_FACTS: ${said(started)}`);
  assert.equal(asked.ack?.error, undefined, `the hub refused the UserPromptSubmit of the fake adapter ${session.agent}: ${said(asked)}`);
  assert.notEqual(line, undefined, `the fake adapter ${session.agent}'s "${QUESTION}", typed by a person, was not answered from the record with a work line naming deep://sessions/${session.id}: ${said(asked)}; the hub said ${JSON.stringify(hubSaid(hub))}`);
  return line;
}

test(`${AC2} AC2: a fake adapter copying Codex's facts and caps answers a person's "${QUESTION}" with Codex's resume command for its own session, as Codex's own session is answered`, async (t) => {
  const hub = await startHub(t);
  const codex = codexShaped(hub, 'codex');
  await control(t, hub, codex, `codex resume ${codex.id}`);
  const fake = codexShaped(hub, FAKES.codex, { placed: true });
  const line = await fakeLine(t, hub, fake);
  assert.ok(line.includes(`resume: codex resume ${fake.id}`), `the fake adapter ${FAKES.codex}, whose facts are Codex's, was not told to resume with \`codex resume ${fake.id}\`: ${JSON.stringify(line)}`);
  assert.ok(!line.includes('claude --resume'), `the fake adapter ${FAKES.codex}, whose facts are Codex's, was told Claude Code's resume command: ${JSON.stringify(line)}`);
});

test(`${AC2} AC2: a fake adapter copying Claude Code's facts and caps answers "${QUESTION}" with Claude Code's resume command for its own session, and one whose copy has no launch.resume names no resume command`, async (t) => {
  const hub = await startHub(t);
  const claude = claudeShaped(hub, 'claude-code');
  await control(t, hub, claude, `claude --resume ${claude.id}`);
  const copied = claudeShaped(hub, FAKES.claude);
  const copiedLine = await fakeLine(t, hub, copied);
  assert.ok(copiedLine.includes(`resume: claude --resume ${copied.id}`), `the fake adapter ${FAKES.claude}, whose facts are Claude Code's, was not told to resume with \`claude --resume ${copied.id}\`: ${JSON.stringify(copiedLine)}`);
  const unresumable = claudeShaped(hub, FAKES.unresumable);
  const line = await fakeLine(t, hub, unresumable);
  assert.ok(!/resume/i.test(line), `the fake adapter ${FAKES.unresumable}, whose facts are Claude Code's without launch.resume, was given a resume command, which only a name could have chosen: ${JSON.stringify(line)}`);
});
