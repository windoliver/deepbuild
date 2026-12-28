import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MINUTE, NODE, REPO, requireWindows } from '../../acceptance/1355/helpers.ts';

afterEach(() => { vi.restoreAllMocks(); });

const STAYS = 'setInterval(() => {}, 1000)';
const ENDS = 'process.exit(0)';

describe('#1355 the kit stops only what still runs', () => {
  it("#1355 the kit's stop signals a process it started that still runs, and never the ID of one it saw end, which Windows may have given to another process by then", async () => {
    requireWindows();
    const { Owned } = await import(pathToFileURL(join(REPO, 'packages', 'conformance', 'dist', 'gate-play.js')).href) as { Owned: new () => { add(pid: number | undefined, child?: unknown): void; ended?(pid: number | undefined): void; stop(): Promise<void> } };
    const owned = new Owned();
    const started = (script: string) => spawn(NODE, ['-e', script], { stdio: 'ignore', windowsHide: true });
    const [stays, endsAsAChild, endsAsARun] = [started(STAYS), started(ENDS), started(ENDS)];
    owned.add(stays.pid, stays);
    owned.add(endsAsAChild.pid, endsAsAChild);
    owned.add(endsAsARun.pid);
    await Promise.all([endsAsAChild, endsAsARun].map((child) => new Promise((done) => child.once('exit', done))));
    owned.ended?.(endsAsARun.pid);
    const signalled: number[] = [];
    const kill = process.kill.bind(process);
    vi.spyOn(process, 'kill').mockImplementation((pid: number, signal?: string | number) => { if (signal !== 0) signalled.push(pid); return kill(pid, signal); });
    await owned.stop();
    expect([...new Set(signalled)], 'the one process still running is the only one signalled').toEqual([stays.pid]);
  }, 2 * MINUTE);
});
