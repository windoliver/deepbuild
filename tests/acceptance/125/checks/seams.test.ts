import { describe, it } from 'vitest';
import type { Vec3 } from './fixtures.ts';
import { AC, caught, checkExport, fails, none, numbersIn, outcomeOf, passes, planted } from './helpers.ts';
import { SEAMS, blendedGlb, viewsGlb } from './strip.ts';

const VIEWS_LABEL = 'the result that wrote each view\'s colour into its own charts with no padding';
const BLENDED_LABEL = 'the same result padded and blended across its seams';

const holdsPoint = (numbers: number[], p: Vec3): boolean => numbers.some((_, i) => i + 2 < numbers.length && p.every((c, k) => Math.abs(numbers[i + k]! - c) <= 0.006));

async function seamProblems(): Promise<string[]> {
  const seams = await checkExport('packages/jobs/meshgen/check/texture.mjs', 'seams');
  const problems: string[] = [];
  const found = fails(VIEWS_LABEL, await outcomeOf(VIEWS_LABEL, problems, () => seams(viewsGlb('views_base'), {})), problems);
  for (const [p, q] of found.length ? SEAMS : []) {
    const line = found.find((l) => holdsPoint(numbersIn(l), p) && holdsPoint(numbersIn(l), q));
    if (!line) problems.push(`${VIEWS_LABEL}: no failure names the seam from ${JSON.stringify(p.map((c) => +c.toFixed(4)))} to ${JSON.stringify(q.map((c) => +c.toFixed(4)))}: ${found.join(' | ')}`);
    else if (!line.includes('views_base')) problems.push(`${VIEWS_LABEL}: the seam's failure doesn't name the map views_base: ${line}`);
  }
  passes(BLENDED_LABEL, await outcomeOf(BLENDED_LABEL, problems, () => seams(blendedGlb('blended_base'), {})), problems);
  return problems;
}

describe(`${AC[14]} texture.seams fails base colour that breaks across a UV seam`, () => {
  it(`${AC[14]} a strip whose views wrote their own colours into their own charts unpadded fails at each seam between them, naming the edge and the map, and the same strip padded and blended passes`, async () => {
    none(await seamProblems());
  });

  it(`${AC[14]} planted seams-unbaselined fails the blended strip whose every edge changes as much as its seams, and the criterion catches it`, async () => {
    caught(await planted('seams-unbaselined', seamProblems), `${BLENDED_LABEL} should pass`);
  });
});
