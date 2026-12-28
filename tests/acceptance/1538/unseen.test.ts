import { expect, it } from 'vitest';
import { ID, MIN, seenOnCrowd, seenVerdict, useCleanup, type Reading } from './helpers.ts';

useCleanup();

it(`AC4 ${ID.unseen} a reading of the real app that passes reads BLOCKED or INCONCLUSIVE once its display has no notch, its screen is locked, Accessibility or Screen Recording is missing, or its item has no frame`, async () => {
  const real = await seenOnCrowd();
  const plain = seenVerdict(real);
  if (plain.verdict !== 'PASS') throw Error(`INCONCLUSIVE: the real reading the conditions go into doesn't pass (${plain.verdict}: ${plain.why}), so their BLOCKED can't be told from its own failure`);
  const conditions: [string, Reading][] = [
    ['a display with no notch', { ...real, access: { ...real.access, left: null, right: null } }],
    ['a locked screen', { ...real, access: { ...real.access, locked: true } }],
    ['no Accessibility permission', { ...real, access: { ...real.access, ax: false }, item: null }],
    ['no Screen Recording permission', { ...real, access: { ...real.access, screen: false }, drawn: '' }],
    ['a status item with no frame', { ...real, item: null, parkedAfter: real.parkedBefore }],
  ];
  const read = conditions.map(([name, reading]) => `${name}: ${seenVerdict(reading).verdict}`);
  expect(read.filter((line) => !/: (BLOCKED|INCONCLUSIVE)$/.test(line))).toEqual([]);
}, 30 * MIN);
