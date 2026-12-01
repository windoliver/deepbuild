import { afterAll, describe, expect, it } from 'vitest';
import { ID, afterStopProblems, cleanup, lateWorld, shared } from './helpers.ts';

afterAll(cleanup, 120_000);

const world = shared(lateWorld);

describe(`${ID} #668's AC2 after-stop reading holds when the hub is late with the session's last hooks`, () => {
  it(`${ID} with the hub late from the commit's PostToolUse through SessionEnd and your own commit made before the running hub replays them, the settled record holds exactly the session's commit under it and deep status lists it by SHA, its tool calls, and not your commit`, async () => {
    const w = await world();
    const problems = afterStopProblems({ status: w.settled.status, session: w.session, sessions: w.settled.sessions, calls: w.calls, made: w.made, others: w.others, events: w.settled.events });
    expect(problems, `${ID} after its stop, read from the record, once the late hooks are replayed (your commit ${w.hand.sha} "${w.hand.subject}" made while the hub was late)`).toEqual([]);
  }, 600_000);

  it(`${ID} with the same late hooks, a deep status read as soon as the session's stop is in the record already lists the session's commit by SHA, the record read with that stop already holds it under the session, and neither holds your commit`, async () => {
    const w = await world();
    expect(w.atStop !== undefined, `${ID} the running hub must record the session's stop once it replays the late hooks; the settled record holds ${JSON.stringify(w.settled.events.filter((e) => e.session === w.session).map((e) => e.kind))}`).toBe(true);
    const at = w.atStop!;
    const problems = afterStopProblems({ status: at.status, session: w.session, sessions: at.sessions, calls: w.calls, made: w.made, others: w.others, events: at.events });
    expect(problems, `${ID} after its stop, read from the record the moment the stop is in it (your commit ${w.hand.sha} "${w.hand.subject}" made while the hub was late)`).toEqual([]);
  }, 600_000);
});
