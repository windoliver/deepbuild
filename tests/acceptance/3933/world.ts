import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { JsonValue } from '@deepbuild/contracts';
import { HeavyQueue } from '@deepbuild/hub/lease';
import { openLeases, SLOW_SLOT } from '@deepbuild/leases';
import { openRecord, ulid } from '@deepbuild/record';

export const HEAD_MB = 600;
export const LATER_MB = 100;
const HOST_BYTES = 64 * 2 ** 30;
const KEPT_MB = 4096;
const POOL_MB = HOST_BYTES / 2 ** 20 - KEPT_MB;

export type Reply = Record<string, unknown>;
export const show = (reply: Reply): string => JSON.stringify({ status: reply['status'], line: reply['line'] });

export interface World {
  available: () => number;
  advance(ms: number): void;
  join(who: string, command: string): Promise<Reply>;
  poll(reply: Reply, who: string): Promise<Reply>;
  end(reply: Reply): Promise<void>;
  holds(who: string): Promise<Record<string, number>>;
  close(): Promise<void>;
}

export async function openWorld(): Promise<World> {
  const dir = mkdtempSync(join(tmpdir(), 'ac3933-'));
  let t = Date.now();
  const now = () => t;
  const record = await openRecord({ path: join(dir, 'record.db'), now });
  const table = await openLeases({ record, now, cores: 16, memory: HOST_BYTES });
  const units = (lease: object): number => (lease as { units?: number }).units ?? 1;
  const w: World = {
    available: () => POOL_MB,
    advance: (ms) => { t += ms; },
    join: (who, command) => queue.wait({ kinds: [], command, cwd: dir, jobs: 'none' }, peer, async () => who),
    poll: (reply, who) => queue.wait({ ticket: reply['ticket'], secret: reply['secret'] }, peer, async () => who),
    end: async (reply) => { await queue.release({ ticket: reply['ticket'], secret: reply['secret'] }); },
    holds: async (who) => Object.fromEntries((await table.leases()).filter((v) => v.lease.holder === `session:${who}`).map((v) => [v.lease.resource.kind, units(v.lease)])),
    close: async () => {
      await record.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
  const peer = { pid: process.pid, start: '' };
  const queue = new HeavyQueue({
    table, slow: SLOW_SLOT, now, pressure: () => 'normal', free: () => 100e9,
    worktreeOf: () => undefined, agentOf: () => undefined,
    append: async (kind, v, data, subject, session) => {
      const id = ulid(now());
      await record.append({ writer: 'core', actor: 'you', scope: 'you', ...(session ? { session } : {}) }, {
        id, kind, v, ts: now(), data: data as JsonValue, ...(subject ? { subject } : {}),
      });
      return id;
    },
    entryMemory: async (command) => (command.startsWith('head') ? HEAD_MB : LATER_MB),
    memory: {
      free: async () => POOL_MB - (await table.leases()).filter((v) => v.lease.resource.kind === 'mem').reduce((sum, v) => sum + units(v.lease), 0),
      available: async () => w.available(),
    },
  });
  return w;
}
