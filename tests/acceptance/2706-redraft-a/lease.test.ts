import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AC, PREPASS, RUNS, timeUnderLease, type Run } from './helpers.ts';

let scratch = '';
let noHub = '';
beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), 'deep-2706-redraft-a-lease-'));
  noHub = join(scratch, 'no-hub');
  mkdirSync(noHub);
});
afterEach(() => { if (scratch) rmSync(scratch, { recursive: true, force: true }); scratch = ''; });

const aReading = (): Run => new Map([['ao off', new Map([[PREPASS, [0.25]]])]]);

function anotherGpuJob(): { pid: number; stop: () => void } {
  const holder = spawn(process.execPath, ['-e', 'setInterval(() => {}, 60000)'], { stdio: 'ignore' });
  expect(holder.pid, 'the other GPU job started').toBeDefined();
  return { pid: holder.pid!, stop: () => { holder.kill('SIGTERM'); } };
}

describe(`${AC[4]} a run timed while another GPU job holds a lease reads INCONCLUSIVE, never a number`, () => {
  it(`${AC[4]} with another live job holding the machine's GPU lease file, the timed run draws nothing, reads INCONCLUSIVE naming the holder and reports no number`, async () => {
    const job = anotherGpuJob();
    try {
      const file = join(scratch, 'lease');
      writeFileSync(file, String(job.pid));
      let drew = 0;
      const got = await timeUnderLease(file, noHub, () => { drew++; return aReading(); });
      expect(got.status, 'the run reads INCONCLUSIVE').toBe('INCONCLUSIVE');
      expect(drew, 'nothing is drawn or timed while the lease is held').toBe(0);
      expect(Object.keys(got).sort(), `it reports a reason and no reading: ${JSON.stringify(got)}`).toEqual(['reason', 'status']);
      expect((got as { reason: string }).reason, 'it names the holder').toContain(String(job.pid));
      expect(readFileSync(file, 'utf8'), 'the holder\'s lease is left as it was').toBe(String(job.pid));
    } finally { job.stop(); }
  });

  it(`${AC[4]} with another job taking the lease during run 2, the timed run reads INCONCLUSIVE naming run 2 and reports no number`, async () => {
    const job = anotherGpuJob();
    try {
      const file = join(scratch, 'lease');
      let drew = 0;
      const got = await timeUnderLease(file, noHub, (k) => { drew++; if (k === 2) writeFileSync(file, String(job.pid)); return aReading(); });
      expect(got.status, 'the run reads INCONCLUSIVE').toBe('INCONCLUSIVE');
      expect((got as { reason: string }).reason, 'it names the run the lease was lost in').toContain('run 2');
      expect(Object.keys(got).sort(), `it reports a reason and no reading: ${JSON.stringify(got)}`).toEqual(['reason', 'status']);
      expect(drew, 'it stops at the run the lease was lost in: the warm-up, run 1 and run 2').toBe(3);
    } finally { job.stop(); }
  });

  it(`${AC[4]} where a hub can lease the GPU, whose lease the timed run can't see, it draws nothing and reads INCONCLUSIVE`, async () => {
    const hub = join(scratch, 'hub');
    mkdirSync(hub);
    writeFileSync(join(hub, 'control.token'), 'made-up-fixture-token\n');
    const file = join(scratch, 'lease');
    let drew = 0;
    const got = await timeUnderLease(file, hub, () => { drew++; return aReading(); });
    expect(got.status, 'the run reads INCONCLUSIVE').toBe('INCONCLUSIVE');
    expect(drew, 'nothing is drawn or timed').toBe(0);
    expect(Object.keys(got).sort(), `it reports a reason and no reading: ${JSON.stringify(got)}`).toEqual(['reason', 'status']);
    expect(existsSync(file), 'the lease file is not taken').toBe(false);
  });

  it(`${AC[4]} twin: a lease file whose holder is gone holds nothing, so the run draws a warm-up and five runs, reads them and gives the lease back`, async () => {
    const gone = spawnSync(process.execPath, ['-e', '']).pid;
    expect(gone, 'a finished process\'s PID').toBeGreaterThan(0);
    const file = join(scratch, 'lease');
    writeFileSync(file, String(gone));
    let drew = 0;
    const got = await timeUnderLease(file, noHub, () => { drew++; return aReading(); });
    expect(got.status, `the run is read: ${JSON.stringify(got)}`).toBe('READ');
    expect(drew, 'a warm-up and five runs are drawn').toBe(RUNS + 1);
    expect(got.status === 'READ' ? [got.runs.length, got.idle.length, got.loads.length] : [], 'five runs, each with its idle cores and its load').toEqual([RUNS, RUNS, RUNS]);
    expect(existsSync(file), 'the lease is given back').toBe(false);
  });
});
