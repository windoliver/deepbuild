import { afterAll, describe, expect, it } from 'vitest';
import { answerRecorded, App, appWithStandIns, askCard, cardShown, cardWorld, cleanup, listShows, MINUTES, readsFromZeroOver, stepFailures, timedStep, type Step } from './helpers.ts';

afterAll(() => cleanup(), 60_000);

const EVENTS = 200_000;
const QUESTIONS = ['Which queue backs the nightly import?', 'Which region hosts the image cache?', 'Which font sets the receipt totals?'];

describe('#1578.1873d0ea the question card on a long record', () => {
  it('#1578.1873d0ea with a record of 200,000 events, presenting a card and pressing an option each paint within 100 ms at the 95th percentile, and neither reads from position 0', async () => {
    const [world, binary] = await Promise.all([cardWorld(EVENTS), appWithStandIns()]);
    expect(world.head, 'the record holds 200,000 events').toBeGreaterThanOrEqual(EVENTS);
    const app = await App.launch({ home: world.home, binary, env: world.appEnv });
    try {
      const steps: Step[] = [];
      for (const question of QUESTIONS) {
        const card = await askCard(world, question);
        expect(await listShows(app, question, 10 * MINUTES), `the list shows "${question}"`).toBe(true);
        await readsFromZeroOver(world, 5000, 10 * MINUTES);
        steps.push(await timedStep(app, world, `presenting the card "${card.question}"`, () => app.press(card.question), () => cardShown(app, card, 60_000)));
        steps.push(await timedStep(app, world, `pressing "${card.pick}" on "${card.question}"`, () => app.press(card.pick, 'AXButton'), () => answerRecorded(world, card, 60_000)));
      }
      expect(stepFailures(steps)).toEqual([]);
    } finally {
      await app.stop();
    }
  }, 40 * MINUTES);
});
