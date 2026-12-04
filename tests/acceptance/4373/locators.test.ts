import { afterAll, beforeAll, expect, it } from 'vitest';
import { journey, openWorld, runOptions, testSecret, type World } from '../37/helpers.ts';
import { checkoutWithJourneys, journeyFile } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });
afterAll(async () => { await world?.close(); });

it('#4373.b1ca8919 a click whose locator matches three buttons fails its step naming the three and runs nothing after it, while the same journey naming its button passes', async () => {
  const { runJourney } = await journey();
  const dir = checkoutWithJourneys(['ambiguous-click', 'named-click']);
  const named = await runJourney(runOptions(world, dir, journeyFile('named-click')));
  expect(named.outcome, `the journey naming its button passes: ${JSON.stringify(named.failures)}`).toBe('passed');
  const run = await runJourney(runOptions(world, dir, journeyFile('ambiguous-click')));
  expect(run.steps.map((s) => [s.id, s.outcome]), 'each step\'s outcome').toEqual([['open', 'passed'], ['press', 'failed'], ['after', 'unrun']]);
  expect(run.outcome, 'a locator that matches three buttons fails the journey').toBe('failed');
  expect(run.failures.map((f) => f.message).join('\n'), 'the failure names how many elements matched').toMatch(/\b3 elements\b/);
}, 120_000);

it('#4373.b1ca8919 a secret typed into the plain Username field marks the screenshots from that step on and the video incomplete', async () => {
  const { runJourney } = await journey();
  const dir = checkoutWithJourneys(['secret-in-username']);
  const run = await runJourney(runOptions(world, dir, journeyFile('secret-in-username'), { secrets: { TEST_PASSWORD: testSecret() } }));
  expect(run.outcome, `the journey passes: ${JSON.stringify(run.failures)}`).toBe('passed');
  const at = run.steps.findIndex((s) => s.id === 'user');
  const marks = await Promise.all(run.steps.map(async (s) => [s.id, (await world.evidence.get(s.screenshot!))?.redaction] as const));
  expect(marks, 'each step\'s screenshot').toEqual(run.steps.map((s, i) => [s.id, i < at ? 'complete' : 'incomplete']));
  expect((await world.evidence.get(run.video!))?.redaction, 'the video').toBe('incomplete');
  expect(run.redaction, 'the run').toBe('incomplete');
}, 120_000);
