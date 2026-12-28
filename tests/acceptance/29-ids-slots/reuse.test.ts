// #29, the slots group (README): a claim on unchanged sources reuses the last verdict, an agent's full suite on inputs
// unchanged since the last verdict gets that verdict instead of running, and a verdict whose runs' evidence retention
// removed is never reused. Through a real hub, Claude Code sessions driven through the real deep-hook, and the hub's
// own retention pass (`hub.maintain`) on its own clock (`test.clock`, DEEP_HUB_TEST_CLOCK_STEPS=1).
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { allEvents, BEHAVIOR, cleanup, control, MALFORMED, said, stopHub, type Ev, type Hub } from '../29/h-d.ts';
import { claimsOf, DAY, draft, finishedOf, runsFor, ShellSession, slotWorld, startHubWith, suiteLog, until, verdictOf, SLOT_CHECK, type SlotWorld } from './h-slots.ts';

afterEach(cleanup);

const HUB_ENV = { DEEP_HUB_TEST_CORES: '4', DEEP_HUB_TEST_MEM_MB: '64000' };
const ORIGINAL = 'return token.exp > 0;';
const CHANGED = 'return token.exp > Date.now() / 1000;';
const TRIED = 'return token.exp > Date.now() / 1000 + 1;';

/** Turn 1: the agent changes src/auth.ts and stops; the claim, its check's run and its verdict. */
async function firstClaim(hub: Hub, s: ShellSession): Promise<{ claim: string; run: Ev; verdict: Ev; events: Ev[] }> {
  await s.start();
  await s.typed(BEHAVIOR);
  await s.read('src/auth.ts');
  await s.edit('src/auth.ts', ORIGINAL, CHANGED);
  await s.stop();
  const events = await until(hub, (ev) => claimsOf(ev, s).some((c) => verdictOf(ev, c) !== undefined), 180_000);
  const claim = claimsOf(events, s).find((c) => verdictOf(events, c) !== undefined);
  expect(claim, `the first stop, after work, must make a claim that gets a verdict: the session's claims ${JSON.stringify(claimsOf(events, s))}`).toBeDefined();
  const run = runsFor(events, claim!, SLOT_CHECK).find((r) => finishedOf(events, String(r.data.run)));
  expect(run, `the first claim ${claim} must run ${SLOT_CHECK}: it ran ${JSON.stringify(events.filter((e) => e.kind === 'run.started' && e.data?.claim === claim).map((e) => e.data))}`).toBeDefined();
  return { claim: claim!, run: run!, verdict: verdictOf(events, claim!)!, events };
}
/** Turn 2: a new prompt; the agent edits src/auth.ts and puts it back, so the tree is the first claim's, and stops. */
async function sameTree(hub: Hub, s: ShellSession): Promise<{ claims: string[]; events: Ev[] }> {
  const before = (await allEvents(hub)).at(-1)?.log_pos ?? 0;
  await s.typed(MALFORMED);
  await s.edit('src/auth.ts', CHANGED, TRIED);
  await s.edit('src/auth.ts', TRIED, CHANGED);
  await s.stop();
  const events = await until(hub, (ev) => { const cs = claimsOf(ev, s, before); return cs.length > 0 && cs.every((c) => verdictOf(ev, c) !== undefined); }, 180_000);
  const claims = claimsOf(events, s, before);
  expect(claims.length, 'the second stop did work (two edits), so it must make a claim').toBeGreaterThan(0);
  for (const c of claims) expect(verdictOf(events, c), `the claim ${c} on unchanged sources must get a verdict`).toBeDefined();
  return { claims, events };
}
const world = (): SlotWorld => slotWorld({ drafts: [draft(BEHAVIOR), draft(MALFORMED)] });

describe('#29.c1393f6a a claim on unchanged sources reuses the last verdict instead of running again', () => {
  it('#29.c1393f6a a second claim whose tree is the first claim\'s starts no run of its check and gets the first claim\'s verdict', async () => {
    const w = world();
    const hub = await startHubWith(w, HUB_ENV);
    try {
      const s = new ShellSession(w);
      const first = await firstClaim(hub, s);
      const { claims, events } = await sameTree(hub, s);
      for (const c of claims) {
        const again = runsFor(events, c, SLOT_CHECK);
        expect(again.length, `${c} is on the sources ${first.claim} was judged on, so ${SLOT_CHECK} must not run again; it ran ${again.map((r) => r.data.run).join(', ')}`).toBe(0);
        expect(verdictOf(events, c)!.data.outcome, `${c} must get ${first.claim}'s verdict: ${said(verdictOf(events, c))}`).toBe(first.verdict.data.outcome);
      }
    } finally {
      await stopHub(hub);
    }
  }, 600_000);
});

