import assert from 'node:assert/strict';
import test from 'node:test';
import { TEST_LIMIT, blocked, bounded, boundText, came, isOwnShow, openWorld, readsOf, sameWorld, shown, transcript, worldsOf } from './helpers.mjs';

const SESSION_A = '42160000-0000-4000-8000-00000000000a';
const SESSION_B = '42160000-0000-4000-8000-00000000000b';
const DOC_A = `01JB4216${'A'.repeat(18)}`;
const DOC_B = `01JB4216${'B'.repeat(18)}`;
const NAMES = { [DOC_A]: 'a', [DOC_B]: 'b', [SESSION_A]: 'session A', [SESSION_B]: 'session B' };
const X1 = `render_back ${DOC_A}`;
const R = `revisions ${DOC_B}`;
const ORDER = ['P', X1, 'B1', 'X2', R];

let scene;

async function interleave(t) {
  const world = await openWorld(t);
  const a = await world.session(SESSION_A);
  const b = await world.session(SESSION_B);

  const p = shown(await bounded(a.show(DOC_A, 'P')));
  if (!isOwnShow(p)) throw blocked(`session A's P, the first call, made alone, got no reply of its own: it received ${world.say(p.received)}`);
  const from = await world.arm(X1);
  const x1 = a.back(DOC_A, typeof p.result.rev === 'number' ? p.result.rev : 1);
  if (!came(await bounded(world.cores.seen((event) => event.event === 'holding', from)))) throw blocked(`the canvas core never read X1, session A's render-back of a, so it never held its answer: it reported ${world.say(transcript(world.cores.events, NAMES))}`);
  const x2 = a.show(DOC_A, 'X2');
  await a.settle();
  const b1 = b.show(DOC_B, 'B1');
  await b.settle();
  world.release();
  const answered = await Promise.all([x1, x2, b1].map((answer) => bounded(answer)));
  const lost = answered.map(shown).filter((answer) => answer.result === undefined);
  if (lost.length) throw blocked(`X1, X2 and B1 must each be answered once the core answers: ${lost.map((answer) => world.say(answer.received)).join('; ')}`);

  const app = await world.app();
  const read = await bounded(app.call('canvas.revisions', { doc: DOC_B }));
  if (!came(read) || read.error || read.closed) throw blocked(`R, the app's read of b, got ${came(read) ? world.say(JSON.stringify(read)).slice(0, 600) : `no answer in ${boundText}`}`);
  const drawn = await bounded(app.call('canvas.drawn', {}));
  if (!came(drawn) || !Array.isArray(drawn.result?.presented)) throw blocked(`the app's canvas.drawn got ${came(drawn) ? world.say(JSON.stringify(drawn)).slice(0, 600) : `no answer in ${boundText}`}`);

  const events = world.cores.events.filter((event) => event.event === 'world' || event.event === 'read');
  const told = `In the order the core read them:\n${world.say(transcript(events, NAMES))}`;
  const order = readsOf(events).map((event) => event.label);
  if (JSON.stringify(order) !== JSON.stringify(ORDER)) throw blocked(`the core read ${order.join(', ')}, not the issue's interleaving ${ORDER.join(', ')}, so this run proves nothing.\n${told}`);
  return { world, events, told, presented: drawn.result.presented };
}

test(`#4216.f5c47a38 with the issue's interleaving (P, X1 of session A in world [a]; B1 of session B after b is shown; X2 of A; R), the hub writes its world to the core once after the first`, TEST_LIMIT, async (t) => {
  const { events, told } = await (scene ??= interleave(t));

  const worlds = worldsOf(events);
  const written = worlds.filter((world, i) => i === 0 || !sameWorld(world, worlds[i - 1]));
  const resent = worlds.length - written.length;
  const because = `${told}\nWorld lines: ${worlds.length}, of which ${resent} repeat the world line before them; ${written.length} write a world, for a world that changed once after its first`;
  assert.ok(written.length >= 1, `the hub never wrote its world to the core.\n${because}`);
  assert.equal(written.length - 1, 1, `the hub wrote its world to the core ${written.length - 1} times after the first, not once.\n${because}`);
  const [first, second] = written;
  assert.deepEqual([first.docs.includes(DOC_A), first.docs.includes(DOC_B)], [true, false], `the first world the hub wrote must hold a and not b.\n${because}`);
  assert.deepEqual([second.docs.includes(DOC_A), second.docs.includes(DOC_B)], [true, true], `the world the hub wrote after the first must hold a and b.\n${because}`);
});

test(`#4216.f5c47a38 with the issue's interleaving, every presentation after document b's holds b's writer layer`, TEST_LIMIT, async (t) => {
  const { world, told, presented } = await (scene ??= interleave(t));

  const listed = presented.map((one) => `document ${NAMES[one.doc] ?? one.doc} revision ${one.rev}, layers of [${(one.layers ?? []).map((layer) => NAMES[layer.doc] ?? layer.doc).join(', ')}]`).join('; ');
  const because = `the app took the presentations ${listed}.\n${told}`;
  const at = presented.findIndex((one) => one.doc === DOC_B);
  assert.ok(at >= 0, `the app never took document b's presentation: ${world.say(because)}`);
  const after = presented.slice(at + 1);
  assert.ok(after.length >= 1, `no presentation after document b's reached the app, so X2's is missing: ${world.say(because)}`);
  for (const one of after) {
    assert.ok((one.layers ?? []).some((layer) => layer.doc === DOC_B), `the presentation of document ${NAMES[one.doc] ?? one.doc} revision ${one.rev}, made after document b's, has no writer layer of b: ${world.say(because)}`);
  }
});
