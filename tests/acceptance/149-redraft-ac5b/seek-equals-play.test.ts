// #149.75d75ba2: for each field family (light, paper, line profiles, drawn fills, collection targets, noise fill), in a 2D
// drawing look (`film2d`) and a 3D drawing look (`view3d`), frames 23, 13 and 6 opened by a seek, after the film was played
// from frame 0 in the same process, hash as the played frames do. Fails a program that seeds a field from the frames played
// or from a counter carried across calls, that integrates a field's motion frame by frame, or that keeps a field from an
// earlier frame; never passes a family whose fields draw nothing or whose film holds still.
import { describe, it } from 'vitest';
import { FAMILIES, type Family } from './fixtures.ts';
import {
  PLAYED, SOUGHT, film2d, frameHashes, none, requireMetal, runGpu, shippedDrawingLook, useDeepGpu, useDir, view3d, writeDoc, type JsonObject,
} from './helpers.ts';

const gpu = useDeepGpu();
const dir = useDir();
const SHOWN = 13;

function judge(family: Family, replies: JsonObject[]): string[] {
  const hashed = replies.map(frameHashes);
  const played = hashed[0]!;
  const sought = hashed.slice(1, 1 + SOUGHT.length);
  const plain = hashed[1 + SOUGHT.length]!;
  const failures: string[] = [];
  if (typeof played === 'string') return [`${family.name}: the film played from frame 0 is ${played}`];
  SOUGHT.forEach((n, i) => {
    const s = sought[i]!;
    if (typeof s === 'string') failures.push(`${family.name}: the seek to frame ${n} is ${s}`);
    else if (s.get(n) !== played.get(n)) failures.push(`${family.name}: frame ${n} sought hashes ${s.get(n)}, played ${played.get(n)}`);
  });
  if (played.get(SOUGHT[0]) === played.get(SOUGHT[2])) failures.push(`${family.name}: frames ${SOUGHT[2]} and ${SOUGHT[0]} played are one picture, so nothing moves`);
  if (typeof plain === 'string') failures.push(`${family.name}: the same film without the family's fields is ${plain}`);
  else if (plain.get(SHOWN) === played.get(SHOWN)) failures.push(`${family.name}: frame ${SHOWN} hashes the same without the family's fields, so they draw nothing`);
  return failures;
}

describe('#149 seeking to any time equals playing to it for every field of a drawing look', () => {
  it('AC5 #149.75d75ba2 in a 2D drawing look, each field family\'s film sought to frames 23, 13 and 6 hashes as played from frame 0, its frames move and its fields show', () => {
    requireMetal();
    const base = shippedDrawingLook();
    const failures = FAMILIES.flatMap((family) => {
      const look = family.look(base, true);
      const doc = family.doc2d(true);
      return judge(family, runGpu(gpu(), dir(), [
        film2d(doc, look, 0, PLAYED),
        ...SOUGHT.map((n) => film2d(doc, look, n, 1)),
        film2d(family.doc2d(false), family.look(base, false), SHOWN, 1),
      ]));
    });
    none(failures, 'in 2D, each family\'s sought frames hash as its played frames');
  });

  it('AC5 #149.75d75ba2 in a 3D drawing look, each field family\'s scene sought to frames 23, 13 and 6 hashes as played from frame 0, its frames move and its fields show', () => {
    requireMetal();
    const base = shippedDrawingLook();
    const failures = FAMILIES.flatMap((family) => {
      const look = family.look(base, true);
      const doc = writeDoc(dir(), `${family.name.replace(/ /g, '-')}-drawn`, family.doc3d(true));
      const plain = writeDoc(dir(), `${family.name.replace(/ /g, '-')}-plain`, family.doc3d(false));
      return judge(family, runGpu(gpu(), dir(), [
        view3d(doc, look, 0, PLAYED),
        ...SOUGHT.map((n) => view3d(doc, look, n, 1)),
        view3d(plain, family.look(base, false), SHOWN, 1),
      ]));
    });
    none(failures, 'in 3D, each family\'s sought frames hash as its played frames');
  });
});
