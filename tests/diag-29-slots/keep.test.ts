import { cpSync, lstatSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BEHAVIOR, cleanup, stopHub, type Ev } from '../acceptance/29/h-d.ts';
import { claimsOf, draft, finishedOf, runsFor, ShellSession, slotWorld, startHubWith, until, worktree, SLOT_CHECK } from '../acceptance/29-ids-slots/h-slots.ts';

afterEach(cleanup);

const HUB_ENV = { DEEP_HUB_TEST_CORES: '4', DEEP_HUB_TEST_MEM_MB: '64000' };
const ROUNDS = 45;

const brief = (e: Ev) => `${e.log_pos} ${new Date(e.ts).toISOString()} ${e.kind} ${e.subject ?? ''} ${JSON.stringify(e.data ?? null).slice(0, 700)}`;
const notSocket = (path: string) => !lstatSync(path).isSocket();

async function tenAtOnce(round: number): Promise<string[]> {
  const w = slotWorld({ drafts: [draft(BEHAVIOR)], checkSeconds: 3 });
  const hub = await startHubWith(w, HUB_ENV);
  let missing: { s: ShellSession; i: number }[] = [];
  let sessions: ShellSession[] = [];
  try {
    sessions = Array.from({ length: 10 }, (_, i) => new ShellSession(worktree(w, `wt${i}`)));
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
    missing = sessions.map((s, i) => ({ s, i })).filter(({ s }) => claimsOf(events, s).length === 0);
    console.log(`round ${round}: stops sent ${new Date(stoppedAt).toISOString()}, ${events.length} events, sessions with no claim: ${missing.map(({ i }) => `wt${i}`).join(' ') || 'none'}`);
    if (missing.length) {
      for (const [i, s] of sessions.entries()) {
        for (const { event, ran: r } of s.hooks.filter((h) => h.event === 'Stop')) console.log(`round ${round} wt${i} ${event} hook: code ${r.code} signal ${r.signal} ${r.ms} ms timedOut ${r.timedOut} ended ${new Date(r.ended).toISOString()} stdout ${JSON.stringify(r.stdout.slice(0, 600))} stderr ${JSON.stringify(r.stderr.slice(0, 1200))}`);
      }
      for (const { s, i } of missing) {
        const own = events.filter((e) => e.session === s.id || JSON.stringify(e.data ?? null).includes(s.id));
        console.log(`round ${round} wt${i} session ${s.id}: ${own.length} events of its own, agent.stop ${own.some((e) => e.kind === 'agent.stop') ? 'present' : 'absent'}`);
        for (const e of own) console.log(`  own ${brief(e)}`);
      }
      console.log(`round ${round} hub stderr (last 20000 characters):\n${hub.stderr().slice(-20_000)}`);
    }
  } finally {
    await stopHub(hub);
    if (missing.length) {
      const kept = join(tmpdir(), `kept-round-${round}`);
      cpSync(w.tmp, kept, { recursive: true, filter: notSocket });
      console.log(`round ${round}: the world, the hub's record and spool included, kept at ${kept}`);
    }
  }
  return missing.map(({ i }) => `round ${round} wt${i}`);
}

describe('kept record for #29.91fc3212, never to merge: a session of ten stopping at once that makes no claim', () => {
  for (let round = 1; round <= ROUNDS; round++) {
    it(`round ${round} of ${ROUNDS}: ten sessions in ten worktrees stop at once, and any with no claim has its hooks, record and world kept`, async () => {
      expect(await tenAtOnce(round), 'sessions whose stop made no claim, with their hooks, record and hub stderr printed above and their world kept').toEqual([]);
    }, 420_000);
  }
});
