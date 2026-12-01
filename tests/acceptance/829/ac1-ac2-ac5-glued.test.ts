import { describe, expect, it } from 'vitest';
import { GUTTER_X, parallelCard, spread, threeLineCard, vFoldCard, type Spread } from './cards.ts';
import { closedFormCorners, ownFrame, turnedAboutTheGutter, type Card } from './folds.ts';
import {
  arr, claimId, cornersOf, docId, errorsOf, foldCheck, frameOf, fmt, idsOf, none, offTheClosedForm, offThePages, play, popupDocument, posesAt, presented, rowOf, run, scenario, show,
  shown, useShow, verdict, SAME_MM, isObject, type JsonObject,
} from './helpers.ts';

const AC1 = 'AC1 #829.e539d6e4';
const AC2 = 'AC2 #829.7334ad66';
const AC5 = 'AC5 #829.3c3a2419';
const bins = useShow();
const DOC = docId(1);

function againstTheClosedForm(s: Spread, angles: readonly number[], what: string): string[] {
  const card = s.cards[0]!;
  const evidence = bins.folder();
  const drawn = popupDocument(what, [s], evidence);
  const [shownReply, ...poses] = run(bins.debug(), scenario(evidence, [DOC], [show(DOC, drawn.document), ...angles.map((angle) => posesAt(DOC, [s.id, card.id], angle))]), what);
  presented(shownReply!, what);
  return angles.flatMap((angle, k) => {
    const frame = frameOf(poses[k]!, s, angle, `${what} at ${angle}°`);
    const corners = cornersOf(poses[k]!, card.id, `${what} at ${angle}°`);
    const off = offTheClosedForm(card, s, angle, frame, corners);
    const lift = offThePages(frame, corners);
    return angle === 0 || angle === 180 ? [...off, ...(lift <= SAME_MM ? [] : [`card ${card.id}: at ${angle}° it stands ${fmt(lift)} mm off the page, and a card that folds flat lies on it`])] : off;
  });
}

function theJudgeFails(card: Card, s: Spread, wrong: (angle: number) => ReturnType<typeof closedFormCorners>, angle: number): void {
  const failures = offTheClosedForm(card, s, angle, ownFrame(angle), wrong(angle));
  expect(failures[0], `the judge names card ${card.id} and ${angle}° for a planted pose`).toMatch(new RegExp(`^card ${card.id}: at ${angle}° corner \\d+ `));
  expect(offTheClosedForm(card, s, angle, ownFrame(angle), closedFormCorners(card, GUTTER_X, angle)), 'the judge passes the closed form itself').toEqual([]);
}

describe(`${AC1} a parallel-fold card stands where its closed form puts it`, () => {
  it(`${AC1} at 0°, 30°, 90°, 150° and 180° the card's evaluated corners are within 0.01 mm of the parallelogram on its glue lines, and at 0° and 180° it lies flat`, () => {
    const s = spread('book', (left, right) => [parallelCard(left, right)]);
    const card = s.cards[0]!;
    theJudgeFails(card, s, (angle) => turnedAboutTheGutter(card, GUTTER_X, angle), 0);
    for (const flat of [0, 180]) expect(offThePages(ownFrame(flat), closedFormCorners(card, GUTTER_X, flat)), `the fixture: the parallelogram lies flat at ${flat}°`).toBeLessThanOrEqual(1e-9);
    none(againstTheClosedForm(s, [0, 30, 90, 150, 180], 'the spread with one parallel-fold card'), 'the parallel-fold card against its closed form');
  });
});

describe(`${AC2} a V-fold card stands where its closed form puts it`, () => {
  it(`${AC2} a V-fold whose fold lines meet the gutter at 60° has its evaluated corners within 0.01 mm of the closed form at 0°, 30°, 90°, 150° and 180°, and lies flat at 0° and 180°`, () => {
    const s = spread('book', (left, right) => [vFoldCard(left, right)]);
    const card = s.cards[0]!;
    const hinge = card.tabs[0]!.line[1];
    const reach = GUTTER_X - hinge[0];
    const asParallelFold: Card = { ...card, mechanism: { kind: 'parallel', cornerLeft: 0, cornerRight: 0, leftReach: reach, rightReach: reach } };
    theJudgeFails(card, s, (angle) => closedFormCorners(asParallelFold, GUTTER_X, angle), 90);
    const slope = (hinge[0] - GUTTER_X) / (hinge[1] - card.outline[0]![1]);
    expect(Math.abs((Math.atan(Math.abs(slope)) * 180) / Math.PI - 60), 'the fixture: the glue lines meet the gutter at 60°').toBeLessThanOrEqual(1e-9);
    for (const flat of [0, 180]) expect(offThePages(ownFrame(flat), closedFormCorners(card, GUTTER_X, flat)), `the fixture: the V-fold lies flat at ${flat}°`).toBeLessThanOrEqual(1e-9);
    none(againstTheClosedForm(s, [0, 30, 90, 150, 180], 'the spread with one V-fold card'), 'the V-fold card against its closed form');
  });
});

