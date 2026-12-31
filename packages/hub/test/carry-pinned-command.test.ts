import { describe, expect, it } from 'vitest';
import { passedOnce, until } from './carry-harness.js';

const PINNED = 'c'.repeat(40);

describe('a check pinned to a commit whose command changed (#29)', () => {
  it("runs again in another session on the same pinned commit rather than reusing the older command's run", async () => {
    const { ends, gate, stopWith } = await passedOnce('sha-of-the-bytes', { check: { commit: PINNED, command: 'sh first-command' } });
    await stopWith('claim:B', 'sha-of-the-bytes', { session: 'T', check: { commit: PINNED, command: 'sh changed-command' } });
    await gate.turnEnded('claim:B');
    await until(() => ends.has('run2'));
    expect([ends.has('run2'), gate.verdictOf('claim:B')?.checks[0]?.outcome], "the pinned run ran another command, so it is not evidence for this one").toEqual([true, 'pending']);
  }, 30_000);
});
