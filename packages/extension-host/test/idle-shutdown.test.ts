import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { openAsks } from '@deepbuild/asks';
import { openRecord } from '@deepbuild/record';
import { openSupervisor } from '@deepbuild/supervisor';
import { openExtensionHost, openTrust } from '../src/index.js';
import { cleanup, closing, pkgOf, temp } from './package.js';

afterAll(cleanup);

const CODE = `let n = 0;
export default function (deep: any): void {
  deep.registerCheck('ext.idle.check', () => ({ outcome: 'passed', testsRun: 1, failures: [], evidence: [], read: [], mask: null }));
  deep.registerAction('ext.idle.count', { declares: 'change', input: { type: 'object', additionalProperties: false } }, async () => ({ pid: process.pid, n: ++n }));
}
`;
const IDLE_MS = 5 * 60_000;
const YOU = { writer: 'cli', actor: 'you', scope: 'you' } as const;

it('#3938 a call arriving while an idle process stops is held until the stop ends, then answered once by a fresh process', async () => {
  const dir = temp();
  let clock = Date.now();
  const now = (): number => clock;
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  closing.push(record, supervisor);

  const runs: string[] = [];
  let idle = false;
  let stopping: string | undefined;
  let release!: () => void;
  const released = new Promise<void>((resolve) => { release = resolve; });
  let entered!: () => void;
  const stopEntered = new Promise<void>((resolve) => { entered = resolve; });
  let overlapped: string | undefined;
  const start = supervisor.start.bind(supervisor);
  supervisor.start = (spec) => {
    runs.push(spec.run);
    if (stopping !== undefined) {
      overlapped = `${spec.run} started while ${stopping} was still stopping`;
      release();
    }
    return start(spec);
  };
  const clean = supervisor.cleanup.bind(supervisor);
  supervisor.cleanup = async (run) => {
    if (idle) {
      idle = false;
      stopping = run;
      entered();
      await released;
      const done = await clean(run);
      stopping = undefined;
      return done;
    }
    return clean(run);
  };
  const append = record.append.bind(record);
  record.append = (async (...args: Parameters<typeof record.append>) => {
    const done = await append(...args);
    if (args[1].kind === 'action.entered' && stopping !== undefined) setImmediate(release);
    return done;
  }) as typeof record.append;

  mkdirSync(join(dir, 'home'));
  const h = await openExtensionHost({ record, supervisor, trust: await openTrust({ record, now }), home: join(dir, 'home'), release: [], now });
  closing.push(h);
  await h.ready();
  const from = pkgOf('test/idle', CODE, { checks: ['ext.idle.check'], actions: ['ext.idle.count'] });
  const p = await h.install({ from, builtBy: null });
  expect((await h.check(p)).passed).toBe(true);
  expect((await h.load(p)).status).not.toBe('refused');

  const call = { action: 'ext.idle.count', target: { handle: 'ext:test/idle', version: '1.0.0' }, input: {}, caller: YOU };
  const first = await h.callAction(call);
  expect(first).toMatchObject({ status: 'done', output: { n: 1 } });
  const before = runs.length;

  clock += IDLE_MS + 1;
  idle = true;
  const resting = h.tick();
  await stopEntered;
  const second = await h.callAction(call);
  await resting;

  expect(overlapped).toBeUndefined();
  expect(runs.length - before).toBe(1);
  expect(second).toMatchObject({ status: 'done', output: { n: 1 } });
  expect((second as { output: { pid: number } }).output.pid).not.toBe((first as { output: { pid: number } }).output.pid);
}, 60_000);
