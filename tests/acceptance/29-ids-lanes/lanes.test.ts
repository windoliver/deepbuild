// #29's fast lane inside the per-stop budget and the slow lane, through a running hub (README): each test types a
// prompt whose handed definition lists the checks, the agent edits the repo through Claude Code's hooks, and its Stop
// goes through the real deep-hook to the hub, whose gate runner (packages/hub/src/gate-runner.ts, constructed in
// core.ts with the 10 s budget and the 60 s hold) admits the checks and holds the stop. Everything is read back from
// the reply deep-hook gives Claude Code and from the hub's record: run.started (each run's lane), run.finished,
// stop.held (the hold from deep-hook's stamp to the reply) and verdict.made.
import { afterEach, describe, expect, it } from 'vitest';
import { allEvents, cleanup, Inconclusive, Session, settle, stopHub, verdict, type Hub } from '../29/h-d.ts';
import { BUDGET_MS, checkPath, draft, fastChecks, heldAt, laneWorld, replyText, runsFor, SECOND, shownRuns, startLaneHub, verdictsFor, type CheckSpec, type EnvSpec } from './h.ts';

let hub: Hub | undefined;
afterEach(async () => {
  if (hub) await stopHub(hub);
  hub = undefined;
  await cleanup();
});

/** One session: the prompt, an edit to each file given, and the stop. Returns the session, the stop's run and the hub's reading of it. */
async function oneStop(o: { prompt: string; checks: CheckSpec[]; edits: [string, string, string][]; env?: EnvSpec }) {
  const w = laneWorld({ checks: o.checks, drafts: [draft(o.prompt, o.checks)], ...(o.env ? { env: o.env } : {}) });
  hub = await startLaneHub(w);
  const s = new Session(w);
  await s.start();
  await s.typed(o.prompt);
  for (const [file, from, to] of o.edits) await s.edit(file, from, to);
  const stopped = await s.stop('Done.');
  const held = await heldAt(hub, s);
  return { w, s, stopped, held, reply: replyText(stopped) };
}

describe('#29.15a8ada5 a slow check leaves the claim pending and delivers its verdict when done', () => {
  // lint fits the 10 s budget; the 15 s check whose drafted time is 15 s doesn't, so it runs in the slow lane.
  const lint: CheckSpec = { name: 'lint', text: 'the cart module lints clean', sleep_s: 1, expected_ms: 1000 };
  const total: CheckSpec = { name: 'cart-total', text: 'the cart total counts every line', sleep_s: 15, expected_ms: 15_000, fails: 'cart total: expected 1800, got 1700' };

  it('#29.15a8ada5 the stop replies with the claim pending before the slow check ends, and its FAIL is recorded and delivered once it lands', async (ctx) => {
    await verdict(ctx, async () => {
      const { w, s, held, reply } = await oneStop({ prompt: 'Make the cart total count every line', checks: [lint, total], edits: [['src/cart.ts', 'a + b, 0', 'a + b, 0 + 0']] });
      if (held.snapshot_start > 2 * SECOND) throw new Inconclusive(`the claim's snapshot and checkout took ${held.snapshot_start} ms, past the 2 s this scenario needs for lint to fit the budget`);
      let events = await allEvents(hub!);
      const at = runsFor(events, held.claim);
      // Pending at the reply: the slow check's run hadn't ended, the line says done with checks still to come, and no verdict was sent back.
      expect(held.total, `the stop must reply once lint ends, well before the 15 s check could; it held ${held.total} ms (${shownRuns(at)})`).toBeLessThan(BUDGET_MS);
      expect(at.filter((r) => r.check === checkPath(total) && r.lane === 'fast').map((r) => r.run), `${checkPath(total)} doesn't fit the budget, so it must not run in the fast lane: ${shownRuns(at)}`).toEqual([]);
      const endedBefore = at.find((r) => r.check === checkPath(total) && r.ended !== null && r.ended <= held.ts);
      expect(endedBefore, `the claim must still be pending at the reply, yet ${checkPath(total)} had ended: ${shownRuns(at)}`).toBeUndefined();
      expect(reply, `the stop's reply must leave the claim pending ("says done"), not carry a verdict: ${JSON.stringify(reply)}`).toMatch(/says done/);
      expect(reply, `the stop's reply must not send the claim back before its slow check ends: ${JSON.stringify(reply)}`).not.toMatch(/sent back|FAIL/);
      // Delivered when done: the slow check runs, its FAIL is the claim's verdict, made after the run ended.
      events = await settle(hub!, (ev) => verdictsFor(ev, held.claim).some((v) => v.outcome === 'FAIL'), 90_000);
      const runs = runsFor(events, held.claim).filter((r) => r.check === checkPath(total));
      const failed = verdictsFor(events, held.claim).find((v) => v.outcome === 'FAIL');
      expect(runs.some((r) => r.lane === 'slow' && r.outcome === 'failed'), `${checkPath(total)} must run in the slow lane after the reply and fail: ${shownRuns(runs)}`).toBe(true);
      expect(failed, `the claim's verdict must be made once the slow check lands: verdicts ${JSON.stringify(verdictsFor(events, held.claim))}`).toBeDefined();
      const end = Math.max(...runs.filter((r) => r.ended !== null).map((r) => r.ended!));
      expect(failed!.ts, `the FAIL is the slow check's, so it is made once that run ended (${end}), not before`).toBeGreaterThanOrEqual(end);
      expect(failed!.requirements.find((r) => r.check === checkPath(total))?.outcome, `the verdict must count the slow check's requirement as failed: ${JSON.stringify(failed)}`).toBe('FAIL');
      // ...and it reaches the session: at its next prompt the agent is told the claim's verdict, naming the slow check.
      const next = await s.typed('why does the cart total skip a line?');
      const told = replyText(next);
      expect(told, `the session's next prompt must carry the slow check's verdict, naming ${checkPath(total)}: ${JSON.stringify(told)}`).toContain(checkPath(total));
      expect(told, `the verdict delivered at the next prompt must be the FAIL: ${JSON.stringify(told)}`).toMatch(/sent back|FAIL/);
      void w;
    });
  }, 240_000);
});

