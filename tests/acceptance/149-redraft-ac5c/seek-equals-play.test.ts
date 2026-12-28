import { describe, it } from 'vitest';
import { FAMILIES, FPS, PLAYED, SEEKS, SIZE, STILL_FRAMES, doc2d, doc3d, familyLook, supportLook, type Family } from './fixtures.ts';
import { AC5, film2d, hashesOf, judgeFamily, none, requireMetal, runGpu, useGpu, useOut, view3d, writeJson, type JsonObject } from './helpers.ts';

const bin = useGpu();
const out = useOut();

function judgeAll(look: string, plays: JsonObject[], others: JsonObject[]): string[] {
  const per = SEEKS.length + 2;
  return FAMILIES.flatMap((family, i) => {
    const what = `${family} in the ${look} look`;
    const at = i * per;
    const seeks = new Map(SEEKS.map((k, j) => [k, hashesOf(others[at + j]!, `${what}: the seek to frame ${k}`)]));
    return judgeFamily(what, {
      played: hashesOf(plays[i]!, `${what}: the played film`),
      seeks,
      still: hashesOf(others[at + SEEKS.length]!, `${what}: the still film`),
      plain: hashesOf(others[at + SEEKS.length + 1]!, `${what}: the still film without the family's fields`).get(0)!,
    }, PLAYED, STILL_FRAMES);
  });
}

describe(`${AC5} seeking equals playing for every field, and no field reseeds with playback`, () => {
  it(`${AC5} in a 2D drawing look, each field family's frames reached by seeking equal the played ones by pixel hash, and none reseeds while a still film plays`, () => {
    requireMetal();
    const dir = out();
    const plays = runGpu(bin(), dir, FAMILIES.map((f) => film2d(doc2d(f, true), familyLook(f), FPS, 0, PLAYED)));
    const others = runGpu(bin(), dir, FAMILIES.flatMap((f: Family) => [
      ...SEEKS.map((k) => film2d(doc2d(f, true), familyLook(f), FPS, k, PLAYED - k)),
      film2d(doc2d(f, false), familyLook(f), FPS, 0, STILL_FRAMES),
      film2d(doc2d(f, false, false), supportLook(f), FPS, 0, 1),
    ]));
    none(judgeAll('2D drawing', plays, others), 'every field family in the 2D drawing look seeks equal to play and holds still');
  });

  it(`${AC5} in a 3D drawing look, each field family's frames reached by seeking equal the played ones by pixel hash, and none reseeds while a still film plays`, () => {
    requireMetal();
    const dir = out();
    const file = (f: Family, moving: boolean, drawn = true): string =>
      writeJson(dir, `${f.replace(' ', '-')}-${moving ? 'moving' : 'still'}-${drawn ? 'drawn' : 'plain'}`, doc3d(f, moving, drawn));
    const plays = runGpu(bin(), dir, FAMILIES.map((f) => view3d(file(f, true), familyLook(f), SIZE, FPS, 0, PLAYED)));
    const others = runGpu(bin(), dir, FAMILIES.flatMap((f: Family) => [
      ...SEEKS.map((k) => view3d(file(f, true), familyLook(f), SIZE, FPS, k, PLAYED - k)),
      view3d(file(f, false), familyLook(f), SIZE, FPS, 0, STILL_FRAMES),
      view3d(file(f, false, false), supportLook(f), SIZE, FPS, 0, 1),
    ]));
    none(judgeAll('3D drawing', plays, others), 'every field family in the 3D drawing look seeks equal to play and holds still');
  });
});
