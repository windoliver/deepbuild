import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openRecord, type RecordStore } from '../../../packages/record/src/index.ts';
import { openLeases, type LeaseResult, type LeaseTable } from '../../../packages/leases/src/index.ts';

const dirs: string[] = [];
const records: RecordStore[] = [];
afterAll(async () => {
  for (const record of records.splice(0)) await record.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function world(): Promise<{ record: RecordStore; table: LeaseTable }> {
  const dir = mkdtempSync(join(tmpdir(), 'dh4116-'));
  dirs.push(dir);
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  records.push(record);
  return { record, table: await openLeases({ record, now: Date.now, cores: 4 }) };
}

const A = { holder: 'session:A' };
const B = { holder: 'session:B' };
const path = (key: string) => ({ host: 'local', kind: 'path', key });

async function pair(held: string, asked: string): Promise<{ first: LeaseResult; second: LeaseResult }> {
  const { table } = await world();
  const first = await table.lease(A, path(held), 'exclusive');
  const second = await table.lease(B, path(asked), 'exclusive');
  return { first, second };
}

const overlapping: [string, string][] = [
  ['src/*.ts', 'src/a.ts'],
  ['src/api/routes.ts', 'src/api/*.ts'],
  ['src/a*', 'src/*.ts'],
  ['src/*.ts', 'src/**'],
];
const apart: [string, string][] = [
  ['src/*.ts', 'src/a.md'],
  ['src/api/routes.ts', 'src/api/*.md'],
  ['src/api/*.ts', 'src/api/*.md'],
  ['src/*.ts', 'src/lib/a.ts'],
  ['src/*.ts', 'lib/a.ts'],
];

describe('a star inside a name, on the core path kind (match: glob)', () => {
  it('#4116.3be7044e a key with a star inside a name is granted, held and recorded under its settled key', async () => {
    const { record, table } = await world();
    const got = await table.lease(A, path('./src//*.ts/'), 'exclusive');
    expect(got.status).toBe('granted');
    if (got.status !== 'granted') return;
    expect(got.lease.resource.key).toBe('src/*.ts');
    const held = (await table.leases()).filter((v) => v.lease.resource.kind === 'path');
    expect(held.map((v) => [v.lease.id, v.lease.resource.key, v.state])).toEqual([[got.lease.id, 'src/*.ts', 'held']]);
    const acquired = await record.read({ after: 0, kinds: ['lease.acquired'] });
    const keys = acquired.map((e) => (e.data as { resource: { kind: string; key: string } }).resource).filter((r) => r.kind === 'path').map((r) => r.key);
    expect(keys).toEqual(['src/*.ts']);
    const second = await table.lease(B, path('src/a.ts'), 'exclusive');
    expect(second.status).toBe('refused');
    if (second.status === 'granted') return;
    expect(second.holders.map((l) => l.id)).toEqual([got.lease.id]);
  });

  for (const [x, y] of overlapping) {
    for (const [held, asked] of [[x, y], [y, x]] as const) {
      it(`#4116.3be7044e with ${held} held exclusive, ${asked} is refused as held, naming that lease`, async () => {
        const { first, second } = await pair(held, asked);
        expect(first.status).toBe('granted');
        if (first.status !== 'granted') return;
        expect({ status: second.status, reason: 'reason' in second ? second.reason : undefined }).toEqual({ status: 'refused', reason: 'held' });
        if (second.status === 'granted') return;
        expect(second.holders.map((l) => l.id)).toEqual([first.lease.id]);
      });
    }
  }

  for (const [x, y] of apart) {
    for (const [held, asked] of [[x, y], [y, x]] as const) {
      it(`#4116.3be7044e with ${held} held exclusive, ${asked} is granted`, async () => {
        const { first, second } = await pair(held, asked);
        expect([first.status, second.status]).toEqual(['granted', 'granted']);
      });
    }
  }

  it('#4116.3be7044e a .. that would take back a segment with a star is refused, naming the key as written, and nothing is held or recorded', async () => {
    const { record, table } = await world();
    await expect(table.lease(A, path('src/*.ts/../a.ts'), 'exclusive')).rejects.toThrow('src/*.ts/../a.ts');
    expect((await table.leases()).filter((v) => v.lease.resource.kind === 'path')).toEqual([]);
    const acquired = await record.read({ after: 0, kinds: ['lease.acquired'] });
    expect(acquired.filter((e) => (e.data as { resource: { kind: string } }).resource.kind === 'path')).toEqual([]);
  });
});
