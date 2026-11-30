import { describe, expect, it } from 'vitest';
import {
  AC, DEFAULTS, MAX_TARGETS, SAME_U, SHAPES, around, boxFailures, boxJudgeFailsItsPlants, boxed, checkAll, crossFailures, crossJudgeFailsItsPlants, document,
  expectBox, expectClean, expectRefusedNaming, geometry, none, outlineOf, rect, refusalJudgeFailsItsPlants, useRender, type Box, type JsonObject,
} from './helpers.ts';

const bins = useRender();
const TARGETS: [Box, Box] = [[100, 100, 80, 40], [220, 160, 60, 90]];
const SIZE: [number, number] = [640, 480];

const twoItems = (id: string, spec: JsonObject): JsonObject => document(id, 'An annotation around two items', SIZE, [
  rect('a', 'a1', TARGETS[0]),
  rect('b', 'a2', TARGETS[1]),
  around('mark', 'a3', spec),
]);
const cell = (k: number): Box => [60 + 90 * (k % 6), 60 + 70 * Math.floor(k / 6), 50, 40];
const cells = (n: number): Box[] => Array.from({ length: n }, (_, k) => cell(k));
const manyItems = (n: number): JsonObject => document(`box-around-${n}`, `A box around ${n} items`, SIZE, [
  ...cells(n).map((b, k) => rect(`r${k}`, `a${String(k).padStart(2, '0')}`, b)),
  around('mark', 'b1', { target: cells(n).map((_, k) => `r${k}`), shape: 'box' }),
]);

describe(`${AC[2]} a box around two items`, () => {
  it(`${AC[2]} a box around two items with gap 8 and radius 6 encloses both boxes with an 8 u margin within 0.5 u`, () => {
    boxJudgeFailsItsPlants();
    const doc = twoItems('box-around-two', { target: ['a', 'b'], shape: 'box', gap: 8, radius: 6 });
    expectClean(bins.debug(), [doc], bins.dir());
    const [mark, a, b] = geometry(bins.debug(), bins.dir(), [{ doc, item: 'mark' }, { doc, item: 'a' }, { doc, item: 'b' }]);
    expectBox(boxed(a!), TARGETS[0], SAME_U, 'the box of item a');
    expectBox(boxed(b!), TARGETS[1], SAME_U, 'the box of item b');
    none(boxFailures(outlineOf(mark!), TARGETS, { gap: 8, radius: 6 }, 'gap 8, radius 6'), 'the box around a and b');
  });
});

describe('Scope `around`: its shapes, its targets and the cross', () => {
  it(`Scope \`around\`: around up to ${MAX_TARGETS} targets, built from the union of their bounds; It can never: span more than ${MAX_TARGETS} targets`, () => {
    boxJudgeFailsItsPlants();
    refusalJudgeFailsItsPlants();
    const full = manyItems(MAX_TARGETS);
    expectClean(bins.debug(), [full], bins.dir());
    const [mark] = geometry(bins.debug(), bins.dir(), [{ doc: full, item: 'mark' }]);
    none(boxFailures(outlineOf(mark!), cells(MAX_TARGETS), { gap: DEFAULTS.gap, radius: DEFAULTS.radius }, `${MAX_TARGETS} targets, gap and radius left at their defaults`), `the box around ${MAX_TARGETS} items`);
    const [over] = checkAll(bins.debug(), [manyItems(MAX_TARGETS + 1)], bins.dir());
    const refusal = expectRefusedNaming(over!, ['mark'], `a box around ${MAX_TARGETS + 1} targets`);
    expect(refusal.path, 'the refusal points at the annotation\'s around').toMatch(/^items\/mark\/params\/around(\/|$)/);
  });

  it('Scope `around`: a brace, box, underline, cross or bracket, a closed list: each of the five draws, and a sixth word is refused', () => {
    refusalJudgeFailsItsPlants();
    const docs = SHAPES.map((shape) => twoItems(`around-${shape}`, { target: ['a', 'b'], shape }));
    expectClean(bins.debug(), docs, bins.dir());
    const drawn = geometry(bins.debug(), bins.dir(), docs.map((doc) => ({ doc, item: 'mark' })));
    drawn.forEach((g, k) => expect(outlineOf(g).length, `shape ${SHAPES[k]} draws an outline`).toBeGreaterThan(0));
    const [sixth] = checkAll(bins.debug(), [twoItems('around-cloud', { target: ['a', 'b'], shape: 'cloud' })], bins.dir());
    const refusal = expectRefusedNaming(sixth!, ['mark'], 'shape cloud, which the list lacks');
    expect(refusal.path, 'the refusal points at the annotation\'s around').toMatch(/^items\/mark\/params\/around(\/|$)/);
  });

  it('Semantics: a cross runs corner to corner', () => {
    crossJudgeFailsItsPlants();
    const doc = twoItems('cross-through-one', { target: 'a', shape: 'cross', gap: 0 });
    expectClean(bins.debug(), [doc], bins.dir());
    const [mark] = geometry(bins.debug(), bins.dir(), [{ doc, item: 'mark' }]);
    none(crossFailures(outlineOf(mark!), TARGETS[0], 'gap 0'), 'the cross through item a');
  });
});
