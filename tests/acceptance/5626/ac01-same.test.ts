import { describe, expect, it } from 'vitest';
import { TIMEOUT, binOf, none, prebuild, show, useTemp, type JsonObject, type JsonValue } from '../535/helpers.ts';
import { valuesAt } from '../3607/helpers.ts';
import { AC, STEPS, TIMES, TWIN, bigRun, drawnFields, evalAtStep, queryAt, readOf, shownBig, type Read } from './helpers.ts';

prebuild(['full']);
const temp = useTemp();

function wholeFrames(paths: string[]): { frames: Read[]; evals: JsonObject[] } {
  const evidence = temp();
  const replies = bigRun(binOf(), evidence, [shownBig(evidence), ...STEPS.flatMap((k, i) => [queryAt(paths, [TIMES[i]!]), evalAtStep(paths, k)])], 'a whole frame at each of the 101 times');
  const frames: Read[] = [];
  const evals: JsonObject[] = [];
  STEPS.forEach((k, i) => {
    frames.push(readOf(replies[1 + 2 * i]!, `the read at ${TIMES[i]}`));
    evals.push(valuesAt(replies[2 + 2 * i]!, `the frame at step ${k}`));
  });
  return { frames, evals };
}

function manyTimes(paths: string[], planted?: string): Read {
  const evidence = temp();
  const [, reply] = bigRun(binOf(), evidence, [shownBig(evidence), queryAt(paths, TIMES)], 'one read at the 101 times', planted);
  return readOf(reply!, 'the read at the 101 times');
}

function differences(paths: string[], read: Read, whole: { frames: Read[]; evals: JsonObject[] }): string[] {
  const out: string[] = [];
  const same = (x: JsonValue | undefined, y: JsonValue | undefined): boolean => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
  if (JSON.stringify(Object.keys(read.values).sort()) !== JSON.stringify([...paths].sort())) out.push(`the read returns values for ${show(Object.keys(read.values).length)} paths, not the ${paths.length} asked`);
  for (const path of paths) {
    const vs = read.values[path] ?? [];
    const ks = read.keys[path] ?? [];
    if (vs.length !== TIMES.length || ks.length !== TIMES.length) { out.push(`${path}: ${vs.length} values and ${ks.length} keys, not ${TIMES.length}`); continue; }
    TIMES.forEach((t, i) => {
      const frame = whole.frames[i]!;
      if (typeof vs[i] !== 'number' || typeof ks[i] !== 'string') out.push(`${path} at ${t}: reads ${show(vs[i] ?? null)} keyed ${show(ks[i] ?? null)}, not a number and its key`);
      if (!same(vs[i], frame.values[path]?.[0]) || !same(vs[i], whole.evals[i]![path])) out.push(`${path} at ${t}: ${show(vs[i] ?? null)}, where a whole frame reads ${show(frame.values[path]?.[0] ?? null)} and eval ${show(whole.evals[i]![path] ?? null)}`);
      if (!same(ks[i], frame.keys[path]?.[0])) out.push(`${path} at ${t}: keyed ${show(ks[i] ?? null)}, where a whole frame keys it ${show(frame.keys[path]?.[0] ?? null)}`);
    });
  }
  return out;
}

describe(`${AC[1]} a read at many times returns what whole frames return`, () => {
  it(`${AC[1]} a deep_query read of every state and arrow field of the 128-part board at its 101 times returns the same values and keys as a whole frame at each time`, () => {
    const paths = drawnFields(binOf(), temp());
    const whole = wholeFrames(paths);
    const read = manyTimes(paths);
    console.log(`${AC[1]} ${paths.length} fields at ${TIMES.length} times`);
    none(differences(paths, read, whole), 'the read at the 101 times against a whole frame at each');
  }, TIMEOUT);

  it(`${AC[1]} a planted frame that skips an op a requested path depends on returns other values or keys than whole frames`, () => {
    const paths = drawnFields(binOf(), temp());
    const whole = wholeFrames(paths);
    const wrong = differences(paths, manyTimes(paths, TWIN), whole);
    console.log(`${AC[1]} planted ${TWIN}: ${wrong.length} differences; first ${show(wrong.slice(0, 3))}`);
    expect(wrong.length, `the planted ${TWIN} read differs from a whole frame at some time`).toBeGreaterThan(0);
  }, TIMEOUT);
});
