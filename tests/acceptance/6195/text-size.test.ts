import { describe, it } from 'vitest';
import {
  DRAWN_KEEPS_LITERAL, SURFACES, TEXT_SIZE, TIMEOUT, drawn, failsNaming, figure, inconclusive, none, pixelsApart, referenceOf, sameDrawingFailures, useShow,
  type Drawn, type JsonValue,
} from './helpers.ts';

const show = useShow();
const ITEM = 'headline';

const textDoc = (size: JsonValue) => figure(`One text@1 of size ${JSON.stringify(size)}`, {
  [ITEM]: { id: ITEM, kind: 'text@1', name: 'Headline', order: 'a1', at: { pos: [40, 120, 0] }, params: { text: 'Hello', font: 'body', size, box: { w: 720, h: 160 } } },
});

function references(): { eighty: Drawn; thirteen: Drawn } {
  const eighty = drawn(show(), textDoc(80), 'the text@1 of size 80');
  const thirteen = drawn(show(), textDoc(13), 'the text@1 of size 13, the default');
  referenceOf(eighty, 'the text@1 of size 80');
  referenceOf(thirteen, 'the text@1 of size 13');
  for (const s of SURFACES) if (eighty.bytes[s] === thirteen.bytes[s]) inconclusive(`${s} draws size 80 and size 13 as the same bytes, so it can't tell a size from the default`);
  if (pixelsApart(eighty.window!, thirteen.window!) === 0) inconclusive('the window draws size 80 and size 13 as the same picture');
  return { eighty, thirteen };
}

function textSizeFailures(planted?: string): string[] {
  const { eighty, thirteen } = references();
  const got = drawn(show(), textDoc('0.2fh'), 'the text@1 of size "0.2fh"', planted);
  return sameDrawingFailures(got, eighty, `text@1 ${ITEM} with size "0.2fh" on the 800 × 400 figure (80 u)`, { other: thirteen, named: 'the default size 13' });
}

describe(`${TEXT_SIZE} a text@1 of size "0.2fh" on an 800 × 400 figure draws as size 80`, () => {
  it(`${TEXT_SIZE} size "0.2fh" draws the same bytes as size 80 in eval pixels, in render_back and in the exported PNG, and the same window live (deep-show screen)`, () => {
    none(textSizeFailures(), 'the text@1 of size "0.2fh" against the one of size 80');
  }, TIMEOUT);

  it(`${TEXT_SIZE} a planted drawn form that keeps the literal (${DRAWN_KEEPS_LITERAL}) fails, naming the item`, () => {
    failsNaming(textSizeFailures(DRAWN_KEEPS_LITERAL), [`text@1 ${ITEM}`], `the planted ${DRAWN_KEEPS_LITERAL}`);
  }, TIMEOUT);
});
