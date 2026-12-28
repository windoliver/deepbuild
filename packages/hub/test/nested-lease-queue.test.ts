import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openLeases, SLOW_SLOT } from '@deepbuild/leases';
import { openRecord } from '@deepbuild/record';
import { HeavyQueue } from '../src/heavy.js';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

async function queueOn(cores: number) {
  const held = mkdtempSync(join(tmpdir(), 'nested-lease-'));
  dirs.push(held);
  const now = () => Date.now();
  const table = await openLeases({ record: await openRecord({ path: join(held, 'record.db'), now }), now, cores });
  await table.declare('core', { name: 'gpu', match: 'exact', cap: 1000, cooldown: 0, cost: 0 });
  const q = new HeavyQueue({ table, now, slow: SLOW_SLOT, worktreeOf: () => undefined, agentOf: () => undefined, append: async () => 'e' });
  const peer = { pid: process.pid, start: '' };
  const plain = (command: string, kinds: string[]) => q.wait({ command, cwd: held, jobs: 'none', kinds }, peer, async () => undefined);
  const nested = (command: string, kinds: string[]) => q.wait({ command, cwd: held, jobs: 'none', kinds, nested: true }, peer, async () => undefined, async () => [process.pid]);
  return { q, plain, nested };
}

describe("a nested deep lease beside a plain one waiting for the GPU (#29)", () => {
  it('takes the exclusive GPU while every cpu.slot is held by outer leases and a plain exclusive ask waits for its slot', async () => {
    const { plain, nested } = await queueOn(4);
    expect((await plain('outer', [])).status).toBe('granted');
    expect((await plain('waiting', ['gpu:exclusive'])).status).toBe('waiting');
    const inner = await nested('inner', ['gpu:exclusive']);
    expect(inner.status, JSON.stringify(inner)).toBe('granted');
  }, 30_000);

  it('gets no shared GPU past a plain exclusive ask that holds its slot and waits only for the GPU, which then goes to it once it is free', async () => {
    const { q, plain, nested } = await queueOn(6);
    expect((await plain('outer', [])).status).toBe('granted');
    const first = await nested('first', ['gpu:shared']);
    expect(first.status).toBe('granted');
    const waiting = await plain('exclusive', ['gpu:exclusive']);
    expect(waiting.status).toBe('waiting');
    for (const n of [1, 2, 3]) expect((await nested(`stream ${n}`, ['gpu:shared'])).status, `nested shared ask ${n}`).toBe('waiting');
    await q.release({ ticket: first.ticket, secret: first.secret });
    expect((await q.wait({ ticket: waiting.ticket, secret: waiting.secret }, undefined, async () => undefined)).status).toBe('granted');
  }, 30_000);
});
