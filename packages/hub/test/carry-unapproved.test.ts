import { describe, expect, it } from 'vitest';
import { passedOnce, until } from './carry-harness.js';

describe('a result whose check had no approved bytes (#29)', () => {
  it('carries to no check of the same name that has approved bytes, which runs on the same tree', async () => {
    const { ends, gate, stopWith } = await passedOnce(null);
    await stopWith('claim:B', 'sha-of-approved-bytes', { task: 'task:2' });
    await gate.turnEnded('claim:B');
    await until(() => ends.has('run2'));
    expect([ends.has('run2'), gate.verdictOf('claim:B')?.checks[0]?.outcome], 'a run with no approved bytes to compare is not evidence for approved ones').toEqual([true, 'pending']);
  }, 30_000);
});
