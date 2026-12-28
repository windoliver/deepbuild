// #29, the slots group (README): at most half the cores run checks however many worktrees claim at once, and an
// agent's full test suite waits for a `cpu.slot` lease in the hub's lease table, under its session, through the repo's
// lease script where there is one, with the machine's load recorded when it fails. Everything runs through a real hub
// (`deep hub run`), Claude Code sessions driven through the real deep-hook, and the real `deep lease`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BEHAVIOR, cleanup, stopHub, type Ev } from '../29/h-d.ts';
import {
  claimsOf, draft, finishedOf, holderOf, maxOverlap, runsFor, ShellSession, slotLeases, slotWorld, startHubWith, suiteAt, suiteLog, until, worktree, SLOT_CHECK,
} from './h-slots.ts';

afterEach(cleanup);

/** Four cores, so check slots are 2; the `mem` pool large enough that memory never decides who waits. */
const HUB_ENV = { DEEP_HUB_TEST_CORES: '4', DEEP_HUB_TEST_MEM_MB: '64000' };
const LIMIT = 2;
/** Each check run's span on the hub's clock: run.started (as the runs service writes it, naming its host) to run.finished. */
const checkRuns = (events: readonly Ev[]) => events.filter((e) => e.kind === 'run.started' && typeof e.data?.host === 'string').map((e) => {
  const end = finishedOf(events, String(e.data.run));
  return { run: String(e.data.run), claim: String(e.data.claim), from: e.ts, to: end ? end.ts : Infinity };
});

describe('#29.91fc3212 ten worktrees claiming at once never exceed the concurrency limit', () => {
  it('#29.91fc3212 ten sessions, each in its own worktree, stop at once: at most half the cores run checks at any instant, and every claim still runs its check', async () => {
    const w = slotWorld({ drafts: [draft(BEHAVIOR)], checkSeconds: 3 });
    const hub = await startHubWith(w, HUB_ENV);
    try {
      const sessions = Array.from({ length: 10 }, (_, i) => new ShellSession(worktree(w, `wt${i}`)));
      // Each worktree changes the file its check reads differently, so no claim's result is another's.
      await Promise.all(sessions.map(async (s, i) => {
        await s.start();
        await s.typed(BEHAVIOR);
        await s.read('src/auth.ts');
        await s.edit('src/auth.ts', 'return token.exp > 0;', `return token.exp > ${i + 1};`);
      }));
      await Promise.all(sessions.map((s) => s.stop()));
      const ran = (events: Ev[]) => sessions.every((s) => claimsOf(events, s).some((c) => runsFor(events, c, SLOT_CHECK).some((r) => finishedOf(events, String(r.data.run)))));
      const events = await until(hub, ran, 300_000);
      for (const [i, s] of sessions.entries()) {
        const claims = claimsOf(events, s);
        expect(claims.length, `the session in wt${i} stopped after work, so its stop must make a claim`).toBeGreaterThan(0);
        expect(claims.some((c) => runsFor(events, c, SLOT_CHECK).some((r) => finishedOf(events, String(r.data.run)))), `the claim of the session in wt${i} must run ${SLOT_CHECK} to its end: a limit that drops runs proves nothing`).toBe(true);
      }
      const runs = checkRuns(events);
      const most = maxOverlap(runs.map((r) => [r.from, r.to]));
      expect(most, `at most half of the 4 cores (${LIMIT}) may run checks at once; ${most} ran at once: ${JSON.stringify(runs)}`).toBeLessThanOrEqual(LIMIT);
      const slots = slotLeases(events);
      const held = maxOverlap(slots.map((l) => [l.from, l.to]));
      expect(held, `the lease table may hold at most ${LIMIT} cpu.slot leases at once; it held ${held}: ${JSON.stringify(slots)}`).toBeLessThanOrEqual(LIMIT);
      // Each run held its slot from the kernel's table, under the session whose claim it ran for.
      for (const r of runs) {
        const owner = sessions.find((s) => claimsOf(events, s).includes(r.claim));
        const lease = events.find((e) => e.kind === 'lease.acquired' && e.data?.resource?.kind === 'cpu.slot' && e.data?.run === r.run);
        expect(lease, `the check run ${r.run} of ${r.claim} must hold a cpu.slot lease from the hub's lease table`).toBeDefined();
        if (owner) expect(lease!.data.holder, `${r.run}'s cpu.slot must be held under its claim's session`).toBe(holderOf(owner));
      }
    } finally {
      await stopHub(hub);
    }
  }, 600_000);
});

