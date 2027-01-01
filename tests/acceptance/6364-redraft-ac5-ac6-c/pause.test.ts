import { test } from 'vitest';
import {
  asked, asksAfter, attemptsStarted, blocked, claudeAnswers, COVERED, CRITERION, MIN, must, openShop, optionOf, runOf, SECOND, shown, sleep, stepThrough, UNCOVERED, versionCalls, waitUntil,
} from './helpers.ts';

const SCOPE = 'work through #100, #101 and #102 with Claude Code, one at a time';
const PAUSE = /pause the run/i;
const ASK_WITHIN = 20 * MIN;
const MENDED_FOR = 20 * MIN;

test(CRITERION.pause, async () => {
  const w = await openShop([{}, {}, {}], { 100: { launches: ['hang'] }, 101: { launches: ['hang'] }, 102: { launches: ['hang'] } });
  const asking = await w.run(SCOPE);
  if (asking.code !== 0) blocked(`deep work "${SCOPE}" raised no approval: ${shown(asking)}`);
  claudeAnswers(w, UNCOVERED);
  const ask = await w.approve(asking).then((a) => a.ask, (error: unknown) => blocked(`the run was not approved: ${String(error)}`));
  if (!(await waitUntil(() => versionCalls(w).some((c) => c.version === UNCOVERED), 3 * MIN))) blocked(`no start of the run ${ask} asked Claude Code for its version within 3 min`);

  const stuck = await stepThrough(w, ASK_WITHIN, MIN, async () => (await asksAfter(w, ask)).find((e) => optionOf(e, PAUSE)));
  must(stuck !== undefined, `the run ${ask} had every start refused on Claude Code ${UNCOVERED} for ${ASK_WITHIN / MIN} min on the hub's clock and raised no ask offering "Pause the run"; the asks after its approval: ${asked(await asksAfter(w, ask))}`);
  const option = optionOf(stuck, PAUSE)!;
  const answered = await w.deep(['inbox', 'answer', `ask:${stuck.id}`, String(option.id)]);
  if (answered.code !== 0) blocked(`deep inbox answer ask:${stuck.id} ${String(option.id)} did not answer it: ${shown(answered)}`);

  claudeAnswers(w, COVERED);
  await stepThrough(w, MENDED_FOR, MIN, async () => undefined);
  const settled = Date.now() + 10 * SECOND;
  while (Date.now() < settled && !attemptsStarted(await w.events(), ask).length) {
    await sleep(SECOND); // deadline: paces a poll for a start that the 10 s settle bounds
  }
  const started = attemptsStarted(await w.events(), ask);
  must(started.length === 0, `after "Pause the run" on ask:${stuck.id}, the run ${ask} started ${started.length} attempt(s) once Claude Code was back on ${COVERED}, where deep work pause starts none: ${started.map((e) => `${e.kind} #${String(e.data.issue)}`).join(', ')}`);

  const show = await w.deep(['work', 'show', '--repo', w.checkout, '--json']);
  const run = runOf(show.json, ask);
  must(run?.paused === true, `after "Pause the run" on ask:${stuck.id}, deep work show reads the run ${ask} as ${run ? `paused: ${String(run.paused)}` : 'missing'}, where deep work pause leaves it paused: ${shown(show)}`);

  const pause = await w.deep(['work', 'pause', '--repo', w.checkout, '--json']);
  if (pause.code !== 0 || !Array.isArray(pause.json?.paused)) blocked(`deep work pause gave no list of what it paused: ${shown(pause)}`);
  const left = (pause.json!.paused as unknown[]).includes(ask);
  must(!left, `after "Pause the run" on ask:${stuck.id}, deep work pause still found the run ${ask} to pause, so the answer did not pause it as deep work pause does: ${shown(pause)}`);
}, 90 * MIN);
