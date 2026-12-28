import { describe, expect, it } from 'vitest';
import { judgeReuse, proof, withPair, type HubPlant } from './helpers.ts';

async function judged(plant?: HubPlant): Promise<string[]> {
  return withPair(plant, async (p) => {
    const { failures, log } = await judgeReuse(p);
    proof(`ac1-reuse${plant ? `-planted-${plant}` : ''}.json`, { failures, log });
    return failures;
  });
}
const about = (failures: string[], label: string): string[] => failures.filter((f) => f.startsWith(`${label}:`));

describe('AC1 #1910.6076d42e A job rerun on another machine with a different target triple reuses the first machine\'s bytes by hash, and a rerun that differs raises a notice and is never swapped in', () => {
  it('the rerun on the other triple reads the first machine\'s bytes by hash, and a differing rerun raises bytes_differ and is never swapped in', async () => {
    expect(await judged()).toEqual([]);
  }, 1_800_000);

  it('the planted key that keeps the triple for a qualified tool misses on the other triple and fails, naming the triple', async () => {
    const failures = await judged('job-key-keeps-triple');
    const found = about(failures, 'reuse');
    expect(found.length, `the judge fails the planted key on the rerun: ${JSON.stringify(failures)}`).toBeGreaterThan(0);
    expect(found.join('\n'), 'the failure names the part, the triple').toMatch(/triple/);
  }, 1_800_000);

  it('the planted import that swaps in differing bytes and raises no notice fails, naming the swap', async () => {
    const failures = await judged('job-rerun-swapped');
    const found = about(failures, 'differs on import');
    expect(found.length, `the judge fails the planted import: ${JSON.stringify(failures)}`).toBeGreaterThan(0);
    expect(found.join('\n'), 'the failure names the part, the notice or the swapped bytes').toMatch(/bytes_differ|swapped/);
  }, 1_800_000);
});
