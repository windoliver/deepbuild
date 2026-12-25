import { expect, it, vi } from 'vitest';
import { onBranch, RIGHT, WRONG } from './on-branch.js';

it('a slow check that fails after its stop wakes the idle agent once, and failing alike again it asks the person', async () => {
  await onBranch(RIGHT, async (agent) => {
    const woken: string[] = [];
    const waits = () => void agent.woken().then((text) => woken.push(text), () => undefined);
    await agent.edits(WRONG);
    agent.commits();
    expect(await agent.stops()).not.toMatch(/sent this claim back/);
    waits();
    await vi.waitFor(() => expect(agent.about(agent.newest()).map((e) => e.outcome)).toContain('FAIL'), { timeout: 60_000 });
    await vi.waitFor(() => expect(woken, 'the check failed and the idle agent heard nothing').toHaveLength(1), { timeout: 10_000 });
    expect(woken[0]).toMatch(/price FAIL.*2 at 9 make 11, not 18/s);
    expect(await agent.prompted(`<task-notification>\n${woken[0]}\n</task-notification>`)).not.toMatch(/sent this claim back/);
    await agent.edits(`${WRONG}// tried again\n`);
    agent.commits();
    expect(await agent.stops()).not.toMatch(/sent this claim back/);
    waits();
    await vi.waitFor(() => expect(agent.asked().filter((question) => /stalled/.test(question))).toHaveLength(1), { timeout: 60_000 });
    expect(await agent.prompted('Carry on.')).not.toMatch(/sent this claim back/);
    expect(woken).toHaveLength(1);
  }, 5);
}, 180_000);
