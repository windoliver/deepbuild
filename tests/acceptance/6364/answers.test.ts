import { test } from 'vitest';
import {
  answer, askText, asksOf, blocked, counted, CRITERION, ISSUES, KEEP_TRYING, MIN, must, newestCovered, oneAskAfterFifteenMinutes, openRefused, optionNamed, PAUSE,
  passFor, restartedOnItsClock, SECOND, SETTINGS_REASON, startsOf, STUCK, stepClock, THREE, UNCOVERED, waitUntil, withClaudeSettingsReadOnly, type Ev,
} from './helpers.ts';

async function keepTryingThroughTwoReasons(restart: boolean): Promise<void> {
  const across = restart ? ' across a hub restart' : '';
  const { run, approval } = await openRefused({ scope: THREE, issues: ISSUES.length, versions: { 'claude-code': UNCOVERED } });
  const w = run.w;
  const first = await oneAskAfterFifteenMinutes(w, approval, UNCOVERED);
  const keep = optionNamed(first, KEEP_TRYING);
  must(first.data.default === keep.id, `ask:${first.id}'s default is "${KEEP_TRYING}" (${keep.id}), not ${JSON.stringify(first.data.default)}`);
  await answer(w, first, KEEP_TRYING);
  if (restart) await restartedOnItsClock(w);
  await passFor(w, 2 * STUCK, MIN);
  const kept = await asksOf(w, approval);
  must(kept.length === 1, counted(kept, `30 minutes after "${KEEP_TRYING}"${across}, with the same reason, ${UNCOVERED}`));

  let second: Ev | undefined;
  await withClaudeSettingsReadOnly(w, async () => {
    run.setVersion('claude-code', newestCovered('claude-code'));
    await passFor(w, STUCK + 2 * MIN, 30 * SECOND);
    const asks = await asksOf(w, approval);
    must(asks.length === 2, counted(asks, `17 minutes after a second reason, a settings file that can't be written, came in place of ${UNCOVERED}${across}`));
    second = asks[1]!;
    must(askText(second).includes(SETTINGS_REASON), `ask:${second.id} names the second reason in the rows' words (${SETTINGS_REASON}): ${askText(second).slice(0, 1500)}`);
    await answer(w, second, KEEP_TRYING);
    if (restart) await restartedOnItsClock(w);
    run.setVersion('claude-code', UNCOVERED);
  });
  await passFor(w, 2 * STUCK, MIN);
  const back = await asksOf(w, approval);
  must(back.length === 2, counted(back, `30 minutes after the first reason, ${UNCOVERED}, came back${across}`));
}

test(CRITERION[4], async () => {
  await keepTryingThroughTwoReasons(false);
  await keepTryingThroughTwoReasons(true);
}, 360 * MIN);

test(CRITERION[5], async () => {
  const { run, approval } = await openRefused({ scope: THREE, issues: ISSUES.length, versions: { 'claude-code': UNCOVERED } });
  const w = run.w;
  const ask = await oneAskAfterFifteenMinutes(w, approval, UNCOVERED);
  await answer(w, ask, PAUSE);
  const paused = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'work.run' && e.data.ask === approval && e.data.step === 'paused'), 2 * MIN);
  must(paused !== undefined, `"${PAUSE}" records the run paused, as deep work pause does: a work.run step "paused" for ${approval}; the run's work.run events: ${JSON.stringify((await w.events()).filter((e) => e.kind === 'work.run').map((e) => e.data))}`);
  const shown = await w.deep(['work', 'show', '--repo', w.checkout, '--json']);
  const runs = (shown.json?.runs ?? []) as { ask?: string; paused?: boolean }[];
  must(runs.find((r) => r.ask === approval)?.paused === true, `deep work show reads ${approval} paused: ${shown.stdout.slice(0, 1500)}`);
  const rowsSeeThePause = async (): Promise<true | undefined> => {
    const states = (await w.events()).filter((e) => e.kind === 'work.state' && e.data.ask === approval);
    return ISSUES.every((n) => /pause/i.test(JSON.stringify(states.filter((e) => e.data.issue === n).at(-1)?.data ?? null))) || undefined;
  };
  await waitUntil(rowsSeeThePause, 2 * MIN) ?? blocked(`no pass recorded the three rows waiting on the run's pause within 2 minutes of "${PAUSE}"`);
  run.setVersion('claude-code', newestCovered('claude-code'));
  const tried = run.versionCalls('claude-code').length;
  for (let i = 0; i < 10; i++) {
    await stepClock(w, MIN);
    await waitUntil(() => run.versionCalls('claude-code').length > tried || undefined, 3 * SECOND, 200);
  }
  const after = run.versionCalls('claude-code').length;
  must(after === tried, `the paused run tries no start: ${after - tried} \`claude --version\` calls in 10 minutes after "${PAUSE}"`);
  must((await startsOf(w)).length === 0, `the paused run starts nothing once Claude Code is covered again`);
}, 120 * MIN);
