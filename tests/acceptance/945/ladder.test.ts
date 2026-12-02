import { describe, expect, it } from 'vitest';
import {
  AC, EIGHT_KINDS, INSTALLED_GALLERY, PLANTED, declarationFailures, examplesOf, failsNaming, galleryOf, kinds, ladderOf, listingOf, none, once,
  runShow, show, storedBytesFailures, useTemp, writeFixtureGallery, type Example,
} from './helpers.ts';
import {
  LINE_LIMIT, PLANTED_LINES, firstTwelveFailures, gradeFailures, gradeOf, lineFailures, linesTogether, orderFailures, usedCount,
} from './judges.ts';

const temp = useTemp();
const installed = once((): Example[] => examplesOf(INSTALLED_GALLERY, {}, 'the installed gallery'));
const numbered = (module: string, count: number): string[] => Array.from({ length: count }, (_, k) => `${module}_${String(k + 1).padStart(2, '0')}_idea`);

describe(`${AC[1]} the ladder's first examples, each one document and at most one logic source within 200 lines, and its grade`, () => {
  it(`${AC[1]} the installed gallery's ladder holds at least 12 examples, 6 in logic and 6 in marks2d, numbered 01 to 06`, () => {
    failsNaming(firstTwelveFailures([]), ['fewer than 12'], 'an empty ladder');
    failsNaming(firstTwelveFailures([...numbered('logic', 6), ...numbered('marks2d', 5)]), ['marks2d', 'fewer than 6'], 'a ladder of eleven');
    failsNaming(firstTwelveFailures([...numbered('logic', 6), ...numbered('marks2d', 5), 'marks2d_08_idea']), ['marks2d_06_<idea>'], 'a ladder with no marks2d_06');
    const rows = ladderOf({}, 'the installed gallery');
    none(firstTwelveFailures(rows.map((row) => row.name)), 'the installed ladder');
  });

  it(`${AC[1]} each example is one document plus at most one logic source, ${LINE_LIMIT} lines or fewer together on their canonical text, counted from its stored bytes`, () => {
    expect(linesTogether('{\n}\n', '(module)\n'), 'the line counter counts three lines in a planted document and source').toBe(3);
    failsNaming(lineFailures([{ name: 'logic_01_idea', grade: 1, lines: 200, hash: 'h' }], [{ name: 'logic_01_idea', hash: 'h', lines: PLANTED_LINES, uses: { kinds: [], exports: [] } }]), ['logic_01_idea', String(PLANTED_LINES)], 'a planted count of 260');
    const examples = installed();
    none(firstTwelveFailures(examples.map((e) => e.name)), 'the installed ladder');
    none(examples.flatMap(storedBytesFailures), 'each example\'s stored bytes');
    none(examples.filter((e) => e.lines > LINE_LIMIT || e.lines < 2).map((e) => `${e.name}: its document and logic source hold ${e.lines} lines on their canonical text, not from 2 to ${LINE_LIMIT}`), 'each example\'s line count');
  });

  it(`${AC[1]} a planted ${PLANTED_LINES}-line example is refused from the gallery, naming it and ${PLANTED_LINES}, while its ${LINE_LIMIT}-line neighbour is listed`, () => {
    const gallery = writeFixtureGallery(temp('long'), [
      { name: 'logic_91_long', title: 'A long counter', lines: PLANTED_LINES },
      { name: 'logic_92_edge', title: 'A counter at the limit', lines: LINE_LIMIT },
    ]);
    const [long, edge] = gallery.examples;
    expect([long!.lines, edge!.lines], 'the planted examples hold 260 and 200 lines by this suite\'s count').toEqual([PLANTED_LINES, LINE_LIMIT]);
    const listing = galleryOf({ gallery: gallery.dir }, 'the gallery with a 260-line example');
    const all = [...listing.rows.map((row) => row.raw), ...listing.others];
    expect(all.filter((row) => row['hash'] === long!.hash || row['name'] === long!.name).map((row) => show(row, 300)), 'the 260-line example is no row of the gallery').toEqual([]);
    const refusals = listing.refused.filter((r) => r['name'] === long!.name);
    expect(refusals.length, `the gallery's reply refuses the 260-line example once, naming it: refused ${show(listing.refused, 600)}`).toBe(1);
    expect(refusals[0]!['lines'], `the refusal gives its line count: ${show(refusals[0], 400)}`).toBe(PLANTED_LINES);
    expect(String(refusals[0]!['what'] ?? ''), 'the refusal says 260 in words too').toContain(String(PLANTED_LINES));
    expect(listing.refused.filter((r) => r['name'] === edge!.name), 'the 200-line example is not refused').toEqual([]);
    const row = listing.rows.find((r) => r.name === edge!.name);
    expect(row?.lines, `the 200-line example is listed with its 200 lines: ${show(listing.rows.map((r) => r.raw), 600)}`).toBe(LINE_LIMIT);
    const [read] = runShow([kinds('read', { example: long!.hash })], { gallery: gallery.dir }, 'deep_kinds read of the refused example');
    expect(read!['text'], 'the refused example is never served').toBeUndefined();
  });

  it(`${AC[1]} a planted listing that serves a hand-written grade 1 for an example of 8 distinct kinds (grade 3) fails the grade fixture, naming the example`, () => {
    expect([0, 3, 4, 6, 7, 8, 10, 11, 40].map(gradeOf), 'the grade is 1 for at most 3, 2 for at most 6, 3 for at most 10 and 4 for more').toEqual([1, 1, 2, 2, 3, 3, 3, 4, 4]);
    const planted = { name: 'marks2d_91_eight', hash: 'h', lines: 30, uses: { kinds: [...EIGHT_KINDS], exports: [] } };
    failsNaming(gradeFailures([{ name: planted.name, grade: 1, lines: 30, hash: 'h' }], [planted]), [planted.name, 'grade 3'], 'a planted grade of 1 for 8 kinds');
    none(gradeFailures([{ name: planted.name, grade: 3, lines: 30, hash: 'h' }], [planted]), 'a planted grade of 3 for 8 kinds');

    const gallery = writeFixtureGallery(temp('grade'), [{ name: 'marks2d_91_eight', title: 'Eight kinds', marks: EIGHT_KINDS.slice(2), writtenGrade: 1 }]);
    const world = { gallery: gallery.dir };
    const [example] = examplesOf(gallery.dir, world, 'the grade fixture');
    expect(example!.uses.kinds, 'the fixture\'s document holds items of 8 distinct kinds').toEqual([...EIGHT_KINDS].sort());
    expect(usedCount(example!.uses), 'the fixture uses 8 distinct kinds and library exports').toBe(8);
    const honest = ladderOf(world, 'the grade fixture');
    none(gradeFailures(honest, [example!]), 'the grade fixture, as the listing computes it');
    expect(honest[0]!.grade, 'the listing computes grade 3, whatever the entry writes').toBe(3);
    const served = ladderOf({ ...world, startupPlanted: PLANTED.gradeAsWritten }, 'the grade fixture, by the planted listing');
    expect(served[0]!.grade, 'the planted listing serves the hand-written grade 1').toBe(1);
    failsNaming(gradeFailures(served, [example!]), ['marks2d_91_eight', 'grade 3'], 'the listing that serves a hand-written grade');
  });
});

