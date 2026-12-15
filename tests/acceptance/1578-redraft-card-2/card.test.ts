import { afterEach, describe, expect, it } from 'vitest';
import { answerOf, stage, BUDGET_MS, cardWorld, cleanup, launchApp, p95, pressAndWatch, readsFromZero, rowShown, TAG, type Step, type World, type App } from './helpers.ts';

afterEach(cleanup, 120_000);

const EVENTS = 200_000;
const CARDS = 5;

interface Readings { present: number[]; press: number[]; failures: string[] }

const paintOf = (s: Step, shown: boolean): number => Math.max(s.longestMs ?? Infinity, shown ? s.shownMs ?? Infinity : 0);

async function presentAndPressEach(w: World, app: App): Promise<Readings> {
  const r: Readings = { present: [], press: [], failures: [] };
  for (const card of w.cards) {
    if (!(await rowShown(app, card, card === w.cards[0] ? 900_000 : 60_000))) {
      r.failures.push(`Needs you shows no row for "${card.question}"`);
      break;
    }
    stage(`row shown for ${card.handle}`);
    const presented = await pressAndWatch(app, card.question, undefined, { text: card.option, role: 'AXButton' });
    if (!presented.pressed) {
      r.failures.push(`presenting a card: the row for "${card.question}" took no press: ${JSON.stringify(presented)}`);
      break;
    }
    if (presented.shownMs === undefined) r.failures.push(`presenting a card: the card for "${card.question}" showed no option "${card.option}" within 60 s`);
    r.present.push(paintOf(presented, true));
    stage(`presented ${card.handle}: ${JSON.stringify(presented)}`);
    const presentZero = readsFromZero(w.reads, presented.at!, presented.endedAt!);
    if (presentZero.length) r.failures.push(`presenting a card for ${card.handle} read the record from position 0 ${presentZero.length} times: ${presentZero.slice(0, 2).join(' | ')}`);
    let answered = false;
    for (let tries = 0; tries < 10 && !answered; tries++) {
      const pressed = await pressAndWatch(app, card.option, "AXButton", undefined);
      if (!pressed.pressed) {
        r.failures.push(`pressing an option: "${card.option}" on the card for ${card.handle} took no press: ${JSON.stringify(pressed)}`);
        break;
      }
      const pressZero = readsFromZero(w.reads, pressed.at!, pressed.endedAt!);
      if (pressZero.length) r.failures.push(`pressing an option on ${card.handle} read the record from position 0 ${pressZero.length} times: ${pressZero.slice(0, 2).join(' | ')}`);
      answered = (await answerOf(w, card, 1000)) !== undefined;
      if (!answered) continue;
      r.press.push(paintOf(pressed, false));
      stage(`pressed ${card.handle}: ${JSON.stringify(pressed)}`);
    }
    if (!answered) r.failures.push(`pressing an option: the answer to ${card.handle} never reached the hub`);
  }
  return r;
}

function budgetFailures(step: string, values: number[]): string[] {
  if (values.length < CARDS) return [`${step}: only ${values.length} of ${CARDS} readings`];
  const at95 = p95(values);
  return at95 <= BUDGET_MS ? [] : [`${step}: the window painted in ${Math.round(at95)} ms at the 95th percentile, over ${BUDGET_MS} ms (readings ${values.map(Math.round).join(', ')} ms)`];
}

describe(`${TAG} a card on a record of 200,000 events`, () => {
  it(`${TAG} with a record of 200,000 events, presenting a card and pressing an option each paint within 100 ms at the 95th percentile, and neither reads from position 0`, async () => {
    const w = await cardWorld(EVENTS, CARDS);
    const app = await launchApp(w);
    stage("app launched");
    try {
      const r = await presentAndPressEach(w, app);
      expect([...r.failures, ...budgetFailures('presenting a card', r.present), ...budgetFailures('pressing an option', r.press)]).toEqual([]);
    } finally {
      await app.stop();
    }
  }, 3_600_000);
});