describe('#29.4cf8cbdb one hold reply, after both fast-lane checks end, carrying the verdict as it stands then', () => {
  // Both fit the 10 s budget on their own slot: one fails at 2 s, the other passes at 8 s.
  const expiry: CheckSpec = { name: 'expiry', text: 'an expired token is rejected', sleep_s: 2, expected_ms: 2000, on_base: 'fails', fails: 'expired token accepted with status 200' };
  const format: CheckSpec = { name: 'format', text: 'the token check keeps its error format', sleep_s: 8, expected_ms: 8000 };

  it('#29.4cf8cbdb the reply comes after the 8 s check ends, with both checks counted in the verdict it carries', async (ctx) => {
    await verdict(ctx, async () => {
      const { w, stopped, held, reply } = await oneStop({ prompt: 'Make the cart reject expired tokens', checks: [expiry, format], edits: [['src/cart.ts', 'a + b, 0', 'a + b, 0 + 0']] });
      if (held.snapshot_start > 2 * SECOND) throw new Inconclusive(`the claim's snapshot and checkout took ${held.snapshot_start} ms, past the 2 s this scenario needs for the 8 s check to fit the budget`);
      const events = await allEvents(hub!);
      const runs = runsFor(events, held.claim);
      expect(fastChecks(runs, w.base), `both checks fit the budget, so both run in the fast lane: ${shownRuns(runs)}`).toEqual([checkPath(expiry), checkPath(format)].sort());
      const second = runs.find((r) => r.check === checkPath(format) && r.lane === 'fast');
      // One reply: deep-hook's Stop returned once, and the stop recorded one hold.
      expect(events.filter((e) => e.kind === 'stop.held' && e.data?.claim === held.claim).length, 'the stop gets one hold reply').toBe(1);
      expect(held.total, `the hold must reply after the second check ends at 8 s, not when the first verdict is made at 2 s: it replied at ${held.total} ms (${shownRuns(runs)})`).toBeGreaterThanOrEqual(8 * SECOND);
      expect(second?.ended !== null && second!.ended! <= held.ts, `the 8 s check must have ended by the reply: ${shownRuns(runs)}, reply at ${held.ts}`).toBe(true);
      // The verdict as it stands then: the newest verdict by the reply counts both checks, the FAIL and the pass.
      const standing = verdictsFor(events, held.claim).filter((v) => v.ts <= held.ts + SECOND).at(-1);
      const byCheck = Object.fromEntries((standing?.requirements ?? []).map((r) => [r.check, r.outcome]));
      expect(byCheck, `the verdict the reply carries must count both checks: ${JSON.stringify(standing)}`).toEqual({ [checkPath(expiry)]: 'FAIL', [checkPath(format)]: 'PASS' });
      expect(reply, `the reply must carry the FAIL, naming ${checkPath(expiry)}: ${JSON.stringify(reply)}`).toMatch(/sent back/);
      expect(reply, `the reply must name the failing check: ${JSON.stringify(reply)}`).toContain(checkPath(expiry));
      expect(reply, `with both checks ended, the reply's line counts none as still running: ${JSON.stringify(reply)}`).not.toMatch(/\d+ checks? running/);
      void stopped;
    });
  }, 180_000);
});

