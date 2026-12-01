import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openRecord, ulid, type RecordStore } from '@deepbuild/record';
import { openLeases, type LeaseTable } from '../src/index.js';

const now = (): number => Date.now();
let dir: string;
let record: RecordStore;
let table: LeaseTable;
let kinds = 0;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-lease-keys-'));
  record = await openRecord({ path: join(dir, 'record.db'), now });
  table = await openLeases({ record, now });
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});
async function paths(): Promise<(key: string) => { host: string; kind: string; key: string }> {
  const kind = `test.path.k${kinds++}`;
  await table.declare('test', { name: kind, match: 'glob', cap: 1000, cooldown: 0, cost: 0 });
  return (key) => ({ host: 'local', kind, key });
}
const holder = (): { holder: string } => ({ holder: `session:${ulid(now())}` });

const NAMES = ['src', 'lib', 'a.ts', 'b.ts'];
const file = fc.array(fc.constantFrom(...NAMES), { minLength: 1, maxLength: 3 });
const noise = fc.constantFrom('', './', 'x/../', '/', './/', 'x/y/../../');
function spelling(names: readonly string[]): fc.Arbitrary<string> {
  const segment = (name: string): fc.Arbitrary<string> => fc.tuple(noise, fc.constantFrom(name, name, '*')).map(([before, s]) => before + s);
  const whole = fc.tuple(...names.map(segment), fc.constantFrom('', '/', '/.')).map((parts) => parts.slice(0, -1).join('/') + parts.at(-1));
  const cut = fc.tuple(fc.integer({ min: 0, max: names.length }), fc.integer({ min: 0, max: names.length }));
  const deep = cut.map(([a, b]) => [...names.slice(0, Math.min(a, b)), '**', ...names.slice(Math.max(a, b))].join('/'));
  return fc.oneof({ weight: 3, arbitrary: whole }, { weight: 1, arbitrary: deep }).map((key) => key.replace(/^\/+/, ''));
}
const pair = file.chain((names) => fc.tuple(fc.constant(names.join('/')), spelling(names), spelling(names)));

describe('glob keys, settled when asked', () => {
  it('never grants two holders exclusive leases on two spellings that can name one file', async () => {
    await fc.assert(fc.asyncProperty(pair, async ([named, one, two]) => {
      const path = await paths();
      const first = await table.lease(holder(), path(one), 'exclusive');
      const second = await table.lease(holder(), path(two), 'exclusive');
      expect([named, one, first.status, two, second.status]).toEqual([named, one, 'granted', two, 'refused']);
    }), { numRuns: 200, seed: 3863 });
  });

  it('holds the settled key, whatever spelling asked it', async () => {
    const path = await paths();
    const granted = await table.lease(holder(), path('./src//x/../a.ts/'), 'exclusive');
    expect(granted.status === 'granted' && granted.lease.resource.key).toBe('src/a.ts');
    expect((await table.leases()).map((view) => view.lease.resource.key)).toEqual(['src/a.ts']);
  });

  for (const [key, why] of [['/src/a.ts', 'starts at /'], ['src/*/../a.ts', '.. after *'], ['src/**/..', '.. after **'], ['./', 'names no path'], ['src/..', 'names no path'], ['a**', 'a star inside the name']] as const) {
    it(`refuses ${key}, naming it: ${why}`, async () => {
      const path = await paths();
      await expect(table.lease(holder(), path(key), 'exclusive')).rejects.toThrow(`the glob key ${key} `);
      expect(await table.leases()).toEqual([]);
    });
  }

  it('leaves a key of a kind that matches another way as written', async () => {
    await table.declare('test', { name: 'test.exact', match: 'exact', cap: 1000, cooldown: 0, cost: 0 });
    const granted = await table.lease(holder(), { host: 'local', kind: 'test.exact', key: './a*/../' }, 'exclusive');
    expect(granted.status === 'granted' && granted.lease.resource.key).toBe('./a*/../');
  });
});
