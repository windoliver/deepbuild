import { afterEach, expect, test } from 'vitest';
import { cleanup } from '../322/helpers.ts';
import { failureOf } from '../322-redraft-a/world.ts';
import { PRINTED, TEST_MS, sendBackOnFailedPrints } from './world.ts';

afterEach(cleanup);

const SHOWN = 2_000;
const spaced = (text: string): string => text.replace(/\s+/g, ' ');

async function showsLastCharacters(plant?: string): Promise<void> {
  const sendBack = await sendBackOnFailedPrints(plant);
  for (const [check, { stderr, stdout }] of PRINTED) {
    const must = `${check}: the send-back must show the last ${SHOWN} characters its run printed, standard error before standard output`;
    if (stderr.length + stdout.length <= SHOWN) expect(spaced(sendBack), must).toContain(spaced(`${stderr} ${stdout}`).trim());
    else {
      expect(sendBack, must).toContain(stdout.slice(-SHOWN));
      expect(sendBack, `${must}, and none before them`).not.toContain(stdout.slice(-SHOWN - 1));
    }
  }
}

test('#2652.71abd7a1 a failed run that printed 100 characters, 2,000, 2,001 or 8 MB is sent back with the last 2,000 it printed, standard error before standard output', () => showsLastCharacters(), TEST_MS);

test('#2652.71abd7a1 a runner that keeps the first 2,000 characters fails, naming the run', async () => {
  expect(await failureOf(() => showsLastCharacters('keeps-output-head'))).toMatch(/^prints-2001: the send-back must show the last 2000 characters/);
}, TEST_MS);