describe('#29.ef5d347f an agent\'s full build or e2e suite waits for a cpu.slot lease, shown in the hub\'s lease table under its session', () => {
  it('#29.ef5d347f a session\'s `npm test` waits while another session\'s suite holds the slot heavy commands may take, and the slot it then holds shows in the lease table under its session for as long as its suite runs', async () => {
    const w = slotWorld({ drafts: [draft(BEHAVIOR)] });
    const hub = await startHubWith(w, HUB_ENV);
    const log = join(w.tmp, 'suite.log');
    try {
      const a = new ShellSession(worktree(w, 'wta'));
      const b = new ShellSession(worktree(w, 'wtb'));
      for (const s of [a, b]) { await s.start(); await s.typed(BEHAVIOR); }
      // B's suite starts first and runs 4 s; A asks while it runs.
      const first = b.bash('npm test', { env: { SUITE_LOG: log, SUITE_TAG: 'B', SUITE_MS: '4000' } });
      expect(await suiteAt(log, 'B', 'start'), 'the first session\'s `npm test` must start').toBe(true);
      const second = await a.bash('npm test', { env: { SUITE_LOG: log, SUITE_TAG: 'A', SUITE_MS: '1000' } });
      const other = await first;
      expect(other.allowed && second.allowed, `both calls must be let through (rewritten, not denied): ${other.before.stdout} / ${second.before.stdout}`).toBe(true);
      expect(second.result?.code, `A's suite must run to its end: ${second.result?.stderr}`).toBe(0);
      const lines = suiteLog(log);
      const at = (tag: string, what: 'start' | 'end') => lines.find((l) => l.tag === tag && l.at === what)?.ts ?? NaN;
      expect(at('A', 'start'), `A's suite must wait for the slot B's holds: A started at ${at('A', 'start')}, B ended at ${at('B', 'end')}`).toBeGreaterThanOrEqual(at('B', 'end'));
      const events = await until(hub, (ev) => slotLeases(ev).filter((l) => l.holder === holderOf(a) || l.holder === holderOf(b)).length >= 2 && slotLeases(ev).every((l) => l.to !== Infinity), 30_000);
      for (const [s, tag] of [[a, 'A'], [b, 'B']] as const) {
        const lease = slotLeases(events).find((l) => l.holder === holderOf(s));
        expect(lease, `${tag}'s \`npm test\` must hold a cpu.slot in the hub's lease table under its session ${holderOf(s)}; the table's cpu.slot leases: ${JSON.stringify(slotLeases(events))}`).toBeDefined();
        expect(lease!.from, `${tag}'s cpu.slot must be granted before its suite starts`).toBeLessThanOrEqual(at(tag, 'start'));
        expect(lease!.to, `${tag}'s cpu.slot must stay in the table until its suite ends`).toBeGreaterThanOrEqual(at(tag, 'end'));
      }
    } finally {
      await stopHub(hub);
    }
  }, 300_000);

  it('#29.ef5d347f in a repo with its own lease script, the agent\'s `npm test` runs through that script and holds a cpu.slot under its session', async () => {
    const w = slotWorld({ drafts: [draft(BEHAVIOR)], leaseScript: true });
    const hub = await startHubWith(w, HUB_ENV);
    const log = join(w.tmp, 'suite.log');
    const leased = join(w.tmp, 'lease.log');
    try {
      const s = new ShellSession(w);
      await s.start();
      await s.typed(BEHAVIOR);
      const call = await s.bash('npm test', { env: { SUITE_LOG: log, SUITE_TAG: 'S', LEASE_LOG: leased } });
      expect(call.allowed, `the call must be let through: ${call.before.stdout}${call.before.stderr}`).toBe(true);
      expect(suiteLog(log).some((l) => l.tag === 'S' && l.at === 'end'), `the suite must run: ${call.command} ended ${call.result?.code}: ${call.result?.stderr}`).toBe(true);
      let through = '';
      try { through = readFileSync(leased, 'utf8'); } catch { /* never ran */ }
      expect(through, `the repo's scripts/lease must be what runs the agent's \`npm test\`; the call ran \`${call.command}\``).toMatch(/npm test/);
      const events = await until(hub, (ev) => slotLeases(ev).some((l) => l.holder === holderOf(s) && l.to !== Infinity), 30_000);
      expect(slotLeases(events).some((l) => l.holder === holderOf(s)), `the suite must hold a cpu.slot in the hub's lease table under ${holderOf(s)}: ${JSON.stringify(slotLeases(events))}`).toBe(true);
    } finally {
      await stopHub(hub);
    }
  }, 300_000);

  it('#29.ef5d347f an agent\'s suite whose timing test fails leaves the machine\'s load in the record beside its run', async () => {
    const w = slotWorld({ drafts: [draft(BEHAVIOR)] });
    const hub = await startHubWith(w, HUB_ENV);
    const log = join(w.tmp, 'suite.log');
    try {
      const s = new ShellSession(w);
      await s.start();
      await s.typed(BEHAVIOR);
      const call = await s.bash('npm test', { env: { SUITE_LOG: log, SUITE_TAG: 'T', SUITE_EXIT: '1' } });
      expect(call.allowed, `the call must be let through: ${call.before.stdout}${call.before.stderr}`).toBe(true);
      expect(call.result?.code, 'the suite\'s timing test fails, so `npm test` ends non-zero').not.toBe(0);
      const read = (ev: Ev[]) => ev.filter((e) => e.kind === 'session.reading' && e.session === s.id && /npm test/.test(String(e.data?.reading ?? '')));
      const events = await until(hub, (ev) => read(ev).length > 0, 30_000);
      const readings = read(events).map((e) => String(e.data.reading));
      expect(readings.length, `the failed suite's run must be recorded for its session: the session's readings are ${JSON.stringify(events.filter((e) => e.kind === 'session.reading' && e.session === s.id).map((e) => e.data))}`).toBeGreaterThan(0);
      expect(readings.some((r) => /\bload \d+(\.\d+)? on \d+ cores\b/.test(r)), `the failed run's record must carry the machine's load: ${JSON.stringify(readings)}`).toBe(true);
      expect(slotLeases(events).some((l) => l.holder === holderOf(s)), `the failed suite ran under a cpu.slot of its session: ${JSON.stringify(slotLeases(events))}`).toBe(true);
    } finally {
      await stopHub(hub);
    }
  }, 300_000);
});
