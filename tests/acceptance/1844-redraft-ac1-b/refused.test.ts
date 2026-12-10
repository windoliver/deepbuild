import { afterAll, describe, expect, it } from 'vitest';
import {
  answersTo, App, askAt, blocked, cleanup, collapsed, eventsOf, finishWorld, holdTheAnswerOnItsWay, ID, inconclusive, MINUTE, PLANT, quote, SECOND, sleep, theCardIsWatched,
  theHubsRefusal, watchBin, watchTheCard, worldWhoseHubRefusesTheAppsAnswers, type Ask, type HeldAnswer, type Reading, type Refusal, type World,
} from './helpers.ts';

const HOLD_MS = 4 * SECOND;
const AFTER_REFUSAL_MS = 10 * SECOND;
const WATCH_MOST_MS = 5 * MINUTE;
const LONGEST_UNSEEN_MS = 450;
const ANSWERED = /\bAnswered\b/;

const worlds: World[] = [];
const holds: HeldAnswer[] = [];
afterAll(async () => {
  for (const h of holds.splice(0)) await h.close().catch(() => undefined);
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

interface Judged { ask: Ask; failures: string[]; unsure: string[] }

const ms = (n: number): number => Math.round(n);
const answeredWords = (r: Reading): string[] => r.words.filter((t) => ANSWERED.test(t));

function judgeTheCard(who: string, readings: Reading[], pressedAt: number, refusal: Refusal, stoppedAt: number): { failures: string[]; unsure: string[] } {
  const failures: string[] = [];
  const unsure: string[] = [];
  const first = readings.find((r) => answeredWords(r).length);
  if (first) {
    const when = first.at < refusal.at ? `${ms(first.at - pressedAt)} ms after the press, before the hub's reply` : `${ms(first.at - refusal.at)} ms after the hub refused it`;
    const last = readings.at(-1)!;
    const still = answeredWords(last).length ? `, and still read it ${ms((stoppedAt - refusal.at) / SECOND)} s after the hub refused it ("${refusal.remediation.slice(0, 200)}")` : '';
    failures.push(`${who}: the card read "Answered" ${when}${still}: ${quote(answeredWords(first))}`);
  }
  const told = readings.find((r) => collapsed(r.words.join(' ')).includes(refusal.reason));
  if (!told) {
    failures.push(`${who}: the card never says why in the hub's words ("${refusal.reason}") in the ${ms((stoppedAt - refusal.at) / SECOND)} s after the hub refused it; it reads ${quote(readings.at(-1)?.words ?? [])}`);
  } else if (told.card !== 'presented') {
    const reading = `${who}: when the card first says why, ${ms(told.at - refusal.at)} ms after the hub refused it, it reads ${JSON.stringify(told.card)}, not presented again unarmed`;
    if (told.card === 'armed' && told.at - told.prev > LONGEST_UNSEEN_MS) unsure.push(`${reading}; the read before it was ${ms(told.at - told.prev)} ms earlier, time enough for a card presented again to arm`);
    else failures.push(reading);
  }
  return { failures, unsure };
}

async function answerTheHubRefuses(plant?: string): Promise<Judged> {
  const w = await worldWhoseHubRefusesTheAppsAnswers();
  worlds.push(w);
  const ask = w.asks.store!;
  const hold = await holdTheAnswerOnItsWay(w, HOLD_MS);
  holds.push(hold);
  await watchBin();
  const app = await App.launch(w, plant ? { plant } : {});
  const who = `${ask.handle} ("${ask.question}"), answered Plain files on its card and refused by the hub`;
  try {
    await app.opened(ask);
    await app.armed(ask);
    const watch = await watchTheCard(app.pid, askAt(ask), WATCH_MOST_MS);
    await theCardIsWatched(watch, askAt(ask));
    const pressedAt = Date.now();
    const pressed = await app.press('card-option:files');
    if (!pressed.found) blocked(`${ask.handle}'s card has no card-option:files to press`);
    const refusal = await theHubsRefusal(hold, ask.handle);
    await sleep(Math.max(0, refusal.at + AFTER_REFUSAL_MS - Date.now()));
    const stoppedAt = Date.now();
    const readings = await watch.stop();
    if (answersTo(await eventsOf(w), ask).length) blocked(`the hub's record holds an answer to ${ask.handle}, so the hub didn't refuse it`);
    return { ask, ...judgeTheCard(who, readings, pressedAt, refusal, stoppedAt) };
  } finally {
    await app.stop();
  }
}

let clean: Promise<Judged> | undefined;
const cleanRun = (): Promise<Judged> => (clean ??= answerTheHubRefuses());

describe(`#1844 AC1 ${ID.refused}`, () => {
  it(`${ID.refused} with the hub refusing the answer, the card never reads "Answered", says why in the hub's words and is presented again unarmed when it says why`, async () => {
    const { failures, unsure } = await cleanRun();
    expect(failures, failures.join('\n')).toEqual([]);
    if (unsure.length) inconclusive(unsure.join('\n'));
  }, 300 * MINUTE);

  it(`${ID.refused} a planted card that keeps "Answered" after the hub refused (${PLANT.keepsAnswered}) fails, naming the ask`, async () => {
    const before = await cleanRun();
    expect([...before.failures, ...before.unsure], `the clean run doesn't pass, so the plant can't be told from it: ${[...before.failures, ...before.unsure].join('\n')}`).toEqual([]);
    const planted = await answerTheHubRefuses(PLANT.keepsAnswered);
    const caught = planted.failures.filter((f) => f.startsWith(`${planted.ask.handle} `) && f.includes('read "Answered"'));
    expect(caught, `the card that keeps "Answered" wasn't caught, naming ${planted.ask.handle}: ${planted.failures.join('\n')}`).not.toEqual([]);
  }, 300 * MINUTE);
});
