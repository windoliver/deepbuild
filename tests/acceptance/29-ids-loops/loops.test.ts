import { afterEach, describe, expect, it } from 'vitest';
import { Inconclusive, Session, allEvents, answer, cleanup, must, said, stopHub, verdict, type Ev, type Ran } from '../29/h-d.ts';
import {
  ASK, CART, CodexSession, FAST_A, FAST_B, GRACE_MS, JOURNEY, LONG, cartAt, claimIn, finishedOf, heartbeatAutomation, heldOf,
  hubNow, loopWorld, promptsOf, replyOf, runsOf, startLoopHub, step, stopHeld, waitFor, type LoopHub,
} from './loop-world.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let hubs: LoopHub[] = [];
afterEach(async () => {
  for (const hub of hubs) await stopHub(hub);
  hubs = [];
  await cleanup();
});
async function hubFor(w: ReturnType<typeof loopWorld>): Promise<LoopHub> {
  const hub = await startLoopHub(w);
  hubs.push(hub);
  return hub;
}

interface Turn { n: number; stop: Ran; at: number }
const openers = (events: readonly Ev[], session: string, queued: readonly string[] = []): Ev[] => promptsOf(events, session).filter((e) => !queued.includes(String(e.data.text)));
function turnClaims(events: readonly Ev[], session: string, count: number, who: string, queued: readonly string[] = []): { claim: string; commit: string; pos: number; prompt: Ev }[] {
  const prompts = openers(events, session, queued);
  must(prompts.length >= count, `BLOCKED: ${who} the session must record ${count} prompts (user.ask), one per turn; it recorded ${prompts.length}: ${prompts.map(said).join('; ')}`);
  return prompts.slice(0, count).map((prompt, i) => {
    const c = claimIn(events, session, prompt.log_pos, prompts[i + 1]?.log_pos ?? Infinity);
    must(c !== undefined, `BLOCKED: ${who} turn ${i}'s green stop must make a claim (claim.made) on its snapshot`);
    return { ...c!, prompt };
  });
}
function expectHolds(ok: boolean, message: string): asserts ok {
  expect(ok, message).toBe(true);
}
const claimRecord = (events: readonly Ev[], claim: string): string =>
  events.filter((e) => e.data.claim === claim || e.subject === claim || `claim:${e.id}` === claim).map((e) => `${e.kind}@${e.log_pos}${e.data.check ? ` ${String(e.data.check)}` : ''}${e.data.task ? ` task ${String(e.data.task)}` : ''}`).join(', ') || 'nothing';
const journeyOn = (events: readonly Ev[], claim: string): Ev[] => runsOf(events, JOURNEY).filter((r) => r.data.claim === claim);
const hookMs = (r: Ran): number => r.ms;

async function goalSession(hub: LoopHub, s: CodexSession): Promise<void> {
  await s.start();
  await s.typed(ASK);
  await taskOpened(hub, s.id);
  await s.goal('create_goal', 'active');
  await s.stop('Goal set: the cart gets tax one step per turn.');
  await firstStopHeld(hub, s);
  await waitFor(hub, (events) => runsOf(events, JOURNEY).every((r) => finishedOf(events, String(r.data.run)) !== undefined), 60_000);
}
async function taskOpened(hub: LoopHub, session: string): Promise<void> {
  await waitFor(hub, (e) => e.some((x) => x.kind === 'task.created' && (x.session === session || x.data.session === session)), 10_000);
}
async function firstStopHeld(hub: LoopHub, s: CodexSession): Promise<void> {
  const events = await waitFor(hub, (e) => { const c = claimIn(e, s.id, 0); return c !== undefined && stopHeld(e, c.claim).length > 0; }, 30_000);
  const c = claimIn(events, s.id, 0);
  if (!c || !stopHeld(events, c.claim).length) throw Error(`BLOCKED: the Codex session's first stop must be held by the hub (a stop.held for its claim), as in a repo with an approved spec: ${c ? `${c.claim} has none` : 'it made no claim'}; the record holds ${[...new Set(events.map((e) => e.kind))].join(', ')}`);
}
async function goalTurn(hub: LoopHub, s: CodexSession, n: number, o: { during?: () => Promise<void>; complete?: boolean; words?: string } = {}): Promise<Turn> {
  await step(hub, 1_000);
  s.continuation();
  await s.editCart(`goal turn ${n}`);
  await o.during?.();
  if (o.complete) await s.goal('update_goal', 'complete');
  const stop = await s.stop(o.words ?? `Turn ${n} of the goal: the cart changed.`);
  return { n, stop, at: hubNow(hub) };
}