describe(`${AC5} a card with no closed form is refused, and nothing plays`, () => {
  it(`${AC5} a card glued along three lines that are neither parallel nor meet at one point is refused at check naming the card, its spread doesn't play and its claim reads INVALID, while the same card on two of the lines plays`, () => {
    const evidence = bins.folder();
    const [TWO, THREE] = [docId(1), docId(2)];
    const two = popupDocument('A card glued along two parallel lines', [spread('book', (left, right) => [parallelCard(left, right)])], evidence);
    const three = popupDocument('A card glued along three lines', [spread('book', (left, right) => [threeLineCard(left, right)])], evidence);
    const lines = three.cards[0]!.tabs.map((tab) => tab.line);
    expect(lines.map(([a, b]) => (a[0] === b[0] ? 'along the gutter' : a[1] === b[1] ? 'across it' : 'slanted')), 'the fixture: two lines along the gutter and a third across it, so they are neither parallel nor meet at one point').toEqual(['along the gutter', 'along the gutter', 'across it']);
    const [shownTwo, playedTwo, shownThree, playedThree, judged] = run(bins.debug(), scenario(evidence, [TWO, THREE], [
      show(TWO, two.document), play(TWO), show(THREE, three.document), play(THREE), verdict(1),
    ], [{ doc: THREE, check: foldCheck(three) }]), 'the two cards');
    presented(shownTwo!, 'the card glued along two parallel lines');
    expect(playedTwo!['outcome'], `the spread with the card on two lines plays: ${shown(playedTwo)}`).toBe('played');
    expect(shownThree!['outcome'], `the spread with the three-line card is refused at check: ${shown(shownThree, 2000)}`).toBe('refused');
    const errors = errorsOf(shownThree!);
    const naming = errors.filter((e) => idsOf(e).includes('tri'));
    expect(naming.length, `an error of the check names the card tri: ${shown(errors, 2000)}`).toBeGreaterThan(0);
    none(errors.filter((e) => !idsOf(e).includes('tri')).map((e) => `the check also raises ${String(e['code'])} naming ${idsOf(e).join(', ') || 'nothing'}: ${shown(e, 400)}`), 'the three-line card is the only fault of its spread');
    expect(playedThree!['outcome'], `the spread with the three-line card doesn't play: ${shown(playedThree)}`).not.toBe('played');
    expect(judged!['result'], `the claim ${claimId(1)} on that spread reads INVALID: ${shown(judged)}`).toBe('INVALID');
    expect(rowOf(judged!, 1, 'the claim on the three-line card').result, 'its fold check reads INVALID, never PASS').toBe('INVALID');
  });
});

describe('Scope: popup is a canvas module with the card and spread kinds, glued in constraint@1 and dieline in export.target@1', () => {
  it('the build lists the popup module, its two kinds, its glued constraint and its dieline target, whose reader is not its writer, beside lottie', () => {
    const [registry, registries] = run(bins.debug(), scenario(bins.folder(), [], [{ call: 'registry' }, { call: 'registries' }]), 'the build\'s registries');
    expect(arr(registry!['modules'], 'registry: modules'), 'the build holds the popup module').toContain('popup');
    const kinds = isObject(registry!['kinds']) ? registry!['kinds'] : {};
    expect([kinds['spread@1'], kinds['card@1']], 'popup owns the kinds spread@1 and card@1').toEqual(['popup', 'popup']);
    const entriesOf = (name: string): JsonObject[] => {
      const row = arr(registries!['registries'], 'registries').filter(isObject).find((r) => r['kind'] === 'registry' && r['name'] === name);
      expect(row, `the build declares ${name}`).toBeDefined();
      return arr(row!['entries'], `${name}: entries`).filter(isObject);
    };
    const glued = entriesOf('constraint@1').find((e) => e['name'] === 'glued');
    expect(glued?.['module'], `constraint@1 holds glued, filled by popup: ${shown(glued)}`).toBe('popup');
    const targets = entriesOf('export.target@1');
    const target = targets.find((e) => e['name'] === 'dieline');
    expect(target?.['module'], `export.target@1 holds dieline, filled by popup: ${shown(target)}`).toBe('popup');
    expect(typeof target!['reader'] === 'string' && target!['reader'] !== target!['writer'], `dieline's reader is not its writer: ${shown(target)}`).toBe(true);
    expect(targets.map((e) => e['name']), 'dieline stands beside lottie').toContain('lottie');
  });
});
