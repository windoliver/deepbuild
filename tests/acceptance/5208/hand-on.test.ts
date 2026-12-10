import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, finishWorld, handOnRefused, handWorld, ID, MINUTE, PLANT, type HandRun, type World } from './helpers.ts';

const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

async function refusedHandOn(plant?: string): Promise<HandRun> {
  const h = await handWorld();
  worlds.push(h.w);
  return handOnRefused(h, plant);
}
let clean: Promise<HandRun> | undefined;
const cleanRun = (): Promise<HandRun> => (clean ??= refusedHandOn());

describe(`#5208 AC1 ${ID.ac1} a card's hand-on`, () => {
  it(`${ID.ac1} with the real hub refusing a card's hand-on, the card shows the hub's remediation, never the generic line`, async () => {
    const { failures } = await cleanRun();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300 * MINUTE);

  it(`${ID.ac1} a planted app that reads message (DEEP_HUB_PLANT=${PLANT}) fails the card's hand-on, naming ask.hand_on`, async () => {
    const before = (await cleanRun()).failures;
    expect(before, `the clean app already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await refusedHandOn(PLANT);
    const caught = planted.failures.filter((f) => f.startsWith('ask.hand_on'));
    expect(caught, `the app that reads message wasn't caught naming ask.hand_on: ${planted.failures.join('\n')}`).not.toEqual([]);
  }, 300 * MINUTE);
});