describe('#29.4289e570 an observed Codex goal: its turns hold the journey in its place, and the turn that completes the goal starts it at its stop and holds that stop until it lands', () => {
  it('#29.4289e570 five goal turns, each continuation 1 s after the reply: no journey on the first four snapshots, each taking the held place from the one before and replied when its fast lane ends; the fifth stop starts the journey and is held for it, so its FAIL reaches the agent in the same turn', async (ctx) => {
    await verdict(ctx, async () => {
      const w = loopWorld({ failOn: 'goal turn 5' });
      const hub = await hubFor(w);
      const s = new CodexSession(w);
      await goalSession(hub, s);
      const turns: Turn[] = [];
      for (let n = 1; n <= 5; n++) turns.push(await goalTurn(hub, s, n, { complete: n === 5 }));
      const events = await waitFor(hub, (e) => runsOf(e, JOURNEY).every((r) => finishedOf(e, String(r.data.run)) !== undefined), 30_000);
      const claims = turnClaims(events, s.id, 6, 'AC36:');
      for (let n = 1; n <= 5; n++) must(claims[n]!.prompt.data.from === 'continuation', `BLOCKED: AC36: goal turn ${n} must be recorded as Codex's continuation (from: continuation): ${said(claims[n]!.prompt)}`);
      for (let n = 1; n <= 4; n++) {
        const c = claims[n]!;
        const ran = journeyOn(events, c.claim);
        expectHolds(!ran.length, `AC36: stop ${n} (goal turn ${n}) must start no journey on its snapshot ${c.commit.slice(0, 7)}, since the goal's next continuation comes before 300 s could end; a run started there: ${ran.map(said).join('; ')}`);
        const held = heldOf(events, c.claim, JOURNEY);
        expectHolds(held !== undefined, `AC36: stop ${n} (goal turn ${n}) must hold the journey in its queued place for the loop (a check.held record for ${c.claim}); none was recorded`);
        if (n > 1) {
          const before = heldOf(events, claims[n - 1]!.claim, JOURNEY);
          expectHolds(before !== undefined && before.data.replaced_by === held.data.snapshot && before.data.started_at === null, `AC36: stop ${n} (goal turn ${n}) must take the held place from stop ${n - 1}: stop ${n - 1}'s place must end replaced by stop ${n}'s snapshot ${String(held.data.snapshot).slice(0, 7)}, never started; it reads ${said(before)}`);
        }
        const reply = replyOf(turns[n - 1]!.stop);
        expectHolds(!reply.block, `AC36: stop ${n} (goal turn ${n}) is green, so it must not be sent back: ${turns[n - 1]!.stop.stdout.slice(0, 400)}`);
        const holds = stopHeld(events, c.claim);
        expectHolds(holds.length > 0 && holds.every((h) => h.data.slow === 0), `AC36: stop ${n} (goal turn ${n}) must be replied when its fast-lane checks end, with no slow hold: ${holds.map(said).join('; ') || 'no stop.held recorded'}`);
        for (const check of [FAST_A, FAST_B]) {
          const fast = runsOf(events, check).filter((r) => r.data.claim === c.claim);
          expectHolds(fast.length > 0 && fast.every((r) => finishedOf(events, String(r.data.run)) !== undefined), `AC36: stop ${n} (goal turn ${n})'s fast-lane check ${check} must run and end before its reply`);
        }
        expectHolds(hookMs(turns[n - 1]!.stop) < 60_000, `AC36: stop ${n} (goal turn ${n}) must get its reply once its 2 s fast-lane checks end, not after a hold for the 300 s journey: its Stop hook ran ${Math.round(hookMs(turns[n - 1]!.stop))} ms`);
      }
      const fifth = claims[5]!;
      const ran = journeyOn(events, fifth.claim);
      expectHolds(ran.length > 0, `AC36: stop 5 (the goal turn whose goal record turned complete) must start the journey on its snapshot ${fifth.commit.slice(0, 7)}: the loop has no automatic prompt left; no journey run started for ${fifth.claim}${heldOf(events, fifth.claim, JOURNEY) ? `, it was held: ${said(heldOf(events, fifth.claim, JOURNEY))}` : ''}`);
      const finished = finishedOf(events, String(ran[0]!.data.run));
      const stop5 = turns[4]!;
      expectHolds(finished !== undefined && finished.ts <= stop5.at + 1_000, `AC36: stop 5 must be held until its journey lands (an observed Codex stop can't be woken later): the journey ${finished ? `ended at ${finished.ts}, after the stop's reply at ${stop5.at}` : 'had not ended'}`);
      const reply = replyOf(stop5.stop);
      expectHolds(reply.block && `${reply.text}\n${stop5.stop.stdout}`.includes('journey-checkout'), `AC36: stop 5's journey FAIL must reach the agent in the same turn, as its stop's send-back naming the journey: the reply was ${stop5.stop.stdout.slice(0, 600)}`);
    });
  }, 600_000);
});

describe('#29.80e5ab83 a claim in a goal turn, by deep_claim or gh pr create, starts the journey at that turn\'s stop; the next goal turn holds it again', () => {
  const scenario = (how: 'deep_claim' | 'gh pr create') => async (s: CodexSession): Promise<void> => {
    if (how === 'deep_claim') {
      const result = await s.mcp('deep_claim', { task_ref: null, attempt: null, commit: null, scope: null, predictions: null });
      must(result !== undefined && result.isError !== true, `BLOCKED: AC37: the deep_claim call in goal turn 3 must be answered by the deep MCP server: ${JSON.stringify(result)}`);
    } else {
      const pr = await s.shell('gh pr create --fill --base main', 'https://github.com/acme/shop/pull/7\n');
      if (!pr.allowed) throw new Inconclusive(`AC37: gh pr create was held at PreToolUse (${pr.pre.stdout.slice(0, 300)}), so the twin's claim was never made`);
    }
  };
  for (const how of ['deep_claim', 'gh pr create'] as const) {
    it(`#29.80e5ab83 goal turn 3 calls ${how}: its green stop starts the journey on its snapshot and is held until it lands; stop 4 takes the held place again and starts nothing`, async (ctx) => {
      await verdict(ctx, async () => {
        const w = loopWorld();
        const hub = await hubFor(w);
        const s = new CodexSession(w);
        await goalSession(hub, s);
        const turns: Turn[] = [];
        for (let n = 1; n <= 4; n++) turns.push(await goalTurn(hub, s, n, n === 3 ? { during: () => scenario(how)(s) } : {}));
        const events = await waitFor(hub, (e) => runsOf(e, JOURNEY).every((r) => finishedOf(e, String(r.data.run)) !== undefined), 30_000);
        const prompts = promptsOf(events, s.id);
        must(prompts.length >= 5, `BLOCKED: AC37: the session must record five prompts; it recorded ${prompts.length}`);
        const inTurn = (n: number) => events.filter((e) => e.kind === 'claim.made' && e.session === s.id && e.log_pos > prompts[n]!.log_pos && e.log_pos < (prompts[n + 1]?.log_pos ?? Infinity)).map((e) => `claim:${e.id}`);
        const third = inTurn(3);
        must(third.length > 0, `BLOCKED: AC37: goal turn 3 must make a claim`);
        const ran = runsOf(events, JOURNEY).filter((r) => third.includes(String(r.data.claim)));
        expectHolds(ran.length > 0, `AC37: the ${how} in goal turn 3 is a claim, so stop 3 must start the journey as any turn end does; it was held for the loop: ${third.map((c) => said(heldOf(events, c, JOURNEY))).join('; ')}`);
        const finished = finishedOf(events, String(ran[0]!.data.run));
        expectHolds(finished !== undefined && finished.ts <= turns[2]!.at + 1_000, `AC37: stop 3 (the ${how} turn) must be held until its journey lands: ${finished ? `it ended at ${finished.ts}, after the reply at ${turns[2]!.at}` : 'it had not ended'}`);
        const fourth = inTurn(4);
        must(fourth.length > 0, `BLOCKED: AC37: goal turn 4 must make a claim`);
        const after = runsOf(events, JOURNEY).filter((r) => fourth.includes(String(r.data.claim)));
        expectHolds(!after.length, `AC37: stop 4 is a goal turn with no claim, so it must start nothing: ${after.map(said).join('; ')}`);
        expectHolds(fourth.some((c) => heldOf(events, c, JOURNEY)?.data.started_at === null), `AC37: stop 4 must take the held place again (check.held for its claim, not started): ${fourth.map((c) => said(heldOf(events, c, JOURNEY))).join('; ')}`);
        for (const n of [1, 2]) expectHolds(!runsOf(events, JOURNEY).some((r) => inTurn(n).includes(String(r.data.claim))), `AC37: stop ${n}, before the claim, must start no journey`);
      });
    }, 600_000);
  }
});

async function cart(s: Session, marker: string): Promise<void> {
  const now = readFileSync(join(s.cwd, CART), 'utf8').split('\n')[0]!;
  await s.edit(CART, now, cartAt(marker).split('\n')[0]!);
}
const WORDS = 'does the checkout show the taxed total yet?';
const wakeUp = (s: Session) => s.call('ScheduleWakeup', { delaySeconds: 60, prompt: '/loop keep the cart green', reason: 'next loop iteration' }, { response: { scheduled: true, delaySeconds: 60 } });

describe('#29.e9a6e196 Claude Code /loop wake-ups: the turn you typed into starts the journey, the next holds it with "1 check waits for the loop", and the turn that schedules no wake-up queues it', () => {
  it('#29.e9a6e196 wake-up turns each change src/cart.ts and schedule the next in 60 s; you type while turn 2 runs: stop 2 starts the journey, stop 3 holds its snapshot and says so, stop 4 (no wake-up) queues it to start when the running one ends', async (ctx) => {
    await verdict(ctx, async () => {
      const w = loopWorld({ journeySleepS: 25 });
      const hub = await hubFor(w);
      const s = new Session(w);
      await s.start();
      await s.typed(ASK);
      await wakeUp(s);
      await s.stop('Loop started: next pass in 60 s.');
      await waitFor(hub, (e) => runsOf(e, JOURNEY).every((r) => finishedOf(e, String(r.data.run)) !== undefined), 90_000);
      const stops: Ran[] = [];
      for (let n = 1; n <= 4; n++) {
        await s.scheduled('/loop keep the cart green');
        if (n === 2) s.queue(WORDS);
        await cart(s, `loop turn ${n}`);
        if (n < 4) await wakeUp(s);
        stops.push(await s.stop(n < 4 ? `Pass ${n} done; next in 60 s.` : 'Pass 4 done; the loop ends here.'));
      }
      const events = await waitFor(hub, (e) => {
        const p = openers(e, s.id, [WORDS]);
        const c = p.length >= 5 ? claimIn(e, s.id, p[4]!.log_pos) : undefined;
        return c !== undefined && journeyOn(e, c.claim).length > 0;
      }, 90_000);
      const claims = turnClaims(events, s.id, 5, 'AC38:', [WORDS]);
      for (let n = 1; n <= 4; n++) must(claims[n]!.prompt.data.from === 'scheduled', `BLOCKED: AC38: loop turn ${n} must be recorded as a wake-up's prompt (from: scheduled): ${said(claims[n]!.prompt)}`);
      const first = journeyOn(events, claims[1]!.claim);
      expectHolds(!first.length, `AC38: stop 1 (a wake-up turn with no words of yours) must hold the journey for the loop: ${first.map(said).join('; ')}`);
      const second = journeyOn(events, claims[2]!.claim);
      expectHolds(second.length > 0 && second[0]!.log_pos < claims[3]!.prompt.log_pos, `AC38: you typed while loop turn 2 ran, so stop 2 must start the journey on its snapshot ${claims[2]!.commit.slice(0, 7)} before the next wake-up: ${second.map(said).join('; ') || `none started; it reads ${said(heldOf(events, claims[2]!.claim, JOURNEY))}; the record holds for it ${claimRecord(events, claims[2]!.claim)}`}`);
      const third = journeyOn(events, claims[3]!.claim);
      expectHolds(!third.length, `AC38: stop 3 must hold its snapshot for the loop, its next wake-up due in 60 s: ${third.map(said).join('; ')}`);
      expectHolds(heldOf(events, claims[3]!.claim, JOURNEY) !== undefined, `AC38: stop 3 must record the journey held in its place (check.held for ${claims[3]!.claim})`);
      const line = `${stops[2]!.stdout}\n${stops[2]!.stderr}`;
      expectHolds(line.includes('1 check waits for the loop'), `AC38: stop 3's verdict line must read "1 check waits for the loop": ${stops[2]!.stdout.slice(0, 600)}`);
      const fourth = journeyOn(events, claims[4]!.claim);
      expectHolds(fourth.length > 0, `AC38: stop 4 schedules no wake-up, so the loop has paused: it must queue the journey on its snapshot ${claims[4]!.commit.slice(0, 7)}`);
      const running = finishedOf(events, String(second[0]!.data.run));
      if (!running || running.log_pos < claims[4]!.pos) throw new Inconclusive(`AC38: stop 2's journey had ended before stop 4, so "starts when the running one ends" can't be read here`);
      expectHolds(fourth[0]!.log_pos > running.log_pos, `AC38: stop 4's journey must wait in the queue while stop 2's runs, starting when it ends (one running and one queued per check): it started at log_pos ${fourth[0]!.log_pos}, stop 2's ended at ${running.log_pos}`);
    });
  }, 600_000);
});

describe('#29.e00ab4d9 a heartbeat\'s schedule and the grace window decide when a loop has paused for a check', () => {
  it('#29.e00ab4d9 a green stop in a heartbeat turn, the next heartbeat due in 15 minutes: the 300 s journey starts when its fast-lane checks end, and the 20-minute check is held for the loop', async (ctx) => {
    await verdict(ctx, async () => {
      const w = loopWorld({ long: true });
      const hub = await hubFor(w);
      const s = new CodexSession(w);
      await s.start();
      await s.typed(ASK);
      await taskOpened(hub, s.id);
      const create = { mode: 'create', kind: 'heartbeat', name: 'Cart beat', prompt: "Keep the cart's checkout green.", rrule: 'FREQ=MINUTELY;INTERVAL=15', status: 'ACTIVE', destination: 'thread' };
      await s.hook('PreToolUse', { tool_name: 'mcp__codex_app__automation_update', tool_input: create, tool_use_id: 'exec-beat-create' });
      heartbeatAutomation(w, s.id, 'cart-beat', 15, hubNow(hub));
      await s.hook('PostToolUse', { tool_name: 'mcp__codex_app__automation_update', tool_input: create, tool_response: { content: [{ type: 'text', text: '{"automationId":"cart-beat","mode":"create","status":"ACTIVE"}' }], isError: false }, tool_use_id: 'exec-beat-create' });
      await s.stop('Heartbeat set for every 15 minutes.');
      await firstStopHeld(hub, s);
      await waitFor(hub, (e) => [...runsOf(e, JOURNEY), ...runsOf(e, LONG)].every((r) => finishedOf(e, String(r.data.run)) !== undefined), 60_000);
      heartbeatAutomation(w, s.id, 'cart-beat', 15, hubNow(hub));
      await s.heartbeat('cart-beat');
      await s.editCart('beat 1');
      await s.stop('Beat: cart checked.');
      const events = await waitFor(hub, (e) => {
        const p = promptsOf(e, s.id);
        const c = p.length >= 2 ? claimIn(e, s.id, p[1]!.log_pos) : undefined;
        return c !== undefined && journeyOn(e, c.claim).length > 0;
      }, 30_000);
      const claims = turnClaims(events, s.id, 2, 'AC39:');
      const beat = claims[1]!;
      expectHolds(journeyOn(events, beat.claim).length > 0, `AC39: the heartbeat's next prompt is due in 15 minutes, after the 300 s journey would end, so the heartbeat turn's stop must start it when its fast-lane checks end: ${said(heldOf(events, beat.claim, JOURNEY))}`);
      const long = runsOf(events, LONG).filter((r) => r.data.claim === beat.claim);
      expectHolds(!long.length, `AC39: the 20-minute check ${LONG} would end after the next heartbeat, so it must be held for the loop, not started: ${long.map(said).join('; ')}`);
      const held = heldOf(events, beat.claim, LONG);
      expectHolds(held !== undefined && held.data.started_at === null, `AC39: the 20-minute check ${LONG} must stand held in its place for the loop (check.held, not started): ${said(held)}`);
    });
  }, 600_000);

  it(`#29.e00ab4d9 a turn another session's message started ends green with no automatic prompt by ${GRACE_MS / 1000} s after its reply: the journey starts then, not before`, async (ctx) => {
    await verdict(ctx, async () => {
      const w = loopWorld();
      const hub = await hubFor(w);
      const s = new Session(w);
      await s.start();
      await s.typed(ASK);
      await cart(s, 'yours');
      await s.stop('Tax added.');
      await waitFor(hub, (e) => runsOf(e, JOURNEY).length > 0 && runsOf(e, JOURNEY).every((r) => finishedOf(e, String(r.data.run)) !== undefined), 60_000);
      await s.peer('From the release session: round the taxed total to cents.');
      await cart(s, 'peer 1');
      await s.stop('Rounded.');
      let events = await waitFor(hub, (e) => turnClaimsOk(e, s.id, 2), 30_000);
      const peer = turnClaims(events, s.id, 2, 'AC39:')[1]!;
      must(peer.prompt.data.from === 'session', `BLOCKED: AC39: the turn must be recorded as another session's message (from: session): ${said(peer.prompt)}`);
      await step(hub, GRACE_MS - 5_000);
      events = await allEvents(hub);
      expectHolds(!journeyOn(events, peer.claim).length, `AC39: the journey on the message's turn must not start before the grace window ends (${GRACE_MS / 1000} s after the reply): ${journeyOn(events, peer.claim).map(said).join('; ')}`);
      await step(hub, 10_000);
      events = await waitFor(hub, (e) => journeyOn(e, peer.claim).length > 0, 20_000);
      expectHolds(journeyOn(events, peer.claim).length > 0, `AC39: no automatic prompt came within ${GRACE_MS / 1000} s of the reply, so the loop has paused and the journey must start then: ${said(heldOf(events, peer.claim, JOURNEY))}`);
    });
  }, 600_000);

  it("#29.e00ab4d9 another session's next message comes 40 s after the reply and its turn changes src/cart.ts: no journey starts on the first message's snapshot", async (ctx) => {
    await verdict(ctx, async () => {
      const w = loopWorld();
      const hub = await hubFor(w);
      const s = new Session(w);
      await s.start();
      await s.typed(ASK);
      await cart(s, 'yours');
      await s.stop('Tax added.');
      await waitFor(hub, (e) => runsOf(e, JOURNEY).length > 0 && runsOf(e, JOURNEY).every((r) => finishedOf(e, String(r.data.run)) !== undefined), 60_000);
      await s.peer('From the release session: round the taxed total to cents.');
      await cart(s, 'peer 1');
      await s.stop('Rounded.');
      await waitFor(hub, (e) => turnClaimsOk(e, s.id, 2), 30_000);
      await step(hub, 40_000);
      await s.peer('From the release session: show the tax rate beside the total.');
      await cart(s, 'peer 2');
      await s.stop('Rate shown.');
      await waitFor(hub, (e) => turnClaimsOk(e, s.id, 3), 30_000);
      await step(hub, GRACE_MS + 5_000);
      const events = await waitFor(hub, (e) => { const c = claimsAfter(e, s.id, 2); return c !== undefined && journeyOn(e, c).length > 0; }, 20_000);
      const claims = turnClaims(events, s.id, 3, 'AC39:');
      const first = journeyOn(events, claims[1]!.claim);
      expectHolds(!first.length, `AC39: the next message came 40 s after the reply, inside the grace window, and changed src/cart.ts, so no journey may start on the first message's snapshot ${claims[1]!.commit.slice(0, 7)}: ${first.map(said).join('; ')}`);
      expectHolds(journeyOn(events, claims[2]!.claim).length > 0, `AC39: the second message's turn ended green with no prompt after it, so the journey must start on its snapshot once the grace window ends: ${said(heldOf(events, claims[2]!.claim, JOURNEY))}`);
    });
  }, 600_000);
});
function turnClaimsOk(events: readonly Ev[], session: string, count: number): boolean {
  const p = promptsOf(events, session);
  return p.length >= count && claimIn(events, session, p[count - 1]!.log_pos) !== undefined;
}
function claimsAfter(events: readonly Ev[], session: string, turn: number): string | undefined {
  const p = promptsOf(events, session);
  return p.length > turn ? claimIn(events, session, p[turn]!.log_pos)?.claim : undefined;
}

describe('#29.f791b16c a goal turn that ends on a step only you can take is not sent back, holds its journey through the goal\'s next turns, and your delivered answer starts it', () => {
  it('#29.f791b16c goal turn 1 asks you to pick the EU tax rate and stops green: no send-back, the journey held through goal turns 2 and 3; the first green stop after your answer is delivered starts it', async (ctx) => {
    await verdict(ctx, async () => {
      const w = loopWorld();
      const hub = await hubFor(w);
      const s = new CodexSession(w);
      await goalSession(hub, s);
      const question = {
        kind: 'choice', question: 'Which tax rate do the EU stores charge: 20% or 19%?', options: [{ id: 'twenty', label: '20%' }, { id: 'nineteen', label: '19%' }],
        recommended: null, steps: null, where: null, why: 'the checkout total depends on it', check: null, thread: null, subject: null,
      };
      const t1 = await goalTurn(hub, s, 1, { during: async () => { await s.mcp('deep_ask', question, 300_000); }, words: 'The EU tax rate is yours to pick: 20% or 19%. The rest of the cart goes on meanwhile.' });
      const t2 = await goalTurn(hub, s, 2);
      const t3 = await goalTurn(hub, s, 3);
      let events = await allEvents(hub);
      const ask = events.find((e) => e.kind === 'ask.created' && (e.session === s.id || JSON.stringify(e.data).includes('EU stores')));
      must(ask !== undefined, 'BLOCKED: AC40: the deep_ask in goal turn 1 must raise an ask (ask.created)');
      const answered = await answer(w, ask!, 'twenty');
      must(answered.code === 0, `BLOCKED: AC40: your answer through deep inbox answer must be taken: exit ${answered.code}, ${answered.stderr.slice(0, 400)}`);
      const t4 = await goalTurn(hub, s, 4);
      const delivered = replyOf(t4.stop).block ? await goalTurn(hub, s, 5) : t4;
      const turns = delivered.n + 1;
      events = await waitFor(hub, (e) => turnClaimsOk(e, s.id, turns) && runsOf(e, JOURNEY).every((r) => finishedOf(e, String(r.data.run)) !== undefined), 30_000);
      const claims = turnClaims(events, s.id, turns, 'AC40:');
      expectHolds(!replyOf(delivered.stop).block, `AC40: the goal turn after your answer was delivered ends green, so its stop must not be sent back: ${delivered.stop.stdout.slice(0, 500)}`);
      expectHolds(!replyOf(t1.stop).block, `AC40: stop 1 ends on a step only you can take with its fast-lane checks green, so it must not be sent back: ${t1.stop.stdout.slice(0, 500)}`);
      for (const [n, t] of [[1, t1], [2, t2], [3, t3]] as const) {
        const ran = journeyOn(events, claims[n]!.claim);
        expectHolds(!ran.length, `AC40: stop ${n} (goal turn ${n}) must hold the journey for the loop, your question starting nothing by itself: ${ran.map(said).join('; ')}`);
        expectHolds(hookMs(t.stop) < 60_000, `AC40: stop ${n} must get its reply when its fast lane ends: its Stop ran ${Math.round(hookMs(t.stop))} ms`);
      }
      expectHolds(heldOf(events, claims[3]!.claim, JOURNEY) !== undefined, `AC40: the journey must stand held in its place at stop 3 (check.held for ${claims[3]!.claim})`);
      const green = claims[delivered.n]!;
      const started = journeyOn(events, green.claim);
      expectHolds(started.length > 0, `AC40: stop ${delivered.n} is the first green stop after your answer was delivered, so it must start the journey on its snapshot ${green.commit.slice(0, 7)}: ${said(heldOf(events, green.claim, JOURNEY))}; the record holds for it ${claimRecord(events, green.claim)}`);
      const finished = finishedOf(events, String(started[0]!.data.run));
      expectHolds(finished !== undefined && finished.ts <= delivered.at + 1_000, `AC40: stop ${delivered.n} (an observed Codex stop) must be held until the journey it started lands: ${said(finished)}`);
    });
  }, 900_000);
});
