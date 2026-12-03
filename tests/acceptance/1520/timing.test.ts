// AC6: a timing check whose run spans the 2 h sleep counts as neither a pass nor a failure and reruns once, alone, as a
// run under load does (#352). The gate runs the timing check `.deepbuild/checks/speed.sh` on a session's claim (gate.ts);
// its test waits 45 s, then fails until a time the agent's change sets (75 s after the stop). The hub's clock is stepped
// 2 h (test.clock) 10 s into the claim's first run of it. That run fails (before its time) after spanning the sleep: it
// must stay in the record, count neither way, and be followed by exactly one rerun that runs alone and decides, so the
// claim's verdict is PASS. A hub that counts the first run fails the verdict; one that never reruns has one run.
import { expect, test } from 'vitest';
import { AC6, HOUR, allEvents, control, listed, load, must, said, settle, sleep, stopHub, type Ev } from './helpers.ts';
import { ClaudeSession, makeWorld, startGateHub, type Draft } from './gate.ts';

const ASK = 'make the cart total fast enough for the checkout page';
const CHECK = '.deepbuild/checks/speed.sh';
const SPEED_TEST = "const test = require('node:test');\nconst assert = require('node:assert');\nconst { at } = require('../src/ready-at.json');\n"
  + "test('the cart totals within its time budget', async () => {\n  await new Promise((r) => setTimeout(r, 45000));\n  assert.ok(Date.now() >= at, `over its time budget by ${at - Date.now()} ms`);\n});\n";
const DRAFT: Draft = {
  ask: ASK,
  requirements: [{ id: 'R1', text: 'The cart totals within its time budget', source_line: 'ask#L1', refuted_by: 'a total that takes longer than its budget', check: CHECK, on_base: 'passes', asserts: ['tests/speed.test.js:6'], depth: 'unit', oracle: 'code', near_misses: [], timing: true }],
  deliverables: ['src/ready-at.json'],
  budget: null,
};

const claimsOf = (events: readonly Ev[], ref: string): Set<string> => new Set(events.filter((e) => e.kind === 'claim.made' && e.data.task_ref === ref).map((e) => `claim:${e.id}`));
/** The timing check's runs on the session's claims (the merge base's run told apart by its commit), each with its finish. */
function speedRuns(events: readonly Ev[], ref: string, base: string): { started: Ev; finished: Ev | undefined }[] {
  const claims = claimsOf(events, ref);
  return events.filter((e) => e.kind === 'run.started' && claims.has(String(e.data.claim)) && String(e.data.check).includes('speed') && e.data.commit !== base)
    .map((started) => ({ started, finished: events.find((e) => e.kind === 'run.finished' && e.data.run === started.data.run) }));
}
const verdicts = (events: readonly Ev[], ref: string): Ev[] => { const claims = claimsOf(events, ref); return events.filter((e) => e.kind === 'verdict.made' && (claims.has(String(e.data.claim)) || claims.has(String(e.subject)))); };

