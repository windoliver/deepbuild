import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { AC1, PLAY_MS, REPO, checkoutWithoutEvidence, playSeededBug, removeCopy } from './helpers.ts';

test(`${AC1} with deep-evidence absent, the hub keeps answering events.read and seeded-bug's claim reads BLOCKED naming cargo build -p deep-evidence`, async () => {
  const copy = checkoutWithoutEvidence();
  try {
    expect(existsSync(join(copy, 'target', 'debug', 'deep-evidence')), `${AC1}: the copy holds no deep-evidence`).toBe(false);
    const { claim, output } = await playSeededBug(copy);
    expect(output, `${AC1}: the kit reads the record through events.read`).not.toContain('the hub stopped answering');
    expect(claim.outcome, `${AC1}: ${claim.line}`).toBe('BLOCKED');
    expect(claim.line, `${AC1}: the claim's line names the command that builds the helper`).toContain('cargo build -p deep-evidence');
    expect(existsSync(join(REPO, 'target', 'debug', 'deep-evidence')), `${AC1}: the checkout's own deep-evidence is left in place`).toBe(true);
  } finally {
    removeCopy(copy);
  }
}, PLAY_MS + 120_000);
