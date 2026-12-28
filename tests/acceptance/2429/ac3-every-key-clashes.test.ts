import { describe, it } from 'vitest';
import {
  AC, BLUE_AREA, GREEN_AREA, GREY, KEY, MAGENTA_AREA, TIMEOUT, askedKeyProblems, drawingArgs, drawsOnTheAskedGround, failsNaming, figure, job,
  keyRecordProblems, none, openWorld, pngOf, show, statusOf,
} from './helpers.ts';

const THREE_KEYS = figure(GREY, [[0, 0, 10, 10, MAGENTA_AREA], [12, 0, 10, 10, GREEN_AREA], [0, 12, 10, 10, BLUE_AREA]]);
const SHARES = [/\bmagenta 5\.00%/, /\bgreen 5\.00%/, /\bblue 5\.00%/];

async function everyKeyClashesProblems(plant?: string): Promise<string[]> {
  const w = await openWorld(plant ? { plant } : {});
  drawsOnTheAskedGround(w, [THREE_KEYS]);
  const reference = pngOf(THREE_KEYS);
  const problems: string[] = [];
  const what = 'the drawing whose reference holds magenta, green and blue areas of 5% each';
  const hits = w.provider.hits.length;
  const auto = await job(w, drawingArgs(w, 'a jester in three colours', 1, reference));
  const logged = w.provider.hits.slice(hits).map((h) => `${h.method} ${h.path}`);
  if (logged.length) problems.push(`${what} reached the provider under key auto: it logged ${logged.join(', ')}`);
  const cause = typeof auto.value.cause === 'string' ? auto.value.cause : show(auto.value.cause, 3000);
  if (statusOf(auto) !== 'BLOCKED' || auto.value.check !== 'drawing.key') problems.push(`${what} isn't BLOCKED with drawing.key under key auto: ${auto.text.slice(0, 1500)}`);
  else if (!SHARES.every((s) => s.test(cause))) problems.push(`${what}'s BLOCKED cause doesn't name magenta 5.00%, green 5.00% and blue 5.00%: ${cause.slice(0, 1500)}`);
  const from = w.provider.submits.length;
  const named = await job(w, drawingArgs(w, 'a jester in three colours', 1, reference, { key: 'green' }));
  const greenNamed = `${what}, with key: green named`;
  problems.push(...askedKeyProblems(w, from, KEY.green, greenNamed), ...keyRecordProblems(w, named, 1, { color: KEY.green, chosen: 'named' }, greenNamed));
  return problems;
}

describe(`${AC[3]} a reference that every key clashes with ends BLOCKED before any call, and a named key then runs`, () => {
  it(`${AC[3]} magenta, green and blue areas of 5% each end BLOCKED with drawing.key naming magenta 5.00%, green 5.00% and blue 5.00%, with no request logged by the provider; with key: green named the job asks #00ff00 and made_by records chosen: named`, async () => {
    none(await everyKeyClashesProblems(), 'the reference every key clashes with');
  }, TIMEOUT);

  it(`${AC[3]} planted key-clash-asks-magenta, which asks #ff00ff when every key clashes, reaches the provider and isn't BLOCKED, and the criterion catches it`, async () => {
    failsNaming(await everyKeyClashesProblems('key-clash-asks-magenta'), /reached the provider under key auto: it logged .*POST \/v1\/draw/, 'the clashing reference under key-clash-asks-magenta');
  }, TIMEOUT);

  it(`${AC[3]} planted key-named-recorded-auto, which records a named key as chosen auto, and the criterion catches it`, async () => {
    failsNaming(await everyKeyClashesProblems('key-named-recorded-auto'), /key: green named: frame\.0's made_by records the key as chosen "auto", not named/, 'the clashing reference under key-named-recorded-auto');
  }, TIMEOUT);
});
