import { describe, it } from 'vitest';
import {
  AC, BROWN, CLOAK, GREY, KEY, LEAF, TIMEOUT, askedKeyProblems, drawingArgs, drawsOnTheAskedGround, failsNaming, figure, job, keyRecordProblems, none,
  openWorld, pngOf,
} from './helpers.ts';

const GREYS_AND_BROWNS = figure(GREY, [[0, 0, 24, 17, BROWN]]);
const VIOLET_AND_LEAF = figure(GREY, [[0, 0, 20, 10, CLOAK], [0, 12, 20, 10, LEAF]]);

async function twoReferencesProblems(plant?: string): Promise<string[]> {
  const w = await openWorld(plant ? { plant } : {});
  const problems: string[] = [];
  drawsOnTheAskedGround(w, [GREYS_AND_BROWNS]);
  let from = w.provider.submits.length;
  const plain = 'the drawing whose reference of greys and browns leans to no key';
  const greys = await job(w, drawingArgs(w, 'a tinker in a brown coat', 1, pngOf(GREYS_AND_BROWNS)));
  problems.push(...askedKeyProblems(w, from, KEY.magenta, plain), ...keyRecordProblems(w, greys, 1, { color: KEY.magenta, chosen: 'auto', lean: { magenta: 0, green: 0, blue: 0 } }, plain));
  drawsOnTheAskedGround(w, [VIOLET_AND_LEAF]);
  from = w.provider.submits.length;
  const both = 'the drawing whose reference leans 10% to magenta and 10% to green';
  const leaning = await job(w, drawingArgs(w, 'a gardener in a violet smock holding a leaf', 1, pngOf(VIOLET_AND_LEAF)));
  problems.push(...askedKeyProblems(w, from, KEY.blue, both), ...keyRecordProblems(w, leaning, 1, { color: KEY.blue, chosen: 'auto', lean: { magenta: 0.1, green: 0.1, blue: 0 } }, both));
  return problems;
}

describe(`${AC[2]} the first key in magenta, green, blue order that the reference doesn't lean to is asked`, () => {
  it(`${AC[2]} a reference of greys and browns asks #ff00ff with every share 0, and one leaning 10% to magenta and 10% to green asks #0000ff, each recorded as chosen auto with its three shares`, async () => {
    none(await twoReferencesProblems(), 'the two references');
  }, TIMEOUT);

  it(`${AC[2]} planted key-magenta-or-green, which never reads green's share, asks #00ff00 for the reference that leans to magenta and to green, and the criterion catches it`, async () => {
    failsNaming(await twoReferencesProblems('key-magenta-or-green'), /leans 10% to magenta and 10% to green asks "#00ff00", not #0000ff/, 'the two references under key-magenta-or-green');
  }, TIMEOUT);

  it(`${AC[2]} planted key-magenta-reads-red-only, which reads a magenta lean as red less green, asks #00ff00 for the greys and browns, and the criterion catches it`, async () => {
    failsNaming(await twoReferencesProblems('key-magenta-reads-red-only'), /greys and browns leans to no key asks "#00ff00", not #ff00ff/, 'the two references under key-magenta-reads-red-only');
  }, TIMEOUT);
});
