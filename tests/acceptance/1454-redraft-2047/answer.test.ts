import { describe, it } from 'vitest';
import { answerFailures, answersOf, pressOption, raise, sessionWorld, settled, t26, useCleanup } from '../1454/helpers.ts';
import { holds, launch, MINUTES, uncovered } from './helpers.ts';

useCleanup();

describe('#1454.67866115 a card answered in the real app', () => {
  it('#1454.67866115 in the real app, answering a card on a live fixture session reaches that session, and the record shows the answer once, from the card', async () => {
    const world = await sessionWorld();
    const app = await launch(world.home);
    try {
      const asked = await raise(world, 'Which header should the checkout page use?');
      const pressed = await pressOption(app, asked);
      const recorded = pressed.length ? pressed : await settled(async () => (answersOf(await t26.events(world.hub), asked.handle).length ? [] : ['no answer yet']), 30_000);
      let reached: string | undefined;
      if (!recorded.length) {
        let done = false;
        void asked.wait().then((answer) => { reached = answer; done = true; }, () => { done = true; });
        await settled(async () => (done ? [] : ['the session is still waiting']), 60_000);
      }
      const failures = pressed.length ? pressed : answerFailures(asked, await t26.events(world.hub), reached);
      await uncovered(app);
      holds('#1454.67866115', failures);
    } finally {
      await app.stop();
    }
  }, 15 * MINUTES);
});
