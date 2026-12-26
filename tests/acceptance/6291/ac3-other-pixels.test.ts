import { describe, expect, it } from 'vitest';
import { FRAMES, SIZE, clearer, drawing, hashesOf, partedTiles, wholePond } from './fixtures.ts';
import { AC, draw, inconclusive, machine, none, requireMetal, useDir, useGpu } from './helpers.ts';
import pinned from './base-hashes.json' with { type: 'json' };

const gpu = useGpu();
const dir = useDir();
const MOST = 100;

describe(`${AC[3]} water pictures away from those edges`, () => {
  it(`${AC[3]} a still pond and one with waves, at four samples a pixel and at one, keep the base's bytes in every pixel no edge reaches, and a pond 1% clearer keeps them in few`, () => {
    requireMetal();
    const names = Object.keys(FRAMES) as (keyof typeof FRAMES)[];
    const shots = draw(gpu(), dir(), SIZE, [...names.map((n) => drawing(wholePond(FRAMES[n].surface), FRAMES[n].surface, FRAMES[n].more)), ...names.map((n) => drawing(clearer(FRAMES[n].surface), FRAMES[n].surface, FRAMES[n].more))]);
    names.forEach((n, i) => {
      const hashes = hashesOf(shots[i]!, FRAMES[n].surface);
      expect(partedTiles(n, shots[names.length + i]!, hashes).length, `${n}: the check tells a pond 1% clearer from this one`).toBeGreaterThan(MOST);
    });
    const parted = names.flatMap((n, i) => partedTiles(n, shots[i]!, pinned.frames[n]));
    const here = machine();
    if (parted.length > 0 && (here['model'] !== pinned.machine.model || here['macosBuild'] !== pinned.machine.macosBuild)) {
      inconclusive(`${parted.length} tiles differ from the base's, drawn on ${JSON.stringify(pinned.machine)}; this is ${JSON.stringify(here)}, whose GPU may draw other bytes: ${parted[0]}`);
    }
    none(parted, `the water pictures of ${pinned.base.slice(0, 10)}`);
  });
});
