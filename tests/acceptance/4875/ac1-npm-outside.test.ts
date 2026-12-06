import { describe, expect, it } from 'vitest';
import { homebrewLikeLayout, nodeTestProject, runCheckUnder } from './helpers.js';

describe('#4875.005d973d a check that runs npm test under a Node whose npm lives outside its install', () => {
  it('#4875.005d973d npm test passes with its one passing test counted when the hub runs on a Node laid out like Homebrew\'s', async () => {
    const layout = homebrewLikeLayout();
    const checkout = nodeTestProject({
      'cart.test.mjs': "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\ntest('total is 12', () => { assert.equal(5 + 7, 12); });\n",
    });
    const run = await runCheckUnder(layout, checkout, 'npm test');
    expect(run.hub).toBe(layout.node);
    expect(run.stdout + run.stderr, 'the run could start npm').not.toContain('Operation not permitted');
    expect([run.outcome, run.testsRun, run.mask], `${run.stdout}\n${run.stderr}`).toEqual(['passed', 1, null]);
  }, 240_000);
});