describe('#29.56a1a6f6 a check whose last clean runs took 70 s runs in the slow lane from the start', () => {
  const lint: CheckSpec = { name: 'lint', text: 'the cart module lints clean', sleep_s: 1, expected_ms: 1000 };
  const e2e: CheckSpec = { name: 'checkout-e2e', text: 'checking out a cart charges its total', sleep_s: 70, expected_ms: 70_000 };

  it('#29.56a1a6f6 the reply comes when lint ends, saying "1 check running · about 1 min"', async (ctx) => {
    await verdict(ctx, async () => {
      const { held, reply } = await oneStop({ prompt: 'Charge the cart total at checkout', checks: [lint, e2e], edits: [['src/cart.ts', 'a + b, 0', 'a + b, 0 + 0']] });
      if (held.snapshot_start > 2 * SECOND) throw new Inconclusive(`the claim's snapshot and checkout took ${held.snapshot_start} ms, past the 2 s this scenario needs for lint to fit the budget`);
      const runs = runsFor(await allEvents(hub!), held.claim);
      expect(runs.filter((r) => r.check === checkPath(e2e) && r.lane === 'fast').map((r) => r.run), `${checkPath(e2e)} takes 70 s, so it must never run in the fast lane: ${shownRuns(runs)}`).toEqual([]);
      expect(held.total, `the reply must come when lint ends, not wait for ${checkPath(e2e)}: it held ${held.total} ms (${shownRuns(runs)})`).toBeLessThan(BUDGET_MS);
      expect(reply, `the reply's line must name the slow check with its expected time: ${JSON.stringify(reply)}`).toContain('1 check running · about 1 min');
    });
  }, 180_000);
});

