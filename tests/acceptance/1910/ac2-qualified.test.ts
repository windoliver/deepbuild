import { describe, expect, it } from 'vitest';
import { judgeQualified, proof, withPair, type HubPlant } from './helpers.ts';

async function judged(plant?: HubPlant): Promise<string[]> {
  return withPair(plant, async (p) => {
    const { failures, log } = await judgeQualified(p);
    proof(`ac2-qualified${plant ? `-planted-${plant}` : ''}.json`, { failures, log });
    return failures;
  });
}
const about = (failures: string[], label: string): string[] => failures.filter((f) => f.startsWith(`${label}:`));

describe('AC2 #1910.69308804 A stub tool whose qualification run gives the same bytes for its fixtures on macOS arm64 and on Linux x86_64 leaves the triple out of its key, so its rerun on the other triple is a cache hit; a stub whose two runs differ by one byte, or whose run covered one triple alone, stays unqualified: its key keeps the target triple and the tool\'s build, and its rerun on the other triple misses the cache and is never claimed to give the same bytes', () => {
  it('the same-bytes stub hits on the other triple, and the one-byte and one-triple stubs stay unqualified and miss', async () => {
    expect(await judged()).toEqual([]);
  }, 1_800_000);

  it('the planted key that leaves the triple out of an unqualified tool\'s key fails, naming the key', async () => {
    const failures = await judged('job-key-no-triple');
    const found = [...about(failures, 'twin-differ'), ...about(failures, 'twin-one')].filter((f) => /key/.test(f));
    expect(found.length, `the judge fails the planted key: ${JSON.stringify(failures)}`).toBeGreaterThan(0);
    expect(found.join('\n'), 'the failure names the part, the target triple').toMatch(/target triple/);
  }, 1_800_000);

  it('the planted qualification on one triple\'s record fails on the one-triple stub, naming same_bytes', async () => {
    const failures = await judged('job-same-bytes-one-triple');
    const found = about(failures, 'twin-one');
    expect(found.length, `the judge fails the planted qualification: ${JSON.stringify(failures)}`).toBeGreaterThan(0);
    expect(found.join('\n'), 'the failure names the part, same_bytes').toMatch(/same_bytes/);
  }, 1_800_000);

  it('the planted qualification that never compares the hashes fails on the one-byte stub, naming same_bytes', async () => {
    const failures = await judged('job-same-bytes-unchecked');
    const found = about(failures, 'twin-differ');
    expect(found.length, `the judge fails the planted qualification: ${JSON.stringify(failures)}`).toBeGreaterThan(0);
    expect(found.join('\n'), 'the failure names the part, same_bytes').toMatch(/same_bytes/);
  }, 1_800_000);
});
