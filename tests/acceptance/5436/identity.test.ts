import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
  AC, answerCiting, briefKeysAfter, CAP, MIN, overwriteAt, sendAndSettle, textShownToPerson, TRUNCATION, wordsTagged, World, writeTextFileOfSize,
} from './helpers.ts';

const FACT = 'The supplier list was last checked in March.';
const SIZE = CAP + 64 * 1024;

function twoFilesSharing(w: World, tag: string, differAt: number): [string, string] {
  const a = join(w.tmp, 'mine', `${tag}-a.txt`);
  const b = join(w.tmp, 'mine', `${tag}-b.txt`);
  w.file(`${tag}-a.txt`, '');
  writeTextFileOfSize(a, `${FACT}\n`, SIZE);
  writeTextFileOfSize(b, `${FACT}\n`, SIZE);
  overwriteAt(a, differAt, 'ALPHA');
  overwriteAt(b, differAt, 'OMEGA');
  return [a, b];
}

test(`${AC[2]} the same words and the same attachment submitted twice yield one brief`, async () => {
  const w = await World.open();
  const path = w.file('suppliers.txt', `${FACT}\nThree suppliers, two in Porto.\n`);
  w.answers([{ match: 'suppliers-twice', answer: answerCiting([{ at: path, quotes: [FACT] }]) }]);
  const first = await sendAndSettle(w, wordsTagged('suppliers-twice'), [path]);
  expect(first.settled.card, `the first submission reaches a card: ${first.settled.refused ?? ''}`).toBeDefined();
  const second = await sendAndSettle(w, wordsTagged('suppliers-twice'), [path]);
  const events = await w.events();
  expect(briefKeysAfter(events, first.sent.since), 'one brief for both submissions').toHaveLength(1);
  expect(w.cards(events, first.sent.since).map((c) => c.ask), 'one card for both submissions').toEqual([first.settled.card!.ask]);
  expect(second.reply, 'the second submission points at the first card').toContain(first.settled.card!.ask);
}, 30 * MIN);

test(`${AC[2]} two attachments that differ only beyond 256 KiB get distinct identities or disclose that only the shared excerpt was accepted`, async () => {
  const w = await World.open();
  const [a, b] = twoFilesSharing(w, 'beyond', CAP + 1000);
  w.answers([{ match: 'suppliers-beyond', answer: answerCiting([{ at: a, quotes: [FACT] }, { at: b, quotes: [FACT] }]) }]);
  const first = await sendAndSettle(w, wordsTagged('suppliers-beyond'), [a]);
  expect(first.settled.card, `the first attachment reaches a card: ${first.settled.refused ?? ''}`).toBeDefined();
  const second = await sendAndSettle(w, wordsTagged('suppliers-beyond'), [b]);
  const keys = briefKeysAfter(await w.events(), first.sent.since);
  if (keys.length === 2) return;
  const shown = await textShownToPerson(w, { ...second.settled, events: await w.events() }, [second.reply]);
  expect(shown, `the second attachment, ${b}, shares the first's brief (${keys.join(', ')}), so what the person sees says only the identical excerpt was accepted`).toMatch(TRUNCATION);
}, 30 * MIN);

test(`${AC[2]} control: two attachments that differ within the first 256 KiB get two briefs`, async () => {
  const w = await World.open();
  const [a, b] = twoFilesSharing(w, 'within', 1000);
  w.answers([{ match: 'suppliers-within', answer: answerCiting([{ at: a, quotes: [FACT] }, { at: b, quotes: [FACT] }]) }]);
  const first = await sendAndSettle(w, wordsTagged('suppliers-within'), [a]);
  await sendAndSettle(w, wordsTagged('suppliers-within'), [b]);
  expect(briefKeysAfter(await w.events(), first.sent.since), 'two briefs, one for each attachment').toHaveLength(2);
}, 30 * MIN);