describe('Scope: the ladder\'s rules, held on each of the twelve first examples from its own stored bytes', () => {
  it('Scope: a grade from 1 to 4, computed from the distinct kinds and library exports it uses (at most 3, 6, 10, or more), never written by hand; deep_kinds lists the ladder by module in number order, each with its grade, line count and hash', () => {
    failsNaming(orderFailures(['logic_02_b', 'logic_01_a']), ['logic_01_a', 'number order'], 'a planted listing out of number order');
    failsNaming(orderFailures(['logic_01_a', 'marks2d_01_a', 'logic_02_b']), ['logic_02_b', 'apart'], 'a planted listing that splits a module');
    const examples = installed();
    none(firstTwelveFailures(examples.map((e) => e.name)), 'the installed ladder');
    const rows = ladderOf({}, 'the installed gallery');
    none(orderFailures(rows.map((row) => row.name)), 'the listing\'s order');
    const { modules } = listingOf({}, 'the installed build');
    none(rows.filter((row) => !modules.includes(row.ladder.module)).map((row) => `${row.name}: named for ${row.ladder.module}, which is no canvas module of this build (${modules.join(', ')})`), 'each example\'s module');
    none(lineFailures(rows, examples), 'each row\'s line count and hash against its stored bytes');
    none(gradeFailures(rows, examples), 'each row\'s grade against what its stored bytes use');
    none(examples.filter((e) => 'grade' in e.entry).map((e) => `${e.name}: its gallery entry writes a grade by hand`), 'no grade is written by hand');
  });

  it('Scope: each declares its span in steps, its golden step, its end state as a playtest goal over its own names and a first-party bot from its own brief (a policy, or the walker or another bot its form has), so the working agent never supplies the bot', () => {
    const gallery = writeFixtureGallery(temp('declared'), [{ name: 'logic_91_counter', title: 'A counter' }]);
    const [fixture] = examplesOf(gallery.dir, { gallery: gallery.dir }, 'the declaration fixture');
    none(declarationFailures(fixture!), 'this suite\'s own fixture example, as it declares itself');
    failsNaming(declarationFailures({ ...fixture!, entry: { ...fixture!.entry, bot: { logic: { program: 'p' }, by: 'agent' } } }), ['logic_91_counter', 'working agent'], 'a planted bot the working agent wrote');
    failsNaming(declarationFailures({ ...fixture!, entry: { ...fixture!.entry, goal: { name: 'won', when: 'play.won' } } }), ['logic_91_counter', 'own logic items'], 'a planted goal over another\'s names');
    failsNaming(declarationFailures({ ...fixture!, entry: { ...fixture!.entry, steps: 120 } }), ['logic_91_counter', 'at least 600'], 'a planted span of 120 steps');
    const examples = installed();
    none(firstTwelveFailures(examples.map((e) => e.name)), 'the installed ladder');
    none(examples.flatMap(declarationFailures), 'each example\'s declarations');
  });
});
