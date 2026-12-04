import { afterEach, beforeEach, expect, it } from 'vitest';
import { PORT, SCREEN, granted, heldLeaseRows, json, openWorld, type World } from './world.ts';

const AC = '#4414.6d603120';

let w: World;
beforeEach(async () => {
  w = await openWorld();
});
afterEach(async () => {
  await w.close();
});

it(`${AC} two hosts on one port, two shared holders of one screen and four cpu.slot/slow pool holders each persist as a distinct held row of the leases projection, and a full log rebuild leaves the table identical`, async () => {
  const table = await w.openTable();
  const port = (host: string) => ({ host, kind: PORT.name, key: '3000' });
  const screen = { host: 'local', kind: SCREEN.name, key: 'screen-1' };
  const slow = { host: 'local', kind: 'cpu.slot', key: 'slow' };
  granted(await table.lease({ holder: 'session:L1' }, port('local'), 'exclusive'), 'the local port holder');
  granted(await table.lease({ holder: 'session:S1' }, port('spark'), 'exclusive'), 'the spark port holder');
  granted(await table.lease({ holder: 'session:A1' }, screen, 'shared'), 'the first shared screen holder');
  granted(await table.lease({ holder: 'session:A2' }, screen, 'shared'), 'the second shared screen holder');
  for (const holder of ['session:P1', 'session:P2', 'session:P3', 'session:P4']) granted(await table.lease({ holder }, slow, 'exclusive'), `the slow pool holder ${holder}`);
  const expected = [
    'local cpu.slot slow session:P1 exclusive',
    'local cpu.slot slow session:P2 exclusive',
    'local cpu.slot slow session:P3 exclusive',
    'local cpu.slot slow session:P4 exclusive',
    'local test.port 3000 session:L1 exclusive',
    'local test.screen screen-1 session:A1 shared',
    'local test.screen screen-1 session:A2 shared',
    'spark test.port 3000 session:S1 exclusive',
  ];
  expect(await heldLeaseRows(w.record), 'every live lease is its own held row in the leases projection').toEqual(expected);
  const before = (await w.record.table('leases')).rows;
  await w.record.rebuild();
  const after = (await w.record.table('leases')).rows;
  expect(json(after), `the leases projection rebuilt from the log equals the live one:\nlive ${json(before)}\nrebuilt ${json(after)}`).toBe(json(before));
  expect(await heldLeaseRows(w.record), 'every live lease is still its own held row after the rebuild').toEqual(expected);
});
