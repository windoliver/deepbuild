import { expect, test } from 'vitest';
import { AC, DAY, HOUR, TEST_MS, mergedFromStubForge, type PullSpec } from './helpers.ts';

const YEAR_AGO_OPENED = Date.parse('2025-11-01T09:00:00Z');
const TODAY = Date.parse('2026-12-03T08:00:00Z');
const OCTOBER = Date.parse('2026-10-01T09:00:00Z');

const FORTY: PullSpec[] = [
  { number: 1, opened: YEAR_AGO_OPENED, merged: YEAR_AGO_OPENED + DAY, updated: TODAY },
  ...Array.from({ length: 39 }, (_, i) => {
    const number = i + 2;
    const opened = OCTOBER + number * DAY;
    return { number, opened, merged: opened + HOUR };
  }),
];

test(`${AC.mergedLast} with 40 merged pull requests and a comment made today on #1, merged a year ago, the 30 Forge.merged reads are #11 to #40, the 30 merged last`, async () => {
  const { merged, asked } = await mergedFromStubForge(FORTY);
  const numbers = (merged ?? []).map((p) => p.number).sort((a, b) => a - b);
  expect(numbers, `#1 was merged on 2025-11-02 and only commented on today; the stub forge was asked ${JSON.stringify(asked.filter((a) => a.includes('/pulls?')))}`).not.toContain(1);
  expect(numbers).toEqual(Array.from({ length: 30 }, (_, i) => i + 11));
}, TEST_MS);
