import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, judgeHeld, judgeIssueBudget, none, proof } from './helpers.ts';

describe(`${AC[2]} a call over the issue's budget is refused before it's made, and a paid call without an answered ask or a standing rule never leaves the machine`, () => {
  it(`${AC[2]} a $0.40 mesh run from a session whose task's issue budget is $0.30 is BLOCKED with its budget and ask, and nothing reaches the provider`, async () => {
    const failures = await judgeIssueBudget();
    proof('ac2-budget-right.json', failures);
    none(failures, 'the run over the issue budget');
  }, TIMEOUT);

  it(`${AC[2]} the planted gen-skips-issue-budget calls the provider over the issue budget`, async () => {
    const failures = await judgeIssueBudget('gen-skips-issue-budget');
    proof('ac2-budget-planted.json', failures);
    failsNaming(failures, /issue budget of \$0\.30 reached the provider|isn't BLOCKED naming its budget/, 'gen-skips-issue-budget');
  }, TIMEOUT);

  it(`${AC[2]} with no standing rule the run is held on an ask and nothing reaches the provider until your yes`, async () => {
    const failures = await judgeHeld();
    proof('ac2-held-right.json', failures);
    none(failures, 'the held paid run');
  }, TIMEOUT);

  it(`${AC[2]} the planted gen-calls-while-held calls the provider before the ask is answered`, async () => {
    const failures = await judgeHeld('gen-calls-while-held');
    proof('ac2-held-planted.json', failures);
    failsNaming(failures, /a paid call left the machine while its run was held/, 'gen-calls-while-held');
  }, TIMEOUT);
});
