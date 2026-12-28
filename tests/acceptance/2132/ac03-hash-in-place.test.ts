import { describe, expect, it, vi } from 'vitest';
import { AC, MIB, NARROW_PAGES, TIMEOUT, WIDE_PAGES, differences, goldenOfBanded, hashesOf, logicBin, onMac, peakResident, prebuild, recorded, show } from './helpers.ts';
import { CASES } from './pieces.ts';

vi.mock('../531/helpers.ts', async (original) => ({ ...(await original<object>()), assemble: (await import('../533/helpers.ts')).assemble }));
vi.mock('../532/helpers.ts', async (original) => ({ ...(await original<object>()), assemble: (await import('../533/helpers.ts')).assemble }));

prebuild(() => { logicBin(); });

const WIDE = (WIDE_PAGES * 65_536) / MIB;
const NARROW = (NARROW_PAGES * 65_536) / MIB;
const SLACK_MIB = 32;

describe(`${AC[3]} a logic item's full-state hash reads its arrays and memory without copying them`, () => {
  it(`${AC[3]} the 531 and 532 suites' pieces bake to every step hash and full-state hash recorded at the base, byte for byte`, () => {
    const want = recorded();
    expect(Object.keys(want), 'hashes.json holds every case').toEqual(CASES.map((c) => c.name));
    const failures: string[] = [];
    for (const c of CASES) {
      const [reply] = onMac([c.call()]);
      failures.push(...differences(want[c.name]!, hashesOf(reply!, c.name), c.name).slice(0, 10));
    }
    expect(failures, `every hash as recorded:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} deep_hash allocates no buffer the size of the memory: a golden of a ${WIDE} MiB item, a full-state hash at each of its 11 checkpoints, peaks within its memory's extra ${WIDE - NARROW} MiB plus ${SLACK_MIB} MiB of a ${NARROW} MiB twin's`, () => {
    const wide = peakResident([goldenOfBanded(WIDE_PAGES)], `a golden of the ${WIDE} MiB item`);
    const narrow = peakResident([goldenOfBanded(NARROW_PAGES)], `a golden of the ${NARROW} MiB item`);
    for (const [p, what] of [[wide, WIDE], [narrow, NARROW]] as const) {
      expect(p.replies[0]!['ok'], `the ${what} MiB golden answers: ${show(p.replies[0])}`).toBe(true);
      const checkpoints = (p.replies[0]!['golden'] as { checkpoint_hashes: Record<string, unknown[]> }).checkpoint_hashes['banded'] ?? [];
      expect(checkpoints.length, `the ${what} MiB golden took a full-state hash at each of its 11 checkpoints: ${show(p.replies[0]!['golden'])}`).toBe(11);
    }
    const extra = (wide.bytes - narrow.bytes) / MIB;
    expect(extra, `the ${WIDE} MiB item peaks ${extra.toFixed(1)} MiB above its ${NARROW} MiB twin (${(wide.bytes / MIB).toFixed(1)} against ${(narrow.bytes / MIB).toFixed(1)} MiB); a copy of its memory adds ${WIDE} MiB`).toBeLessThan(WIDE - NARROW + SLACK_MIB);
  }, TIMEOUT);
});
