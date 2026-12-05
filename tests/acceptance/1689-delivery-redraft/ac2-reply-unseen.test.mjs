import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FAKES, askedAnsweredAndShown, carries, claudeShaped, codexShaped, fire, shown, startHub } from './helpers.mjs';

test(`${AC2} AC2: a fake adapter with Codex's facts and caps (replyUnseen true) gets your answer in its next prompt's reply though its transcript names it, as Codex does, where Claude Code's transcript counts as already shown`, async (t) => {
  const hub = await startHub(t);
  const claude = await askedAnsweredAndShown(t, hub, claudeShaped(hub, 'claude-code'));
  assert.equal(claude.refused, undefined, `the hub refused Claude Code's SessionStart: ${shown(hub, claude.refused)}`);
  const codex = await askedAnsweredAndShown(t, hub, codexShaped(hub, 'codex'));
  assert.equal(codex.refused, undefined, `the hub refused Codex's SessionStart: ${shown(hub, codex.refused)}`);
  const fake = await askedAnsweredAndShown(t, hub, codexShaped(hub, FAKES.replyUnseen));
  assert.equal(fake.refused, undefined, `the hub refused the hook of the fake adapter ${FAKES.replyUnseen}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, fake.refused)}`);
  const go = 'Go on with the header.';
  const claudeNext = await fire(hub, claude.s, claude.ppid, 'UserPromptSubmit', claude.s.typed(go));
  const codexNext = await fire(hub, codex.s, codex.ppid, 'UserPromptSubmit', codex.s.typed(go));
  const fakeNext = await fire(hub, fake.s, fake.ppid, 'UserPromptSubmit', fake.s.typed(go));
  t.diagnostic(`claude-code: ${shown(hub, claudeNext)}`);
  t.diagnostic(`codex: ${shown(hub, codexNext)}`);
  t.diagnostic(`${FAKES.replyUnseen}: ${shown(hub, fakeNext)}`);
  assert.equal(carries(claudeNext, claude.ask), false, `Claude Code's next prompt carried ask:${claude.ask}'s answer again, though its transcript already shows it: ${shown(hub, claudeNext)}`);
  assert.equal(carries(codexNext, codex.ask), true, `Codex's next prompt did not carry your answer to ask:${codex.ask}, whose words in its rollout prove nothing: ${shown(hub, codexNext)}`);
  assert.equal(carries(fakeNext, fake.ask), true, `the fake adapter ${FAKES.replyUnseen}, which declares replyUnseen, had its transcript read as showing ask:${fake.ask}'s answer, so its next prompt did not carry it, unlike Codex's: ${shown(hub, fakeNext)}`);
});
