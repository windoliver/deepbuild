import { describe, expect, it } from 'vitest';
import {
  BLOCKS, FRAME, ITEM, PROBE, Script, blockAtTexel, blockSlotsShowingTheProbe, bookDocument, differing, docId, drawnFailures, exportedFrames, fixtureHolds, frameOfTexel,
  freshFolder, goldenOf, judgesFailPlanted, none, once, openedFailures, outsideTheProbeStrip, pageIsDrawnFailures, panelShowsTheFrame, presentedWithNoError, probeIsDrawnSomewhere,
  probeSlot, renderedBackOf,
  putEvidence, refusedNaming, requireGpu, runShow, sameFrameFailures, scenario, shotOf, texelOfFrame, tickerProgram, useBins, useFolder, whereTheLensWas, xy,
  type JsonObject, type Lens, type Picture, type Pt,
} from './helpers.ts';

const ID = 'AC5 #1184.ca0139f9';
const bin = useBins(['deep-show']);
const folder = useFolder();
const PIECE = docId(51);
const TWIN = docId(52);
const OVER = [BLOCKS[2]!, BLOCKS[4]!];
const OFF_THE_PAGE: Pt = [300, 300];
const EXPORT_FPS = 2;
const BLOCK_SLOT_VALUES = BLOCKS.map((b) => PROBE.origin + PROBE.pitch * b.n);

function logicPieces(reads: readonly (readonly [string, string[]])[], what: string): JsonObject[] {
  const evidence = freshFolder(folder(), 'evidence');
  const program = putEvidence(evidence, tickerProgram());
  const s = new Script();
  const docs = reads.map((_, k) => docId(60 + k));
  reads.forEach(([id, list], k) => s.present(docs[k]!, bookDocument({ id, reading: 'lens', probe: true, logic: { program, reads: list } })));
  return runShow(bin('deep-show'), scenario({ evidence, shown: docs, calls: s.calls }), what);
}

const played = once(() => {
  const evidence = freshFolder(folder(), 'evidence');
  const out = freshFolder(folder(), 'export');
  const outTwin = freshFolder(folder(), 'export-twin');
  const s = new Script();
  const shownPiece = s.present(PIECE, bookDocument({ id: 'book-piece', reading: 'lens', probe: true }));
  const shownTwin = s.onPanel(2).present(TWIN, bookDocument({ id: 'book-no-lens' }));
  const scope = s.onPanel(1).scope();
  const before = s.viewOnTheFirstFrameAfter();
  const over = OVER.map((b) => { s.move(frameOfTexel(b.centre)); return s.viewOnTheFirstFrameAfter(); });
  const golden = s.golden(PIECE, [PROBE.path]);
  const goldenTwin = s.golden(TWIN);
  const drawn = s.renderBack(PIECE);
  const drawnTwin = s.renderBack(TWIN);
  const exported = s.export(PIECE, out, EXPORT_FPS);
  const exportedTwin = s.export(TWIN, outTwin, EXPORT_FPS);
  s.move(OFF_THE_PAGE);
  const off = s.viewOnTheFirstFrameAfter();
  const replies = runShow(bin('deep-show'), scenario({ evidence, shown: [PIECE, TWIN], calls: s.calls }), 'the piece live under the pointer, then its golden and its export');
  presentedWithNoError(replies[shownPiece], 'the page with its lens and a driver over text_at');
  presentedWithNoError(replies[shownTwin], 'the same page with no lens');
  panelShowsTheFrame(replies[scope], 'the panel of the piece');
  return {
    before: shotOf(evidence, replies[before], 'the view before the pointer comes'),
    over: over.map((v, k) => shotOf(evidence, replies[v], `the live view with the pointer at the middle of ${OVER[k]!.id}`)),
    off: shotOf(evidence, replies[off], 'the live view with the pointer off the page'),
    golden: goldenOf(evidence, replies[golden], 'the golden of the piece, asked while a card is open live'),
    goldenReply: replies[golden]!,
    goldenTwin: goldenOf(evidence, replies[goldenTwin], 'the golden of the same page with no lens'),
    drawn: renderedBackOf(evidence, replies[drawn], 'the render-back of the piece, asked while a card is open live'),
    drawnTwin: renderedBackOf(evidence, replies[drawnTwin], 'the render-back of the same page with no lens'),
    exported: exportedFrames(replies[exported], out, 'the export of the piece, asked while a card is open live'),
    exportedTwin: exportedFrames(replies[exportedTwin], outTwin, 'the export of the same page with no lens'),
  };
});

function noLensNoCardFailures(frame: Picture, twin: Picture, live: Lens, what: string, named: string): string[] {
  const failures = sameFrameFailures(frame, twin, outsideTheProbeStrip, what, named);
  if (!failures.length) return [];
  const there = differing(frame, twin, whereTheLensWas(live), 2).count;
  return [`${failures[0]}; ${there} of them lie where the live view drew the lens and the card of ${live.block}: ${what} shows a lens or a card of the item ${ITEM}`];
}

