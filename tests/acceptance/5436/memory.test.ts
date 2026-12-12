import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
  AC, answerCiting, load, MIB, MIN, peakRssMiB, sendAndSettle, TextSource, wordsTagged, World, writeTextFileOfSize,
} from './helpers.ts';

const FACT = 'The ledger opens with the spring stock count.';
const LARGE = 200 * MIB;
const GROWTH_BOUND_MIB = 64;

interface Reading { input: string; bytes: number; wallMs: number; peakMiB: number; load: number }

async function readingFor(w: World, input: string, bytes: number, send: () => ReturnType<typeof sendAndSettle>): Promise<Reading> {
  const at = Date.now();
  const { settled } = await send();
  expect(settled.card, `${input} reaches a card: ${settled.refused ?? ''}`).toBeDefined();
  return { input, bytes, wallMs: Date.now() - at, peakMiB: peakRssMiB(w.hub.pid), load: load() };
}

test(`${AC[3]} the hub's peak memory grows by less than 64 MiB from a small to a 200 MiB attachment and a 200 MiB streamed response`, async () => {
  const w = await World.open();
  const source = await TextSource.start(`${FACT}\n`, 0);
  w.file('ledger-small.txt', '');
  w.file('ledger-large.txt', '');
  const small = join(w.tmp, 'mine', 'ledger-small.txt');
  const large = join(w.tmp, 'mine', 'ledger-large.txt');
  writeTextFileOfSize(small, `${FACT}\n`, 64 * 1024);
  writeTextFileOfSize(large, `${FACT}\n`, LARGE);
  const smallLink = source.link(64 * 1024);
  const largeLink = source.link(LARGE);
  w.answers([
    { match: 'ledger-small-file', answer: answerCiting([{ at: small, quotes: [FACT] }]) },
    { match: 'ledger-large-file', answer: answerCiting([{ at: large, quotes: [FACT] }]) },
    { match: 'ledger-small-link', answer: answerCiting([{ at: smallLink, quotes: [FACT] }]) },
    { match: 'ledger-large-link', answer: answerCiting([{ at: largeLink, quotes: [FACT] }]) },
  ]);
  const readings: Reading[] = [];
  readings.push(await readingFor(w, 'small file', 64 * 1024, () => sendAndSettle(w, wordsTagged('ledger-small-file'), [small])));
  readings.push(await readingFor(w, 'small link', 64 * 1024, () => sendAndSettle(w, `${wordsTagged('ledger-small-link')} using ${smallLink}`)));
  readings.push(await readingFor(w, 'large file', LARGE, () => sendAndSettle(w, wordsTagged('ledger-large-file'), [large])));
  readings.push(await readingFor(w, 'large link', LARGE, () => sendAndSettle(w, `${wordsTagged('ledger-large-link')} using ${largeLink}`)));
  process.stdout.write(`#5436 intake memory and wall time: ${JSON.stringify(readings)}\n`);
  const baseline = readings[1]!.peakMiB;
  expect(readings[2]!.peakMiB - baseline, `the hub's peak RSS after a 200 MiB attachment stays within ${GROWTH_BOUND_MIB} MiB of its peak after the small inputs: ${JSON.stringify(readings)}`).toBeLessThan(GROWTH_BOUND_MIB);
  expect(readings[3]!.peakMiB - baseline, `the hub's peak RSS after a 200 MiB streamed response stays within ${GROWTH_BOUND_MIB} MiB of its peak after the small inputs: ${JSON.stringify(readings)}`).toBeLessThan(GROWTH_BOUND_MIB);
}, 45 * MIN);
