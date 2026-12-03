import { afterEach, expect, test } from 'vitest';
import { ISSUE, openWorld, processStarts, startFixtureEndpoint, type FixtureEndpoint, type World } from './helpers.ts';

let world: World | undefined;
let endpoint: FixtureEndpoint | undefined;
afterEach(async () => {
  await world?.close();
  await endpoint?.close();
  world = undefined;
  endpoint = undefined;
});

const PROMPT = 'Fix the flaky login test\nIt fails on CI about half the time.\nSee the last three runs.';

test('#4033.682584dc with utility_model unset a title is the first line of the prompt, the same on every call, with no request to any endpoint and no process started', async () => {
  endpoint = await startFixtureEndpoint('http_chat');
  world = await openWorld({ env: { OPENAI_BASE_URL: endpoint.url, ANTHROPIC_BASE_URL: endpoint.url } });
  const first = await world.runner.utility({ task: 'title', text: PROMPT, issue: ISSUE });
  const again = await world.runner.utility({ task: 'title', text: PROMPT, issue: ISSUE });
  const other = await world.runner.utility({ task: 'title', text: 'Rename the budget ledger\nand its tests', issue: ISSUE });
  expect(first).toMatchObject({ status: 'done', text: 'Fix the flaky login test' });
  expect(again).toEqual(first);
  expect(other).toMatchObject({ status: 'done', text: 'Rename the budget ledger' });
  expect(endpoint.requests.length, 'no request reached the endpoint').toBe(0);
  expect(world.starts.length, 'the supervisor started no process').toBe(0);
  expect(await processStarts(world), 'the record holds no process.starting').toBe(0);
});
