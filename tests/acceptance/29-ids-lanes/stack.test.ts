import { afterEach, describe, expect, it } from 'vitest';
import { allEvents, cleanup, Inconclusive, Session, settle, stopHub, verdict, type Ev, type Hub } from '../29/h-d.ts';
import { BUDGET_MS, checkPath, draft, heldAt, laneWorld, lockedAt, replyText, runsFor, SECOND, shownRuns, startLaneHub, verdictsFor, type CheckSpec } from './h.ts';

let hub: Hub | undefined;
afterEach(async () => {
  if (hub) await stopHub(hub);
  hub = undefined;
  await cleanup();
});

const journey: CheckSpec = { name: 'journey-cart', text: 'a shopper sees the cart total on the checkout page', sleep_s: 4, depth: 'journey' };
const lint: CheckSpec = { name: 'lint', text: 'the cart module lints clean', sleep_s: 1, expected_ms: 1000 };
const WARM = 'Show the cart total on the checkout page';
const SRC_ONLY = 'Round the cart total to cents on the checkout page';
const LOCKFILE = 'Upgrade the money library and keep the cart total on the checkout page';

const stepsOf = (e: Ev): { step: string; status: string; ms: number }[] => (Array.isArray(e.data.steps) ? e.data.steps as { step: string; status: string; ms: number }[] : []);

describe('#29.49f59aaa a journey in the fast lane on a warm stack, and in the slow lane from the start when its stack must install, migrate and seed again', () => {
  it('#29.49f59aaa a claim changing only src/cart.ts runs the journey in the fast lane, its verdict in the reply; one that also changes package-lock.json runs it in the slow lane, the reply saying "1 check running · about 2 min"', async (ctx) => {
    await verdict(ctx, async () => {
      const checks = [lint, journey];
      const w = laneWorld({ checks, drafts: [WARM, SRC_ONLY, LOCKFILE].map((p) => draft(p, checks)), env: { app_sleep_s: 2, install_s: 30, migrate_s: 30, seed_s: 30 } });
      hub = await startLaneHub(w);

      const first = new Session(w);
      await first.start();
      await first.typed(WARM);
      await lockedAt(hub, 1);
      await first.edit('src/cart.ts', 'a + b, 0', 'a + b, 0 + 0');
      const warmStop = await first.stop('Done.');
      const warmHeld = await heldAt(hub, first, warmStop, 1, 90_000);
      let events = await settle(hub, (ev) => runsFor(ev, warmHeld.claim).some((r) => r.check === checkPath(journey) && r.outcome !== null), 240_000);
      const warmRun = runsFor(events, warmHeld.claim).find((r) => r.check === checkPath(journey) && r.outcome !== null);
      if (warmRun?.outcome !== 'passed') throw Error(`BLOCKED: the warm-up journey must pass to give the stack and the journey their recorded times: ${shownRuns(runsFor(events, warmHeld.claim))}`);
      const served = events.filter((e) => e.kind === 'stack.served');
      const ranMs = served.flatMap(stepsOf).filter((s) => s.status === 'ran' && ['install', 'migrate', 'seed'].includes(s.step)).reduce((n, s) => n + s.ms, 0);
      if (ranMs < 85 * SECOND) throw Error(`BLOCKED: the warm-up's install, migrate and seed steps must have run for about 90 s together; the record has ${ranMs} ms: ${JSON.stringify(served.map((e) => stepsOf(e)))}`);

      const second = new Session(w);
      await second.start();
      await second.typed(SRC_ONLY);
      await lockedAt(hub, 2);
      await second.edit('src/cart.ts', 'a + b, 0 + 0', 'a + b, 0 + 0 + 0');
      const srcStop = await second.stop('Done.');
      const srcHeld = await heldAt(hub, second, srcStop, 1, 90_000);
      if (srcHeld.snapshot_start > 2 * SECOND) throw new Inconclusive(`the claim's snapshot and checkout took ${srcHeld.snapshot_start} ms, past the 2 s this scenario needs (the criterion's is 1 s)`);
      events = await allEvents(hub);
      const srcRuns = runsFor(events, srcHeld.claim);
      const srcJourney = srcRuns.filter((r) => r.check === checkPath(journey) && r.commit !== w.base);
      expect(srcJourney.map((r) => r.lane), `with only src/cart.ts changed, the warm stack needs only its per-run part, so ${checkPath(journey)} must run in the fast lane: ${shownRuns(srcRuns)}`).toEqual(['fast']);
      const srcVerdict = verdictsFor(events, srcHeld.claim).filter((v) => v.ts <= srcHeld.ts + SECOND && v.requirements.some((r) => r.check === checkPath(journey) && r.outcome !== 'pending')).at(-1);
      expect(srcVerdict, `the journey's verdict must be in the hold's reply: verdicts by the reply ${JSON.stringify(verdictsFor(events, srcHeld.claim))}, reply at ${srcHeld.ts}; ${shownRuns(srcRuns)}`).toBeDefined();
      const srcReply = replyText(srcStop);
      expect(srcReply, `the hold's reply carries the verdict, with no check left running: ${JSON.stringify(srcReply)}`).not.toMatch(/\d+ checks? running/);

      const third = new Session(w);
      await third.start();
      await third.typed(LOCKFILE);
      await lockedAt(hub, 3);
      await third.edit('src/cart.ts', 'a + b, 0 + 0 + 0', 'a + b, 0 + 0 + 0 + 0');
      await third.edit('package-lock.json', '"version": "1.0.0"\n    }\n  }', '"version": "1.0.1"\n    }\n  }');
      const lockStop = await third.stop('Done.');
      const lockHeld = await heldAt(hub, third, lockStop, 1, 90_000);
      if (lockHeld.snapshot_start > 2 * SECOND) throw new Inconclusive(`the claim's snapshot and checkout took ${lockHeld.snapshot_start} ms, past the 2 s this scenario needs (the criterion's is 1 s)`);
      events = await allEvents(hub);
      const lockRuns = runsFor(events, lockHeld.claim);
      expect(lockRuns.filter((r) => r.check === checkPath(journey) && r.lane === 'fast').map((r) => r.run), `${checkPath(journey)}'s stack must install, migrate and seed again, about 90 s, so it must run in the slow lane from the start: ${shownRuns(lockRuns)}`).toEqual([]);
      expect(lockHeld.total, `the hold's reply must come when lint ends, not when the hold does: it held ${lockHeld.total} ms (${checkPath(journey)}; ${shownRuns(lockRuns)})`).toBeLessThan(BUDGET_MS);
      const lockReply = replyText(lockStop);
      expect(lockReply, `the reply must name the journey still to run with its expected time, its stack's start included (${checkPath(journey)}): ${JSON.stringify(lockReply)}`).toContain('1 check running · about 2 min');
    });
  }, 600_000);
});
