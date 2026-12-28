import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { CLAUDE_CODE, HERON, ID, cleanup, journey, makeWorld, names, shown, shownOutcomes, stands, startHub } from './helpers.mjs';

after(cleanup);

// deadline: bounds two sessions' hooks, deep mcp calls and record reads through one hub, each wait also bounded on its own
test(`${ID} a fake adapter declaring Claude Code's facts and caps is not sent your answer again at its next prompt once its transcript shows it, as a Claude Code session is not, and the answer reads delivered`, { timeout: 300_000 }, async () => {
  const w = makeWorld();
  const hub = await startHub(w);

  const real = await journey(hub, w, CLAUDE_CODE);
  stands(real.ask, `Claude Code's deep_ask must be filed as an ask: it replied ${JSON.stringify(real.asked).slice(0, 600)}`);
  stands(!real.early.length, `Claude Code's answer must still wait for its next prompt before that prompt, yet the record says ${shownOutcomes(real.early)}`);
  stands(!names(real.next, real.ask), `Claude Code's next prompt's reply must not repeat ask:${real.ask.id}'s answer its transcript already shows: ${shown(real.next)}`);
  stands(real.delivered?.data.via === 'next_prompt', `Claude Code's answer its transcript shows must be recorded delivered via next_prompt: ${shownOutcomes(real.outcomes)}`);

  const fake = await journey(hub, w, HERON);
  assert.ok(fake.ask, `${ID} ${HERON.name}: its deep_ask must be filed as an ask, as Claude Code's was (ask:${real.ask.id}); deep_ask replied ${JSON.stringify(fake.asked).slice(0, 900)}`);
  assert.equal(names(fake.next, fake.ask), false, `${ID} ${HERON.name}: its next prompt's reply must not repeat ask:${fake.ask.id}'s answer its transcript already shows, as Claude Code's did not: ${shown(fake.next)}`);
  assert.equal(fake.delivered?.data.via, 'next_prompt', `${ID} ${HERON.name}: the answer its transcript shows must be recorded delivered via next_prompt, as Claude Code's was; the record's outcomes for ask:${fake.ask.id}: ${shownOutcomes(fake.outcomes)}`);
});
