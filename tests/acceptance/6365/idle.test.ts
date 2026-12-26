import { writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { control } from '../29/h-d.ts';
import {
  attemptEnded, blocked, heldWords, launchOf, letGo, midTurn, MIN, must, mustFail, mustHold, named, openWorld, PLANTS, readHub, rowSays, samplesUntil, SECOND, startRun, stepAt, waitUntil, type Sample, type World,
} from './helpers.ts';

const WAITS = 100;
const WINDOW = 101;
const PAUSED = 102;
const RELEASE_MS = 30 * SECOND;
const ACCOUNT = '63656365-6365-4365-8365-636563656365';

function signIn(w: World): void {
  for (const f of ['.claude.json', '.claude/.claude.json']) writeFileSync(join(w.home, f), `${JSON.stringify({ oauthAccount: { accountUuid: ACCOUNT, emailAddress: 'dh6365@example.invalid' }, projects: {} })}\n`, { mode: 0o600 });
}
const reportWindow = (w: World, used: number, resets: number) =>
  control(w.hub, 'windows.report', { agent: 'claude-code', account: ACCOUNT, rate_limits: { five_hour: { used_percentage: used, resets_at: Math.floor(resets / 1000) } } });

async function startedAndHolding(w: World, issue: number, more = ''): Promise<string> {
  const ask = await startRun(w, issue, more);
  const { words } = await midTurn(w, ask, issue, 1);
  await mustHold(w, `${words} is in the middle of its turn`);
  return ask;
}

async function untilItWaitsForYou(w: World): Promise<string> {
  const ask = await startedAndHolding(w, WAITS);
  letGo(w, WAITS, 1);
  await attemptEnded(w, ask, WAITS, 1);
  await rowSays(w, ask, WAITS, /^needs you: /);
  return ask;
}
async function untilItWaitsForTheWindow(w: World): Promise<string> {
  const resets = Date.now() + 180 * MIN;
  await reportWindow(w, 5, resets);
  const ask = await startedAndHolding(w, WINDOW, ', up to 50% of each plan window');
  await reportWindow(w, 60, resets);
  letGo(w, WINDOW, 1);
  await attemptEnded(w, ask, WINDOW, 1);
  await rowSays(w, ask, WINDOW, /plan window/);
  return ask;
}
async function untilItIsPaused(w: World): Promise<string> {
  const ask = await startedAndHolding(w, PAUSED);
  const paused = await w.deep(['work', 'pause', '--repo', w.checkout, '--json']);
  if (paused.code !== 0) blocked(`deep work pause ended with exit ${paused.code}: ${paused.stderr.slice(-600)}`);
  letGo(w, PAUSED, 1);
  const over = await waitUntil(() => stepAt(launchOf(w, PAUSED, 1), 'hook Stop'), 10 * MIN, SECOND);
  if (over === undefined) blocked(`the turn that ran as ${ask} was paused never finished`);
  return ask;
}

async function judgeLetsGo(w: World, ask: string, state: string): Promise<void> {
  const from = Date.now();
  const samples: Sample[] = [];
  const last = (): Sample => samples.at(-1)!;
  await samplesUntil(w, () => last().held.length === 0 || last().at >= from + RELEASE_MS, 10 * MIN, samples);
  if (last().held.length > 0) {
    const kept = heldWords(last());
    await samplesUntil(w, () => last().held.length === 0, 2 * MIN, samples);
    if (last().held.length === 0 && loadavg()[0]! >= availableParallelism()) blocked(`INCONCLUSIVE: with ${state}, ${ask}'s hub let go later than 30 s, at a 1-minute load of ${loadavg()[0]!.toFixed(0)} on ${availableParallelism()} cores`);
    must(false, `the run ${ask} keeps the Mac awake with ${state}: 30 s later the hub still holds ${kept}`);
  }
  await w.show();
  const later = readHub(w);
  must(later.held.length === 0, `the run ${ask} keeps the Mac awake with ${state}: the hub let go and then held ${heldWords(later)} again`);
}

test(named(3), async () => {
  const w = await openWorld({ [WAITS]: ['asks'], [WINDOW]: ['held'], [PAUSED]: ['held'] });
  signIn(w);
  await judgeLetsGo(w, await untilItWaitsForYou(w), 'its only attempt waiting for your answer');
  await judgeLetsGo(w, await untilItWaitsForTheWindow(w), 'a plan window that resets in 3 hours');
  await judgeLetsGo(w, await untilItIsPaused(w), 'the run paused');

  const planted = await openWorld({ [WAITS]: ['asks'] }, PLANTS.whileRunExists);
  const ask = await untilItWaitsForYou(planted);
  await mustFail(`the planted hub ${PLANTS.whileRunExists}`, () => judgeLetsGo(planted, ask, 'its only attempt waiting for your answer'), [ask]);
}, 180 * MIN);
