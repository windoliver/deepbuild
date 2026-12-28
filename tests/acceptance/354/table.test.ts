import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openRecord, ulid, type RecordStore } from '../../../packages/record/src/index.ts';
import { openLeases, type Lease, type LeaseResult, type LeaseTable, type Mode } from '../../../packages/leases/src/index.ts';
import { C10, C11, C12, C2 } from './helpers.ts';

const json = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => (typeof x === 'bigint' ? x.toString() : x));
const session = (): string => `session:${ulid(Date.now())}`;

let dir: string;
let record: RecordStore;
let table: LeaseTable;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'dl354-'));
  record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  table = await openLeases({ record, now: Date.now });
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});

async function coreDeclaresPath(): Promise<void> {
  const kinds = await table.kinds();
  const path = kinds.find((k) => k.name === 'path');
  expect(path, `the table openLeases returns must hold the core's kind named path: it holds ${kinds.map((k) => `${k.name} (${k.match}, ${k.plugin})`).join(', ')}`).toBeDefined();
  expect({ match: path!.match, plugin: path!.plugin }, 'the path kind matches by glob and is the core\'s').toEqual({ match: 'glob', plugin: 'core' });
}

async function asked(holder: string, key: string, mode: Mode, pair: string): Promise<LeaseResult> {
  let result: LeaseResult | undefined;
  let thrown: unknown;
  try {
    result = await table.lease({ holder }, { host: 'local', kind: 'path', key }, mode);
  } catch (error) {
    thrown = error;
  }
  expect(thrown instanceof Error ? thrown.message : thrown, `${pair}: asking the table for a ${mode} lease on the path key ${key} must end with the lease acquired or refused, and it threw`).toBeUndefined();
  return result!;
}

async function acquired(holder: string, key: string, mode: Mode, pair: string): Promise<Lease> {
  const result = await asked(holder, key, mode, pair);
  expect(result.status, `${pair}: the ${mode} lease on ${key} must be acquired, the table's status granted, got ${json(result)}`).toBe('granted');
  if (result.status !== 'granted') throw Error('unreachable');
  expect(result.lease.holder, `${pair}: the lease on ${key} is its asker's`).toBe(holder);
  return result.lease;
}

async function heldFirst(holder: string, key: string, mode: Mode, pair: string): Promise<Lease> {
  const lease = await acquired(holder, key, mode, pair);
  await coreDeclaresPath();
  return lease;
}

async function refusedNaming(holder: string, key: string, mode: Mode, blockers: Lease[], pair: string): Promise<void> {
  const result = await asked(holder, key, mode, pair);
  expect(result.status, `${pair}: the ${mode} lease on ${key} must be refused while ${blockers.map((b) => `${b.resource.key} (${b.mode})`).join(' and ')} is held, got ${json(result)}`).toBe('refused');
  if (result.status !== 'refused') throw Error('unreachable');
  for (const blocker of blockers) {
    expect(result.holders.map((l) => l.id), `${pair}: the refusal of ${key} names the lease on ${blocker.resource.key}, ${blocker.id}: ${json(result)}`).toContain(blocker.id);
    expect(result.holders.map((l) => l.holder), `${pair}: the refusal of ${key} names the holder of ${blocker.resource.key}: ${json(result)}`).toContain(blocker.holder);
  }
  const held = await table.leases();
  expect(held.map((v) => v.lease.holder), `${pair}: the refused asker holds nothing, got ${json(held)}`).not.toContain(holder);
}

describe(`${C2} ${C10} overlap on the core's path kind`, () => {
  it(`${C2} ${C10} with A holding an exclusive lease on src/**, B's src/api/*.ts is refused, naming A's lease, and B's docs/* is acquired`, async () => {
    const [a, b] = [session(), session()];
    const pair = 'A\'s src/** against B\'s src/api/*.ts';
    const lease = await heldFirst(a, 'src/**', 'exclusive', pair);
    await refusedNaming(b, 'src/api/*.ts', 'exclusive', [lease], pair);
    await acquired(b, 'docs/*', 'exclusive', 'A\'s src/** against B\'s docs/*');
  });

  it(`${C2} ${C10} two shared leases on the overlapping globs src/** and src/api/*.ts are both acquired, and an exclusive one over them is refused`, async () => {
    const [a, b, c] = [session(), session(), session()];
    const pair = 'A\'s shared src/** against B\'s shared src/api/*.ts';
    const first = await heldFirst(a, 'src/**', 'shared', pair);
    const second = await acquired(b, 'src/api/*.ts', 'shared', pair);
    const held = await table.leases();
    expect(held.map((v) => v.lease.id).sort(), `${pair}: both shared leases are held, got ${json(held)}`).toEqual([first.id, second.id].sort());
    await refusedNaming(c, 'src/api/*.ts', 'exclusive', [first, second], 'the shared src/** and src/api/*.ts against a third holder\'s exclusive src/api/*.ts');
  });
});

describe(`${C11} a narrower glob held first refuses a wider one, and two patterns that share a path refuse each other`, () => {
  for (const [held, wanted] of [['src/api/*.ts', 'src/**'], ['src/*/x.ts', 'src/api/*']] as const) {
    it(`${C11} with A holding ${held}, B's exclusive ${wanted} is refused, naming the pair ${held} and ${wanted}`, async () => {
        const [a, b] = [session(), session()];
      const pair = `the pair A's ${held} and B's ${wanted}`;
      const lease = await heldFirst(a, held, 'exclusive', pair);
      await refusedNaming(b, wanted, 'exclusive', [lease], pair);
    });
  }
});

describe(`${C12} a star inside a segment is a pattern`, () => {
  it(`${C12} with A holding an exclusive lease on src/api/routes.ts, B's exclusive src/api/*.ts is refused, naming A's lease, and B's src/api/*.md is acquired`, async () => {
    const [a, b] = [session(), session()];
    const pair = 'the pair A\'s src/api/routes.ts and B\'s src/api/*.ts';
    const lease = await heldFirst(a, 'src/api/routes.ts', 'exclusive', pair);
    await refusedNaming(b, 'src/api/*.ts', 'exclusive', [lease], pair);
    await acquired(b, 'src/api/*.md', 'exclusive', 'the pair A\'s src/api/routes.ts and B\'s src/api/*.md');
  });
});
