import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { Connection } from '@deepbuild/record';
import { GateRunner, type GateOptions } from '../src/gate-runner.js';

it('#324 what a claim reaches is not known while its checks are being set up, and is once they stand', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-reach-'));
  try {
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'base');
    const base = git('rev-parse', 'HEAD');
    const duringSetup: (string[] | undefined)[] = [];
    const gate: GateRunner = new GateRunner({
      raw: async () => [], now: Date.now, core: {} as Connection,
      append: async (_connection, event) => { if (event.kind === 'run.started') duringSetup.push(gate.reached('claim:c')); },
      start: async () => { throw Error('a check with a missing prerequisite starts no run'); }, ended: async () => 'missing',
      slots: () => ({ free: 1 }), budget_ms: 10_000, hold_ms: 60_000,
      checkouts: () => ({ budget: () => ({ since: Date.now() }), snapshot: async () => ({ commit: base, wrote: true, tree: 't1' }), checkout: async () => ({ dir, commit: base }), ended: async () => undefined }) as unknown as ReturnType<GateOptions['checkouts']>,
      invalid: async () => undefined, stopping: () => false, stoodIn: async () => undefined,
    });
    await gate.stop({
      session: 'S', claim: 'claim:c', task: 'task:1', cwd: dir, base, requirements: [], stopAt: Date.now(),
      checks: [{ check: 'release', approved: null, command: '', covers: [], depth: 'unit', on_base: 'passes', asserts: [], source: 'spec', prerequisite: { outcome: 'missing', cause: 'no release here' } }],
    });
    expect(duringSetup).toEqual([undefined]);
    expect(gate.reached('claim:c')).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
