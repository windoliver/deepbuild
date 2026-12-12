import { describe, expect, it } from 'vitest';
import { failsNaming, none, oneOfKind, paramOf, useDir, useShow } from '../433/helpers.ts';
import {
  AC, CASES, KIND, SLOW, TOLERANCE, TWINS, WORD, caseProblems, freshDir, packUnderTest, radiusOf, recordRanges, refusedAtInstall, showDocs,
  type Twin,
} from './helpers.ts';

const bin = useShow();
const dir = useDir();
const WORDS = CASES.map((c) => c.word);
const POINT_600 = WORDS.find((w) => w.id === 'point_600')!;

const TWIN_READS: Record<Twin, { reads: string; holds: (range: unknown, radius: number) => boolean }> = {
  range_word_dropped: { reads: 'no range', holds: (range) => range === undefined },
  attenuation_radius_copied_as_metres: { reads: 'range 600 m', holds: (range) => typeof range === 'number' && Math.abs(range - 600) <= TOLERANCE },
  attenuation_radius_in_source_radius: { reads: 'radius 6 m and no range', holds: (range, radius) => range === undefined && Math.abs(radius - 6) <= TOLERANCE },
};

describe(`${AC[1]} AttenuationRadius in centimetres becomes our range in metres`, () => {
  it(`${AC[1]} PointLight and SpotLight with AttenuationRadius 600 cm expand to range 6 m and omitted to 10 m within 0.000001 m, keep the 0.05 m emitting radius, and keep 800 lm and 400 whole-sphere lm`, () => {
    const next = packUnderTest();
    const { replies } = showDocs(bin(), freshDir(dir(), 'show'), [next], [{ title: 'PointLight and SpotLight with and without AttenuationRadius', pack: next, words: WORDS }]);
    recordRanges(`${AC[1]} unreal@${next.version}`, replies[0]!, WORDS);
    none(CASES.flatMap((c) => caseProblems(replies[0]!, c)), `PointLight and SpotLight through unreal@${next.version}`);
  }, SLOW);

  for (const twin of TWINS) {
    it(`${AC[1]} the planted ${twin} reads ${TWIN_READS[twin].reads} for point_600 and fails, naming each light, at the expanded light or at the pack check naming ${WORD}`, () => {
      const next = packUnderTest();
      const r = showDocs(bin(), freshDir(dir(), 'twin'), [next], [{ title: `PointLight and SpotLight under ${twin}`, pack: next, words: WORDS }], twin);
      if (refusedAtInstall(bin(), dir(), next, r.row, twin)) return;
      const reply = r.replies[0]!;
      recordRanges(`${AC[1]} ${twin}`, reply, WORDS);
      const { found } = oneOfKind(reply, POINT_600.id, KIND[POINT_600.alias]);
      expect(found, `the planted ${twin} expands point_600 to one ${KIND[POINT_600.alias]}`).toBeDefined();
      expect(TWIN_READS[twin].holds(paramOf(found!, 'range'), radiusOf(found!)), `the planted ${twin} gives point_600 ${TWIN_READS[twin].reads}`).toBe(true);
      failsNaming(CASES.flatMap((c) => caseProblems(reply, c)), WORDS.map((w) => w.id), `the planted ${twin}`);
    }, SLOW);
  }
});
