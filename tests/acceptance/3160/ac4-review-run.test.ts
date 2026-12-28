import { expect, it } from 'vitest';
import { reviewJobRun, type ChangeSession, type ReviewAt } from '../../../packages/checks-review/src/index.ts';
import { ANSWERING_MODEL, jobOnTheFakeAgentWhoseResultLineIs, openRunnerWorldOnTheFakeAgent } from './helpers.ts';

const CHANGE_MADE_ON_ANOTHER_FAMILY: ChangeSession = {
  agent: 'claude-code',
  transcript: `${JSON.stringify({ type: 'assistant', message: { model: 'claude-opus-4-1', id: 'msg_ac3160change', type: 'message', role: 'assistant', content: [{ type: 'text', text: 'Done.' }] } })}\n`,
  route: {},
};
const REVIEW_AT: ReviewAt = {
  claim: 'claim:01J3160AC4REVIEWCLAIM00000',
  commit: 'c'.repeat(40),
  check: { check: 'check:review', digest: `d1:${'3160'.repeat(16)}`, environment: { os: 'any' }, tools: {}, source: 'definition', depth: 'unit', proof: 'static_check', oracle: 'model', covers: ['R1'] },
};

it(`AC4: a review check whose job, answered by ${ANSWERING_MODEL}, ended on prompt_too_long with is_error false does not pass, and its run names the cause context overflow; a runner that reads only the flag fails here, naming the job`, async () => {
  const world = await openRunnerWorldOnTheFakeAgent();
  const job = await world.runner.run(jobOnTheFakeAgentWhoseResultLineIs('review', { is_error: false, terminal_reason: 'prompt_too_long', result: 'Prompt is too long' }));
  const { run } = reviewJobRun(job, CHANGE_MADE_ON_ANOTHER_FAMILY, REVIEW_AT);
  const recorded = await world.runner.status(run.run);
  expect(
    { reviewRunPassed: run.outcome === 'passed', causeItsRunNames: recorded.stop?.cause ?? null },
    `the review job ${job.job}, whose result line has is_error false and terminal_reason prompt_too_long, reads ${recorded.state} with ${recorded.stop ? `the cause ${recorded.stop.cause}` : 'no cause'}; the review's run ${run.run} reads ${run.outcome}${job.refused ? `; refused: ${job.refused}` : ''}${job.blocked ? `; blocked: ${JSON.stringify(job.blocked)}` : ''}`,
  ).toEqual({ reviewRunPassed: false, causeItsRunNames: 'context_overflow' });
}, 120_000);
