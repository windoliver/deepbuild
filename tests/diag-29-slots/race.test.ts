import { afterEach, describe, expect, it } from 'vitest';
import { BEHAVIOR, cleanup, stopHub, type Ev } from '../acceptance/29/h-d.ts';
import { claimsOf, draft, finishedOf, runsFor, ShellSession, slotWorld, startHubWith, until, worktree, SLOT_CHECK } from '../acceptance/29-ids-slots/h-slots.ts';

afterEach(cleanup);

const HUB_ENV = { DEEP_HUB_TEST_CORES: '4', DEEP_HUB_TEST_MEM_MB: '64000' };
const REPEATS = 3;

const brief = (e: Ev) => `${e.log_pos} ${new Date(e.ts).toISOString()} ${e.kind} ${e.subject ?? ''} ${JSON.stringify(e.data ?? null).slice(0, 700)}`;

async function tenAtOnce(round: number): Promise<string[]> {
  const w = slotWorld({ drafts: [draft(BEHAVIOR)], checkSeconds: 3 });
  const hub = await startHubWith(w, HUB_ENV);
  try {
    const sessions = Array.from({ length: 10 }, (_, i) => new ShellSession(worktree(w, `wt${i}`)));
    await Promise.all(sessions.map(async (s, i) => {
      await s.start();
      await s.typed(BEHAVIOR);
      await s.read('src/auth.ts');
      await s.edit('src/auth.ts', 'return token.exp > 0;', `return token.exp > ${i + 1};`);
    }));
    const stoppedAt = Date.now();
    await Promise.all(sessions.map((s) => s.stop()));
    const ran = (events: Ev[]) => sessions.every((s) => claimsOf(events, s).some((c) => runsFor(events, c, SLOT_CHECK).some((r) => finishedOf(events, String(r.data.run)))));
    const events = await until(hub, ran, 300_000);
    const missing = sessions.map((s, i) => ({ s, i })).filter(({ s }) => claimsOf(events, s).length === 0);
    console.log(`round ${round}: stops sent ${new Date(stoppedAt).toISOString()}, ${events.length} events, sessions with no claim: ${missing.map(({ i }) => `wt${i}`).join(' ') || 'none'}`);
    for (const { s, i } of missing) {
      const own = events.filter((e) => e.session === s.id || JSON.stringify(e.data ?? null).includes(s.id));
      const tasks = new Set(own.flatMap((e) => [e.data?.task_ref, e.data?.task, e.subject].filter((x): x is string => typeof x === 'string' && x.startsWith('task:') || typeof x === 'string' && x.startsWith('session:'))));
      const related = events.filter((e) => !own.includes(e) && [...tasks].some((t) => JSON.stringify(e).includes(t)));
      console.log(`round ${round} wt${i} session ${s.id}: ${own.length} events of its own, ${related.length} naming its tasks ${[...tasks].join(' ')}`);
      for (const e of own) console.log(`  own ${brief(e)}`);
      for (const e of related) console.log(`  task ${brief(e)}`);
    }
    if (missing.length) console.log(`round ${round} hub stderr (last 20000 characters):\n${hub.stderr().slice(-20_000)}`);
    return missing.map(({ i }) => `round ${round} wt${i}`);
  } finally {
    await stopHub(hub);
  }
}

describe('diagnostic for #29.91fc3212, never to merge: which path leaves a session of ten stopping at once with no claim', () => {
  it(`ten sessions in ten worktrees stop at once, up to ${REPEATS} rounds, printing the record and the hub's stderr for any session with no claim`, async () => {
    const missed: string[] = [];
    for (let round = 1; round <= REPEATS && missed.length === 0; round++) missed.push(...await tenAtOnce(round));
    expect(missed, 'sessions whose stop made no claim, with their record and the hub stderr printed above').toEqual([]);
  }, REPEATS * 420_000);
});
