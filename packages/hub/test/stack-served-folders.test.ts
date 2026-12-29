import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { JsonValue } from '@deepbuild/contracts';
import type { LeaseTable } from '@deepbuild/leases';
import { openRecord, ulid } from '@deepbuild/record';
import { newRun } from '@deepbuild/env-local';
import { table, workingFolders, type Supervisor } from '@deepbuild/supervisor';
import type { Serving, StackEnvironment, WarmStack } from '../src/environment-port.js';
import { Stacks } from '../src/stacks.js';

const CORE = { writer: 'core', actor: 'you', scope: 'you' } as const;
const readable = process.platform === 'linux' || process.platform === 'darwin';
const ending: (() => Promise<void>)[] = [];
const ZOMBIE_SHOWN_MS = 10_000;
const DEFAULT_TEST_MS = 5_000;
afterEach(async () => { for (const end of ending.splice(0).reverse()) await end(); });

async function started(cwd: string): Promise<{ child: ChildProcess; pid: number; start: string }> {
  const child = spawn('/bin/sh', ['-c', 'echo up && exec sleep 30'], { cwd, stdio: ['ignore', 'pipe', 'ignore'] });
  ending.push(async () => { child.kill('SIGKILL'); });
  await once(child.stdout!, 'data');
  const pid = child.pid!;
  return { child, pid, start: (await table([pid])).get(pid)!.start };
}

async function exited(cwd: string): Promise<{ pid: number; start: string }> {
  const helper = await started(cwd);
  helper.child.kill('SIGKILL');
  await once(helper.child, 'exit');
  return helper;
}

async function zombie(cwd: string): Promise<{ pid: number; start: string }> {
  const parent = spawn('/usr/bin/perl', ['-e', 'my $p = fork // die; exit 0 unless $p; $| = 1; print "$p\\n"; sleep 30'], { cwd, stdio: ['ignore', 'pipe', 'ignore'] });
  ending.push(async () => { parent.kill('SIGKILL'); });
  const pid = Number(String((await once(parent.stdout!, 'data'))[0]).trim());
  await expect.poll(async () => (await table([pid])).has(pid) && !(await workingFolders([{ pid, start: (await table([pid])).get(pid)!.start }])).get(pid), { timeout: ZOMBIE_SHOWN_MS }).toBe(true);
  return { pid, start: (await table([pid])).get(pid)!.start };
}

async function stackOnCheckout(o: { containers?: WarmStack['containers']; cleanup?: () => Promise<never> } = {}) {
  const containers = o.containers ?? (async () => ({ containers: [], mounts: [] }));
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-served-')));
  const checkout = join(dir, 'checkout');
  const worktree = join(dir, 'worktree');
  mkdirSync(checkout);
  mkdirSync(worktree);
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  ending.push(async () => { await record.close(); rmSync(dir, { recursive: true, force: true }); });
  const append = async (kind: string, data: Record<string, unknown>, subject?: string): Promise<void> => {
    await record.append(CORE, { v: 1, id: ulid(Date.now()), kind, ts: Date.now(), data: data as JsonValue, ...(subject ? { subject } : {}) });
  };
  const app = newRun();
  const stack = newRun();
  const serving: Serving = {
    served: { stack, checkout, ports: {}, ready_ms: 0, steps: [], caches: [], images: [], mounts: [] },
    env: {}, hosts: [], app, appPorts: [], facts: { services: [] }, digests: {},
  };
  const warm: WarmStack = { id: stack, servicesKey: 'services', last: undefined, open: async () => undefined, serve: async () => serving, containers, end: async () => undefined };
  const environment = {
    newRun, up: async () => { throw Error('no up in this test'); }, down: async () => undefined, healthy: async () => true,
    warm: () => warm, wanted: () => true, keys: async () => ({ services: 'services', install: 'install', migrate: 'migrate', seed: 'seed' }),
  } as unknown as StackEnvironment;
  const supervisor = { cleanup: o.cleanup ?? (async (run: string) => ({ run, outcome: 'clean', left: [], stopped: [] })) } as unknown as Supervisor;
  const leases = { lease: async () => ({ status: 'granted', lease: { id: 'lease:slot' } }), release: async () => undefined, leases: async () => [] } as unknown as LeaseTable;
  const stacks = new Stacks({
    raw: (sql, params) => record.raw(sql, params), now: Date.now, plant: undefined, held: [], scrub: () => undefined,
    appendCore: (kind, data, extra) => append(kind, data, extra.subject),
    supervisor: () => supervisor, leases: () => leases, environment, stopping: () => false, session: () => undefined, pending: () => false, idle: () => true, plantedAsk: async () => undefined,
  });
  const run = newRun();
  const tracked = (pid: number, start: string) => append('process.tracked', { run: app, pid, start, pgid: pid, cwd: checkout, token: null }, app);
  const finish = async (): Promise<{ uncounted?: string }> => {
    const got = await stacks.serve({ session: 'session-1', worktree, on_base: 'passes', run, claim: 'claim:1', check: 'journey', folder: checkout, expected_ms: null });
    expect('cause' in got, JSON.stringify(got)).toBe(false);
    return stacks.finish(run);
  };
  return { checkout, tracked, finish };
}

it.skipIf(!readable)('a helper that exited with no recorded end, beside a live app in the checkout, counts the run', async () => {
  const s = await stackOnCheckout();
  const helper = await exited(s.checkout);
  await s.tracked(helper.pid, helper.start);
  const app = await started(s.checkout);
  await s.tracked(app.pid, app.start);
  expect(await s.finish()).toEqual({});
});

it.skipIf(!readable)('a pid tracked with a start that is not its own is a reused pid, gone, so a live app in the checkout counts the run', async () => {
  const s = await stackOnCheckout();
  const reused = await started(s.checkout);
  await s.tracked(reused.pid, 'not-its-start');
  const app = await started(s.checkout);
  await s.tracked(app.pid, app.start);
  expect(await s.finish()).toEqual({});
});

it.skipIf(!readable)('a stack whose every tracked app process exited leaves the run uncounted, as no app process is left to read', async () => {
  const s = await stackOnCheckout();
  const helper = await exited(s.checkout);
  await s.tracked(helper.pid, helper.start);
  expect(await s.finish()).toEqual({ uncounted: expect.stringContaining('no app process left to read') });
});

it.skipIf(!readable)('a live process with its tracked start whose folder cannot be read leaves the run uncounted, naming its pid', async () => {
  const s = await stackOnCheckout();
  const unreadable = await zombie(s.checkout);
  await s.tracked(unreadable.pid, unreadable.start);
  const app = await started(s.checkout);
  await s.tracked(app.pid, app.start);
  expect(await s.finish()).toEqual({ uncounted: expect.stringContaining(`pid ${unreadable.pid}`) });
}, ZOMBIE_SHOWN_MS + DEFAULT_TEST_MS);

it.skipIf(!readable)('a run end that throws before the tree is judged leaves the run uncounted, never counted', async () => {
  const s = await stackOnCheckout({ containers: async () => { throw Error('docker would not answer'); } });
  const app = await started(s.checkout);
  await s.tracked(app.pid, app.start);
  expect(await s.finish()).toEqual({ uncounted: expect.stringContaining('docker would not answer') });
});

it.skipIf(!readable)('a cleanup that throws after the stack was judged to serve the checkout leaves the run counted', async () => {
  const s = await stackOnCheckout({ cleanup: async () => { throw Error('docker would not stop'); } });
  const app = await started(s.checkout);
  await s.tracked(app.pid, app.start);
  expect(await s.finish()).toEqual({});
});
