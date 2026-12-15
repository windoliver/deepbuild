import { expect, it } from 'vitest';
import { ID, MIN, seenOnCrowdedBar, seenVerdict, useWorlds, type Reading } from './helpers.ts';

useWorlds();

it(`AC4 ${ID.unseen} a passing reading of the real app reads BLOCKED or INCONCLUSIVE with no notch, a locked screen, no Accessibility, no Screen Recording, or a status item with no frame`, async () => {
  const { reading, noStatusItem } = await seenOnCrowdedBar();
  const real = seenVerdict(reading);
  if (real.verdict !== 'PASS') throw Error(`INCONCLUSIVE: the real reading the conditions go into reads ${real.verdict} (${real.why}), so a condition's verdict can't be told from it`);
  const conditions: [string, Reading][] = [
    ['a display with no notch', { ...reading, access: { ...reading.access, left: null, right: null } }],
    ['a locked screen', { ...reading, access: { ...reading.access, locked: true } }],
    ['no Accessibility permission', { ...reading, access: { ...reading.access, ax: false }, item: null }],
    ['no Screen Recording permission', { ...reading, access: { ...reading.access, screen: false }, drawn: '' }],
    ['a status item with no frame, read from a process that has none', noStatusItem],
  ];
  const read = conditions.map(([name, r]) => `${name}: ${seenVerdict(r).verdict}`);
  expect(read.filter((line) => !/: (BLOCKED|INCONCLUSIVE)$/.test(line))).toEqual([]);
}, 40 * MIN);
