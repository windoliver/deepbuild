import { describe, expect, it } from 'vitest';
import { jobOnTheFakeAgentWhoseResultLineIs, openRunnerWorldOnTheFakeAgent, type ResultLine } from './helpers.ts';

const TEXT = 'The page says the build takes four minutes.';
const REASONS: [string, Partial<ResultLine>][] = [
  ['whose terminal_reason is completed', { terminal_reason: 'completed' }],
  ['with no terminal_reason', {}],
];

describe('AC5: a result line whose terminal_reason is completed, and one with no such field, read as they do on the merge base', () => {
  it.each(REASONS)('AC5: a result line %s and is_error false reads finished, its text its result, with no stop cause', async (_, reason) => {
    const world = await openRunnerWorldOnTheFakeAgent();
    const job = await world.runner.run(jobOnTheFakeAgentWhoseResultLineIs('read', { is_error: false, ...reason, result: TEXT }));
    expect({ state: job.state, cause: job.stop?.cause ?? null, result: job.result ?? null }, `job ${job.job}: ${JSON.stringify(job)}`).toEqual({ state: 'finished', cause: null, result: TEXT });
  }, 120_000);

  it.each(REASONS)('AC5: a result line %s and is_error true reads stopped with the cause unknown', async (_, reason) => {
    const world = await openRunnerWorldOnTheFakeAgent();
    const job = await world.runner.run(jobOnTheFakeAgentWhoseResultLineIs('read', { is_error: true, ...reason, result: TEXT }));
    expect({ state: job.state, cause: job.stop?.cause ?? null }, `job ${job.job}: ${JSON.stringify(job)}`).toEqual({ state: 'stopped', cause: 'unknown' });
  }, 120_000);
});