describe('#29.3d25250a the five-check stop on #42: the on_base: fails check first, then lint and typecheck', () => {
  // The definition's order, with the on_base: fails check last, as the criterion lists them.
  const lint: CheckSpec = { name: 'lint', text: 'the receipt module lints clean', sleep_s: 2, expected_ms: 2000 };
  const typecheck: CheckSpec = { name: 'typecheck', text: 'the receipt module typechecks', sleep_s: 3, expected_ms: 3000 };
  const unit: CheckSpec = { name: 'unit', text: 'the receipt unit tests pass', sleep_s: 5, expected_ms: 5000 };
  const journey: CheckSpec = { name: 'journey', text: 'a shopper sees the receipt after checkout', sleep_s: 9, expected_ms: 9000, depth: 'journey' };
  const receipt: CheckSpec = {
    name: 'receipt', text: 'the receipt shows $18.01', sleep_s: 7, expected_ms: 7000, on_base: 'fails',
    passWhen: { file: 'src/receipt.ts', text: '$18.01', why: 'the receipt shows $18.00, not $18.01' },
  };
  const checks = [lint, typecheck, unit, journey, receipt];
  const env: EnvSpec = { app_sleep_s: 0 };
  const fastSet = [checkPath(receipt), checkPath(lint), checkPath(typecheck)].sort();
  const PROMPT = 'Show the receipt total with tax for #42';

  it('#29.3d25250a admits the on_base: fails check, lint and typecheck; its FAIL is in the reply at about 8 s; unit and the journey go to the slow lane', async (ctx) => {
    await verdict(ctx, async () => {
      // The agent's change leaves the receipt at $18.00, so the on_base: fails check fails.
      const { w, held, reply } = await oneStop({ prompt: PROMPT, checks, env, edits: [['src/cart.ts', 'a + b, 0', 'a + b, 0 + 0']] });
      if (held.snapshot_start > 2 * SECOND) throw new Inconclusive(`the claim's snapshot and checkout took ${held.snapshot_start} ms, past the 2 s this scenario needs (the criterion's is 1 s)`);
      const runs = runsFor(await allEvents(hub!), held.claim);
      const fast = fastChecks(runs, w.base);
      for (const c of [unit, journey]) expect(fast, `${checkPath(c)} would end past the 10 s budget, so it must go to the slow lane, not the fast: ${shownRuns(runs)}`).not.toContain(checkPath(c));
      for (const c of [receipt, lint, typecheck]) expect(fast, `${checkPath(c)} fits the budget behind the checks admitted before it, so it must run in the fast lane: ${shownRuns(runs)}`).toContain(checkPath(c));
      expect(fast, `the fast lane must be the on_base: fails check, lint and typecheck: ${shownRuns(runs)}`).toEqual(fastSet);
      expect(held.budget_cost.sort(), `the stop records unit and the journey as the checks the budget left to the slow lane that the hold alone would have run: ${JSON.stringify(held)}`).toEqual([checkPath(unit), checkPath(journey)].sort());
      expect(held.total, `the hold must reply once the on_base: fails check ends, about 8 s from the stop, not hold to 17 s: it held ${held.total} ms`).toBeLessThan(12 * SECOND);
      expect(held.total, `the hold must wait for the on_base: fails check's FAIL: it held ${held.total} ms`).toBeGreaterThanOrEqual(7 * SECOND);
      expect(reply, `the hold's reply must carry the FAIL of ${checkPath(receipt)}: ${JSON.stringify(reply)}`).toMatch(/sent back/);
      expect(reply, `the hold's reply must name the failing check ${checkPath(receipt)}: ${JSON.stringify(reply)}`).toContain(checkPath(receipt));
    });
  }, 180_000);

  it('#29.3d25250a its green twin, whose reply ends the turn, starts unit and the journey once the hold replies, and ends PASS', async (ctx) => {
    await verdict(ctx, async () => {
      const { w, held, reply } = await oneStop({ prompt: PROMPT, checks, env, edits: [['src/receipt.ts', '$18.00', '$18.01']] });
      if (held.snapshot_start > 2 * SECOND) throw new Inconclusive(`the claim's snapshot and checkout took ${held.snapshot_start} ms, past the 2 s this scenario needs (the criterion's is 1 s)`);
      let runs = runsFor(await allEvents(hub!), held.claim);
      expect(fastChecks(runs, w.base), `the green stop admits the same three checks: ${shownRuns(runs)}`).toEqual(fastSet);
      expect(reply, `the green stop isn't sent back: ${JSON.stringify(reply)}`).not.toMatch(/sent back/);
      const events = await settle(hub!, (ev) => {
        const rs = runsFor(ev, held.claim);
        return [unit, journey].every((c) => rs.some((r) => r.check === checkPath(c) && r.outcome !== null)) && verdictsFor(ev, held.claim).some((v) => v.outcome !== 'pending');
      }, 150_000);
      runs = runsFor(events, held.claim);
      for (const c of [unit, journey]) {
        const own = runs.filter((r) => r.check === checkPath(c) && r.commit !== w.base);
        expect(own.length, `${checkPath(c)} must run once the hold replies: ${shownRuns(runs)}`).toBeGreaterThan(0);
        for (const r of own) {
          expect(r.lane, `${checkPath(c)} runs in the slow lane: ${shownRuns(runs)}`).toBe('slow');
          expect(r.started, `${checkPath(c)} starts once the hold replies (${held.ts}), never beside the fast lane: ${shownRuns(runs)}`).toBeGreaterThanOrEqual(held.ts);
        }
      }
      // Once every check has ended, the verdict is the one every order gives: each requirement passes.
      const last = verdictsFor(events, held.claim).at(-1);
      expect(last?.outcome, `once every check has ended the claim is PASS: ${JSON.stringify(last)}`).toBe('PASS');
      expect(Object.fromEntries(last!.requirements.map((r) => [r.check, r.outcome])), `every requirement passes once every check has ended: ${JSON.stringify(last)}`).toEqual(Object.fromEntries(checks.map((c) => [checkPath(c), 'PASS'])));
    });
  }, 240_000);
});
