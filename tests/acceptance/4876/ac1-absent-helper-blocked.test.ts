import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { AC1, PLAY_MS, REPO, checkoutWithoutJsList, playSeededBug, removeCopy } from './helpers.ts';

test(`${AC1} with deep-js-list absent, seeded-bug's twin reads BLOCKED naming cargo build -p deep-js-list`, async () => {
  const copy = checkoutWithoutJsList();
  try {
    expect(existsSync(join(copy, 'target', 'debug', 'deep-js-list')), `${AC1}: the copy holds no deep-js-list`).toBe(false);
    const { twin } = await playSeededBug(copy);
    expect(twin.outcome, `${AC1}: ${twin.line}`).toBe('BLOCKED');
    expect(twin.line, `${AC1}: the twin's line names the command that builds the helper`).toContain('cargo build -p deep-js-list');
    expect(existsSync(join(REPO, 'target', 'debug', 'deep-js-list')), `${AC1}: the checkout's own deep-js-list is left in place`).toBe(true);
  } finally {
    removeCopy(copy);
  }
}, PLAY_MS + 120_000);
