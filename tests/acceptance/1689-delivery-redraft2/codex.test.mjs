import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { CODEX, ID, KESTREL, carries, cleanup, journey, makeWorld, shown, shownOutcomes, stands, startHub } from './helpers.mjs';

after(cleanup);

// deadline: bounds two sessions' hooks, deep mcp calls and record reads through one hub, each wait also bounded on its own
test(`${ID} a fake adapter declaring Codex's facts and caps gets your answer in its next prompt's reply, as a Codex session does, though its rollout already names the answer`, { timeout: 300_000 }, async () => {
  const w = makeWorld();
  const hub = await startHub(w);

  const real = await journey(hub, w, CODEX);
  stands(real.ask, `Codex's deep_ask must be filed as an ask: it replied ${JSON.stringify(real.asked).slice(0, 600)}`);
  stands(!real.early.length, `Codex's answer must still wait for its next prompt before that prompt, yet the record says ${shownOutcomes(real.early)}`);
  stands(carries(real.next, real.ask), `Codex's next prompt's reply must carry your answer Green header for ask:${real.ask.id}, its rollout naming it or not: ${shown(real.next)}`);
  stands(real.delivered?.data.via === 'next_prompt', `Codex's answer must be recorded delivered via next_prompt: ${shownOutcomes(real.outcomes)}`);

  const fake = await journey(hub, w, KESTREL);
  assert.ok(fake.ask, `${ID} ${KESTREL.name}: its deep_ask must be filed as an ask, as Codex's was (ask:${real.ask.id}); deep_ask replied ${JSON.stringify(fake.asked).slice(0, 900)}`);
  assert.ok(carries(fake.next, fake.ask), `${ID} ${KESTREL.name}: its next prompt's reply must carry your answer Green header for ask:${fake.ask.id}, as Codex's did, though its rollout already names the answer: ${shown(fake.next)}`);
  assert.equal(fake.delivered?.data.via, 'next_prompt', `${ID} ${KESTREL.name}: the answer its reply carried must be recorded delivered via next_prompt, as Codex's was; the record's outcomes for ask:${fake.ask.id}: ${shownOutcomes(fake.outcomes)}`);
});
