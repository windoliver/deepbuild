import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { homebrewLikeLayout, nodeTestProject, runCheckUnder } from './helpers.js';

describe('#4875.c6cea80e a run that runs npm from outside the Node install still can\'t read the rest of npm\'s folder\'s parent', () => {
  it('#4875.c6cea80e npm test passes while its test is refused the file of a package beside npm in the same node_modules', async () => {
    const layout = homebrewLikeLayout();
    expect(readFileSync(layout.neighbour, 'utf8')).toBe('a neighbour of npm\n');
    const checkout = nodeTestProject({
      'cart.test.mjs': "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\ntest('total is 12', () => { assert.equal(5 + 7, 12); });\n",
      'neighbour.test.mjs': `import assert from 'node:assert/strict';\nimport { readFileSync } from 'node:fs';\nimport { test } from 'node:test';\ntest('the neighbour of npm is refused', () => { assert.throws(() => readFileSync(${JSON.stringify(layout.neighbour)}, 'utf8'), { code: 'EPERM' }); });\n`,
    });
    const run = await runCheckUnder(layout, checkout, 'npm test');
    expect(run.hub).toBe(layout.node);
    expect(run.failures.map((f) => `${f.test}: ${f.message}`), `${run.stdout}\n${run.stderr}`).toEqual([]);
    expect([run.outcome, run.testsRun, run.mask], `${run.stdout}\n${run.stderr}`).toEqual(['passed', 2, null]);
  }, 240_000);
});
