import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { granted, holder, json, openWorld, path, refusedAsHeld, type World } from './world.ts';

let w: World;
beforeEach(async () => {
  w = await openWorld();
});
afterEach(async () => {
  await w.close();
});

async function secondRefused(firstKey: string, secondKey: string): Promise<void> {
  const [one, two] = [holder(), holder()];
  const lease = granted(await w.table.lease(one, path(firstKey), 'exclusive'), `the first holder's ${firstKey}`);
  expect(lease.holder).toBe(one.holder);
  const second = await w.table.lease(two, path(secondKey), 'exclusive');
  refusedAsHeld(second, lease, `${secondKey} asked while ${firstKey} is held`);
  const held = await w.table.leases();
  expect(held.map((v) => v.lease.id), `only the first holder's lease is held, got ${json(held)}`).toEqual([lease.id]);
  const acquired = await w.acquired();
  expect(acquired.map((e) => (e.data as { holder?: string }).holder), 'only the first holder has a lease.acquired').toEqual([one.holder]);
}

async function keyRefused(key: string): Promise<void> {
  let result: unknown;
  let caught: unknown;
  try {
    result = await w.table.lease(holder(), path(key), 'exclusive');
  } catch (error) {
    caught = error;
  }
  expect(caught, `asking ${key} rejects with an error, but it resolved with ${json(result)}`).toBeInstanceOf(Error);
  expect((caught as Error).message, `the error names the key ${key}`).toContain(key);
  const held = await w.table.leases();
  expect(held, `no lease is held after ${key} is refused, got ${json(held)}`).toEqual([]);
  const acquired = await w.acquired();
  expect(acquired.map((e) => json(e.data)), `no lease.acquired is recorded after ${key} is refused`).toEqual([]);
}

async function bothGranted(firstKey: string, secondKey: string): Promise<void> {
  const [one, two] = [holder(), holder()];
  const first = granted(await w.table.lease(one, path(firstKey), 'exclusive'), `the first holder's ${firstKey}`);
  const second = granted(await w.table.lease(two, path(secondKey), 'exclusive'), `the second holder's ${secondKey}`);
  const held = await w.table.leases();
  expect(held.map((v) => v.lease.id).sort(), `both leases are held, got ${json(held)}`).toEqual([first.id, second.id].sort());
  expect(held.map((v) => v.lease.holder).sort()).toEqual([one.holder, two.holder].sort());
}

const SETTLED: [written: string, plain: string][] = [
  ['./src/a.ts', 'src/a.ts'],
  ['src/../src/a.ts', 'src/a.ts'],
  ['src/', 'src'],
];

describe('#3863.0765780a a path written two ways is one key', () => {
  for (const [written, plain] of SETTLED) {
    it(`#3863.0765780a with ${written} held exclusive, a second holder asking ${plain} is refused as held, naming the first holder's lease`, async () => {
      await secondRefused(written, plain);
    });
    it(`#3863.0765780a with ${plain} held exclusive, a second holder asking ${written} is refused as held, naming the first holder's lease`, async () => {
      await secondRefused(plain, written);
    });
  }
});

describe('#3863.2f53c694 a star inside a name is refused', () => {
  for (const key of ['src/*.ts', 'src/a*']) {
    it(`#3863.2f53c694 asking ${key} is refused with an error that names the key, and no lease is held or recorded`, async () => {
      await keyRefused(key);
    });
  }
});

describe('#3863.41303966 a key that leaves its root is refused', () => {
  for (const key of ['../a.ts', 'src/../../a.ts']) {
    it(`#3863.41303966 asking ${key} is refused with an error that names the key, and no lease is held or recorded`, async () => {
      await keyRefused(key);
    });
  }
});

describe('#3863.3b93d5e5 whole-segment stars still overlap and apart paths are both granted', () => {
  for (const [first, second] of [['src/**', 'src/a.ts'], ['src/*', 'src/a.ts']] as const) {
    it(`#3863.3b93d5e5 with ${first} held exclusive, a second holder asking ${second} stays refused`, async () => {
      await secondRefused(first, second);
    });
  }
  for (const [first, second] of [['src/a.ts', 'src/b.ts'], ['src/a.ts', 'lib/a.ts']] as const) {
    it(`#3863.3b93d5e5 ${first} and ${second} share no path and are both granted`, async () => {
      await bothGranted(first, second);
    });
  }
});
