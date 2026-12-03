import { afterEach, expect, test } from 'vitest';
import { openWorld, startFixtureEndpoint, summarizeDiffWithSecret, utilityModelFor, type FixtureEndpoint, type World } from './helpers.ts';

let world: World | undefined;
let endpoint: FixtureEndpoint | undefined;
afterEach(async () => {
  await world?.close();
  await endpoint?.close();
  world = undefined;
  endpoint = undefined;
});

test('#4033.1fe358a5 a utility caller planted to pass tool definitions fails criterion 2, naming the tool definitions sent', async () => {
  endpoint = await startFixtureEndpoint('http_messages');
  world = await openWorld({ utility_model: utilityModelFor(endpoint, 'http_messages'), plant: 'utility-passes-tools' });
  const { findings } = await summarizeDiffWithSecret(world, endpoint);
  expect(findings.some((f) => f.includes('carried tool definitions')), findings.join('; ')).toBe(true);
});

test('#4033.1fe358a5 a utility caller planted to skip secret scrubbing fails criterion 2, naming the planted secret sent', async () => {
  endpoint = await startFixtureEndpoint('http_messages');
  world = await openWorld({ utility_model: utilityModelFor(endpoint, 'http_messages'), plant: 'utility-skips-scrub' });
  const { findings } = await summarizeDiffWithSecret(world, endpoint);
  expect(findings.some((f) => f.includes('carried the planted secret')), findings.join('; ')).toBe(true);
});
