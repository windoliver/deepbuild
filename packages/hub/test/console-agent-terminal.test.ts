import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { atConsole } from '../src/confirm.js';
import { startOf } from '../src/wire.js';

const terminals: ChildProcess[] = [];

function terminalRunning(): Promise<{ person: number; agent: number }> {
  const terminal = spawn('script', ['-qec', `sh -c 'sleep 120 & echo "pids $$ $!"; exec sleep 120'`, '/dev/null'], { stdio: ['ignore', 'pipe', 'ignore'], detached: true });
  terminals.push(terminal);
  let said = '';
  return new Promise((done, failed) => {
    terminal.stdout!.on('data', (chunk: Buffer) => {
      said += chunk.toString();
      const pids = /pids (\d+) (\d+)/.exec(said);
      if (pids) done({ person: Number(pids[1]), agent: Number(pids[2]) });
    });
    terminal.on('exit', () => failed(Error(`script exited before its shell named its processes: ${said}`)));
  });
}

const peer = async (pid: number) => ({ pid, start: (await startOf(pid))! });

describe.skipIf(process.platform !== 'linux')('the console on a terminal an agent session runs on', () => {
  let same: { person: number; agent: number };
  let other: { person: number; agent: number };
  let dir: string;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'deep-console-tty-'));
    writeFileSync(join(dir, 'seat'), 'console\n');
    process.env.DEEP_HUB_TEST_SEAT = join(dir, 'seat');
    [same, other] = await Promise.all([terminalRunning(), terminalRunning()]);
  });

  afterAll(() => {
    delete process.env.DEEP_HUB_TEST_SEAT;
    for (const pid of [same.person, same.agent, other.person, other.agent]) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
    for (const t of terminals) try { process.kill(-t.pid!, 'SIGKILL'); } catch { continue; }
    rmSync(dir, { recursive: true, force: true });
  });

  it('a console login is not the console for a pairing code while an agent session runs on the same terminal', async () => {
    expect(await atConsole(await peer(same.person), [await peer(same.agent)])).toBe(false);
  });

  it('a console login stays the console when the only agent session runs on another terminal or none runs', async () => {
    expect(await atConsole(await peer(same.person), [await peer(other.agent)])).toBe(true);
    expect(await atConsole(await peer(same.person), [])).toBe(true);
  });

  it('a console login stays the console when a session that once ran on its terminal has given its process ID to another process', async () => {
    expect(await atConsole(await peer(same.person), [{ pid: same.agent, start: 'a start no process has' }])).toBe(true);
  });
});
