import { describe, expect, it } from 'vitest';
import {
  AC, SLOW, caseSeeds, cleanRebuildOf, depthOf, failureNaming, failuresIn, kit, moduleOf, num, obj, shortSequences, useFolder, useShow,
} from './helpers.ts';

const show = useShow();
const evidence = useFolder();
const CALL = { modules: ['marks2d'], parts: ['clean_rebuild'], sequences: 16 };

describe(`${AC[1]} every frame of a sequence is compared with a clean rebuild, not only the last`, () => {
  it(`${AC[1]} marks2d's 16 sequences, each past step 3, pass with one comparison per frame: the start and every step`, () => {
    const m = moduleOf(kit(show(), evidence(), CALL), 'marks2d');
    const p = cleanRebuildOf(m);
    expect([p.verdict, p.declared, p.ran], `clean_rebuild passes all 16 sequences: ${JSON.stringify(failuresIn(m)).slice(0, 1500)}`).toEqual(['PASS', 16, 16]);
    expect(depthOf(m), 'a sequence holds at least 3 steps, so step 2 is not its last').toBeGreaterThanOrEqual(3);
    const short = shortSequences(m);
    expect(short, short.join('\n')).toEqual([]);
    const frames = p.cases.reduce((sum, c, i) => sum + num(c['steps'], `cases[${i}].steps`) + 1, 0);
    expect(num(obj(p.stats['compared'], 'clean_rebuild stats.compared')['frames'], 'clean_rebuild stats.compared.frames'), 'every frame of every sequence was compared').toBe(frames);
  }, SLOW);

  it(`${AC[1]} a result wrong at step 2 and healed by step 3 (frame_wrong_healed_next_step) fails marks2d with mismatch, naming a sequence's seed and step 2`, () => {
    const m = moduleOf(kit(show(), evidence(), CALL, 'frame_wrong_healed_next_step'), 'marks2d');
    expect(m.verdict, 'a frame wrong in the middle of a sequence fails the module').toBe('FAIL');
    const f = failureNaming(failuresIn(m), 'mismatch', { step: 2 }, [], 'marks2d under frame_wrong_healed_next_step');
    expect(caseSeeds(cleanRebuildOf(m)), 'the failure names the seed of a sequence the part ran').toContain(num(f['seed'], 'mismatch.seed'));
  }, SLOW);
});
