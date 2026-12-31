import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect } from 'vitest';
import type { RecordedRun } from '@deepbuild/gate';
import type { Connection } from '@deepbuild/record';
import { sleep } from '../../../tests/acceptance/29/h-d.ts';
import { GateRunner, type GateOptions } from '../src/gate-runner.js';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

const EMPTY = createHash('sha256').update('').digest('hex');
const check = { check: 'slow-check', command: 'sh slow-check', covers: ['R1'], depth: 'unit' as const, on_base: 'passes' as const, asserts: [] };
export const until = async (test: () => boolean) => { const end = Date.now() + 1000; while (!test() && Date.now() < end) await sleep(20); };

function worktree(): string {
  const dir = mkdtempSync(join(tmpdir(), 'carry-'));
  dirs.push(dir);
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  git('add', '-A');
  git('commit', '-qm', 'one');
  return dir;
}

function snapshotsOf(dir: string): ReturnType<GateOptions['checkouts']> {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: 'pipe', env: { ...process.env, GIT_INDEX_FILE: join(dir, '.git', 'snapshot-index') } }).toString().trim();
  return {
    budget: () => ({ since: Date.now() }),
    snapshot: async () => { git('add', '-A'); const tree = git('write-tree'); return { commit: `snap-${tree}`, wrote: true, tree }; },
    checkout: async () => ({ dir, commit: 'snap' }),
    ended: async () => undefined,
  } as unknown as ReturnType<GateOptions['checkouts']>;
}

interface At { session?: string; task?: string; check?: { commit?: string; command?: string } }
export async function passedOnce(approved: string | null, first: At = {}) {
  const dir = worktree();
  const ends = new Map<string, (outcome: string) => void>();
  let runs = 0;
  const gate = new GateRunner({
    raw: async () => [{ ms: 60_000 }], now: () => Date.now(), append: async () => undefined, core: {} as Connection,
    start: async () => `run${++runs}`, ended: (run) => new Promise((done) => ends.set(run, done)), slots: () => ({ free: 1 }), budget_ms: 10, hold_ms: 100,
    checkouts: () => snapshotsOf(dir), invalid: async () => undefined, stopping: () => false, stoodIn: async () => undefined,
  });
  const stopWith = (claim: string, bytes: string | null, at: At = {}) => gate.stop({ session: at.session ?? 'S', claim, task: at.task ?? 'task:1', cwd: dir, base: 'b', requirements: [], checks: [{ ...check, approved: bytes, ...at.check }], stopAt: Date.now() });
  await stopWith('claim:A', approved, first);
  await gate.turnEnded('claim:A');
  await until(() => ends.has('run1'));
  gate.recorded('run1', {
    run: 'run1', outcome: 'passed', testsRun: 1, failures: [], evidence: [], read: [], mask: null, exit: { code: 0, signal: null, cause: 'exit' },
    output: { stdout: '', stderr: '', sha256: { stdout: EMPTY, stderr: EMPTY } }, attempts: [], seeded: [], contract: null,
  } as unknown as RecordedRun);
  ends.get('run1')!('passed');
  await until(() => gate.verdictOf('claim:A')?.checks[0]?.outcome === 'PASS');
  expect(gate.verdictOf('claim:A')?.checks[0]?.outcome, "the older bytes' run passed").toBe('PASS');
  return { ends, gate, stopWith };
}
