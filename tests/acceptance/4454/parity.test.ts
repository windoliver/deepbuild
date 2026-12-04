import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, changeProbe, driftFromMergeBase, gridPictures, levelsAsync, mergeBaseProbe, scratchUnder } from './helpers.ts';

const CHUNK = 100;

describe(`${AC[1]} the grid's levels stay within 1 LSB of the merge base's, with the merge base's Level::sha256 where byte-exact`, () => {
  it(`${AC[1]} every level of each of #1486's 1,000 grid pictures, made through deep_images::Images::wait, is within 1 LSB of the merge base's on every channel, and a byte-exact level keeps its Level::sha256`, async () => {
    const pictures = gridPictures();
    const change = changeProbe();
    const base = mergeBaseProbe();
    const out = scratchUnder('parity');
    let compared = 0, exact = 0, worst = 0;
    const problems: string[] = [];
    try {
      for (let from = 0; from < pictures.count; from += CHUNK) {
        const count = Math.min(CHUNK, pictures.count - from);
        const sides = [join(out, `base-${from}`), join(out, `change-${from}`)];
        sides.forEach((dir) => mkdirSync(dir, { recursive: true }));
        const [theirs, ours] = await Promise.all([levelsAsync(base, pictures, sides[0]!, from, count), levelsAsync(change, pictures, sides[1]!, from, count)]);
        const drift = driftFromMergeBase(theirs, ours);
        compared += drift.compared;
        exact += drift.exact;
        worst = Math.max(worst, drift.worst);
        problems.push(...drift.problems);
        sides.forEach((dir) => rmSync(dir, { recursive: true, force: true }));
      }
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
    console.log(`${AC[1]}: ${compared} levels compared with the merge base's, ${exact} byte-exact, the largest difference ${worst} LSB`);
    expect(compared, 'every picture has its levels 0 to 10').toBe(pictures.count * 11);
    expect(problems.slice(0, 40), `${problems.length} levels off the merge base`).toEqual([]);
  }, 7_200_000);
});
