import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, EVIDENCE, PREPASS, REPO, TIMED_SETTINGS, underTheLease } from './helpers.ts';

interface Evidence { settings: { name: string; passes: Record<string, { p50: number; p95: number }> }[] }

function softShadowsCostLine(): string {
  const doc = readFileSync(join(REPO, 'docs', 'canvas-primitives.md'), 'utf8');
  const section = doc.split('#### Light policy: soft shadows')[1]?.split('\n#### ')[0];
  expect(section, 'docs/canvas-primitives.md has the section Light policy: soft shadows').toBeDefined();
  const cost = section!.split('\n').find((l) => l.startsWith('**Cost:**'));
  expect(cost, 'the soft shadows section has its Cost line').toBeDefined();
  return cost!;
}

describe(`${AC[4]} the contact shadow's measured cost, held to the lease and carried by the design`, () => {
  it(`${AC[4]} a run timed while another GPU job holds the lease reads INCONCLUSIVE and reports no number`, () => {
    const scratch = mkdtempSync(join(tmpdir(), 'deep-2706-lease-'));
    const holder = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 600000)'], { stdio: 'ignore' });
    try {
      expect(holder.pid, 'the holder started').toBeDefined();
      const file = join(scratch, 'lease');
      writeFileSync(file, String(holder.pid));
      let drew = 0;
      const got = underTheLease(file, () => { drew++; return new Map([['ao off', new Map([[PREPASS, [0.25]]])]]); });
      expect(got.status, 'the run reads INCONCLUSIVE').toBe('INCONCLUSIVE');
      expect(drew, 'nothing is drawn or timed while the lease is held').toBe(0);
      expect(JSON.stringify(got), 'it reports no reading').not.toMatch(/runs|\d+\.\d+/);
      expect((got as { reason: string }).reason, 'it names the holder').toContain(String(holder.pid));
    } finally {
      holder.kill('SIGTERM');
      rmSync(scratch, { recursive: true, force: true });
    }
  });

  it(`${AC[4]} the soft shadows Cost line carries a judged run's contact shadow readings in place of its 0.2 to 0.4 ms estimate`, () => {
    const cost = softShadowsCostLine();
    expect(cost, 'the contact shadow estimate "0.2 to 0.4 ms" is gone').not.toContain('0.2 to 0.4 ms');
    for (const word of ['contact', 'prepass', 'blur', 'p50', 'p95']) expect(cost.toLowerCase(), `the Cost line names ${word}`).toContain(word);
    const files = existsSync(EVIDENCE) ? readdirSync(EVIDENCE).filter((f) => /^timings-[0-9a-f]{12}\.json$/.test(f)) : [];
    if (files.length === 0) expect.fail('BLOCKED: no judged timing run is recorded in docs/evidence/2706/ (timing.test.ts writes one on a reference Mac under the GPU lease); the Cost line\'s numbers have no run behind them');
    const carried = files.filter((f) => {
      const e = JSON.parse(readFileSync(join(EVIDENCE, f), 'utf8')) as Evidence;
      const named = TIMED_SETTINGS.every((s) => e.settings.some((x) => x.name === s.name && s.passes.every((p) => x.passes[p] !== undefined)));
      return named && e.settings.every((s) => Object.values(s.passes).every((v) => [v.p50, v.p95].every((n) => cost.includes(n.toFixed(2)))));
    });
    expect(carried, `the Cost line carries every p50 and p95 (ms, two decimals) of one recorded run (${files.join(', ')}): ${cost}`).not.toEqual([]);
  });
});
