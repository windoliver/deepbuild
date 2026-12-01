import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, expect, it, vi } from 'vitest';

const cores = vi.hoisted(() => [] as { lines: string[]; killed: string[] }[]);

vi.mock('node:fs', async (actual) => ({ ...(await actual<typeof import('node:fs')>()), existsSync: () => true }));
vi.mock('node:child_process', async (actual) => ({
  ...(await actual<typeof import('node:child_process')>()),
  spawn: () => {
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
    const core = { lines: [] as string[], killed: [] as string[] };
    cores.push(core);
    child.stdin.on('data', (chunk: Buffer) => core.lines.push(String(chunk)));
    Object.assign(child, {
      kill: (signal: string) => {
        core.killed.push(signal);
        child.stdout.end();
        child.stderr.end();
        child.emit('exit', null, signal);
        return true;
      },
    });
    return child;
  },
}));

const { Canvas } = await import('../src/canvas.js');

afterEach(() => { vi.useRealTimers(); cores.length = 0; });

it('#3927.259bd1eb a call to a silent canvas core is still waiting just before 60 s, and reads helper_timeout at 60 s with the core stopped', async () => {
  vi.useFakeTimers();
  const canvas = new Canvas('/nowhere');
  const world = { sessions: [], record: {}, file: {}, docs: [] };
  let settled: unknown = 'pending';
  void canvas.call(world, { call: 'revisions', doc: 'one' }).then((value) => { settled = value; }, (error: Error) => { settled = error; });
  let behind: unknown = 'pending';
  void canvas.call(world, { call: 'revisions', doc: 'two' }).catch((error: Error) => { behind = error; });

  await vi.advanceTimersByTimeAsync(59_999);
  expect(settled, 'the default deadline is 60 s: nothing gives up sooner').toBe('pending');
  expect(cores[0]?.killed).toEqual([]);

  await vi.advanceTimersByTimeAsync(1);
  for (let turn = 0; turn < 50 && (settled === 'pending' || behind === 'pending'); turn++) await Promise.resolve();
  expect(settled, 'at 60 s the call is answered').toBeInstanceOf(Error);
  expect((settled as Error).message).toMatch(/helper_timeout/);
  expect(cores[0]?.killed).toEqual(['SIGKILL']);
  expect(behind, 'the call waiting behind it is rejected').toBeInstanceOf(Error);
  expect((behind as Error).message).toMatch(/helper_timeout/);
  canvas.close();
});
