import { afterEach, expect, test } from 'vitest';
import { cleanup } from '../322/helpers.ts';
import { failureOf } from '../322-redraft-a/world.ts';
import { TEST_MS } from './heap-world.ts';
import { sendBackShowsEachRunsLast2000 } from './stop-world.ts';

afterEach(cleanup);

test('#2652.71abd7a1 a failing check shows the last 2,000 characters of a run that printed 100 characters, 2,000, 2,001 and 8 MB, standard error before standard output', () => sendBackShowsEachRunsLast2000(), TEST_MS);

test('#2652.71abd7a1 a runner that keeps the first 2,000 characters fails, naming the runs that printed more', async () => {
  expect(await failureOf(() => sendBackShowsEachRunsLast2000('keeps-output-head'))).toMatch(/must show the last 2,000 characters.*the run that printed 2,001 characters.*the run that printed 8 MB/s);
}, TEST_MS);
