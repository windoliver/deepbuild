import { expect, it } from 'vitest';
import { contrastRatio, findings, type LayoutFacts, type Rgba } from '../src/layout.ts';

const VIEW = { width: 390, height: 844 };
const facts = (over: Partial<LayoutFacts>): LayoutFacts => ({ viewport: VIEW, used: [], controls: [], texts: [], ...over });
const rgb = (h: string): Rgba => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 1];
const BODY = { role: 'paragraph', name: 'Body' };
const text = (ink: string, fills: (Rgba | 'picture')[]) => ({ locator: BODY, box: { x: 0, y: 0, width: 100, height: 20 }, text: 'Body', name: '', clipped: false, ink: rgb(ink), fills });
const PAY = { role: 'button', name: 'Pay', container: { role: 'region', name: 'Actions' } };

it('names a used control no scroll reaches by its locator, and not one a scroll reaches', () => {
  const box = { x: 500, y: 100, width: 100, height: 32 };
  expect(findings(facts({ used: [{ locator: PAY, box, reachable: false, count: 1 }] }))).toEqual([
    { kind: 'outside-viewport', locator: { role: 'button', name: 'Pay', within: { role: 'region', name: 'Actions' } }, box },
  ]);
  expect(findings(facts({ used: [{ locator: PAY, box, reachable: true, count: 1 }] }))).toEqual([]);
  expect(findings(facts({ used: [{ locator: PAY, box, reachable: null, count: 1 }] }))).toEqual([]);
});

it('reads #333 on #111 at 1.4945:1 and a pair just over 4.5:1 as no finding', () => {
  expect(findings(facts({ texts: [text('#333333', [rgb('#111111')])] }))).toEqual([{ kind: 'contrast', locator: BODY, box: text('#333333', []).box, ratio: 1.4945 }]);
  expect(contrastRatio(rgb('#e12d94'), rgb('#111111'))).toBeGreaterThanOrEqual(4.5);
  expect(findings(facts({ texts: [text('#e12d94', [rgb('#111111')])] }))).toEqual([]);
});

it('reads no contrast where the fill behind the text is a picture, and composites a half-clear fill over the one below', () => {
  expect(findings(facts({ texts: [text('#333333', ['picture'])] }))).toEqual([]);
  expect(findings(facts({ texts: [text('#555555', [[0, 0, 0, 0.1], rgb('#ffffff')])] }))).toEqual([]);
  expect(findings(facts({ texts: [text('#555555', [[0, 0, 0, 0.9], rgb('#ffffff')])] }))).toMatchObject([{ kind: 'contrast' }]);
});

it('names two overlapping controls together, one drawn wholly over the other too, and neither when a gap stacks them or one holds the other', () => {
  const a = { locator: { role: 'button', name: 'Add tea' }, name: 'Add tea', box: { x: 0, y: 0, width: 100, height: 40 } };
  const b = { locator: { role: 'button', name: 'Pay' }, name: 'Pay', box: { x: 88, y: 0, width: 100, height: 40 } };
  expect(findings(facts({ controls: [a, b] }))).toEqual([{ kind: 'overlap', locator: a.locator, box: a.box, with: { locator: b.locator, box: b.box } }]);
  expect(findings(facts({ controls: [a, { ...b, box: { x: 0, y: 48, width: 100, height: 40 } }] }))).toEqual([]);
  const small = { ...b, box: { x: 10, y: 5, width: 20, height: 20 } };
  expect(findings(facts({ controls: [a, small] }))).toMatchObject([{ kind: 'overlap' }]);
  expect(findings(facts({ controls: [a, { ...small, inside: [0] }] }))).toEqual([]);
});

it('reads a link wrapped over two lines by its line boxes, so a control beside its first line is not drawn over it', () => {
  const link = { locator: { role: 'link', name: 'Terms of sale' }, name: 'Terms of sale', box: { x: 0, y: 0, width: 300, height: 40 }, rects: [{ x: 200, y: 0, width: 100, height: 20 }, { x: 0, y: 20, width: 60, height: 20 }] };
  const button = { locator: { role: 'button', name: 'Pay' }, name: 'Pay', box: { x: 80, y: 20, width: 100, height: 20 } };
  expect(findings(facts({ controls: [link, button] }))).toEqual([]);
  expect(findings(facts({ controls: [link, { ...button, box: { x: 40, y: 20, width: 100, height: 20 } }] }))).toMatchObject([{ kind: 'overlap' }]);
});

it('names a control with no name and text cut off whose value is not in its name', () => {
  const box = { x: 0, y: 0, width: 40, height: 40 };
  expect(findings(facts({ controls: [{ locator: { role: 'button' }, name: '', box }] }))).toEqual([{ kind: 'no-name', locator: { role: 'button' }, box }]);
  const cut = { ...text('#000000', [rgb('#ffffff')]), text: 'Tea, oolong, 250 g', clipped: true };
  expect(findings(facts({ texts: [cut] }))).toEqual([{ kind: 'cut-off', locator: BODY, box: cut.box }]);
  expect(findings(facts({ texts: [{ ...cut, name: 'Tea, oolong, 250 g' }] }))).toEqual([]);
});
