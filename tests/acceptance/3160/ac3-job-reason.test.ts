import { expect, it } from 'vitest';
import { jobOnTheFakeAgentWhoseResultLineIs, openRunnerWorldOnTheFakeAgent } from './helpers.ts';

it('AC3: on the fake agent, a job whose result line has is_error false and terminal_reason prompt_too_long reads stopped with the cause context overflow, and its text is not its result; a runner that reads it finished fails here', async () => {
  const world = await openRunnerWorldOnTheFakeAgent();
  const text = 'Prompt is too long';
  const job = await world.runner.run(jobOnTheFakeAgentWhoseResultLineIs('read', { is_error: false, terminal_reason: 'prompt_too_long', result: text }));
  expect(
    { state: job.state, cause: job.stop?.cause ?? null, itsTextIsItsResult: job.result === text },
    `job ${job.job}, whose result line has is_error false and terminal_reason prompt_too_long, reads ${job.state} with the cause ${job.stop?.cause ?? 'none'} and the result ${JSON.stringify(job.result ?? null)}${job.refused ? `; refused: ${job.refused}` : ''}${job.blocked ? `; blocked: ${JSON.stringify(job.blocked)}` : ''}`,
  ).toEqual({ state: 'stopped', cause: 'context_overflow', itsTextIsItsResult: false });
}, 120_000);
