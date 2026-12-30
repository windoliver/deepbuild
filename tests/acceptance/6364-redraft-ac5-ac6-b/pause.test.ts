import { test } from 'vitest';
import { approveRunWhereClaudeAnswers, attemptsStarted, claudeAnswers, COVERED, FIRST, openShop, refusedCalls, SECOND_ISSUE, UNCOVERED } from '../6357-redraft-ac2-ac3-b/helpers.ts';
import { blocked, MIN, must, named, SECOND, shown, step, waitUntil, type Ev, type Line, type World } from './helpers.ts';

const PAUSE = /^pause the run$/i;
const THE_RUNS_PAUSE = "the run's pause";
const ISSUES = [FIRST, SECOND_ISSUE];

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const pauseOption = (e: Ev): { id: string; label: string } | undefined =>
  ((e.data.options ?? []) as { id: string; label: string }[]).find((o) => PAUSE.test(String(o.label).trim()));

async function stuckAsk(w: World, ask: string): Promise<{ handle: string; option: string }> {
  for (let minute = 0; minute < 40; minute++) {
    const raised = (await w.events()).find((e) => e.kind === 'ask.created' && `ask:${e.id}` !== ask && pauseOption(e) !== undefined);
    if (raised) return { handle: `ask:${raised.id}`, option: pauseOption(raised)!.id };
    await step(w, MIN);
    await sleep(3 * SECOND);
  }
  must(false, `40 minutes of refused starts under ${ask} (${refusedCalls(w).length} refused tries) raised no ask offering "Pause the run"`);
}

async function runOf(w: World, ask: string): Promise<Line | undefined> {
  const read = await w.show();
  return (read.ran.json?.runs as Line[] | undefined)?.find((r) => r.ask === ask);
}

async function waitsOn(w: World, ask: string, issue: number): Promise<string | null> {
  const row = (await w.events()).filter((e) => e.kind === 'work.state' && e.data.ask === ask && e.data.issue === issue).at(-1);
  return row ? (row.data.waits_on as string | null) : null;
}

test(named(5), async () => {
  const w = await openShop({});
  const ask = await approveRunWhereClaudeAnswers(w, `work through #${FIRST} and #${SECOND_ISSUE} with Claude Code, one at a time`, UNCOVERED);
  if (!(await waitUntil(() => refusedCalls(w).length > 0, 5 * MIN, 250))) blocked(`Claude Code was never asked for its version under ${ask}`);
  const stuck = await stuckAsk(w, ask);

  const before = await runOf(w, ask);
  must(before?.paused === false, `the run ${ask} reads paused before "Pause the run" is answered on ${stuck.handle}: ${JSON.stringify(before ?? null)}`);

  const answered = await w.deep(['inbox', 'answer', stuck.handle, stuck.option]);
  must(answered.code === 0, `deep inbox answer ${stuck.handle} ${stuck.option} ("Pause the run"): ${shown(answered)}`);

  const pausedRun = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'work.run' && e.data.ask === ask && e.data.step === 'paused'), 2 * MIN, SECOND);
  must(pausedRun !== undefined, `after "Pause the run" on ${stuck.handle}, the record holds no work.run step "paused" for ${ask}, as deep work pause appends`);
  const after = await runOf(w, ask);
  must(after?.paused === true, `after "Pause the run" on ${stuck.handle}, deep work show reads ${ask} as not paused: ${JSON.stringify(after ?? null)}`);

  claudeAnswers(w, COVERED);
  for (let n = 0; n < 3; n++) { await step(w, 6 * MIN); await sleep(5 * SECOND); }
  await sleep(15 * SECOND);
  const started = await attemptsStarted(w, ask);
  must(started.length === 0, `after "Pause the run", with Claude Code covered again and 18 minutes on, ${ask} started ${started.length} attempt(s): ${started.map((a) => `#${String(a.issue)} attempt ${String(a.attempt)}`).join(', ')}`);
  for (const n of ISSUES) {
    const on = await waitsOn(w, ask, n);
    must(on === THE_RUNS_PAUSE, `after "Pause the run", #${n} under ${ask} waits on ${JSON.stringify(on)}, not on "${THE_RUNS_PAUSE}" as after deep work pause`);
  }

  const pausedAgain = await w.deep(['work', 'pause', '--repo', w.checkout, '--json']);
  must(pausedAgain.code === 0, `deep work pause after "Pause the run": ${shown(pausedAgain)}`);
  const more = (pausedAgain.json?.paused ?? []) as string[];
  must(!more.includes(ask), `deep work pause after "Pause the run" still found ${ask} to pause, so the answer did not pause it as deep work pause does: ${JSON.stringify(pausedAgain.json)}`);
}, 60 * MIN);
