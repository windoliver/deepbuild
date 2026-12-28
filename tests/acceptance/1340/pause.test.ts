import { afterEach, expect, it } from 'vitest';
import { AC, approveRun, callAs, cleanup, record, shown, sleep, startUnder, SURFACE, world, type Start } from './helpers.ts';

afterEach(cleanup, 120_000);

const BOUND_MS = 10_000;
const WATCH_MS = 20_000;

it(`${AC[5]} either person's pause stops new starts within 10 s, and the record names who paused it`, async () => {
  for (const who of ['maya', 'bob'] as const) {
    const w = await world();
    const pauser = w[who];
    const issue = who === 'maya' ? 41 : 42;
    const run = await approveRun(w, issue);
    const control = await startUnder(w, issue);
    expect(control.status, `${AC[5]}: before ${who}'s pause, a start under ${run} for issue ${issue} starts (${shown(control.ran)})`).toBe('started');

    const before = Math.max(0, ...(await record(w)).map((e) => e.log_pos));
    const pausedAt = Date.now();
    const paused = await callAs(w, pauser, SURFACE.pause, { repo: pauser.clone });
    expect('error' in paused, `${AC[5]}: ${who} pauses the run on ${who}'s own connection (${SURFACE.pause} {repo: ${who}'s clone}): ${JSON.stringify(paused)}`).toBe(false);

    const tried: Start[] = [];
    let refused: Start | undefined;
    while (!refused && Date.now() - pausedAt < WATCH_MS) {
      const s = await startUnder(w, issue);
      tried.push(s);
      if (s.status === 'refused') refused = s;
      else await sleep(250);
    }
    const said = tried.map((s) => `${s.at - pausedAt} ms: ${s.status}${s.reason ? ` (${s.reason.slice(0, 200)})` : ''}`);
    expect(refused, `${AC[5]}: after ${who}'s pause a start under ${run} is refused: ${JSON.stringify(said)}`).toBeDefined();
    expect(refused!.reason, `${AC[5]}: the first refused start after ${who}'s pause is refused for the pause: ${JSON.stringify(said)}`).toMatch(/paus/i);
    expect(refused!.at - pausedAt, `${AC[5]}: ${who}'s pause stops new starts within ${BOUND_MS} ms of the pause: ${JSON.stringify(said)}`).toBeLessThanOrEqual(BOUND_MS);

    const named = (await record(w)).filter((e) => e.log_pos > before && JSON.stringify(e).includes(run) && /paus/i.test(`${e.kind} ${JSON.stringify(e.data)}`));
    expect(named.map((e) => e.actor), `${AC[5]}: the record names ${who} as who paused ${run}: ${JSON.stringify(named.map((e) => ({ kind: e.kind, actor: e.actor, data: e.data })))}`).toContain(who);
    await cleanup();
  }
});
