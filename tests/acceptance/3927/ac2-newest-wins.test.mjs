import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { TEST_LIMIT, blocked, bounded, boundText, came, isOwnShow, namesSuperseded, openWorld, shown } from './helpers.mjs';

const SESSION_A = '39270000-0000-4000-8000-00000000000a';
const SESSION_B = '39270000-0000-4000-8000-00000000000b';
const DOC_A = `01JB3927${'A'.repeat(18)}`;
const DOC_B = `01JB3927${'B'.repeat(18)}`;
const N = 8;
const FLOOD = Array.from({ length: N }, (_, i) => `A${i + 1}`);
const NEWEST = FLOOD.at(-1);
const OLDER = FLOOD.slice(1, -1);

let scene;
const atFileEnd = [];
after(async () => { for (const stop of atFileEnd) await stop(); });

async function warm(world, session, doc, title) {
  const answer = shown(await bounded(session.show(doc, title)));
  if (!isOwnShow(answer)) throw blocked(`session ${session.id}'s first deep_show, ${title}, made alone, got no reply of its own: it received ${world.say(answer.received)}`);
  const read = world.cores.reads().find((seen) => seen.title === title);
  if (read?.session !== session.id) throw blocked(`the hub sent session ${session.id}'s deep_show ${title} to the canvas core as session ${JSON.stringify(read?.session)}`);
}

async function floodAndOne() {
  const world = await openWorld({ after: (stop) => atFileEnd.push(stop) }, { plans: [{ fault: 'hold', title: FLOOD[0] }] });
  const a = await world.session(SESSION_A);
  const b = await world.session(SESSION_B);
  await warm(world, a, DOC_A, 'A0');
  await warm(world, b, DOC_B, 'B0');

  const first = a.show(DOC_A, FLOOD[0]);
  const holding = await bounded(world.cores.seen((seen) => seen.event === 'holding'));
  assert.ok(came(holding), `the canvas core never read ${FLOOD[0]}, so it never held its answer and this test proves nothing: the test cores reported ${JSON.stringify(world.cores.events.map((seen) => `${seen.core} ${seen.event}${seen.title ? ` ${seen.title}` : ''}`))}`);
  const flood = FLOOD.slice(1).map((title) => a.show(DOC_A, title));
  await bounded(a.call('mcp.tools', {}));
  const lone = b.show(DOC_B, 'B1');
  await bounded(Promise.all(flood.slice(0, -1)));
  world.cores.release(holding.core);

  const asked = [[FLOOD[0], first], ...FLOOD.slice(1).map((title, i) => [title, flood[i]]), ['B1', lone]];
  const got = await Promise.all(asked.map(([, answer]) => bounded(answer)));
  const answers = new Map(asked.map(([title], i) => [title, came(got[i]) ? shown(got[i]) : { title, received: `no answer in ${boundText}` }]));
  const reads = world.cores.reads();
  const because = `session A sent ${FLOOD.join(', ')} on one document while the canvas core held ${FLOOD[0]}'s answer, then session B sent B1; the cores read, in order: ${reads.map((seen) => seen.title).join(', ')}`;
  return { world, answers, reads, because };
}

test(`#3927.8569458d when session A submits ${N} rapid revisions on one document, its older queued revisions are superseded by its newest`, TEST_LIMIT, async () => {
  const { answers, reads, because } = await (scene ??= floodAndOne());

  for (const title of OLDER) {
    const answer = answers.get(title);
    assert.ok(!reads.some((seen) => seen.title === title), `${title}, queued behind ${FLOOD[0]} with ${NEWEST} after it, reached the canvas core: it was not superseded (${because})`);
    assert.ok(!isOwnShow(answer) && namesSuperseded(answer), `${title} must be answered superseded_by, superseded by session A's newest revision; it received ${answer.received} (${because})`);
  }
  const newest = answers.get(NEWEST);
  assert.ok(reads.some((seen) => seen.title === NEWEST), `${NEWEST}, session A's newest revision, never reached the canvas core (${because})`);
  assert.ok(isOwnShow(newest), `${NEWEST}, session A's newest revision, must get its own reply; it received ${newest.received} (${because})`);
});

test(`#3927.8569458d while session A submits ${N} rapid revisions on one document and session B submits 1, session B is not delayed behind all ${N}`, TEST_LIMIT, async () => {
  const { answers, reads, because } = await (scene ??= floodAndOne());

  const lone = answers.get('B1');
  assert.ok(isOwnShow(lone), `session B's B1 must get its own reply; it received ${lone.received} (${because})`);
  const at = reads.findIndex((seen) => seen.title === 'B1');
  assert.ok(at >= 0, `session B's B1 never reached the canvas core (${because})`);
  const ahead = reads.slice(0, at).filter((seen) => FLOOD.includes(seen.title)).map((seen) => seen.title);
  assert.ok(ahead.length < N, `the canvas core read B1 only after all ${N} of session A's revisions, ${ahead.join(', ')}: session B was delayed behind them all (${because})`);
});
