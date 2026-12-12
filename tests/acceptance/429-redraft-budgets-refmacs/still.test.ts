import { describe, expect, it } from 'vitest';
import { ID, framesOf, liveCall, runGpu, stillFigure, tintOperator, useBinaries, useScratch, withOperator, writeDocument, type Frame, type JsonObject } from './helpers.ts';

const bins = useBinaries();
const scratch = useScratch();
const FRAMES = 60;
const SETTLED_FROM = 4;
const REVISED_AT = 30;

const dispatchesOf = (frames: Frame[], operator: string): number => frames.reduce((n, f) => n + f.passes.filter((p) => p.operator === operator).length, 0);
const stillDocument = (): JsonObject => withOperator(stillFigure('figure'), 'tint', tintOperator('half'));

function movedBlock(): JsonObject {
  const doc = stillDocument();
  const block = (doc['items'] as JsonObject)['block'] as JsonObject;
  block['at'] = { pos: [0.5, 0, 0] };
  return doc;
}

function framesOfRun(name: string, events: JsonObject[] = []): Frame[] {
  const [reply] = runGpu(bins.gpu(), scratch(), [liveCall(scratch(), stillDocument(), FRAMES, name, events)]);
  const frames = framesOf(reply!, name);
  expect(frames.length, `${name} draws ${FRAMES} frames`).toBe(FRAMES);
  return frames;
}

const between = (frames: Frame[], from: number, to: number): number => dispatchesOf(frames.filter((f) => f.frame >= from && f.frame < to), 'tint');

describe(`${ID} a still canvas dispatches no operator`, () => {
  it(`${ID} a still canvas with a composed pass draws it once it shows, then dispatches no operator in its later frames`, () => {
    const frames = framesOfRun('still');
    const early = between(frames, 0, SETTLED_FROM);
    const late = between(frames, SETTLED_FROM, FRAMES);
    console.log(`${ID} still: the operator's passes in frames 0-${SETTLED_FROM - 1}: ${early}; from frame ${SETTLED_FROM} on: ${late}`);
    expect(early, 'the composed pass is drawn when the canvas first shows').toBeGreaterThan(0);
    expect(late, `a still canvas dispatches no operator from frame ${SETTLED_FROM} on`).toBe(0);
  }, 7_200_000);

  it(`${ID} the count sees dispatches: the same canvas revised at frame 30, its box moved, dispatches the operator again after the revision and not before it`, () => {
    const revised = writeDocument(scratch(), movedBlock(), 'still-moved');
    const frames = framesOfRun('still-revised', [{ frame: REVISED_AT, revise: { session: 's', doc: revised } }]);
    const quiet = between(frames, SETTLED_FROM, REVISED_AT);
    const after = between(frames, REVISED_AT, FRAMES);
    console.log(`${ID} still-revised: the operator's passes in frames ${SETTLED_FROM}-${REVISED_AT - 1}: ${quiet}; from frame ${REVISED_AT} on: ${after}`);
    expect(quiet, 'nothing is dispatched while the canvas is still').toBe(0);
    expect(after, 'the revision dispatches the operator again').toBeGreaterThan(0);
  }, 7_200_000);
});
