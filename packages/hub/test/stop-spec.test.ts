import { expect, it } from 'vitest';
import { onBranch, RIGHT, WRONG } from './on-branch.js';

it('a claim the agent declared runs the repo\'s checks at its stop, as one the stop makes does', async () => {
  await onBranch(RIGHT, async (agent) => {
    await agent.edits(WRONG);
    agent.commits();
    const claim = await agent.claims();
    const said = await agent.stops();
    expect(agent.about(claim).map((e) => [e.kind, e.outcome]), said).toContainEqual(['verdict.made', 'FAIL']);
    expect(said).toMatch(/price FAIL/);
  });
}, 180_000);

it('a check the agent\'s own commit broke is its FAIL, sent back with what the command printed, never main\'s', async () => {
  await onBranch(RIGHT, async (agent) => {
    await agent.edits(WRONG);
    agent.commits();
    const said = await agent.stops();
    expect(agent.about(agent.newest()).filter((e) => e.kind === 'verdict.made').map((e) => e.outcome), said).toEqual(['FAIL']);
    expect(said).toMatch(/price FAIL.*2 at 9 make 11, not 18/s);
  });
}, 180_000);

it('a check that fails on main too sends nobody back, and the chat line names it', async () => {
  await onBranch(WRONG, async (agent) => {
    await agent.edits(`${WRONG}export const free = () => 0;\n`);
    agent.commits();
    const said = await agent.stops();
    expect(agent.about(agent.newest()).filter((e) => e.kind === 'verdict.made').map((e) => e.outcome), said).toEqual(['BLOCKED']);
    expect(said).not.toMatch(/sent this claim back/);
    expect(said).toMatch(/BLOCKED: price also fails/);
  });
}, 180_000);

it('a session whose start never reached the record has its stop judged all the same', async () => {
  await onBranch(RIGHT, async (agent) => {
    await agent.edits(WRONG);
    agent.commits();
    const said = await agent.stops();
    expect(agent.about(agent.newest()).filter((e) => e.kind === 'verdict.made').map((e) => e.outcome), said).toEqual(['FAIL']);
  }, 0, false);
}, 180_000);

it('a claim the agent declares after a question is on the task still open, though the session\'s start never reached the record', async () => {
  await onBranch(RIGHT, async (agent) => {
    await agent.prompted('Why does it multiply?');
    expect(agent.taskOf(await agent.claims())).toMatch(/#0$/);
  }, 0, false);
}, 180_000);
