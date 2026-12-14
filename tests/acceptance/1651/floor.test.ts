import { afterAll, describe, expect, it } from 'vitest';
import { AC, NEEDS_YOU, caught, cleanup, floorFailures, launched, MINUTES, shippedPages, smallestStep } from './helpers.ts';

afterAll(cleanup, 60_000);

async function atSmallest(page: string, plant?: string): Promise<string[]> {
  const drive = await launched({ center: page, plant });
  try {
    const { base, smallest } = await smallestStep(drive);
    return floorFailures(page, base, smallest);
  } finally {
    await drive.stop();
  }
}

describe('#1651 the smallest step keeps the 10 pt floor', () => {
  it(`${AC.floor}: at the smallest step no text draws under 10 pt; a planted 85% step fails, naming the role`, async () => {
    const failures: string[] = [];
    for (const page of await shippedPages()) failures.push(...await atSmallest(page));
    expect.soft(failures, 'every shipped page and the card after ⌘− until the scale stops shrinking').toEqual([]);
    const planted = await atSmallest(NEEDS_YOU, 'scale-85-step');
    expect(caught(planted, 'the small role', 'under 10 pt'), `the planted 85% step wasn't caught naming the small role: ${JSON.stringify(planted)}`).toBe(true);
  }, 60 * MINUTES);
});