describe('#29.9eedab5e a claim on unchanged sources whose last verdict\'s evidence retention removed runs its checks again', () => {
  it('#29.9eedab5e once the hub\'s retention pass removed the first claim\'s run output, a claim on the same tree runs the check again and is judged on its own run, the old verdict left as it was', async () => {
    const w = world();
    const hub = await startHubWith(w, { ...HUB_ENV, DEEP_HUB_TEST_CLOCK_STEPS: '1' });
    try {
      const s = new ShellSession(w);
      const first = await firstClaim(hub, s);
      const output = (finishedOf(first.events, String(first.run.data.run))?.data.evidence ?? []) as string[];
      // The run's output is past its 30 days and no verdict or decision cites it: the hub's retention pass removes it.
      await control(hub, 'test.clock', { advance_ms: 31 * DAY });
      await control(hub, 'hub.maintain', {}, 180_000);
      const kept = await allEvents(hub);
      const removed = kept.filter((e) => e.kind === 'evidence.removed' && output.includes(String(e.data?.sha256)));
      if (!removed.length) throw Error(`BLOCKED: the retention pass removed none of ${first.run.data.run}'s output (${JSON.stringify(output)}); it removed ${JSON.stringify(kept.filter((e) => e.kind === 'evidence.removed').map((e) => e.data.sha256))}`);
      const { claims, events } = await sameTree(hub, s);
      for (const c of claims) {
        const again = runsFor(events, c, SLOT_CHECK);
        expect(again.length, `${first.claim}'s runs were removed by retention, so ${c} on the same tree must run ${SLOT_CHECK} again instead of reusing ${said(first.verdict)}`).toBeGreaterThan(0);
        const ended = again.map((r) => finishedOf(events, String(r.data.run))).filter((e): e is Ev => e !== undefined);
        const verdict = verdictOf(events, c)!;
        expect(ended.length > 0 && ended.every((e) => e.log_pos < verdict.log_pos), `${c}'s verdict must be made on its own run, after it ended: runs ${JSON.stringify(ended.map((e) => e.data.run))}, ${said(verdict)}`).toBe(true);
      }
      expect(events.find((e) => e.id === first.verdict.id)?.data.outcome, `${first.claim}'s old verdict stays in the record as it was`).toBe(first.verdict.data.outcome);
    } finally {
      await stopHub(hub);
    }
  }, 600_000);
});

describe('#29.45ec06eb an agent\'s full build or e2e suite whose inputs haven\'t changed since the last verdict gets that verdict instead of running again', () => {
  it('#29.45ec06eb after a verdict on the suite the agent ran, the same `npm test` on unchanged inputs is answered with that verdict and the suite never runs a second time', async () => {
    // The definition's check is the agent's own suite: `npm test`, as the drafted check's command.
    const w = slotWorld({ drafts: [draft(BEHAVIOR, SLOT_CHECK, { command: 'npm test' }), draft(MALFORMED, SLOT_CHECK, { command: 'npm test' })] });
    const hub = await startHubWith(w, HUB_ENV);
    const log = join(w.tmp, 'suite.log');
    try {
      const s = new ShellSession(w);
      await s.start();
      await s.typed(BEHAVIOR);
      await s.read('src/auth.ts');
      await s.edit('src/auth.ts', ORIGINAL, CHANGED);
      const ran = await s.bash('npm test', { env: { SUITE_LOG: log, SUITE_TAG: 'first' } });
      expect(ran.allowed && ran.result?.code === 0, `the agent's first \`npm test\` must run: ${ran.before.stdout}${ran.before.stderr} ${ran.result?.stderr ?? ''}`).toBe(true);
      await s.stop();
      const events = await until(hub, (ev) => claimsOf(ev, s).some((c) => verdictOf(ev, c) !== undefined), 180_000);
      const claim = claimsOf(events, s).find((c) => verdictOf(events, c) !== undefined);
      expect(claim, 'the stop after work must make a claim that gets a verdict').toBeDefined();
      const verdict = verdictOf(events, claim!)!;
      // Turn 2: nothing changed since the verdict; the agent runs its whole suite again.
      await s.typed(MALFORMED);
      const again = await s.bash('npm test', { env: { SUITE_LOG: log, SUITE_TAG: 'again' } });
      const starts = suiteLog(log).filter((l) => l.at === 'start').map((l) => l.tag);
      expect(starts, `the inputs haven't changed since ${verdict.data.verdict ?? claim}, so the suite must not run again; it ran ${starts.join(', ')} (the call ran \`${again.command ?? 'nothing'}\`)`).toEqual(['first']);
      const told = `${again.before.stdout}\n${again.before.stderr}\n${again.result?.stdout ?? ''}\n${again.result?.stderr ?? ''}`;
      expect(told, `the agent must get the last verdict, ${String(verdict.data.outcome)}, in its call's answer: ${told.slice(0, 800)}`).toContain(String(verdict.data.outcome));
    } finally {
      await stopHub(hub);
    }
  }, 600_000);
});
