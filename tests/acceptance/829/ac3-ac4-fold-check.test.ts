import { describe, expect, it } from 'vitest';
import { COLLISION, DEFAULT_SPINE_GAP, GUTTER_X, SIZE, passingThrough, spread, stacked, stickingOut } from './cards.ts';
import { anglesWhere, passThrough, stickOutWhenClosed } from './folds.ts';
import {
  SAME_MM, SAMPLES_EVERY_10_DEGREES, caliperOf, docId, fmt, foldCheck, measure, none, passes, popupDocument, presented, raised, rowOf, run, scenario, show, shown, sweepOf, useShow, verdict,
  type Issue, type Row,
} from './helpers.ts';

const AC3 = 'AC3 #829.fd21a57d';
const AC4 = 'AC4 #829.bd582dd8';
const bins = useShow();
const BOOK = 'book';

function onlyTheseFail(row: Row, wanted: (issue: Issue) => boolean, what: string, fault: string): string[] {
  const failures = row.result === 'FAIL' ? [] : [`${what} is ${row.result}, not FAIL: ${shown(row.raw)}`];
  const all = raised(row);
  const found = all.filter(wanted);
  if (!found.length) failures.push(`${what}: no error is ${fault}: ${shown(all.map((i) => i.raw), 2000)}`);
  return [...failures, ...all.filter((i) => !found.includes(i)).map((i) => `${what} also raises ${i.code} (${i.severity}) naming ${i.ids.join(', ') || 'nothing'}, which isn't ${fault}: ${shown(i.raw, 600)}`)];
}

describe(`${AC3} the fold check bounds the page's whole swing between its samples`, () => {
  it(`${AC3} two cards that pass through each other only between 81° and 84° fail with samples every 10°, naming both cards and a range within 80° to 85°, and pass with one card moved 4 mm along the gutter`, () => {
    const [ridge, dart] = passingThrough('left', 'right');
    const [movedRidge, sameDart] = passingThrough('left', 'right', COLLISION.moved);
    const through = anglesWhere((angle) => passThrough(ridge!, dart!, GUTTER_X, angle), 0, 180, 0.05);
    expect(through.length, `the fixture: the cards pass through each other over one stretch of angles, found ${JSON.stringify(through)}`).toBe(1);
    expect(through[0]![0], 'the fixture: they first pass through each other just past 81°').toBeGreaterThanOrEqual(COLLISION.from);
    expect(through[0]![0], 'the fixture: they first pass through each other just past 81°').toBeLessThanOrEqual(COLLISION.from + 0.1);
    expect(through[0]![1], 'the fixture: they last pass through each other just before 84°').toBeLessThanOrEqual(COLLISION.to);
    expect(through[0]![1], 'the fixture: they last pass through each other just before 84°').toBeGreaterThanOrEqual(COLLISION.to - 0.1);
    const samples = Array.from({ length: SAMPLES_EVERY_10_DEGREES }, (_, k) => k * COLLISION.samplesEvery);
    expect(samples.filter((angle) => passThrough(ridge!, dart!, GUTTER_X, angle)), 'the fixture: at no sample, every 10° from 0° to 180°, do they pass through each other').toEqual([]);
    expect(anglesWhere((angle) => passThrough(movedRidge!, sameDart!, GUTTER_X, angle), 0, 180, 0.05), 'the fixture: with the ridge moved 4 mm along the gutter they never pass through each other').toEqual([]);

    const evidence = bins.folder();
    const [COLLIDING, MOVED] = [docId(1), docId(2)];
    const colliding = popupDocument('Two cards that pass through each other between 81 and 84 degrees', [spread(BOOK, (left, right) => passingThrough(left, right))], evidence);
    const moved = popupDocument('The same two cards, one moved 4 mm along the gutter', [spread(BOOK, (left, right) => passingThrough(left, right, COLLISION.moved))], evidence);
    const [shownColliding, judgedColliding, shownMoved, judgedMoved] = run(bins.debug(), scenario(evidence, [COLLIDING, MOVED], [
      show(COLLIDING, colliding.document), verdict(1), show(MOVED, moved.document), verdict(2),
    ], [{ doc: COLLIDING, check: foldCheck(colliding) }, { doc: MOVED, check: foldCheck(moved) }]), 'the two spreads');
    presented(shownColliding!, 'the spread whose cards pass through each other');
    presented(shownMoved!, 'the spread with one card moved');
    const betweenSamples = (issue: Issue): boolean => {
      const { swept, range } = sweepOf(issue.raw);
      return issue.code === 'geometry.overlap' && issue.severity === 'error' && issue.ids.join() === 'dart,ridge' && swept === BOOK && range !== null
        && range[0] <= range[1] && range[0] >= 80 && range[1] <= 85 && range[0] <= COLLISION.to && range[1] >= COLLISION.from;
    };
    none(onlyTheseFail(rowOf(judgedColliding!, 1, 'the colliding spread'), betweenSamples, 'the spread whose cards pass through each other between 81° and 84°',
      `a geometry.overlap naming dart and ridge with sweep {control: ${BOOK}, range} inside 80° to 85° and reaching into 81° to 84°`), 'the fold check finds the collision between its 10° samples');
    none(passes(rowOf(judgedMoved!, 2, 'the moved spread'), 'the same spread with the ridge moved 4 mm along the gutter'), 'the spread whose cards miss each other passes');
  });
});