describe(`${ID} which block is open is viewer state: logic never reads it, and goldens and exports never show it`, () => {
  it(`${ID} a logic item whose read names a driver over text_at is refused at check, naming the item`, () => {
    fixtureHolds();
    const replies = logicPieces([
      ['book-logic-plain', []],
      ['book-logic-driver', [`drivers/${PROBE.driver}`]],
      ['book-logic-path', [PROBE.path]],
    ], 'the logic reads of a driver over text_at');
    presentedWithNoError(replies[0], `the page with a driver over text_at(${ITEM}) and a logic item that reads nothing`);
    refusedNaming(replies[1], 'brain', `a logic item whose read names the driver ${PROBE.driver}, which reads text_at(${ITEM})`);
    refusedNaming(replies[2], 'brain', `a logic item whose read names ${PROBE.path}, the path the driver ${PROBE.driver} writes from text_at(${ITEM})`);
  });

  it(`${ID} the piece's golden and export show no lens and no card`, () => {
    requireGpu();
    fixtureHolds();
    judgesFailPlanted();
    const run = played();
    const live = run.over[run.over.length - 1]!;
    const open = OVER[OVER.length - 1]!;
    const pointer = frameOfTexel(open.centre);
    const where = `the live view with the pointer at the middle of ${open.id}, ${xy(pointer)} px`;
    none(openedFailures(live.seen, open.id, pointer, where), 'the fixture: the card open live while the golden and the export are asked');
    const lens = live.seen.lens!;
    none(drawnFailures(run.before.picture, live.picture, lens, where), 'the fixture: the lens and the card the live view draws while the golden and the export are asked');
    const failures: string[] = [];
    if ('lens' in run.goldenReply && run.goldenReply['lens'] !== null) failures.push(`the golden's reply holds an open lens: ${JSON.stringify(run.goldenReply['lens']).slice(0, 300)}`);
    failures.push(...noLensNoCardFailures(run.golden.picture, run.goldenTwin.picture, lens, 'the golden of the piece, its 2D items as eval draws them', 'the golden of the same page with no lens'));
    none(pageIsDrawnFailures(run.drawnTwin), 'the fixture: the open book as the golden\'s 3D frame draws it');
    failures.push(...noLensNoCardFailures(run.drawn, run.drawnTwin, lens, 'the golden of the piece, its 3D frame as render-back draws it', 'the same frame of the same page with no lens'));
    expect(run.exported.length, 'the export of the piece writes as many frames as the export of the same page with no lens').toBe(run.exportedTwin.length);
    run.exported.forEach((frame, k) => {
      expect([frame.width, frame.height], `export frame ${k} is the ${FRAME[0]} x ${FRAME[1]} view`).toEqual([...FRAME]);
      failures.push(...noLensNoCardFailures(frame, run.exportedTwin[k]!, lens, `export frame ${k} of the piece`, 'the same frame of the same page with no lens'));
    });
    none(failures, 'the piece\'s golden and export beside the same page with no lens');
  });

  it('Scope: text_at(id) returns the block under the pointer, or none. It is viewer class: drivers read it, and goldens, exports and checks read it as none', () => {
    requireGpu();
    fixtureHolds();
    expect(blockAtTexel(texelOfFrame(OFF_THE_PAGE)), `the fixture: ${xy(OFF_THE_PAGE)} px lies over no block of the page`).toBeNull();
    const run = played();
    const failures: string[] = [];
    const slots = (picture: Picture, want: number[], what: string): void => {
      const showing = blockSlotsShowingTheProbe(picture);
      if (showing.join() !== want.join()) {
        failures.push(`${what}: the probe the driver ${PROBE.driver} places by text_at(${ITEM}) shows at the slots of the blocks [${showing.join(', ')}], want [${want.join(', ')}] (block n's slot is at ${xy(probeSlot(1), 0)} + ${PROBE.pitch} px a block)`);
      }
    };
    expect(probeIsDrawnSomewhere(run.before.picture), 'the fixture: the driver\'s probe draws in the live view before the pointer comes, where text_at reads none').toBe(true);
    slots(run.before.picture, [], 'live, before the pointer comes');
    OVER.forEach((b, k) => slots(run.over[k]!.picture, [b.n], `live, the pointer over ${b.id}`));
    slots(run.off.picture, [], 'live, the pointer off the page');
    failures.push(...openedFailures(run.off.seen, null, null, 'live, the pointer off the page'));
    const value = run.golden.values[PROBE.path];
    if (typeof value !== 'number' || !Number.isFinite(value) || BLOCK_SLOT_VALUES.includes(value)) {
      failures.push(`the golden evaluates ${PROBE.path} as ${JSON.stringify(value)} while the live pointer is over ${OVER[OVER.length - 1]!.id}: want a number that is no block's (${BLOCK_SLOT_VALUES.join(', ')}), since text_at reads none there`);
    }
    slots(run.golden.picture, [], 'the golden');
    slots(run.drawn, [], 'the golden\'s 3D frame');
    expect(probeIsDrawnSomewhere(run.drawn), 'the fixture: the driver\'s probe draws in the golden\'s 3D frame').toBe(true);
    run.exported.forEach((frame, k) => slots(frame, [], `export frame ${k}`));
    none(failures, 'what a driver over text_at reads live, in the golden and in the export');
  });

  it('Fields: It can never let logic read which block is open', () => {
    const replies = logicPieces([
      ['book-logic-plain', []],
      ['book-logic-direct', [`text_at(${ITEM})`]],
    ], 'a logic read of text_at itself');
    presentedWithNoError(replies[0], `the page with a driver over text_at(${ITEM}) and a logic item that reads nothing`);
    refusedNaming(replies[1], 'brain', `a logic item whose read is text_at(${ITEM}) itself`);
  });
});
