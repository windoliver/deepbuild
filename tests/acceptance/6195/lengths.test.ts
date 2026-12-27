import { describe, it } from 'vitest';
import {
  LENGTH_DRAWS_DEFAULT, OTHER_FIELDS, TIMEOUT, drawn, failsNaming, figure, none, referenceOf, sameDrawingFailures, useShow,
  type JsonObject, type JsonValue,
} from './helpers.ts';

const show = useShow();

interface Lengths { box: JsonValue; width: JsonValue; pos: JsonValue }
const NUMBERS: Lengths = { box: [100, 100, 400, 200], width: 12.5, pos: [50, 325, 0] };

interface Field { name: string; item: string; path: string; written: Partial<Lengths>; literal: string; number: string }
const FIELDS: Field[] = [
  { name: "a rect's box", item: 'rect@1 panel', path: 'items/panel/params/box', written: { box: ['0.125fw', '0.25fh', '0.5fw', '0.5fh'] }, literal: '["0.125fw", "0.25fh", "0.5fw", "0.5fh"]', number: '[100, 100, 400, 200]' },
  { name: "a stroke's width", item: 'rect@1 edge', path: 'items/edge/params/paint/stroke/width', written: { width: '0.015625fw' }, literal: '"0.015625fw"', number: '12.5' },
  { name: "an item's at/pos", item: 'rect@1 spot', path: 'items/spot/at/pos', written: { pos: ['0.0625fw', '0.8125fh', 0] }, literal: '["0.0625fw", "0.8125fh", 0]', number: '[50, 325, 0]' },
];

function lengthsDoc(l: Lengths): JsonObject {
  return figure('Three rects whose box, stroke width and position are lengths', {
    panel: { id: 'panel', kind: 'rect@1', name: 'Panel', order: 'a1', params: { box: l.box, paint: { fill: { role: 'muted' } } } },
    edge: { id: 'edge', kind: 'rect@1', name: 'Edge', order: 'a2', params: { box: [560, 60, 200, 280], paint: { stroke: { role: 'ink', width: l.width } } } },
    spot: { id: 'spot', kind: 'rect@1', name: 'Spot', order: 'a3', at: { pos: l.pos }, params: { box: [0, 0, 40, 40], paint: { fill: { role: 'ink' } } } },
  });
}

const pathOf = (issue: JsonObject): string => (typeof issue['path'] === 'string' ? issue['path'].replace(/^\//, '') : '');
const names = (issue: JsonObject, path: string): boolean => pathOf(issue) === path || pathOf(issue).startsWith(`${path}/`);

function fieldFailures(field: Field, planted?: string): string[] {
  const numbers = drawn(show(), lengthsDoc(NUMBERS), 'the three rects with every length a number');
  referenceOf(numbers, 'the three rects with every length a number');
  const written = drawn(show(), lengthsDoc({ ...NUMBERS, ...field.written }), `the three rects with ${field.name} written ${field.literal}`, planted);
  if (written.errors.some((e) => names(e, field.path))) return [];
  return sameDrawingFailures(written, numbers, `${field.item}'s ${field.path} written ${field.literal} on the 800 × 400 figure (${field.number}), with no check issue naming ${field.path}`);
}

describe(`${OTHER_FIELDS} a rect's box, a stroke's width and an item's at/pos in fw and fh draw as their numbers or are refused at check, naming the path`, () => {
  for (const field of FIELDS) {
    it(`${OTHER_FIELDS} ${field.name} written ${field.literal} draws the same bytes as ${field.number} in eval pixels, render_back, the exported PNG and the window, or is refused at check naming ${field.path}; it never draws a default silently`, () => {
      none(fieldFailures(field), `${field.name} in fw and fh against the same figure in numbers`);
    }, TIMEOUT);
  }

  it(`${OTHER_FIELDS} a planted program whose fw and fh lengths draw the field's default with no issue (${LENGTH_DRAWS_DEFAULT}) fails for the box, the width and at/pos, naming each path`, () => {
    for (const field of FIELDS) failsNaming(fieldFailures(field, LENGTH_DRAWS_DEFAULT), [field.path, field.item], `the planted ${LENGTH_DRAWS_DEFAULT} on ${field.name}`);
  }, TIMEOUT);
});
