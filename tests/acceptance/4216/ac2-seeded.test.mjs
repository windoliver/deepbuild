import assert from 'node:assert/strict';
import test from 'node:test';
import { TEST_LIMIT, blocked, bounded, came, drops, isOwnShow, openWorld, readsOf, shown, transcript } from './helpers.mjs';

const SESSION_A = '42160000-0000-4000-8000-00000000000a';
const SESSION_B = '42160000-0000-4000-8000-00000000000b';
const SEEDS = [4216, 1, 2, 3, 5, 8];
const ROUNDS = 3;
const STEPS = 6;
const LANES = ['A', 'B', 'you'];
const LIVE_EXTRAS = 3;
const WARM = `01JB4216W${'0'.repeat(17)}`;

function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

async function playSeeds(t, plant) {
  const world = await openWorld(t, { plant });
  const names = { [SESSION_A]: 'session A', [SESSION_B]: 'session B', [WARM]: 'w' };
  const sessions = { A: await world.session(SESSION_A), B: await world.session(SESSION_B) };
  const warm = shown(await bounded(sessions.A.show(WARM, 'W0')));
  if (!isOwnShow(warm)) throw blocked(`session A's first deep_show, W0, made alone, got no reply of its own: it received ${world.say(warm.received)}`);
  const extras = [];
  let started = 0;
  const schedule = [];

  for (const seed of SEEDS) {
    const pick = random(seed);
    const choose = (list) => list[Math.floor(pick() * list.length)];
    const docs = { A: [], B: [], you: [] };
    let made = 0;
    const docFor = (lane) => {
      made += 1;
      const doc = `01JB4216${{ A: 'A', B: 'B', you: 'C' }[lane]}${String(seed).padStart(4, '0')}${String(made).padStart(13, '0')}`;
      names[doc] = `${lane}${seed}.${made}`;
      docs[lane].push(doc);
      return doc;
    };
    const arrive = (lane, kind, title) => {
      const doc = kind === 'new' || !docs[lane].length ? docFor(lane) : choose(docs[lane]);
      const said = `${title}: ${lane === 'you' ? 'you' : `session ${lane}`} ${kind === 'back' ? 'renders back' : 'shows'} ${names[doc]}`;
      schedule.push(`seed ${seed}, ${said}`);
      if (lane === 'you') return { said, answer: world.showAsYou(doc, title) };
      if (kind === 'back') return { said, answer: sessions[lane].back(doc, 1) };
      return { said, answer: sessions[lane].show(doc, title) };
    };

    for (let round = 1; round <= ROUNDS; round++) {
      const pending = [];
      const from = await world.arm('*');
      const opening = arrive(choose(LANES), 'new', `${seed}.${round}.0`);
      pending.push(opening);
      const held = await bounded(Promise.race([world.cores.seen((event) => event.event === 'holding', from), opening.answer.then((answer) => ({ answered: answer }))]));
      if (!came(held) || held.answered) throw blocked(`seed ${seed} round ${round}: the canvas core never read the round's first call, ${opening.said}, so it held nothing; that call got ${came(held) ? world.say(shown(held.answered).received) : `no answer in 15 s`}: ${world.say(transcript(world.cores.events, names))}`);
      for (let step = 1; step <= STEPS; step++) {
        const title = `${seed}.${round}.${step}`;
        const move = pick();
        if (move < 0.15 && extras.length < LIVE_EXTRAS) {
          started += 1;
          const id = `42160000-0000-4000-8000-e${String(started).padStart(11, '0')}`;
          names[id] = `session E${started}`;
          schedule.push(`seed ${seed}, ${title}: session E${started} starts`);
          extras.push(await world.session(id, { line: false }));
          continue;
        }
        if (move < 0.25 && extras.length) {
          const ending = extras.splice(Math.floor(pick() * extras.length), 1)[0];
          schedule.push(`seed ${seed}, ${title}: ${names[ending.id]} ends`);
          await world.end(ending);
          continue;
        }
        const lane = choose(LANES);
        const kind = choose(lane === 'you' ? ['new', 'again'] : ['new', 'again', 'back']);
        const arrival = arrive(lane, kind, title);
        pending.push(arrival);
        if (lane !== 'you') await sessions[lane].settle();
      }
      world.release();
      for (const { said, answer } of pending) {
        const got = await bounded(answer);
        if (!came(got) || got.closed) throw blocked(`seed ${seed} round ${round}: ${said} got ${world.say(shown(got).received)}`);
      }
    }
  }

  const events = world.cores.events.filter((event) => event.event === 'world' || event.event === 'read');
  const found = drops(events, names);
  const told = `Seeds ${SEEDS.join(', ')}, ${ROUNDS} rounds of ${STEPS} steps each, the canvas core holding each round's first answer while the rest arrive:\n${schedule.join('\n')}\nIn the order the core read them:\n${world.say(transcript(events, names))}`;
  const planted = world.planted();
  await world.close();
  return { found, told, reads: readsOf(events), planted, worlds: events.filter((event) => event.event === 'world').length };
}

test('#4216.905d6fb8 over seeded interleavings of three lanes with world changes between arrivals, the world the core is sent never drops a document or a session that an earlier one held and the hub still holds; a planted Canvas that plays a call in the world of its arrival fails, naming the call', TEST_LIMIT, async (t) => {
  const hub = await playSeeds(t, false);
  assert.equal(hub.found.length, 0, `${hub.found.map((one) => one.text).join('\n')}\n${hub.told}`);
  assert.ok(hub.worlds >= 2, `the hub wrote its world to the core ${hub.worlds} time(s) over every seed, so no world change reached it and this run proves nothing.\n${hub.told}`);

  const planted = await playSeeds(t, true);
  assert.ok(planted.planted, `BLOCKED: the hub started with the planted Canvas never loaded it, so the plant proves nothing.\n${planted.told}`);
  assert.ok(planted.found.length > 0, `the planted Canvas, which plays each call in the world of its arrival, passed the seeded interleavings: they can't tell it from the hub's.\n${planted.told}`);
  for (const one of planted.found) {
    assert.ok(one.call && planted.reads.some((read) => read.n === one.call.n && read.label === one.call.label) && one.text.includes(one.call.label), `the planted Canvas's failure must name the call played in the world that dropped what the hub held: ${one.text}`);
  }
});