test(`${AC6} a timing check whose run spans the 2 h sleep reruns once alone; the first run stays in the record, counted as neither a pass nor a failure`, async () => {
  const w = makeWorld([DRAFT], { [CHECK]: '#!/bin/sh\nnode --test tests/speed.test.js\n', 'tests/speed.test.js': SPEED_TEST, 'src/ready-at.json': '{ "at": 0 }\n' });
  const hub = await startGateHub(w);
  try {
    const s = new ClaudeSession(w, w.repo);
    await s.start();
    await s.typed(ASK);
    // The agent reads while its definition drafts: a hook deep-hook spooled under load reaches the hub with a later one.
    const locked = (all: Ev[]) => all.some((e) => e.kind === 'definition.locked' && all.some((u) => u.kind === 'user.ask' && u.session === s.id && Array.isArray(u.data.tasks) && u.data.tasks.includes(e.data.task_ref)));
    let events = await settle(hub, locked, 10_000);
    for (const end = Date.now() + 600_000; !locked(events) && Date.now() < end;) {
      await s.read('tests/speed.test.js');
      events = await settle(hub, locked, 10_000);
    }
    const ask = events.find((e) => e.kind === 'user.ask' && e.session === s.id);
    const ref = Array.isArray(ask?.data.tasks) && ask!.data.tasks.length === 1 ? String(ask!.data.tasks[0]) : undefined;
    must(ref !== undefined && locked(events), `BLOCKED: the handed definition for "${ASK}" never locked within 10 minutes (${load()}): ${listed(events.filter((e) => e.kind === 'user.ask' || e.kind === 'definition.locked'))}`);
    const at = Date.now() + 75_000;
    await s.write('src/ready-at.json', `{ "at": ${at} }\n`);
    const stopping = s.stop('Done: the total is fast enough.');

    events = await settle(hub, (all) => speedRuns(all, ref!, w.base).length > 0, 600_000);
    const first = speedRuns(events, ref!, w.base)[0];
    must(first !== undefined, `BLOCKED: the timing check never ran on the session's claim (${load()}): ${listed(events.filter((e) => e.kind.startsWith('run.') || e.kind === 'claim.made'))}`);
    await sleep(10_000);
    must(!speedRuns(await allEvents(hub), ref!, w.base)[0]!.finished, `INCONCLUSIVE: the timing check's first run ended before the step, so it didn't span the sleep (${load()})`);
    await control(hub, 'test.clock', { advance_ms: 2 * HOUR });
    await stopping;

    events = await settle(hub, (all) => verdicts(all, ref!).length > 0 && speedRuns(all, ref!, w.base).every((r) => r.finished), 1_200_000);
    must(verdicts(events, ref!).length > 0, `BLOCKED: the claim got no verdict within 20 minutes (${load()}): ${listed(events.filter((e) => e.kind.startsWith('run.') || e.kind === 'verdict.made'))}`);
    await sleep(5000);
    events = await allEvents(hub);
    const runs = speedRuns(events, ref!, w.base);
    const handle = String(first.started.data.run);
    console.log(`#1520 AC6: the timing check's runs: ${runs.map((r) => `${String(r.started.data.run)} ${String(r.finished?.data.outcome ?? 'running')}`).join(', ')}`);

    expect(runs.map((r) => `${String(r.started.data.run)}: ${String(r.finished?.data.outcome ?? 'not finished')}`), `the timing check's run ${handle} spanned the 2 h sleep: it must be rerun exactly once (two runs on the claim)`).toHaveLength(2);
    const [spanned, rerun] = runs as [typeof runs[number], typeof runs[number]];
    expect(spanned.finished, `the run that spanned the sleep (${handle}) stays in the record with its finish`).toBeDefined();
    expect(rerun.started.log_pos > spanned.finished!.log_pos, `the rerun starts after the run that spanned the sleep ended: ${said(rerun.started)}`).toBe(true);
    const rerunEnd = rerun.finished?.log_pos ?? Infinity;
    const others = events.filter((e) => (e.kind === 'run.started' || e.kind === 'run.finished') && String(e.data.run) !== String(rerun.started.data.run) && e.log_pos > rerun.started.log_pos && e.log_pos < rerunEnd);
    const startedBefore = events.filter((e) => e.kind === 'run.started' && e.log_pos < rerun.started.log_pos && !events.some((f) => f.kind === 'run.finished' && f.data.run === e.data.run && f.log_pos < rerun.started.log_pos));
    expect([...others, ...startedBefore].map(said), `the rerun ${String(rerun.started.data.run)} runs alone: no other run starts, ends or is going while it runs`).toEqual([]);
    must(rerun.finished?.data.outcome === 'passed', `INCONCLUSIVE: the rerun didn't pass (${said(rerun.finished)}), so the verdict can't tell whether the first run counted (${load()})`);
    const verdict = verdicts(events, ref!).at(-1)!;
    expect(verdict.data.outcome, `the run that spanned the sleep (${handle}, ${String(spanned.finished?.data.outcome)}) counts as neither a pass nor a failure and the rerun alone decides: the verdict must be PASS: ${said(verdict)}`).toBe('PASS');
  } finally {
    await stopHub(hub);
  }
}, 2_400_000);