describe(`${AC4} the closed book holds every card`, () => {
  it(`${AC4} a card that sticks out past the page's edge when closed fails at 0° naming the card and how far, and a spread whose stacked calipers exceed its spine gap fails naming the gap and the sum`, () => {
    const [wide, snug] = [stickingOut('left', 'right', 80), stickingOut('left', 'right', 70)];
    expect(stickOutWhenClosed(wide, SIZE), 'the fixture: closed, the wide card\'s fold is 160 mm from the gutter of a 150 mm page').toBeCloseTo(10, 9);
    expect(stickOutWhenClosed(snug, SIZE), 'the fixture: closed, the snug card stays on the page').toBe(0);
    const sum = (caliper: number): number => stacked('left', 'right', caliper).reduce((total, card) => total + caliperOf(card), 0);
    expect([sum(1.2), sum(0.9)], 'the fixture: two cards of 1.2 mm stack to 2.4 mm, two of 0.9 mm to 1.8 mm').toEqual([2.4, 1.8]);

    const evidence = bins.folder();
    const docs = [1, 2, 3, 4, 5].map(docId);
    const drawn = [
      popupDocument('A card that sticks out of the closed book', [spread(BOOK, (left, right) => [stickingOut(left, right, 80)])], evidence),
      popupDocument('A card that stays inside the closed book', [spread(BOOK, (left, right) => [stickingOut(left, right, 70)])], evidence),
      popupDocument('Two thick cards in the default spine gap', [spread(BOOK, (left, right) => stacked(left, right, 1.2))], evidence),
      popupDocument('Two thinner cards in the default spine gap', [spread(BOOK, (left, right) => stacked(left, right, 0.9))], evidence),
      popupDocument('Two thick cards in a declared 3 mm spine gap', [spread(BOOK, (left, right) => stacked(left, right, 1.2), 3)], evidence),
    ];
    const replies = run(bins.debug(), scenario(evidence, docs, drawn.flatMap((d, k) => [show(docs[k]!, d.document), verdict(k + 1)]), drawn.map((d, k) => ({ doc: docs[k]!, check: foldCheck(d) }))), 'the five spreads');
    drawn.forEach((d, k) => presented(replies[2 * k]!, String(d.document['title'])));
    const row = (k: number): Row => rowOf(replies[2 * k + 1]!, k + 1, String(drawn[k]!.document['title']));

    const sticksOut = (issue: Issue): boolean => {
      const { swept, value } = sweepOf(issue.raw);
      const outside = measure(issue.raw, 'outside');
      return issue.code === 'geometry.closed_footprint' && issue.severity === 'error' && issue.ids.join() === 'wide' && swept === BOOK && value === 0 && outside !== null && Math.abs(outside - 10) <= SAME_MM;
    };
    none(onlyTheseFail(row(0), sticksOut, 'the card that sticks 10 mm out of the closed book', `a geometry.closed_footprint naming wide with outside 10 (mm) and sweep {control: ${BOOK}, value: 0}`), 'the fold check fails the card at 0°');
    none(passes(row(1), 'the card that stays inside the closed book'), 'the snug card passes');

    const overTheGap = (issue: Issue): boolean => {
      const [gap, total] = [measure(issue.raw, 'gap'), measure(issue.raw, 'sum')];
      return issue.code === 'geometry.spine_gap' && issue.severity === 'error' && issue.ids.includes(BOOK) && gap !== null && Math.abs(gap - DEFAULT_SPINE_GAP) <= 1e-9 && total !== null && Math.abs(total - 2.4) <= 1e-6;
    };
    none(onlyTheseFail(row(2), overTheGap, 'the spread whose cards stack to 2.4 mm in a 2 mm spine gap', `a geometry.spine_gap naming ${BOOK} with gap ${fmt(DEFAULT_SPINE_GAP)} and sum 2.4 (mm)`), 'the fold check fails the spread on its spine gap');
    none(passes(row(3), 'the spread whose cards stack to 1.8 mm in a 2 mm spine gap'), 'thinner cards pass');
    none(passes(row(4), 'the spread whose cards stack to 2.4 mm in a declared 3 mm spine gap'), 'the gap is the one the spread declares');
  });
});
