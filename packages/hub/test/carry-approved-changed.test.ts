import { describe, expect, it } from 'vitest';
import { passedOnce, until } from './carry-harness.js';

describe('a newer claim on the same tree after its check was approved anew (#29)', () => {
  it("runs the check again when its approved bytes changed under the same name, and carries nothing the older bytes ran", async () => {
    const { ends, gate, stopWith } = await passedOnce('sha-of-the-first-bytes');
    expect((await stopWith('claim:B', 'sha-of-the-approved-change')).changed, 'the same tree stopped again').toBe(false);
    await gate.turnEnded('claim:B');
    await until(() => ends.has('run2'));
    expect([ends.has('run2'), gate.verdictOf('claim:B')?.checks[0]?.outcome], "the check's approved bytes changed, so the older bytes' pass is not evidence for it").toEqual([true, 'pending']);
  }, 30_000);
});
