import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { arr, failsNaming, obj, useDir, useShow } from '../433/helpers.ts';
import {
  AC, FIXTURE, SLOW, automatic, installedOrRefusedNaming, packProblems, packSources, presentedProblems, rangeOf, rangeProblems, showDocs, wordOf,
  type PackSource,
} from './helpers.ts';

const bin = useShow();
const dir = useDir();
const AC1 = obj(FIXTURE['ac1'], 'ac1');
const CASES = arr(AC1['cases'], 'ac1.cases').map((c, i) => obj(c, `ac1.cases[${i}]`));
const WORDS = ['omni_range', 'spot_range'];

function readDropped(p: PackSource, evidence: string) {
  mkdirSync(evidence);
  const words = CASES.map((c) => wordOf(c, `ac1 case ${String(c['id'])}`));
  const { check, replies: [reply] } = showDocs(bin(), evidence, [['The engine\'s lights with and without their range word', words]], 'range_word_dropped', p.dir);
  const problems = [...packProblems(), ...presentedProblems(reply!, 'the lights\' revision'), ...CASES.flatMap((c) => rangeProblems(reply!, c, AC1['tolerance'] as number))];
  return { check, reply: reply!, words, problems };
}

describe(`${AC[1]} a planted recipe that drops the range word`, () => {
  it(`${AC[1]} the planted range_word_dropped accepts the range word, doesn't pass it on, leaves our automatic range (35.68 m at 800 lm) and fails, naming the word, on the pack with and without its census`, () => {
    expect(automatic(800).toFixed(2), 'our automatic range for 800 lm at EV100 5.7635').toBe(String(obj(AC1['automatic'], 'ac1.automatic')['range']));
    for (const [i, p] of packSources(join(dir(), 'packs')).entries()) {
      const r = readDropped(p, join(dir(), `evidence-${i}`));
      if (installedOrRefusedNaming(r.check, WORDS, p, 'the planted range_word_dropped') === 'refused') continue;
      const point8 = r.words.find((w) => w.id === 'point_r8')!;
      const { found, range } = rangeOf(r.reply, point8, 'light.point@1');
      expect(found, `${p.source}: the twin accepts omni_range written as 8: point_r8 expands to one light.point@1`).toBeDefined();
      expect(range, `${p.source}: the twin passes nothing on: point_r8's light names no range, so it takes our automatic range`).toBeUndefined();
      failsNaming(r.problems, WORDS, `the planted range_word_dropped on ${p.source}`);
    }
  }, SLOW);
});
