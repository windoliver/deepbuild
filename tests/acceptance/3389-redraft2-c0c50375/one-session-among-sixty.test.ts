import { expect, test } from 'vitest';
import { appendBefore, closeWorld, endedSessions, endingOf, endingOnAFreshStart, oneSessionLifecycle, openWorld, OTHERS, readsOf, recorded, settled, sleep, statePasses, stopHub, type World } from './helpers.ts';

test('#3389.c0c50375 with 60 ended sessions in the record, every state pass from one more session\'s first hook to its end reads that session alone, and it ends in the state and row a whole pass gives it', async () => {
  let w: World | undefined;
  try {
    w = await openWorld();
    const world = w;
    const others = await endedSessions(world, OTHERS);
    await settled(world);
    await sleep(500);
    await settled(world);
    let from = -1;
    const lived = await oneSessionLifecycle(world, () => { from = readsOf(world.reads).length; });
    await settled(world);
    await sleep(1000);
    await settled(world);
    const lines = readsOf(world.reads).slice(from);
    const events = await recorded(world);

    const passes = statePasses(lines);
    expect(passes.length, `the state passes from the first hook of ${lived.session} to its end: the read log holds none, so no pass read its prompt, edit, claim (${lived.claim}, judged ${lived.verdict}), ask (${lived.ask}) or end`).toBeGreaterThan(0);
    const wrong = passes.flatMap((p) => {
      const read = p.reads === 'every session' ? others : p.reads.filter((id) => id !== lived.session);
      const missed = p.reads !== 'every session' && !p.reads.includes(lived.session);
      if (!read.length && !missed) return [];
      const what = p.reads === 'every session' ? 'every session in the record' : `${read.length} of the ${OTHERS} others${missed ? ` and not ${lived.session}` : ''}`;
      return [`a state pass at ${p.at} read ${what}; the append before it: ${appendBefore(events, p.at)}`];
    });
    expect(wrong, `each of the ${passes.length} state passes from the first hook of ${lived.session} to its end reads that session alone; the first that didn't: ${wrong[0] ?? 'none'}`).toEqual([]);

    const ended = endingOf(events, lived.session);
    expect(ended.state, `${lived.session} has a session.state at its end`).not.toBeNull();
    expect(ended.row, `${lived.session} has a row at its end`).not.toBeNull();
    await stopHub(world.hub);
    const whole = await endingOnAFreshStart(world, lived.session);
    expect(ended, `${lived.session} ends in the state and row a hub started afresh on a copy of its record gives it`).toEqual(whole);
  } finally {
    await closeWorld(w);
  }
}, 900_000);
