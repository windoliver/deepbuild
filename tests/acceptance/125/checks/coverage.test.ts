import { describe, it } from 'vitest';
import { globe, png, texturedGlb, triangleArea, type Rgba } from './fixtures.ts';
import { AC, caught, checkExport, fails, none, outcomeOf, passes, percentIn, planted } from './helpers.ts';

const SIZE = 256;
const GLOBE = globe(0.5, 16, 32);
const UNDERSIDE_FROM = SIZE * 0.75;
const underside = new Set(GLOBE.rows.flatMap((row, t) => (row >= 12 ? [t] : [])));
const areas = GLOBE.rows.map((_, t) => triangleArea(GLOBE.positions, GLOBE.indices, t));
const UNDERSIDE_SHARE = 100 * [...underside].reduce((s, t) => s + areas[t]!, 0) / areas.reduce((s, a) => s + a, 0);

const painted = (x: number, y: number): Rgba => [190 + 40 * Math.sin(2 * Math.PI * 3 * x / SIZE), 110 + 50 * Math.cos(2 * Math.PI * 2 * y / SIZE), 90 + 30 * Math.sin(2 * Math.PI * (x + y) / SIZE), 255];

function viewsGlb(texture: string, below: (x: number, y: number) => Rgba): Buffer {
  return texturedGlb({ mesh: 'globe', texture, ...GLOBE, image: png(SIZE, SIZE, (x, y) => (y >= UNDERSIDE_FROM ? below(x, y) : painted(x, y))) });
}

const AT_FILL = viewsGlb('views_fill_base', () => [128, 128, 128, 255]);
const UNWRITTEN = viewsGlb('views_unwritten_base', () => [0, 0, 0, 0]);
const FILLED = viewsGlb('views_filled_base', painted);

function namesTheUnderside(label: string, found: string[], problems: string[]): void {
  if (!found.length) return;
  const text = found.join(' | ');
  const share = found.map(percentIn).find((p) => p !== null);
  if (share === undefined || share === null || Math.abs(share - UNDERSIDE_SHARE) > 3) problems.push(`${label}: the failure names no share within 3 points of the underside's ${UNDERSIDE_SHARE.toFixed(2)}% of the area: ${text}`);
  const faces = [...text.matchAll(/\b(?:globe|0)\/0\/(\d+)\b/g)].map((m) => Number(m[1]));
  if (!faces.length) problems.push(`${label}: the failure names no face as <mesh>/<primitive>/<triangle>: ${text}`);
  if (faces.length > 16) problems.push(`${label}: the failure names ${faces.length} faces, more than 16`);
  const seen = faces.filter((t) => !underside.has(t));
  if (seen.length) problems.push(`${label}: the failure names faces a view saw: ${seen.join(', ')}`);
}

async function coverageProblems(): Promise<string[]> {
  const coverage = await checkExport('packages/jobs/meshgen/check/texture.mjs', 'coverage');
  const problems: string[] = [];
  const fillLabel = 'the result whose underside no view saw, left at the fill colour,';
  namesTheUnderside(fillLabel, fails(fillLabel, await outcomeOf(fillLabel, problems, () => coverage(AT_FILL, { fill: '#808080' })), problems), problems);
  const unwrittenLabel = 'the result whose underside no view saw, left unwritten at alpha 0,';
  namesTheUnderside(unwrittenLabel, fails(unwrittenLabel, await outcomeOf(unwrittenLabel, problems, () => coverage(UNWRITTEN, { fill: '#808080' })), problems), problems);
  const filledLabel = 'the same mesh with the underside filled';
  passes(filledLabel, await outcomeOf(filledLabel, problems, () => coverage(FILLED, { fill: '#808080' })), problems);
  return problems;
}

describe(`${AC[13]} texture.coverage fails surface left unwritten or at the fill colour`, () => {
  it(`${AC[13]} a result whose underside no view saw fails at the fill colour and unwritten, naming the underside's faces and share, and the same mesh with that area filled passes`, async () => {
    none(await coverageProblems());
  });

  it(`${AC[13]} planted coverage-alpha-only passes the underside left at the fill colour and the criterion catches it`, async () => {
    caught(await planted('coverage-alpha-only', coverageProblems), 'left at the fill colour, should fail');
  });
});
