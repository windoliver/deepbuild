import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { cleanup, commandCheck, makeHome, sha256, shownBytes } from '../2652/helpers.ts';
import { TEST_MS, openInspected, retainedHeap } from './world.ts';

afterEach(cleanup);

const LIMIT = 64e3;
const PRINTED = 8e6;
const LINE = 'one line of what a check prints\n';
const MORE_THAN_THE_HUB_KEEPS = 70;
const AT_ONCE = 10;
const READ_OVER = 3;

async function growsLittle(ends: { code: 0 | 1; outcome: 'passed' | 'failed' }): Promise<void> {
  const home = makeHome();
  const { hub, inspector } = await openInspected(home);
  const repo = join(home.tmp, 'repo');
  mkdirSync(repo);
  writeFileSync(join(repo, 'print.js'), `const [, , lines, code] = process.argv;\nprocess.exitCode = Number(code);\nprocess.stdout.write(${JSON.stringify(LINE)}.repeat(Number(lines)));\n`);
  const printing = async (bytes: number): Promise<void> => {
    const lines = bytes / LINE.length;
    const { run, finished } = await commandCheck(hub, repo, `node print.js ${lines} ${ends.code}`);
    const { outcome, evidence } = finished.data;
    if (outcome !== ends.outcome || !evidence.includes(sha256(LINE.repeat(lines)))) throw Error(`BLOCKED: ${run} must have printed ${shownBytes(bytes)} and ${ends.outcome}: ${JSON.stringify(finished.data).slice(0, 600)}`);
  };
  const growthOnEach = async (bytes: number): Promise<number> => {
    const before = await retainedHeap(inspector);
    for (let ended = 0; ended < READ_OVER; ended++) await printing(bytes);
    return ((await retainedHeap(inspector)) - before) / READ_OVER;
  };
  for (let ended = 0; ended < MORE_THAN_THE_HUB_KEEPS; ended += AT_ONCE) await Promise.all(Array.from({ length: AT_ONCE }, () => printing(0)));
  const silent = await growthOnEach(0);
  const grown = await growthOnEach(PRINTED);
  inspector.close();
  expect(grown, `a check that printed ${shownBytes(PRINTED)} and ${ends.outcome} grew the hub's retained heap by ${shownBytes(grown)}, where one that printed nothing grew it by ${shownBytes(silent)}, each the mean of ${READ_OVER}: it must grow by under ${shownBytes(LIMIT)}`).toBeLessThan(LIMIT);
}

test('#2652.8e8af2a5 a check that prints 8 MB and passes leaves the hub under 64 KB of heap above what it held before the run', () => growsLittle({ code: 0, outcome: 'passed' }), TEST_MS);

test('#2652.8e8af2a5 a check that prints 8 MB and fails leaves the hub under 64 KB of heap above what it held before the run', () => growsLittle({ code: 1, outcome: 'failed' }), TEST_MS);
