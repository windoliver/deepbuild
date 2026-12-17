import { beforeAll, expect, test } from 'vitest';
import { AC2, BLOCKS, STEPS, bakeInWebPlayer, bakeOf, firstByte, firstSplit, hashesOf, memoryOf, releaseLogic, stepsToSee, type Hashes, type Split, type Variant } from './helpers.ts';

const SHUFFLE = 5376;
const REFERENCE: Variant = { name: 'one_instance on 1 thread, blocks ascending', form: 'one_instance', threads: 1, order: 'ascending' };
const VARIANTS: Variant[] = [
  { name: 'one_instance on 4 threads, blocks ascending', form: 'one_instance', threads: 4, order: 'ascending' },
  { name: 'one_instance on 4 threads, blocks in reverse', form: 'one_instance', threads: 4, order: 'descending' },
  { name: `one_instance on 4 threads, blocks shuffled by seed ${SHUFFLE}`, form: 'one_instance', threads: 4, order: { shuffle: SHUFFLE } },
  { name: 'worker_buffers on 1 thread, blocks ascending', form: 'worker_buffers', threads: 1, order: 'ascending' },
  { name: 'worker_buffers on 4 threads, blocks ascending', form: 'worker_buffers', threads: 4, order: 'ascending' },
  { name: 'worker_buffers on 4 threads, blocks in reverse', form: 'worker_buffers', threads: 4, order: 'descending' },
  { name: `worker_buffers on 4 threads, blocks shuffled by seed ${SHUFFLE}`, form: 'worker_buffers', threads: 4, order: { shuffle: SHUFFLE } },
];
const ASCENDING = [...Array(BLOCKS).keys()];

beforeAll(() => { releaseLogic(); }, 90 * 60_000);

let held: Hashes | undefined;
const reference = (): Hashes => (held ??= hashesOf(bakeOf(REFERENCE, STEPS, false), REFERENCE.name));

const partsFrom = (name: string, split: Split, theirs: Buffer): string => {
  const ours = memoryOf(bakeOf(REFERENCE, stepsToSee(split), true));
  return `${name}: step ${split.step}'s ${split.by === 'step' ? 'step hash' : 'deep hash'} reads ${split.theirs} where ${REFERENCE.name} reads ${split.ours}; after ${stepsToSee(split)} steps, ${firstByte(ours, theirs)}`;
};

function expectStartedAsAsked(variant: Variant, orders: number[][]): void {
  if (variant.order === 'descending') expect(orders.every((o) => o.join() === [...ASCENDING].reverse().join()), `${variant.name}: every step starts its blocks 7 to 0`).toBe(true);
  else if (variant.order === 'ascending') expect(orders.every((o) => o.join() === ASCENDING.join()), `${variant.name}: every step starts its blocks 0 to 7`).toBe(true);
  else expect(orders.filter((o) => o.join() !== ASCENDING.join() && [...o].sort().join() === ASCENDING.join()).length, `${variant.name}: steps start their 8 blocks in shuffled orders`).toBeGreaterThan(STEPS / 2);
}

test(`${AC2} the 8,000-agent fixture with 8 blocks gives the same step and deep hashes over 600 steps on 1 and 4 threads, with blocks ascending, in reverse and in a seeded shuffled order, in one_instance and worker_buffers`, () => {
  const ours = reference();
  const parted: string[] = [];
  for (const variant of VARIANTS) {
    const run = hashesOf(bakeOf(variant, STEPS, false), variant.name);
    expectStartedAsAsked(variant, run.orders);
    const split = firstSplit(ours, run);
    if (split) parted.push(partsFrom(variant.name, split, memoryOf(bakeOf(variant, stepsToSee(split), true))));
  }
  expect(parted, `runs that part from ${REFERENCE.name}:\n${parted.join('\n')}\n`).toEqual([]);
});

test(`${AC2} the web player gives the 8,000-agent fixture the same step and deep hashes over 600 steps as the app's runs`, async () => {
  const ours = reference();
  const split = firstSplit(ours, hashesOf(await bakeInWebPlayer(STEPS, false, 900_000), 'the web player'));
  const parted = split ? [partsFrom('the web player', split, memoryOf(await bakeInWebPlayer(stepsToSee(split), true, 900_000)))] : [];
  expect(parted, `the web player parts from ${REFERENCE.name}:\n${parted.join('\n')}\n`).toEqual([]);
});
