import { afterEach, expect, test } from 'vitest';
import { cleanup, settledHeap, shownBytes } from '../2652/helpers.ts';
import { TEST_MS, openPrinter } from './heap-world.ts';

const OUTPUT = 8_000_000;
const ONE_LINE = 40;
const LIMIT = 64_000;
const ROUNDS = 5;

const listed = (growths: number[]): string => growths.map(shownBytes).join(', ');

afterEach(cleanup);

async function eachCheckLeavesUnderTheLimit(exit: number): Promise<void> {
  const { inspector, print } = await openPrinter();
  const growthOver = async (characters: number): Promise<number> => {
    const before = await settledHeap(inspector);
    await print(characters, exit);
    return (await settledHeap(inspector)).bytes - before.bytes;
  };
  for (const characters of [OUTPUT, ONE_LINE, ONE_LINE]) await print(characters, exit);
  const output: number[] = [];
  const line: number[] = [];
  for (let round = 0; round < ROUNDS; round++) {
    output.push(await growthOver(OUTPUT));
    line.push(await growthOver(ONE_LINE));
  }
  inspector.close();
  expect(Math.max(...output), `a check that prints 8 MB must leave the hub's retained heap under 64 KB above its value before the run: ${ROUNDS} of them left it ${listed(output)} above, and ${ROUNDS} that print one line ${listed(line)}`).toBeLessThan(LIMIT);
}

test("#2652.8e8af2a5 a check that passes and prints 8 MB leaves the hub's retained heap under 64 KB above its value before the run", () => eachCheckLeavesUnderTheLimit(0), TEST_MS);

test("#2652.8e8af2a5 a check that fails and prints 8 MB leaves the hub's retained heap under 64 KB above its value before the run", () => eachCheckLeavesUnderTheLimit(1), TEST_MS);
