import { afterAll, describe, expect, it } from 'vitest';
import { AC, SESSION_PAGE, THEMES, atBigFailures, caught, cleanup, launched, MINUTES, overlapFailures, shippedPages, toStep, type Theme } from './helpers.ts';

afterAll(cleanup, 60_000);

const PLANTED_LABEL = 'planted-fixed-label';

async function laidOutAt150(page: string, theme: Theme, plant?: string): Promise<string[]> {
  const drive = await launched({ center: page, theme, plant });
  try {
    const s = await toStep(drive, 3);
    const where = `${page} at 1512×982, ${theme}`;
    return [...atBigFailures(where, s), ...overlapFailures(where, s)];
  } finally {
    await drive.stop();
  }
}

describe('#1651 nothing collides at 150%', () => {
  it(`${AC.overlap}: at 150% and the reference window no element overlaps a sibling and no text draws outside its parent, on every shipped page in light and dark; a planted fixed-width label fails, naming the page and the label`, async () => {
    const failures: string[] = [];
    for (const page of await shippedPages()) for (const theme of THEMES) failures.push(...await laidOutAt150(page, theme));
    expect.soft(failures, 'every shipped page and the card at 150%, light and dark, at 1512×982').toEqual([]);
    const planted = await laidOutAt150(SESSION_PAGE, 'light', 'fixed-width-label');
    expect(caught(planted, SESSION_PAGE, PLANTED_LABEL), `the planted fixed-width label wasn't caught naming ${SESSION_PAGE} and ${PLANTED_LABEL}: ${JSON.stringify(planted)}`).toBe(true);
  }, 120 * MINUTES);
});
