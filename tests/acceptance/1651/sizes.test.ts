import { afterAll, describe, expect, it } from 'vitest';
import { AC, NEEDS_YOU, SIDEBAR, caught, cleanup, grownFailures, launched, MINUTES, shippedPages, toStep, type Snapshot } from './helpers.ts';

afterAll(cleanup, 60_000);

async function grownAt150(page: string, plant?: string): Promise<string[]> {
  const drive = await launched({ center: page, plant });
  try {
    const before: Snapshot = await toStep(drive, 0);
    const after: Snapshot = await toStep(drive, 3);
    return grownFailures(page, before, after);
  } finally {
    await drive.stop();
  }
}

describe('#1651 one app scale grows type and rows together', () => {
  it(`${AC.sizes}: at 150% every shipped page draws each text at 1.5× its role's size and each row at 1.5× its height; a planted row sized outside the roles fails, naming the view`, async () => {
    const failures: string[] = [];
    for (const page of await shippedPages()) failures.push(...await grownAt150(page));
    expect.soft(failures, 'every shipped page and the card at 150%, against the same page at 100%').toEqual([]);
    const planted = await grownAt150(NEEDS_YOU, 'row-height-outside-roles');
    expect(caught(planted, SIDEBAR, 'the row'), `the planted row that keeps its height wasn't caught naming ${SIDEBAR}: ${JSON.stringify(planted)}`).toBe(true);
  }, 120 * MINUTES);
});
