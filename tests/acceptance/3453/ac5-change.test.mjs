import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { CRITERION, ID, QUERY_BG, answerProblem, cellProblems, lookColors, removeScratch, withReplica } from './helpers.mjs';

after(removeScratch);

const PLANT = 'terminal-keeps-start-colors';

async function lightToDarkProblems(plant) {
  return withReplica('light', async (r) => {
    await r.write('hello');
    const before = await r.openTerminalTab();
    const problems = cellProblems(before, lookColors('light'), 'light').map((p) => `in light, before the change: ${p}`);
    await r.appearance('dark');
    problems.push(...cellProblems(await r.grid(), lookColors('dark'), 'dark').map((p) => `on the first frame the tab draws after the change to dark: ${p}`));
    const answer = answerProblem(await r.write(QUERY_BG), 11, lookColors('dark').bg, "the dark look's");
    if (answer) problems.push(`a query after the change: ${answer}`);
    return problems;
  }, plant);
}

describe(CRITERION.ac5, () => {
  test(`${ID.ac5} with the Terminal tab open in light, the window's change to dark draws the dark look's colors on the next frame, and OSC 11 ; ? after it answers the dark background`, { timeout: 120 * 60_000 }, async () => {
    assert.deepEqual(await lightToDarkProblems(), []);
  });

  test(`${ID.ac5} the planted host ${PLANT}, which keeps the colors its terminal started with, fails the same check, naming the answer`, { timeout: 120 * 60_000 }, async () => {
    const problems = await lightToDarkProblems(PLANT);
    assert.ok(problems.some((p) => p.includes('the answer to OSC 11 ; ?')), `the planted host fails, naming the answer to OSC 11 ; ?: ${JSON.stringify(problems)}`);
  });
});
