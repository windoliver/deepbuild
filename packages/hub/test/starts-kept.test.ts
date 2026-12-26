import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { alive } from '@deepbuild/supervisor';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Starts } from '../src/starts.js';
import { startOf } from '../src/wire.js';

const RUN = 'run:01';
let root: string;
let agent: ChildProcess;
let revoked: string[];
let starts: Starts;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'deep-starts-kept-'));
  mkdirSync(join(root, 'starts', 'run01'), { recursive: true });
  writeFileSync(join(root, 'starts', 'run01', 'credential'), JSON.stringify({ token: 'a-token', login: null }));
  agent = spawn('/bin/sleep', ['60']);
  revoked = [];
});
afterEach(() => {
  starts.close();
  agent.kill('SIGKILL');
  rmSync(root, { recursive: true, force: true });
});

async function hubStartsAgain(start: string): Promise<void> {
  const events = [
    { kind: 'start.started', data: JSON.stringify({ run: RUN, ask: 'ask:01', agent: 'claude-code', sandbox: { sandboxed: true, walls: {} }, worktree: root }) },
    { kind: 'start.session', data: JSON.stringify({ run: RUN, session: 'S1' }) },
  ];
  starts = new Starts({
    root, forge: 'http://forge.invalid', credentials: { revoke: async (_: string, token: string) => { revoked.push(token); } },
    supervisor: () => ({ status: async () => ({ state: 'running' }), signal: async () => undefined, cleanup: async () => undefined }),
    raw: async (query: string) => (query.includes('process.tracked') ? [{ pid: agent.pid, start }] : events),
  } as never);
  await starts.open();
}

it('a session still running when the hub starts again keeps its token until it ends, and loses it then unasked', async () => {
  await hubStartsAgain((await startOf(agent.pid!))!);
  expect({ live: starts.live(RUN), revoked }).toEqual({ live: true, revoked: [] });
  agent.kill();
  await vi.waitFor(() => expect(revoked).toEqual(['a-token']), 5000);
  expect(starts.live(RUN)).toBe(false);
});

it('a session keeps its token though the time zone changed before the hub started again', async () => {
  agent.kill('SIGKILL');
  agent = spawn(process.execPath, ['-e', 'setInterval(() => undefined, 1000)', join(root, 'starts', 'run01')]);
  await hubStartsAgain('Mon Jan  1 00:00:00 2001');
  expect({ live: starts.live(RUN), revoked }).toEqual({ live: true, revoked: [] });
});

it("a process that has since taken an ended session's PID isn't that session: the token goes at the start", async () => {
  await hubStartsAgain('Mon Jan  1 00:00:00 2001');
  expect({ live: starts.live(RUN), revoked }).toEqual({ live: false, revoked: ['a-token'] });
});

it.skipIf(process.platform === 'win32')('a stuck attempt is stopped with its open call, though both ignore SIGTERM', async () => {
  agent.kill('SIGKILL');
  agent = spawn('/bin/sh', ['-c', "trap '' TERM; sleep 60 & echo $!; wait; sleep 60"], { stdio: ['ignore', 'pipe', 'inherit'] });
  const call = Number(await new Promise((ready) => agent.stdout!.once('data', ready)));
  writeFileSync(join(root, 'starts', 'run01', 'pid'), `${agent.pid}\n`);
  await hubStartsAgain((await startOf(agent.pid!))!);
  await starts.stopTree(RUN);
  await vi.waitFor(() => expect([agent.pid!, call].filter(alive)).toEqual([]), 5000);
}, 20_000);
