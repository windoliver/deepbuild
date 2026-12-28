import { randomBytes } from 'node:crypto';
import { afterEach, expect, it } from 'vitest';
import { AC, agentReads, callAs, cleanup, failureOf, PersonSession, quoted, record, sleep, SURFACE, world, type World } from './helpers.ts';

afterEach(cleanup, 120_000);

interface Noted { text: string; request: string; read: string[]; session: string }

async function noteFromBob(w: World): Promise<Noted> {
  const maya = await PersonSession.open(w, w.maya);
  const text = 'Please keep the cart total in whole cents';
  const request = `note${randomBytes(6).toString('hex')}`;
  const sent = await callAs(w, w.bob, SURFACE.note, { session: maya.session.id, text, request });
  if ('error' in sent) throw Error(`bob's note ${request} ("${text}") into maya's session was refused (${SURFACE.note} on bob's own connection): ${JSON.stringify(sent.error)}`);
  await sleep(500);
  const next = await maya.hook('UserPromptSubmit', { prompt: 'Go on with the cart.' });
  return { text, request, read: agentReads(next.lines), session: maya.session.id };
}

async function judgeNote(w: World, n: Noted): Promise<void> {
  const of = `bob's note ${n.request} ("${n.text}") into maya's session ${n.session}`;
  const carrying = n.read.filter((s) => s.includes(n.text));
  expect(carrying.length > 0, `${AC[6]}: ${of} reaches the agent with its next prompt's reply: it read ${JSON.stringify(n.read).slice(0, 2000)}`).toBe(true);
  expect(carrying.some((s) => quoted(s, n.text)), `${AC[6]}: ${of} reaches the agent quoted: it read ${JSON.stringify(carrying).slice(0, 2000)}`).toBe(true);
  expect(carrying.some((s) => quoted(s, n.text) && /\bbob\b/.test(s)), `${AC[6]}: ${of} reaches the agent named as bob's, framed by the hub: it read ${JSON.stringify(carrying).slice(0, 2000)}`).toBe(true);
  const kept = (await record(w)).filter((e) => e.kind === SURFACE.note && e.data?.request === n.request);
  expect(kept.map((e) => e.actor), `${AC[6]}: the record keeps that bob sent ${n.request}: ${JSON.stringify(kept)}`).toEqual([w.bob.name]);
}

it(`${AC[6]} a note from the second person reaches the agent quoted with their name`, async () => {
  const w = await world();
  await judgeNote(w, await noteFromBob(w));
});

it(`${AC[6]} a planted hub that delivers the note as the owner's prompt (DEEP_HUB_PLANT=${SURFACE.plants.ownerPrompt}) fails, naming the note`, async () => {
  const w = await world({ plant: SURFACE.plants.ownerPrompt });
  const n = await noteFromBob(w);
  const failure = await failureOf(() => judgeNote(w, n));
  expect(failure, `${AC[6]}: the hub that delivers bob's note as maya's own prompt must fail the same judgment`).not.toBeNull();
  expect(failure!.includes(n.request), `${AC[6]}: the planted hub's failure names the note ${n.request}: ${failure}`).toBe(true);
});
