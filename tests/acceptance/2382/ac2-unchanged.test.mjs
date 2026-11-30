import test from 'node:test';
import { cargo, changedSuites, heldAtBase, mergeBase, metadata, settle } from './drive.mjs';
import { editedProblems, judgeTestRun, scopeOf, suiteTargets, testBlocks, testPlan } from './judges.mjs';

const AC2 = 'AC2 #2382.b6342716';

test(`${AC2} no file of an acceptance suite that the merge base holds is edited, deleted or changed in type`, (t) => {
  const base = mergeBase();
  const changes = changedSuites(base);
  t.diagnostic(`against the merge base ${base.slice(0, 9)}: ${changes.split('\n').filter(Boolean).length} files under tests/acceptance/ differ`);
  settle(AC2, editedProblems(changes));
});

test(`${AC2} the scope crates' unit tests, and the acceptance suites the merge base builds as their test targets, pass, every unit test the merge base holds among them`, { timeout: 100 * 60_000 }, async (t) => {
  const found = await metadata();
  const scope = scopeOf(found), held = heldAtBase(mergeBase(), scope);
  const plan = testPlan(scope, held.wired, suiteTargets(found));
  t.diagnostic(`${scope.crates.length} scope crates, ${held.tests.length} unit tests and ${held.wired.length} acceptance test targets at the merge base`);
  const problems = [...plan.problems];
  for (const { args, expects } of plan.runs) {
    const run = await cargo(args, { minutes: 90 / plan.runs.length });
    const blocks = testBlocks(run.output);
    t.diagnostic(`cargo ${args.filter((arg, at) => arg !== '-p' && args[at - 1] !== '-p').join(' ')} over ${expects.length} test targets exited ${run.status ?? run.signal}: ${blocks.reduce((sum, block) => sum + block.ok.length, 0)} tests passed in ${blocks.length} test binaries`);
    problems.push(...judgeTestRun(run, expects, held.tests));
  }
  settle(AC2, problems);
});
