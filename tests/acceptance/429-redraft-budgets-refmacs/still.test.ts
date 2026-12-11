import { describe, expect, it } from 'vitest';
import { ID, framesOf, liveCall, runGpu, stillFigure, timeTintOperator, tintOperator, useBinaries, useScratch, withOperator, type Frame } from './helpers.ts';

const bins = useBinaries();
const scratch = useScratch();
const FRAMES = 60;
const SETTLED_FROM = 4;

const dispatchesOf = (frames: Frame[], operator: string): number => frames.reduce((n, f) => n + f.passes.filter((p) => p.operator === operator).length, 0);

function stillRun(operator: ReturnType<typeof tintOperator>, name: string, planted?: string): { early: number; late: number } {
  const doc = withOperator(stillFigure('figure'), 'tint', operator);
  const [reply] = runGpu(bins.gpu(), scratch(), [liveCall(scratch(), doc, FRAMES, name)], planted);
  const frames = framesOf(reply!, name);
  expect(frames.length, `${name} draws ${FRAMES} frames`).toBe(FRAMES);
  const early = dispatchesOf(frames.filter((f) => f.frame < SETTLED_FROM), 'tint');
  const late = dispatchesOf(frames.filter((f) => f.frame >= SETTLED_FROM), 'tint');
  console.log(`${ID} ${name}: the operator's passes in frames 0-${SETTLED_FROM - 1}: ${early}; from frame ${SETTLED_FROM} on: ${late}`);
  return { early, late };
}

describe(`${ID} a still canvas dispatches no operator`, () => {
  it(`${ID} a still canvas with a composed pass draws it once it shows, then dispatches no operator in its later frames`, () => {
    const { early, late } = stillRun(tintOperator('half'), 'still');
    expect(early, 'the composed pass is drawn when the canvas first shows').toBeGreaterThan(0);
    expect(late, `a still canvas dispatches no operator from frame ${SETTLED_FROM} on`).toBe(0);
  }, 7_200_000);

  it(`${ID} the count sees dispatches: on the same still canvas a composed pass that reads t dispatches in every later frame`, () => {
    const { late } = stillRun(timeTintOperator(), 'still-reads-t');
    expect(late, 'an operator reading t refreshes every frame').toBe(FRAMES - SETTLED_FROM);
  }, 7_200_000);

  it(`${ID} planted encodes_every_frame: a GPU layer that encodes a still canvas every frame dispatches its operator after it shows, and the count fails`, () => {
    const { late } = stillRun(tintOperator('half'), 'still-encodes-every-frame', 'encodes_every_frame');
    expect(late, 'the planted GPU layer dispatches the operator on a still canvas').toBeGreaterThan(0);
  }, 7_200_000);
});
