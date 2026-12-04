import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, asksOf, eventsOf, FAKES, paseoShaped, shown, startHub } from './helpers.mjs';

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)); // deadline: one pause between reads of the record

async function askedInPaseo(hub, agent) {
  const s = paseoShaped(hub, agent);
  const started = await s.fire('agent.turn.before', { turn_id: 'turn-1' });
  const prompt = s.fire('agent.permission.before', { turn_id: 'turn-1', request_id: `req-${s.id.slice(6, 14)}`, permission_kind: 'execute', tool_name: 'Bash', tool_input: { command: 'rm -rf build' }, title: 'Run rm -rf build' }, 20_000);
  let asks = [];
  for (let i = 0; i < 40 && !asks.length; i++) {
    await pause(500);
    asks = asksOf(await eventsOf(hub, s.id));
  }
  return { started, asks, prompt };
}

test(`${AC2} AC2: a fake adapter with paseo's facts and parts has a permission request shown in paseo asked of you, as paseo's is, with no saved decision covering it`, async (t) => {
  const hub = await startHub(t);
  const paseo = await askedInPaseo(hub, 'paseo');
  t.diagnostic(`paseo: ${shown(hub, { started: paseo.started, asks: paseo.asks })}`);
  assert.equal(paseo.started.ack?.error, undefined, `the hub refused paseo's turn line: ${shown(hub, paseo.started)}`);
  assert.ok(paseo.asks.length > 0, `paseo's permission request for a session its plugin gates raised no ask: ${shown(hub, paseo.asks)}`);
  const fake = await askedInPaseo(hub, FAKES.paseoCopy.name);
  t.diagnostic(`${FAKES.paseoCopy.name}: ${shown(hub, { started: fake.started, asks: fake.asks })}`);
  assert.equal(fake.started.ack?.error, undefined, `the hub refused the turn line of the fake adapter ${FAKES.paseoCopy.name}, registered through DEEP_HUB_TEST_FACTS: ${shown(hub, fake.started)}`);
  assert.ok(fake.asks.length > 0, `the fake adapter ${FAKES.paseoCopy.name}, with paseo's facts and parts, had its permission request left to a dialog of its own, which it has none of, unlike paseo: ${shown(hub, { asks: fake.asks, reply: await fake.prompt })}`);
  await paseo.prompt;
});
