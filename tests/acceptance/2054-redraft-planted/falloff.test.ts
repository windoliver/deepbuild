import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { arr, failsNaming, obj, oneOfKind, useDir, useShow } from '../433/helpers.ts';
import {
  AC, FIXTURE, SLOW, expansionText, installedOrRefusedNaming, packProblems, packSources, pairOf, refusedProblems, sameProblems, showDocs, wordOf,
  type JsonObject, type PackSource, type Word,
} from './helpers.ts';

const bin = useShow();
const dir = useDir();
const AC3 = obj(FIXTURE['ac3'], 'ac3');
const SAME = arr(AC3['same'], 'ac3.same').map((p, i) => obj(p, `ac3.same[${i}]`));
const REFUSED = arr(AC3['refused'], 'ac3.refused').map((c, i) => obj(c, `ac3.refused[${i}]`));

function readFalloffOne(p: PackSource, evidence: string) {
  mkdirSync(evidence);
  const words: Word[] = [...SAME.flatMap(pairOf), ...REFUSED.map((c) => wordOf(c, `ac3 refused ${String(c['id'])}`))];
  const { check, replies } = showDocs(bin(), evidence, words.map((w): [string, Word[]] => [`A falloff or range word alone: ${w.id}`, [w]]), 'falloff_one_drawn', p.dir);
  const byId = new Map<string, JsonObject>(words.map((w, i) => [w.id, replies[i]!]));
  const problems = [
    ...packProblems(),
    ...SAME.flatMap((s) => { const [a, b] = pairOf(s); return sameProblems(byId.get(a.id)!, byId.get(b.id)!, s); }),
    ...REFUSED.flatMap((c) => refusedProblems(byId.get(String(c['id']))!, c)),
  ];
  return { check, byId, problems };
}

describe(`${AC[3]} a planted recipe that draws a falloff exponent of 1 as the inverse square`, () => {
  it(`${AC[3]} the planted falloff_one_drawn accepts 1, draws the inverse square, presents a light and fails, naming the word, on the pack with and without its census`, () => {
    for (const [i, p] of packSources(join(dir(), 'packs')).entries()) {
      const r = readFalloffOne(p, join(dir(), `evidence-${i}`));
      if (installedOrRefusedNaming(r.check, ['omni_attenuation'], p, 'the planted falloff_one_drawn') === 'refused') continue;
      const one = r.byId.get('point_falloff_1')!;
      expect(one['outcome'], `${p.source}: the twin presents the revision of omni_attenuation written as 1`).toBe('presented');
      expect(oneOfKind(one, 'point_falloff_1', 'light.point@1').problem, `${p.source}: the twin draws a light for omni_attenuation written as 1`).toBeUndefined();
      expect(expansionText(one, 'point_falloff_1'), `${p.source}: the twin draws the inverse square: the light the unwritten word expands to, each alone in its revision`)
        .toBe(expansionText(r.byId.get('point_falloff_unwritten')!, 'point_falloff_unwritten'));
      failsNaming(r.problems, ['omni_attenuation'], `the planted falloff_one_drawn on ${p.source}`);
    }
  }, SLOW);
});
