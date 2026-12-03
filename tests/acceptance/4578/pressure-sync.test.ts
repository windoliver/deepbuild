import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Conn } from '../18/mapping/helpers.ts';
import { AC4, FIXTURES, mustFail, World } from './helpers.ts';

const POLLS = 100;
const COUNTER = join(FIXTURES, 'sync-calls.mjs');

interface SyncLine { t: number; pid: number; thread: number; fn?: string; file?: string; args?: string[]; loaded?: boolean; main?: boolean }
interface Polled { polls: number; waiting: number; calls: SyncLine[]; threads: number[]; ms: number; platform: string }

async function pollPressure(plant?: string): Promise<Polled> {
  const w = new World({ cores: 4, ...(plant ? { plant } : {}), hubEnv: {} });
  const log = join(w.dir, 'sync-calls.jsonl');
  writeFileSync(log, '');
  w.extra.NODE_OPTIONS = `--import=${COUNTER}`;
  w.extra.DH4578_SYNC_LOG = log;
  const hub = await w.startHub();
  const conn = await Conn.open(hub.socket);
  try {
    await conn.hello(readFileSync(join(hub.root, 'control.token'), 'utf8').trim());
    const ask = { kinds: [], command: 'sleep 1', cwd: w.dir, jobs: 'none' };
    const holder = await conn.call('lease.wait', ask, 60_000);
    expect(holder.status, `the first lease.wait must take the slow cpu.slot: ${JSON.stringify(holder)}`).toBe('granted');
    const first = await conn.call('lease.wait', ask, 60_000);
    expect(first.status, `the second lease.wait must queue behind the held slot: ${JSON.stringify(first)}`).toBe('waiting');
    const lines = () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as SyncLine).filter((l) => l.pid === hub.pid);
    const from = Date.now();
    let waiting = 0;
    for (let i = 0; i < POLLS; i++) {
      const r = await conn.call('lease.wait', { ticket: first.ticket, secret: first.secret }, 60_000);
      if (r.status === 'waiting') waiting++;
    }
    const to = Date.now();
    const all = lines();
    const calls = all.filter((l) => l.fn && l.t >= from && l.t <= to);
    const threads = [...new Set(all.filter((l) => l.loaded).map((l) => l.thread))];
    await conn.call('lease.release', { ticket: first.ticket, secret: first.secret }).catch(() => undefined);
    await conn.call('lease.release', { ticket: holder.ticket, secret: holder.secret }).catch(() => undefined);
    const p: Polled = { polls: POLLS, waiting, calls, threads, ms: to - from, platform: process.platform };
    console.log(`AC4 ${plant ?? 'as built'}: ${POLLS} lease.wait polls in ${p.ms} ms (${waiting} answered waiting, each reading memory pressure, on ${process.platform} the hub's own reading with no test file); counter loaded in hub threads ${threads.join(', ')}; synchronous child processes during the polls: ${calls.length}${calls.length ? ` (${[...new Set(calls.map((c) => `${c.fn} ${c.file} ${(c.args ?? []).join(' ')}`))].slice(0, 5).join('; ')})` : ''}`);
    return p;
  } finally {
    conn.close();
    await w.stopHub();
  }
}

function noSyncChild(p: Polled): void {
  expect(p.threads.length, 'the counter must load in the hub\'s main thread and its core thread').toBeGreaterThanOrEqual(2);
  expect(p.waiting, `all ${POLLS} polls must find the waiter still queued, so each reads memory pressure`).toBe(POLLS);
  expect(p.calls.length, `${POLLS} polls of the hub's memory-pressure reading ran ${p.calls.length} synchronous child processes in the hub (${p.calls.slice(0, 5).map((c) => `${c.fn}(${c.file} ${(c.args ?? []).join(' ')})`).join(', ')}); there must be 0 execFileSync calls`).toBe(0);
}

describe(`${AC4} reading memory pressure never blocks the hub's event loop`, () => {
  it(`${AC4} 100 lease.wait polls of a queued waiter, each reading the hub's memory pressure, run 0 execFileSync, spawnSync or execSync calls in the hub`, async () => {
    expect(existsSync(COUNTER)).toBe(true);
    noSyncChild(await pollPressure());
  }, 600_000);

  it(`${AC4} (wrong program) a hub that reads the level with execFileSync('/usr/sbin/sysctl') (DEEP_HUB_PLANT=reads-pressure-sync) fails`, async () => {
    const p = await pollPressure('reads-pressure-sync');
    await mustFail('reads-pressure-sync', () => noSyncChild(p), ['there must be 0 execFileSync calls']);
  }, 600_000);
});
