import { describe, expect, it } from 'vitest';
import { passedOnce, until } from './carry-harness.js';

describe("a session's other ask whose check of the same name was approved with other bytes (#29)", () => {
  it("runs its check on the same tree rather than carrying the first ask's pass of the older bytes", async () => {
    const { ends, gate, stopWith } = await passedOnce('sha-locked-for-task-1');
    await stopWith('claim:B', 'sha-locked-for-task-2', { task: 'task:2' });
    await gate.turnEnded('claim:B');
    await until(() => ends.has('run2'));
    expect([ends.has('run2'), gate.verdictOf('claim:B')?.checks[0]?.outcome], "task 2's check runs bytes task 1's run never ran, so that pass is not evidence for it").toEqual([true, 'pending']);
  }, 30_000);
});
