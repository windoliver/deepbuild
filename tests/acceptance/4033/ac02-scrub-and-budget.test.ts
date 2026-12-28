import { afterEach, expect, test } from 'vitest';
import { approveBudget, diffWithSecret, fakeGithubToken, ISSUE, openWorld, processStarts, startFixtureEndpoint, summarizeDiffWithSecret, utilityModelFor, type FixtureEndpoint, type World } from './helpers.ts';

let world: World | undefined;
let endpoint: FixtureEndpoint | undefined;
afterEach(async () => {
  await world?.close();
  await endpoint?.close();
  world = undefined;
  endpoint = undefined;
});

test('#4033.428ea624 a diff holding a planted GitHub token is summarized over http_messages with the token scrubbed from every byte sent and no tool definitions', async () => {
  endpoint = await startFixtureEndpoint('http_messages');
  world = await openWorld({ utility_model: utilityModelFor(endpoint, 'http_messages') });
  const { result, findings } = await summarizeDiffWithSecret(world, endpoint);
  expect(result.status, JSON.stringify(result)).toBe('done');
  expect(findings).toEqual([]);
  expect(world.starts.length, 'the supervisor started no process').toBe(0);
});

test('#4033.428ea624 a call whose price exceeds the approved budget is BLOCKED (cause: budget) before any request is sent', async () => {
  endpoint = await startFixtureEndpoint('http_chat');
  world = await openWorld({ utility_model: utilityModelFor(endpoint, 'http_chat') });
  await approveBudget(world, 0.005);
  const result = await world.runner.utility({ task: 'summary', text: diffWithSecret(fakeGithubToken()), issue: ISSUE });
  expect(result).toMatchObject({ status: 'BLOCKED', cause: 'budget' });
  expect(endpoint.requests.length, 'no request reached the endpoint').toBe(0);
  expect(world.starts.length, 'the supervisor started no process').toBe(0);
  expect(await processStarts(world), 'the record holds no process.starting').toBe(0);
});
