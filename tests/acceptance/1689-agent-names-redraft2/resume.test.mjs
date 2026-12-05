import assert from 'node:assert/strict';
import test from 'node:test';
import { CLAUDE, claudeSession, CODEX, codexSession, ID, resumeCommandIn, shown, stop, TEST, world } from './helpers.mjs';

const QUESTION = 'still going?';

async function answered(session) {
  await session.start();
  return session.ask(QUESTION);
}

test(`${ID} a fake adapter declaring Codex's facts and caps is told to resume its own session with Codex's resume command, as a real Codex session is`, TEST, async (t) => {
  const w = await world(CODEX);
  t.after(() => stop(w));
  const real = codexSession(w, CODEX.agent);
  const fake = codexSession(w, CODEX.fake);

  const realReply = await answered(real);
  const realCommand = resumeCommandIn(CODEX, real.id);
  assert.ok(realReply.answer?.includes(realCommand), `a real Codex session's "${QUESTION}" is answered from the record with a work line naming ${JSON.stringify(realCommand)}: ${shown(realReply)}`);

  const fakeReply = await answered(fake);
  const fakeCommand = resumeCommandIn(CODEX, fake.id);
  assert.ok(fakeReply.answer !== undefined, `the ${CODEX.fake} session's "${QUESTION}" is answered from the record, as the real Codex session's is: ${shown(fakeReply)}`);
  assert.ok(fakeReply.answer.includes(fakeCommand), `the ${CODEX.fake} session's answer names Codex's resume command for its own session, ${JSON.stringify(fakeCommand)}: ${shown(fakeReply)}`);
});

test(`${ID} a fake adapter declaring Claude Code's facts and caps is told to resume its own session with Claude Code's resume command, as a real Claude Code session is`, TEST, async (t) => {
  const w = await world(CLAUDE);
  t.after(() => stop(w));
  const real = claudeSession(w, CLAUDE.agent);
  const fake = claudeSession(w, CLAUDE.fake);

  const realReply = await answered(real);
  const realCommand = resumeCommandIn(CLAUDE, real.id);
  assert.ok(realReply.answer?.includes(realCommand), `a real Claude Code session's "${QUESTION}" is answered from the record with a work line naming ${JSON.stringify(realCommand)}: ${shown(realReply)}`);

  const fakeReply = await answered(fake);
  const fakeCommand = resumeCommandIn(CLAUDE, fake.id);
  assert.ok(fakeReply.answer !== undefined, `the ${CLAUDE.fake} session's "${QUESTION}" is answered from the record, as the real Claude Code session's is: ${shown(fakeReply)}`);
  assert.ok(fakeReply.answer.includes(fakeCommand), `the ${CLAUDE.fake} session's answer names Claude Code's resume command for its own session, ${JSON.stringify(fakeCommand)}: ${shown(fakeReply)}`);
});
