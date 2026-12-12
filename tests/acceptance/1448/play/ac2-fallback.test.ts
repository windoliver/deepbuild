import { describe, expect, it } from 'vitest';
import {
  AC, DOC, FALLBACK_SHA, GOAL, PROMPT, Pool, RUNS, SKY, TIMEOUT, liveRows, openHub, playInput, putPiece, runCheck, show, shown, skyPiece,
  type CheckResult, type Played,
} from './helpers.ts';

const ID = AC[2];
const KIND = 'live.fallback';

function goalMissedFailures(r: CheckResult): string[] {
  const failures: string[] = [];
  if (r.outcome !== 'failed') failures.push(`${KIND} doesn't fail the game whose win needs a picture to arrive: ${shown(r)}`);
  const named = r.failures.some((f) => f.message.startsWith('playtest.goal_missed') && `${f.test} ${f.message}`.includes(GOAL));
  if (!named) failures.push(`${KIND} has no failure starting playtest.goal_missed that names the goal ${GOAL}: ${shown(r)}`);
  return failures;
}

function everyAskRefused(plays: Played[], what: string): string[] {
  const failures: string[] = [];
  if (plays.length !== RUNS) failures.push(`${what}: ${plays.length} runs played with the bot, not ${RUNS}`);
  for (const [i, p] of plays.entries()) {
    if (JSON.stringify(p.call['live']) !== JSON.stringify({ refuse: true })) failures.push(`${what}, play ${i}: the replica isn't told live: {refuse: true}, but ${show(p.call['live'])}`);
    const rows = liveRows(p);
    if (rows.length === 0) failures.push(`${what}, play ${i}: the stand-in's log answers no ask: ${show(p.reply['live'])}`);
    for (const row of rows) {
      if (row['state'] !== 'refused' || row['sha256'] != null || row['template'] !== SKY || row['prompt'] !== PROMPT) failures.push(`${what}, play ${i}: an ask isn't answered refused with no picture: ${show(row)}`);
    }
  }
  return failures;
}

describe(`AC2 ${ID} a game whose win needs a picture to arrive fails live.fallback, naming the goal, and the same game with its goal fixed passes`, () => {
  it(`AC2 ${ID} live.fallback answers every ask refused: the game won only by a ready picture fails playtest.goal_missed naming ${GOAL}, and the game won once its reading settles passes`, async () => {
    const pool = await Pool.open(2);
    const hub = await openHub(pool);
    const needs = putPiece(DOC.needs, skyPiece('ready'));
    const fixed = putPiece(DOC.fixed, skyPiece('settled'));

    const missed = await runCheck(hub, KIND, playInput(needs));
    const failures = [...goalMissedFailures(missed), ...everyAskRefused(pool.botPlays(needs), 'the game that needs a picture')];
    expect(failures, failures.join('\n')).toEqual([]);

    const passed = await runCheck(hub, KIND, playInput(fixed));
    expect([passed.outcome, passed.testsRun], `${KIND} passes the game with its goal fixed, counting ${RUNS} runs: ${shown(passed)}`).toEqual(['passed', RUNS]);
    const refused = everyAskRefused(pool.botPlays(fixed), 'the game with its goal fixed');
    expect(refused, refused.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`AC2 ${ID} planted live-fallback-answers: the replica answers each ask ready with the fallback's hash, so the game passes and the judge fails naming ${GOAL}`, async () => {
    const pool = await Pool.open(2, 'live-fallback-answers');
    const hub = await openHub(pool);
    const needs = putPiece(DOC.needs, skyPiece('ready'));
    const result = await runCheck(hub, KIND, playInput(needs));
    const plays = pool.botPlays(needs);
    const answered = plays.flatMap(liveRows).filter((row) => row['state'] === 'ready' && row['sha256'] === FALLBACK_SHA);
    expect([plays.length, answered.length >= RUNS], `the planted replica plays ${RUNS} runs and answers their asks ready with the fallback ${FALLBACK_SHA}: ${show(plays.map((p) => p.reply['live']))}`).toEqual([RUNS, true]);
    const failures = goalMissedFailures(result);
    expect(failures.some((f) => f.includes(GOAL)), `the judge fails the planted replica naming ${GOAL}: ${failures.join('; ')}`).toBe(true);
  }, TIMEOUT);
});
