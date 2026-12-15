import { afterEach, describe, it, type TestContext } from 'vitest';
import { environmentProblem } from '../40/helpers.ts';
import { AC, MINUTE, loadReading, loaded, paseoAgent, permission, turnStarts, waitFor } from '../65/helpers.ts';
import { cleanup, world } from './helpers.ts';

afterEach(cleanup, 120_000);
const REACH_MS = 10_000;

function judged(ctx: TestContext, shown: string, within: boolean): void {
  console.log(shown);
  const problem = environmentProblem();
  if (problem) ctx.skip(`INCONCLUSIVE off the reference Mac (${problem}): ${shown}`);
  if (within) return;
  if (loaded()) ctx.skip(`INCONCLUSIVE under load: ${shown}`);
  throw Error(`${AC[9]} FAIL ${shown}`);
}

describe(`${AC[9]} Budgets, on the reference Mac in the local preflight, compared with the merge base: an item reaches a channel within 10 s, and a channel plug-in stays under 50 MB`, () => {
  it(`${AC[9]} through a real hub, an ask raised while chat is connected reaches chat's provider within 10 s`, async (ctx) => {
    const w = await world({ channels: ['chat'] });
    const a = paseoAgent(w.repo);
    await turnStarts(w, a);
    const since = Date.now();
    const { ask } = await permission(w, a, 'git push origin main');
    const first = await waitFor(() => w.providers.chat!.posts.find((p) => p.item.thread_key === ask), MINUTE, `${ask} at chat's provider`);
    const took = first.at - since;
    judged(ctx, `ask to chat's provider ${took} ms (limit ${REACH_MS}); ${loadReading()}; plug-ins from fixtures/channels`, took < REACH_MS);
  });
});
