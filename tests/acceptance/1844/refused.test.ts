import { afterAll, describe, expect, it } from 'vitest';
import {
  answersTo, App, askAt, cleanup, eventsOf, finishWorld, holdTheAnswerOnItsWay, hubsRefusal, ID, inconclusive, MINUTE, PLANT, quote, reasonOf, SECOND, sleep, watchBin,
  watchThePage, worldWhoseHubRefusesTheAppsAnswers, type Ask, type HeldAnswer, type Sample, type World,
} from './helpers.ts';

const HOLD_MS = 4 * SECOND;
const FRAME_MARGIN_MS = 150;
const LONGEST_GAP_MS = 450;
const ANSWERED = /\bAnswered\b/;

const worlds: World[] = [];
const held: HeldAnswer[] = [];
afterAll(async () => {
  for (const h of held.splice(0)) await h.close().catch(() => undefined);
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

interface Reading { ask: Ask; failures: string[]; unsure: string[] }

async function answerTheHubRefuses(plant?: string): Promise<Reading> {
  const w = await worldWhoseHubRefusesTheAppsAnswers();
  worlds.push(w);
  const ask = w.asks.store!;
  const hold = await holdTheAnswerOnItsWay(w, HOLD_MS);
  held.push(hold);
  await watchBin();
  const app = await App.launch(w, plant ? { plant } : {});
  const failures: string[] = [];
  const unsure: string[] = [];
  const who = `${ask.handle} ("${ask.question}"), answered Plain files on its card and refused by the hub`;
  try {
    await app.opened(ask);
    await app.armed(ask);
    const watching = watchThePage(app.pid, askAt(ask), HOLD_MS + 16 * SECOND);
    await sleep(500);
    const pressedAt = Date.now();
    const pressed = await app.press('card-option:files');
    if (!pressed.found) failures.push(`${who}: the card has no card-option:files to press`);
    const refusal = await hubsRefusal(hold, ask);
    const why = reasonOf(refusal, ask.handle);
    const samples: Sample[] = await watching;
    if (answersTo(await eventsOf(w), ask).length) failures.push(`${who}: the hub's record holds an answer, so the hub didn't refuse it`);
    const answered = samples.find((s) => s.at >= pressedAt && s.cardTexts.some((t) => ANSWERED.test(t)));
    if (answered) {
      const when = answered.at < hold.replied! ? `${Math.round(answered.at - pressedAt)} ms after the press, before the hub replied` : `${Math.round(answered.at - hold.replied!)} ms after the hub refused it ("${refusal.slice(0, 200)}")`;
      failures.push(`${who}: the card read "Answered" ${when}: ${quote(answered.cardTexts.filter((t) => ANSWERED.test(t)))}`);
    }
    const after = samples.filter((s) => s.at >= hold.replied! + FRAME_MARGIN_MS);
    const told = after.find((s) => s.pageTexts.some((t) => t.replace(/\s+/g, ' ').includes(why)));
    if (!told) {
      const lastSeen = after.at(-1) ?? samples.at(-1);
      failures.push(`${who}: the card never says why after the hub refused it ("${why}"); its page reads ${quote(lastSeen?.pageTexts ?? [])}`);
    } else if (told.card !== 'presented') {
      const reading = `${who}: when it says why, the card reads ${JSON.stringify(told.card)}, not presented again unarmed`;
      if (told.card === 'armed' && told.at - told.prev > LONGEST_GAP_MS) unsure.push(`${reading}; the read before it was ${Math.round(told.at - told.prev)} ms earlier, longer than the 500 ms it may take to arm anew`);
      else failures.push(reading);
    }
  } finally {
    await app.stop();
  }
  return { ask, failures, unsure };
}

let clean: Promise<Reading> | undefined;
const cleanRun = (): Promise<Reading> => (clean ??= answerTheHubRefuses());

describe(`#1844 AC1 ${ID.refused}`, () => {
  it(`${ID.refused} with the hub refusing the answer, the card never reads "Answered", says why and is presented again unarmed`, async () => {
    const { failures, unsure } = await cleanRun();
    expect(failures, failures.join('\n')).toEqual([]);
    if (unsure.length) inconclusive(unsure.join('\n'));
  }, 300 * MINUTE);

  it(`${ID.refused} a planted card that keeps "Answered" after the hub refused (${PLANT.keepsAnswered}) fails, naming the ask`, async () => {
    const before = await cleanRun();
    expect(before.failures, `the clean run already fails, so the plant can't be told from it: ${before.failures.join('\n')}`).toEqual([]);
    const planted = await answerTheHubRefuses(PLANT.keepsAnswered);
    const caught = planted.failures.filter((f) => f.includes(planted.ask.handle) && f.includes('"Answered"'));
    expect(caught, `the card that keeps "Answered" wasn't caught, naming ${planted.ask.handle}: ${planted.failures.join('\n')}`).not.toEqual([]);
  }, 300 * MINUTE);
});
