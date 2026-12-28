import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { Runs } from '../src/runs.js';

let dir: string;
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function runsRecording(kinds: string[], released: string[]): Runs {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-withdrawn-')));
  const journalFile = join(dir, 'runs.json');
  writeFileSync(journalFile, '{}');
  const sink = { write: async () => undefined, close: async () => ({ status: 'empty' }) };
  return new Runs({
    journalFile, point: () => undefined, checkouts: dir, now: () => Date.now(), plant: undefined, held: [], raw: async () => [], sync: async () => undefined, stopping: () => false,
    appendAsCore: async (e: { kind: string }) => { kinds.push(e.kind); }, appendCore: async () => undefined,
    store: () => ({ connect: () => ({ text: () => sink }) }),
    host: () => ({ start: async () => ({ status: 'started' }), wait: async () => ({ code: 0 }) }),
    supervisor: () => ({ cleanup: async () => undefined, lives: async () => false, used: () => undefined }),
    leases: () => ({ kinds: async () => [], leases: async () => [], ask: async () => ({ status: 'granted', leases: [{ id: 'lease:1' }] }), release: async (id: string) => { released.push(id); } }),
  } as never);
}

it('a run no longer wanted once its slot is granted never starts: no run.started, its slot given back', async () => {
  const kinds: string[] = [], released: string[] = [];
  const runs = runsRecording(kinds, released);
  const start = runs.start({ check: 'unit', claim: 'claim:01K74G1Z3X5V7T9R1P3N5M7K9H', commit: 'a'.repeat(40), argv: ['/usr/bin/true'], cwd: dir, lane: 'slow' }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, async () => false);
  await expect(start).rejects.toThrow(/newer snapshot/);
  expect(kinds, 'the record holds no start of it').not.toContain('run.started');
  expect(released, 'the slot it was granted goes back').toEqual(['lease:1']);
});

it('a run still wanted once its slot is granted starts', async () => {
  const kinds: string[] = [], released: string[] = [];
  const runs = runsRecording(kinds, released);
  await runs.start({ check: 'unit', claim: 'claim:01K74G1Z3X5V7T9R1P3N5M7K9H', commit: 'a'.repeat(40), argv: ['/usr/bin/true'], cwd: dir, lane: 'slow' }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, async () => true);
  expect(kinds).toContain('run.started');
});
