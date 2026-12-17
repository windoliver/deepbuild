import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openRecord, type RecordStore } from '@deepbuild/record';
import { openLeases, type LeaseTable } from '../src/index.js';

const T0 = Date.UTC(2026, 11, 17, 12, 0, 0);
const now = (): number => T0;
const REPLICA = { name: 'replica', match: 'pool(1)', cap: 1, cooldown: 0, cost: 0 };
const replica = (key: string) => ({ host: 'local', kind: 'replica', key });

let dir: string;
let record: RecordStore;
let table: LeaseTable;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-turns-'));
  record = await openRecord({ path: join(dir, 'record.db'), now });
  table = await openLeases({ record, now });
  await table.declare('core', REPLICA);
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});
const pending = Symbol('pending');
const settledYet = <T>(turn: Promise<T>): Promise<T | typeof pending> => Promise.race([turn, new Promise<typeof pending>((resolve) => setImmediate(() => resolve(pending)))]);

describe('a turn on a lease kind', () => {
  it('is granted when a lease taken outside the turns is released, first asked first granted', async () => {
    const held = await table.lease({ holder: 'mcp:launch' }, replica('replica:launch'), 'exclusive');
    if (held.status !== 'granted') throw Error(`the launch's lease was refused: ${held.message}`);
    const first = table.turn('core', 'replica', 'play:first');
    const second = table.turn('ext:deepbuild/playtest#check:b', 'replica', 'play:second');
    expect(await settledYet(first), 'no turn is granted while the launch holds the only replica').toBe(pending);
    await table.release(held.lease.id, []);
    const firstLease = await first;
    expect(await settledYet(second), 'the second turn waits while the first holds the only replica').toBe(pending);
    await table.release(firstLease, []);
    expect(typeof (await second)).toBe('string');
  });
});
