import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { JsonValue } from '@deepbuild/contracts';
import { HeavyQueue } from '@deepbuild/hub/lease';
import { MEM_KEPT_MB, openLeases, SLOW_SLOT } from '@deepbuild/leases';
import { openRecord, ulid } from '@deepbuild/record';

export type Reply = Record<string, unknown>;
export const show = (reply: Reply): string => JSON.stringify({ status: reply['status'], line: reply['line'] });

export interface MemoryWorld {
  join(who: string, command: string): Promise<Reply>;
  poll(reply: Reply, who: string): Promise<Reply>;
  end(reply: Reply): Promise<void>;
  memoryOf(who: string): Promise<number>;
  close(): Promise<void>;
}

export async function memoryWorld(poolMb: number, commandMb: Record<string, number>): Promise<MemoryWorld> {
  const dir = mkdtempSync(join(tmpdir(), 'ac4430-'));
  const now = () => Date.now();
  const record = await openRecord({ path: join(dir, 'record.db'), now });
  const table = await openLeases({ record, now, cores: 16, memory: (poolMb + MEM_KEPT_MB) * 2 ** 20 });
  const units = (lease: object): number => (lease as { units?: number }).units ?? 1;
  const heldMb = async (): Promise<number> => (await table.leases()).filter((v) => v.lease.resource.kind === 'mem').reduce((sum, v) => sum + units(v.lease), 0);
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
    entryMemory: async (command) => commandMb[command],
    memory: { free: async () => poolMb - (await heldMb()), available: async () => undefined },
  });
  return {
    join: (who, command) => queue.wait({ kinds: [], command, cwd: dir, jobs: 'none' }, peer, async () => who),
    poll: (reply, who) => queue.wait({ ticket: reply['ticket'], secret: reply['secret'] }, peer, async () => who),
    end: async (reply) => { await queue.release({ ticket: reply['ticket'], secret: reply['secret'] }); },
    memoryOf: async (who) => (await table.leases()).filter((v) => v.lease.holder === `session:${who}` && v.lease.resource.kind === 'mem').reduce((sum, v) => sum + units(v.lease), 0),
    close: async () => {
      await record.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
