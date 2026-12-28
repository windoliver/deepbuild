import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, allEvents, askFor, claudeShaped, FAKES, ofSession, paseoShaped, shown, startHub, untilRecorded } from './helpers.mjs';

const kindsOf = async (hub, id) => (await allEvents(hub)).filter((e) => ofSession(e, id)).map((e) => e.kind);

test(`${AC2} AC2: a fake adapter with paseo's facts and parts has its permission request asked of you, as paseo's is, while one with Claude Code's facts and parts has none raised, as Claude Code has none`, async (t) => {
  const hub = await startHub(t);
  const paseo = paseoShaped(hub, 'paseo');
  await paseo.turnStarts();
  const paseoAsked = await paseo.asksPermission({ ackOnly: true });
  assert.equal(paseoAsked.ack?.error, undefined, `the hub refused paseo's permission request: ${shown(hub, paseoAsked)}`);
  const paseoAsk = await untilRecorded(hub, askFor(paseo.id), 30_000);
  assert.ok(paseoAsk, `paseo's permission request raised no ask for its session within 30 s, as it does at the base: ${shown(hub, await kindsOf(hub, paseo.id))}`);

  const claude = claudeShaped(hub, 'claude-code');
  await claude.starts();
  const claudeAsked = await claude.asksPermission();
  t.diagnostic(`claude-code: ${shown(hub, claudeAsked)}`);
  assert.equal(claudeAsked.ack?.error, undefined, `the hub refused Claude Code's permission request: ${shown(hub, claudeAsked)}`);
  assert.equal((await allEvents(hub)).find(askFor(claude.id)), undefined, `Claude Code's permission request, which no saved decision covers, raised an ask, unlike at the base where its own dialog asks: ${shown(hub, claudeAsked)}`);

  const copy = claudeShaped(hub, FAKES.claude.name);
  await copy.starts();
  const copyAsked = await copy.asksPermission();
  t.diagnostic(`${FAKES.claude.name}: ${shown(hub, copyAsked)}`);
  assert.equal(copyAsked.ack?.error, undefined, `the hub refused the permission request of the fake adapter ${FAKES.claude.name}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, copyAsked)}`);
  assert.equal((await allEvents(hub)).find(askFor(copy.id)), undefined, `the fake adapter ${FAKES.claude.name}, with Claude Code's facts and parts, had an ask raised for its permission request, unlike Claude Code: ${shown(hub, copyAsked)}`);

  const fake = paseoShaped(hub, FAKES.paseo.name);
  const started = await fake.turnStarts();
  assert.equal(started.ack?.error, undefined, `the hub refused the turn start of the fake adapter ${FAKES.paseo.name}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, started)}`);
  const fakeAsked = await fake.asksPermission();
  t.diagnostic(`${FAKES.paseo.name}: ${shown(hub, fakeAsked)}`);
  assert.equal(fakeAsked.ack?.error, undefined, `the hub refused the permission request of the fake adapter ${FAKES.paseo.name}: ${shown(hub, fakeAsked)}`);
  const fakeAsk = await untilRecorded(hub, askFor(fake.id), 5_000);
  assert.ok(fakeAsk, `the fake adapter ${FAKES.paseo.name}, with paseo's facts and parts, had no ask raised for its permission request, unlike paseo, whose prompt shows in paseo with no dialog of the agent's own: ${shown(hub, { reply: fakeAsked.reply, kinds: await kindsOf(hub, fake.id) })}`);
});
