import { afterEach, expect, test } from 'vitest';
import { approveBudget, eventsHoldingTokens, ISSUE, openWorld, processStarts, startFixtureEndpoint, utilityModelFor, type FixtureEndpoint, type World } from './helpers.ts';

let world: World | undefined;
let endpoint: FixtureEndpoint | undefined;
afterEach(async () => {
  await world?.close();
  await endpoint?.close();
  world = undefined;
  endpoint = undefined;
});

const p95Of = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.ceil(0.95 * values.length) - 1]!;

test("#4033.cfe7202c ten session titles from a fixture http_chat endpoint each come from the model, at under 500 ms p95 per call, with no coding-agent process started and each call's exact token counts in ledger.db", async () => {
  endpoint = await startFixtureEndpoint('http_chat');
  world = await openWorld({ utility_model: utilityModelFor(endpoint, 'http_chat') });
  await approveBudget(world, 1);
  const tookMs: number[] = [];
  const titles: string[] = [];
  for (let n = 0; n < 10; n++) {
    const began = performance.now();
    const result = await world.runner.utility({ task: 'title', text: `Fix the flaky login test number ${n}\nIt fails on CI about half the time.`, issue: ISSUE });
    tookMs.push(performance.now() - began);
    expect(result.status, `call ${n} answers: ${JSON.stringify(result)}`).toBe('done');
    titles.push((result as { text: string }).text);
  }
  expect(titles, 'each title is the text the fixture endpoint answered').toEqual(Array.from({ length: 10 }, (_, n) => endpoint!.replyOf(n)));
  expect(endpoint.requests.length, 'one request per title').toBe(10);
  const p95 = p95Of(tookMs);
  expect(p95, `p95 per call under 500 ms (calls took ${tookMs.map((ms) => Math.round(ms)).join(', ')} ms)`).toBeLessThan(500);
  expect(world.starts.length, 'the supervisor started no process').toBe(0);
  expect(await processStarts(world), 'the record holds no process.starting').toBe(0);
  const events = await world.events();
  for (let n = 0; n < 10; n++) {
    const tokens = endpoint.tokensOf(n);
    expect(eventsHoldingTokens(events, tokens).length, `ledger.db records call ${n}'s ${tokens.input} input and ${tokens.output} output tokens once`).toBe(1);
  }
});
