import { join } from 'node:path';
import { describe, it } from 'vitest';
import { INSET, insetDoc, insetDpi } from './fixtures.ts';
import { AC, TIMEOUT, attempt, docId, exportPage, filesUnder, fmt, mentions, none, numbersNamed, plantedFails, presented, receiptOf, run, scenario, show, shown, useShow } from './helpers.ts';

const ID = AC[5];
const shows = useShow();
const [LOW, HIGH] = [docId(1), docId(2)];
const [LOW_PX, HIGH_PX] = [500, 600];

function insetFailures(plant?: string): string[] {
  const out: string[] = [];
  const evidence = shows.folder();
  const [lowOut, highOut] = [shows.folder(), shows.folder()];
  const r = run(shows.bin(), scenario(evidence, [LOW, HIGH], [
    show(LOW, insetDoc(LOW_PX)), show(HIGH, insetDoc(HIGH_PX)), exportPage(LOW, join(lowOut, 'inset.pdf'), 'pdf'), exportPage(HIGH, join(highOut, 'inset.pdf'), 'pdf'),
  ]), 'the page with a 3D inset at 250 and at 300 dpi', plant);
  attempt(out, 'the page at 250 dpi', () => presented(r[0]!, 'the page whose inset prints at 250 dpi'));
  attempt(out, 'the page at 300 dpi', () => presented(r[1]!, 'the page whose inset prints at 300 dpi'));
  const low = r[2]!;
  const lowDpi = insetDpi(LOW_PX);
  if (low['outcome'] === 'exported') attempt(out, 'the page at 250 dpi', () => {
    const listed = receiptOf(low, 'the export whose inset prints at 250 dpi').pages[0]?.images.find((i) => i.item === INSET);
    out.push(`item ${INSET}: its inset prints at ${fmt(lowDpi, 0)} dpi and the export wrote the page, listing it at ${listed ? fmt(listed.dpi, 0) : 'no'} dpi`);
  });
  else {
    if (!mentions(low, INSET)) out.push(`the refusal of the 250 dpi inset does not name item ${INSET}: ${shown(low, 600)}`);
    if (!numbersNamed(low, 'dpi').some((d) => Math.abs(d - lowDpi) <= 1)) out.push(`the refusal of item ${INSET} does not give its dpi, ${fmt(lowDpi, 0)}: ${shown(low, 600)}`);
  }
  const written = filesUnder(lowOut);
  if (written.length) out.push(`item ${INSET}: the refused export left ${written.join(', ')}`);
  attempt(out, 'the page at 300 dpi', () => {
    const listed = receiptOf(r[3]!, 'the export whose inset prints at 300 dpi').pages[0]?.images.filter((i) => i.item === INSET) ?? [];
    if (listed.length !== 1 || Math.abs(listed[0]!.dpi - insetDpi(HIGH_PX)) > 1) out.push(`item ${INSET}: the receipt lists it ${shown(listed)}, not once at 300 dpi`);
  });
  return out;
}

describe(`${ID} a 3D inset below 300 dpi at its printed size fails, naming the item and its dpi`, () => {
  it(`${ID} the inset that prints 200 px across 0.8 in fails naming ${INSET} and 250 dpi and writes nothing, and the same inset at 240 px exports, listed at 300 dpi`, () => {
    none(insetFailures(), 'the inset below 300 dpi is refused and the one at 300 dpi is exported');
  }, TIMEOUT);

  it(`${ID} a planted export that does not check an inset's dpi fails, naming the item`, () => {
    plantedFails(insetFailures('inset_dpi_unchecked'), `item ${INSET}: its inset prints at`, 'inset_dpi_unchecked');
  }, TIMEOUT);
});
