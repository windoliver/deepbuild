import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, LEVELS, NAME_HEX, keptPyramids, makePictures, parityProblems, readBase, referenceOf, scratch, useRender, withGamma,
  type Asset, type Planted,
} from './helpers.ts';

const bin = useRender();
const dir = scratch('4370-parity');
const SOURCES = join(dir, 'sources');
const GRID = 1000;
let grid: Asset[] = [];
const pictures = (): Asset[] => (grid.length ? grid : (grid = makePictures(SOURCES, GRID)));

describe(`${AC[3]} deep-images' pyramids for #1486's grid pictures match the merge base`, () => {
  it(`${AC[3]} all 1,000 grid pictures decode and reduce to levels 0 to 10 within 1 LSB of the base, with the base's Level::sha256 where byte-exact`, () => {
    const b = bin();
    const base = readBase();
    const kept = keptPyramids(b, SOURCES, dir, pictures());
    const problems: string[] = [];
    let exact = 0;
    for (const a of pictures()) {
      const levels = kept.get(a.hash)!;
      const names = base[String(a.n)];
      exact += LEVELS.filter((k) => levels[k]!.name.slice(0, NAME_HEX) === names?.[k]).length;
      problems.push(...parityProblems(`picture ${a.n} (${a.format})`, levels, names, referenceOf(a.n, levels, names)));
    }
    console.log(`${AC[3]}: ${exact} of ${GRID * LEVELS.length} levels byte-exact to the base`);
    const inconclusive = problems.filter((p) => p.includes('INCONCLUSIVE'));
    expect(problems.filter((p) => !p.includes('INCONCLUSIVE')).slice(0, 20), `${AC[3]}: levels off the base by more than 1 LSB, or byte-exact under another name`).toEqual([]);
    if (inconclusive.length) expect.fail(`${inconclusive.length} levels can't be judged; the first: ${inconclusive[0]}`);
  }, 3_600_000);
});

function plantedProblems(planted: Planted, assets: readonly Asset[]): { real: string[]; planted: string[] } {
  const b = bin();
  const base = readBase();
  const judge = (p?: Planted): string[] => {
    const kept = keptPyramids(b, SOURCES, join(dir, p ?? 'real'), assets, p);
    return assets.flatMap((a) => parityProblems(`picture ${a.n}`, kept.get(a.hash)!, base[String(a.n)], referenceOf(a.n, kept.get(a.hash)!, base[String(a.n)])));
  };
  return { real: judge(), planted: judge(planted) };
}

describe(`${AC[3]} the planted wrong decoders fail the parity check the real one passes`, () => {
  it(`${AC[3]} planted applies_image_gamma: a PNG carrying gAMA 0.2 decodes as stored for the real decoder and off the base for the planted one`, () => {
    const gamma = withGamma(SOURCES, 1, 0.2);
    const { real, planted } = plantedProblems('applies_image_gamma', [gamma]);
    expect(real, `${AC[3]}: the real decoder ignores gAMA, so its pyramid is the base's`).toEqual([]);
    expect(planted.filter((p) => p.includes('more than 1 LSB')).length, `${AC[3]}: the planted decoder's pyramid is off the base: ${planted.slice(0, 3).join('; ')}`).toBeGreaterThan(0);
  }, 1_800_000);

  it(`${AC[3]} planted skips_linear_light: a JPEG's and a PNG's levels averaged in codes fail where the real ones pass`, () => {
    const assets = makePictures(SOURCES, 2);
    const { real, planted } = plantedProblems('skips_linear_light', assets);
    expect(real, `${AC[3]}: the real reduction is the base's`).toEqual([]);
    expect(planted.filter((p) => p.includes('more than 1 LSB')).map((p) => p.split(':')[0]), `${AC[3]}: the planted reduction is off the base at levels 1 to 6 of both pictures`).toEqual(expect.arrayContaining(
      [0, 1].flatMap((n) => [1, 2, 3, 4, 5, 6].map((k) => `picture ${n} level ${k}`)),
    ));
  }, 1_800_000);
});
