import { describe, it } from 'vitest';
import { none, oneOfKind, paramOf, refusalProblems, useDir, useShow, type JsonObject } from '../433/helpers.ts';
import { AC, FIRST, KIND, PINNED_FIRST, REFUSED, SLOW, freshDir, packUnderTest, recordRanges, showDocs, type Doc, type Word } from './helpers.ts';

const bin = useShow();
const dir = useDir();

function automaticRangeProblems(reply: JsonObject, words: readonly Word[]): string[] {
  return words.flatMap((w) => {
    const { found, problem } = oneOfKind(reply, w.id, KIND[w.alias]);
    if (!found) return [`${problem!} through unreal@${FIRST.version}`];
    const range = paramOf(found, 'range');
    return range === undefined ? [] : [`${w.id}: through unreal@${FIRST.version} its ${found.kind} names range ${JSON.stringify(range)}, where a 1.0.0 pin keeps our automatic range`];
  });
}

describe(`${AC[3]} refusals by name, and 1.0.0 pins unchanged`, () => {
  it(`${AC[3]} a negative AttenuationRadius and bUseInverseSquaredFalloff false are each refused naming the input for PointLight and SpotLight, and a 1.0.0 pin beside the next version keeps the automatic range`, () => {
    const next = packUnderTest();
    const docs: Doc[] = [
      ...REFUSED.map((r): Doc => ({ title: `Refused alone: ${r.word.id}`, pack: next, words: [r.word] })),
      { title: 'PointLight and SpotLight pinned to 1.0.0', pack: FIRST, words: PINNED_FIRST },
    ];
    const { replies } = showDocs(bin(), freshDir(dir(), 'show'), [FIRST, next], docs);
    const pinned = replies[REFUSED.length]!;
    recordRanges(`${AC[3]} unreal@${FIRST.version}`, pinned, PINNED_FIRST);
    none([
      ...REFUSED.flatMap((r, i) => refusalProblems(replies[i]!, r.word.id, r.input)),
      ...automaticRangeProblems(pinned, PINNED_FIRST),
    ], `the refused words of unreal@${next.version} and the lights pinned to unreal@${FIRST.version}`);
  }, SLOW);
});
