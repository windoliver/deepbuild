import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
  AC, answerCiting, CAP, digestOf, keptAfter, MIB, MIN, sendAndSettle, textShownToPerson, TextSource, TRUNCATION, wordsTagged, World, writeTextFileOfSize,
} from './helpers.ts';

const FILE_FACT = 'The archive holds every invoice since the shop opened.';
const STREAM_FACT = 'The price list was published on the first of the month.';
const SMALL_TEXT = `${FILE_FACT}\nA short note of two lines.\n`;

function largestKept(kept: { size: number }[]): number { return Math.max(0, ...kept.map((k) => k.size)); }

test(`${AC[3]} a large local attachment is kept as at most a 256 KiB excerpt and the truncation is shown to the person`, async () => {
  const w = await World.open();
  w.file('archive.txt', '');
  const path = join(w.tmp, 'mine', 'archive.txt');
  writeTextFileOfSize(path, `${FILE_FACT}\n`, 8 * MIB);
  w.answers([{ match: 'archive-large', answer: answerCiting([{ at: path, quotes: [FILE_FACT] }]) }]);
  const { sent, settled, reply } = await sendAndSettle(w, wordsTagged('archive-large'), [path]);
  expect(settled.card, `the large attachment reaches a card: ${settled.refused ?? ''}`).toBeDefined();
  expect(largestKept(keptAfter(settled.events, sent.since)), 'no kept evidence for the intake is larger than the 256 KiB excerpt limit').toBeLessThanOrEqual(CAP);
  expect(await textShownToPerson(w, settled, [reply]), `the person sees that ${path} (8 MiB) was cut to an excerpt`).toMatch(TRUNCATION);
}, 30 * MIN);

test(`${AC[3]} a large streamed text response is kept as at most a 256 KiB excerpt and the truncation is shown to the person`, async () => {
  const w = await World.open();
  const source = await TextSource.start(`${STREAM_FACT}\n`);
  const link = source.link(16 * MIB);
  w.answers([{ match: 'prices-large', answer: answerCiting([{ at: link, quotes: [STREAM_FACT] }]) }]);
  const { sent, settled, reply } = await sendAndSettle(w, `${wordsTagged('prices-large')} using ${link}`);
  expect(source.served.length, 'the hub read the streamed source').toBeGreaterThan(0);
  expect(settled.card, `the streamed source reaches a card: ${settled.refused ?? ''}`).toBeDefined();
  expect(settled.card!.brief.lines.map((l) => l.text), 'the brief keeps the fact at the start of the streamed text').toContain(STREAM_FACT);
  expect(largestKept(keptAfter(settled.events, sent.since)), 'no kept evidence for the intake is larger than the 256 KiB excerpt limit').toBeLessThanOrEqual(CAP);
  expect(await textShownToPerson(w, settled, [reply]), `the person sees that ${link} (16 MiB) was cut to an excerpt`).toMatch(TRUNCATION);
}, 30 * MIN);

test(`${AC[3]} control: a small attachment and a small streamed response are kept whole with no truncation shown`, async () => {
  const w = await World.open();
  const path = w.file('archive-small.txt', SMALL_TEXT);
  const source = await TextSource.start(`${STREAM_FACT}\n`);
  const link = source.link(20 * 1024);
  w.answers([{ match: 'archive-small', answer: answerCiting([{ at: path, quotes: [FILE_FACT] }, { at: link, quotes: [STREAM_FACT] }]) }]);
  const { sent, settled, reply } = await sendAndSettle(w, `${wordsTagged('archive-small')} using ${link}`, [path]);
  expect(settled.card, `the small inputs reach a card: ${settled.refused ?? ''}`).toBeDefined();
  expect(keptAfter(settled.events, sent.since).map((k) => k.sha256), 'the small attachment is kept whole').toContain(digestOf(SMALL_TEXT));
  expect(await textShownToPerson(w, settled, [reply]), 'nothing tells the person a small input was cut').not.toMatch(TRUNCATION);
}, 30 * MIN);
