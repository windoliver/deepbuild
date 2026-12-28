import type { Event } from '../../../packages/record/src/index.ts';
import { CONTINUE_WINDOW, core, isObj, ulid, YOU, type Planting } from '../85/helpers.ts';
import { dataOfEvent, isTransient } from '../85/scenarios.ts';

const sessionOf = (e: Event): string => String(e.subject ?? '').replace(/^session:/, '');

export const continuesStopWithNewer: Planting = {
  asks: (asks, world) => ({
    ...asks,
    tick: async () => {
      await asks.tick();
      const now = world.clock.now();
      const stops = await world.events('agent.stop');
      const done = new Set((await world.continued()).map((c) => c.stop));
      for (const stop of stops) {
        const session = sessionOf(stop);
        const hasNewer = stops.some((e) => sessionOf(e) === session && e.ts > stop.ts);
        if (!isTransient(dataOfEvent(stop)) || done.has(stop.id) || !hasNewer || now - stop.ts >= CONTINUE_WINDOW) continue;
        await world.record.append(core(session), { v: 1, id: ulid(now), kind: 'session.continued', subject: stop.subject!, ts: now, data: { stop: stop.id, because: 'transient', task: null } });
      }
    },
  }),
};

export const closesOnYourPost: Planting = {
  asks: (asks, world) => ({
    ...asks,
    tick: async () => {
      await asks.tick();
      for (const row of await asks.inbox()) {
        if (row.kind !== 'unblock' || row.outcome !== 'unanswered') continue;
        const created = (await world.events('ask.created')).find((e) => `ask:${e.id}` === row.ask);
        const thread = created && isObj(created.data) && isObj(created.data.thread) ? created.data.thread : undefined;
        if (!thread || typeof thread.link !== 'string') continue;
        if (!(await world.threads.read(thread.link)).some((m) => m.from === YOU)) continue;
        await world.record.append(core(row.session), { v: 1, id: ulid(world.clock.now()), kind: 'ask.moot', subject: row.ask, ts: world.clock.now(), data: { because: 'check_passed', verdict: `verdict:${ulid(world.clock.now())}` } });
      }
    },
  }),
};

export const dropsThreadLink: Planting = {
  asks: (asks) => ({
    ...asks,
    needsYou: async () => (await asks.needsYou()).map((card) => (card.missing ? { ...card, missing: { ...card.missing, link: null } } : card)),
  }),
};
