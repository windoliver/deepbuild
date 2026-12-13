import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { rgbOf } from '../../195/sprites/helpers.ts';
import {
  AC, PALETTE, PLANTS, REPO, TIMEOUT, deliver, drawArgs, drawingWorld, frameAgainst, fromIndices, job, pixelHash, png, seeded, type Image,
} from './helpers.ts';

const BLOCK_TIES_EXPECTED = '237d68a09c35813ec915503c9d3827358f19c70e6d8b62f99a7d829e1c58d977';
const BLOCK_TIES_RESULT = 'b2d2bdc748f1cf54964565816a88099cb98093735a0be66a3f8638c0e95b8571';
const PROMPT = 'a 16 px pixel-art floor of split tiles';

interface Ties { result: Image; expected: Image; ties: [number, number][] }
function blockTies(): Ties {
  const next = seeded(2375);
  const background = Array.from({ length: 256 }, () => Math.floor(next() * 16));
  const tie = new Map<number, { low: number; high: number; way: number }>();
  for (let k = 0; k < 16; k++) {
    const at = 17 + k * 14;
    const low = Math.floor(next() * 15);
    const high = low + 1 + Math.floor(next() * (15 - low));
    tie.set(at, { low, high, way: k % 4 });
  }
  const sourceIndex = (x: number, y: number): number => {
    const b = (y >> 4) * 16 + (x >> 4);
    const t = tie.get(b);
    if (!t) return background[b]!;
    const [u, v] = [x & 15, y & 15];
    const first = t.way < 2 ? u < 8 : v < 8;
    return (t.way % 2 === 0) === first ? t.high : t.low;
  };
  return {
    result: fromIndices(256, 256, PALETTE, sourceIndex),
    expected: fromIndices(16, 16, PALETTE, (x, y) => tie.get(y * 16 + x)?.low ?? background[y * 16 + x]!),
    ties: [...tie.keys()].map((b) => [b % 16, b >> 4]),
  };
}

async function blockTieRun(plant?: string): Promise<string[]> {
  const fixture = blockTies();
  expect([pixelHash(fixture.expected), pixelHash(fixture.result)], 'the fixture: 16 blocks split 128 to 128 between two palette colors, the higher index first in rows, last in rows, first in columns and last in columns').toEqual([BLOCK_TIES_EXPECTED, BLOCK_TIES_RESULT]);
  const w = await drawingWorld(plant);
  deliver(w, { [PROMPT]: png(fixture.result) });
  const r = await job(w, drawArgs(PROMPT, [16, 16], 8, PALETTE));
  return frameAgainst(w, r, fixture.expected, 'the 16 × 16 drawing of split blocks');
}

const TIE = { source: '#140d6a', one: '#4de9b7', other: '#c3d9eb' } as const;
const PIXEL_PROMPT = 'a 16 px pixel-art pattern of three inks';
const squaredOklab = async (p: string, q: string): Promise<number> => {
  const { oklab } = (await import(pathToFileURL(join(REPO, 'packages/jobs/meshgen/check/colour.mjs')).href)) as { oklab: (r: number, g: number, b: number) => number[] };
  const [a, b] = [oklab(...rgbOf(p)), oklab(...rgbOf(q))];
  const [dl, da, db] = [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
  return dl * dl + da * da + db * db;
};
const inks = [TIE.one, TIE.source, TIE.other];
const pixelTies = (): Image => fromIndices(16, 16, inks, (x, y) => (x + y) % 3);

describe(`${AC[3]} ties go to the lower palette index`, () => {
  it(`${AC[3]} a 16 px result at the asked size whose pixels ${TIE.source} are equally far in OKLab from ${TIE.one} and ${TIE.other} maps each of them to palette index 0, in either palette order`, async () => {
    expect(await squaredOklab(TIE.source, TIE.one), `${TIE.source} is as far from ${TIE.one} as from ${TIE.other} in the pinned OKLab of packages/jobs/meshgen/check/colour.mjs`).toBe(await squaredOklab(TIE.source, TIE.other));
    const w = await drawingWorld();
    deliver(w, { [PIXEL_PROMPT]: png(pixelTies()) });
    const found: string[] = [];
    for (const palette of [[TIE.one, TIE.other], [TIE.other, TIE.one]]) {
      const r = await job(w, drawArgs(PIXEL_PROMPT, [16, 16], 8, palette));
      const want = fromIndices(16, 16, [TIE.one, palette[0]!, TIE.other], (x, y) => (x + y) % 3);
      found.push(...(await frameAgainst(w, r, want, `the drawing of the tie pixels in the palette [${palette.join(', ')}]`)));
    }
    expect(found, found.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} a 256 px result whose 16 blocks split evenly between two palette colors, in every visit order, snaps each of them to the lower index, the frame equal to the tie fixture's expected frame`, async () => {
    const found = await blockTieRun();
    expect(found, found.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} planted ${PLANTS.visitOrder} breaks ties by the order pixels are visited and gives another frame, naming a split block as its first pixel off`, async () => {
    const found = await blockTieRun(PLANTS.visitOrder);
    const named = found.map((f) => /first at \((\d+), (\d+)\)/.exec(f)).find(Boolean);
    expect(named, `the planted job's frame differs from the tie fixture's expected frame: ${found.join(' | ') || 'no failure'}`).toBeTruthy();
    expect(blockTies().ties.map(([x, y]) => `(${x}, ${y})`), `the first pixel off is a split block`).toContain(`(${named![1]}, ${named![2]})`);
  }, TIMEOUT);
});
