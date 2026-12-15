import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, MARCH, PREPASS, timeUnderTheLease, type RunTimes } from './helpers.ts';

const timedRun = (): RunTimes => new Map([['ao off', new Map([[PREPASS, [0.031, 0.029]], [MARCH, [0.412, 0.398]]])]]);

describe(`${AC[4]} the contact shadow's timed run under the machine's GPU lease`, () => {
  it(`${AC[4]} a run timed while another GPU job holds the lease reads INCONCLUSIVE, draws nothing and carries no number`, async () => {
    const scratch = mkdtempSync(join(tmpdir(), 'deep-2706-b-lease-'));
    const holder = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 600000)'], { stdio: 'ignore' });
    try {
      expect(holder.pid, 'the other GPU job started').toBeDefined();
      const file = join(scratch, 'lease');
      writeFileSync(file, String(holder.pid));
      let drew = 0;
      const got = await timeUnderTheLease(file, () => { drew++; return timedRun(); });
      expect(got.status, 'the run reads INCONCLUSIVE').toBe('INCONCLUSIVE');
      expect(drew, 'nothing is drawn or timed while the lease is held').toBe(0);
      const said = JSON.stringify(got).split(file).join('<lease>');
      expect(said, 'it carries no reading').not.toMatch(/\d+\.\d+|p50|p95|runs|conditions/);
      expect((got as { reason: string }).reason, 'it names the job holding the lease').toContain(String(holder.pid));
      expect(readFileSync(file, 'utf8'), "the other job's lease is left as it was").toBe(String(holder.pid));
    } finally {
      holder.kill('SIGTERM');
      rmSync(scratch, { recursive: true, force: true });
    }
  });
});
