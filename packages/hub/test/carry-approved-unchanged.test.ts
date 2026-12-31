import { describe, expect, it } from 'vitest';
import { passedOnce, until } from './carry-harness.js';

describe('a newer claim on the same tree with its check unchanged (#29)', () => {
  it('carries the pass to the newer claim with no run of its own', async () => {
    const { ends, gate, stopWith } = await passedOnce('sha-of-the-bytes');
    await stopWith('claim:B', 'sha-of-the-bytes');
    await gate.turnEnded('claim:B');
    await until(() => gate.verdictOf('claim:B')?.checks[0]?.outcome === 'PASS');
    const b = gate.verdictOf('claim:B')?.checks[0];
    expect([ends.has('run2'), b?.outcome, b?.counted], 'the same check on the same tree carries its pass').toEqual([false, 'PASS', ['run1']]);
  }, 30_000);
});
