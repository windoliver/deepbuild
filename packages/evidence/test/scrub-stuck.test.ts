import { spawn, spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';
import { scrubText } from '../src/index.js';

const HELD = 'held-value-0123456789';
const scrubbed = () => scrubText(`first ${HELD} last`, { held: [HELD] });

function helperOf(parent: number): number {
  const rows = spawnSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' }).stdout.split('\n').map((row) => row.trim().split(/\s+/));
  const mine = rows.find(([, ppid, command]) => Number(ppid) === parent && command?.endsWith('/deep-evidence'));
  if (!mine) throw Error('BLOCKED: this process runs no deep-evidence');
  return Number(mine[0]);
}
const alive = (pid: number): boolean => { try { return process.kill(pid, 0); } catch { return false; } };

test('a helper that stops answering is given up on by name, killed, and the next text gets a fresh one', async () => {
  const before = scrubbed();
  expect(before).not.toContain(HELD);
  const stuck = helperOf(process.pid);
  process.kill(stuck, 'SIGSTOP');
  const resumesAt45s = spawn(process.execPath, ['-e', `setTimeout(() => process.kill(${stuck}, 'SIGCONT'), 45_000)`], { stdio: 'ignore' });
  try {
    expect(scrubbed).toThrow(/^deep-evidence gave no answer in 30 s$/);
  } finally {
    resumesAt45s.kill();
  }
  expect(scrubbed()).toBe(before);
  expect(helperOf(process.pid)).not.toBe(stuck);
  await expect.poll(() => alive(stuck), { timeout: 5000 }).toBe(false);
}, 90_000);
