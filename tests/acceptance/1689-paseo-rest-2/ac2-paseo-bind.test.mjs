import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, allEvents, anyTokenReading, FAKES, ofSession, paseoShaped, shown, startHub, tokenReading, untilRecorded } from './helpers.mjs';

const readingsOf = async (hub, id) => (await allEvents(hub)).filter((e) => e.kind === 'session.reading' && ofSession(e, id)).map((e) => e.data?.reading);

async function heldThenNamedAgain(t, hub, agent) {
  const holder = paseoShaped(hub, agent);
  const first = await holder.turnStarts();
  assert.equal(first.ack?.error, undefined, `the hub refused ${agent}'s turn start: ${shown(hub, first)}`);
  if (!(await untilRecorded(hub, (e) => ofSession(e, holder.id), 30_000))) throw Error(`BLOCKED: ${agent}'s turn start for session ${holder.id} was not recorded within 30 s`);
  const other = paseoShaped(hub, agent, holder.bind);
  const second = await other.turnStarts();
  t.diagnostic(`${agent}: ${shown(hub, second)}`);
  assert.equal(second.ack?.error, undefined, `the hub refused ${agent}'s turn start naming another session's bind token: ${shown(hub, second)}`);
  return { holder, other };
}

test(`${AC2} AC2: a fake adapter with paseo's facts and parts has a line naming a bind token another of its sessions holds recorded unverified with a reading naming both sessions, as paseo's is, and a line with its own token has none`, async (t) => {
  const hub = await startHub(t);
  const paseo = await heldThenNamedAgain(t, hub, 'paseo');
  const paseoRead = await untilRecorded(hub, tokenReading(paseo.other.id, paseo.holder.id), 30_000);
  assert.ok(paseoRead, `paseo's line for session ${paseo.other.id}, naming the bind token session ${paseo.holder.id} holds, got no reading saying so, as it does at the base: ${shown(hub, await readingsOf(hub, paseo.other.id))}`);

  const fake = await heldThenNamedAgain(t, hub, FAKES.paseo.name);
  const fakeRead = await untilRecorded(hub, tokenReading(fake.other.id, fake.holder.id), 10_000);
  assert.ok(fakeRead, `the fake adapter ${FAKES.paseo.name}, with paseo's facts and parts, had its line for session ${fake.other.id}, naming the bind token session ${fake.holder.id} holds, taken without a reading, unlike paseo: ${shown(hub, await readingsOf(hub, fake.other.id))}`);

  const own = paseoShaped(hub, FAKES.paseo.name);
  const owned = await own.turnStarts();
  assert.equal(owned.ack?.error, undefined, `the hub refused the turn start of the fake adapter ${FAKES.paseo.name} with a token of its own: ${shown(hub, owned)}`);
  await untilRecorded(hub, (e) => ofSession(e, own.id), 30_000);
  assert.equal((await allEvents(hub)).find(anyTokenReading(own.id)), undefined, `the fake adapter ${FAKES.paseo.name}'s line with a bind token no other session holds was read as naming a taken one: ${shown(hub, await readingsOf(hub, own.id))}`);
});
