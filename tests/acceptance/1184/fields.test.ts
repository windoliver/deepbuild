import { describe, it } from 'vitest';
import {
  BLOCKS, LENS_DEFAULTS, LENS_PROBE, Script, besideFailures, bookDocument, docId, fixtureHolds, frameOfTexel, freshFolder, judgesFailPlanted, lensMagnifiesFailures,
  lookMinimum, none, openedFailures, pageIsDrawnFailures, panelShowsTheFrame, presentedWithNoError, requireGpu, runShow, scenario, shotOf, useBins, useFolder, xy,
  type JsonObject, type Lens,
} from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolder();
const LESSON = BLOCKS[1]!;

describe('the reading lens\'s Scope and Fields lines that no criterion reaches', () => {
  it('Scope: while a block is under the pointer, a lens draws over the pointer and magnifies the frame under it by zoom, and its card lies beside the lens', () => {
    requireGpu();
    fixtureHolds();
    judgesFailPlanted();
    const evidence = freshFolder(folder(), 'evidence');
    const doc = docId(81);
    const pointer = frameOfTexel([...LENS_PROBE.pointer]);
    const s = new Script();
    const shown = s.present(doc, bookDocument({ id: 'book-lens', reading: 'lens' }));
    const scope = s.scope();
    const before = s.viewOnTheFirstFrameAfter();
    s.move(pointer);
    const live = s.viewOnTheFirstFrameAfter();
    const replies = runShow(bin('deep-show'), scenario({ evidence, shown: [doc], calls: s.calls }), 'the lens beside the page\'s margin rule');
    presentedWithNoError(replies[shown], 'the page with reading: lens');
    panelShowsTheFrame(replies[scope], 'the panel of the page with its lens');
    const first = shotOf(evidence, replies[before], 'the view before the pointer comes');
    none(pageIsDrawnFailures(first.picture), 'the fixture: the open book as the view draws it before the pointer comes');
    const shot = shotOf(evidence, replies[live], 'the view with the pointer at the start of the lesson\'s middle row');
    const where = `the pointer at ${xy(pointer)} px, at the start of the middle row of ${LESSON.id}`;
    none(openedFailures(shot.seen, LESSON.id, pointer, where), 'the lens over the pointer');
    const lens = shot.seen.lens!;
    none([...lensMagnifiesFailures(first.picture, shot.picture, lens, pointer), ...besideFailures(lens, where)], 'the frame under the lens, magnified, and the card beside it');
  });

  it('Fields: reading: none | lens = none; lens {zoom: f32 = 2, radius: px = 72, card_size: px = look minimum}', () => {
    requireGpu();
    fixtureHolds();
    const minimum = lookMinimum();
    const evidence = freshFolder(folder(), 'evidence');
    const pointer = frameOfTexel(LESSON.centre);
    const chosen = { zoom: 3, radius: 48, card_size: minimum + 5 };
    const pages: { name: string; doc: string; document: JsonObject; want: { zoom: number; radius: number; size: number } | null }[] = [
      { name: 'the page with reading: lens and no lens field', doc: docId(82), document: bookDocument({ id: 'book-lens', reading: 'lens' }), want: { ...LENS_DEFAULTS, size: minimum } },
      { name: `the page with lens ${JSON.stringify(chosen)}`, doc: docId(83), document: bookDocument({ id: 'book-chosen', reading: 'lens', lens: chosen }), want: { zoom: chosen.zoom, radius: chosen.radius, size: chosen.card_size } },
      { name: 'the page with reading: none', doc: docId(84), document: bookDocument({ id: 'book-none', reading: 'none' }), want: null },
      { name: 'the page with no reading field', doc: docId(85), document: bookDocument({ id: 'book-plain' }), want: null },
    ];
    const s = new Script();
    const shown = pages.map((p, k) => s.onPanel(k + 1).present(p.doc, p.document));
    const views = pages.map((_, k) => { s.onPanel(k + 1).move(pointer); return s.viewOnTheFirstFrameAfter(); });
    const replies = runShow(bin('deep-show'), scenario({ evidence, shown: pages.map((p) => p.doc), calls: s.calls }), 'four pages under one pointer');
    const failures: string[] = [];
    pages.forEach((p, k) => {
      presentedWithNoError(replies[shown[k]!], p.name);
      const { seen } = shotOf(evidence, replies[views[k]!], `the view of ${p.name}`);
      const where = `${p.name}, the pointer at the middle of ${LESSON.id}`;
      const opened = openedFailures(seen, p.want ? LESSON.id : null, p.want ? pointer : null, where);
      failures.push(...opened);
      if (!p.want || opened.length) return;
      const lens = seen.lens as Lens;
      if (lens.zoom !== p.want.zoom) failures.push(`${where}: the lens magnifies by ${lens.zoom}, want ${p.want.zoom}`);
      if (lens.radius !== p.want.radius) failures.push(`${where}: the lens's radius is ${lens.radius} px, want ${p.want.radius}`);
      if (lens.card.size !== p.want.size) failures.push(`${where}: the card sets its text at ${lens.card.size} px, want ${p.want.size}${p.want.size === minimum ? ', the look\'s minimum' : ''}`);
    });
    none(failures, 'the lens\'s fields and their defaults');
  });
});
