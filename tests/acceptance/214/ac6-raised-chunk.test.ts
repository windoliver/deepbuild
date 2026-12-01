import { describe, it } from 'vitest';
import { DECK, LIFTED, LIFT_VIEW, LIT_DECK, RAISED_CENTRE, SHADED_DECK, clickAt, liftItems, pixelOf, sessionDoc } from './fixtures.ts';
import {
  AC, DRAWN, assembled, assetOf, failsNaming, finalOf, frameAt, framesOf, lumaOf, none, requireMetal, runGpu, useBins, useOut, view3d, writeJson, type GpuPlant,
} from './helpers.ts';
import { chunkListFailures, clickFailures, litFailures, projectionFailures, shadowFailures, type JsonObject } from './judges.ts';
import { LIFT } from './models.ts';
import { lift } from './programs.ts';

const ID = AC[6];
const bin = useBins(['deep-gpu']);
const out = useOut();
const BEFORE = LIFT.raiseStep - 1;
const RAISED = `chunk ${LIFT.raisedChunk} raised ${LIFT.raise} m at step ${LIFT.raiseStep}`;
const THERE = clickAt(LIFT_VIEW, RAISED_CENTRE);
const ASKED = [RAISED_CENTRE, ...SHADED_DECK, ...LIT_DECK];

interface Raised { frames: JsonObject[]; drawn: string[] }
function raisedChunk(planted?: GpuPlant): Raised {
  const what = 'the box raised 40 m at step 200';
  const program = assembled(lift());
  const dir = out();
  const doc = writeJson(dir, 'lift', sessionDoc('raised-chunk', LIFT_VIEW.size, liftItems(program.sha)));
  const call = view3d({
    doc, size: LIFT_VIEW.size, assets: assetOf(dir, program), from: BEFORE, frames: 2, capture: [BEFORE, LIFT.raiseStep], counts: true, project: ASKED,
    clicks: [BEFORE, LIFT.raiseStep].map((frame) => ({ frame, at: THERE })),
  });
  const [reply] = runGpu(bin('deep-gpu'), dir, [call], what, planted);
  const frames = framesOf(reply!, what);
  const [before, after] = [frameAt(frames, BEFORE, what), frameAt(frames, LIFT.raiseStep, what)];
  const lumas = (frame: JsonObject, points: typeof SHADED_DECK): number[] => points.map((p) => lumaOf(finalOf(dir, frame, what), clickAt(LIFT_VIEW, p)));
  const drawn = [
    ...projectionFailures(after, ASKED.map((p) => pixelOf(LIFT_VIEW, p)), 'the camera framed on the raised position'),
    ...clickFailures(before, [{ what: `the deck under where ${RAISED}`, at: THERE, pick: DECK }]),
    ...clickFailures(after, [{ what: RAISED, at: THERE, pick: `${LIFTED}#${LIFT.raisedChunk}` }]),
    ...litFailures(lumas(before, SHADED_DECK), lumas(before, LIT_DECK), `frame ${BEFORE}, the deck before ${RAISED}`),
    ...shadowFailures(lumas(after, SHADED_DECK), lumas(after, LIT_DECK), `frame ${LIFT.raiseStep}, the deck under ${RAISED}`),
  ];
  return { frames, drawn };
}

describe(`${ID} a chunk raised 40 m above the bounds it was built with, under a camera framed only on its new position with auto near and far`, () => {
  it(`${ID} the next frame draws chunk 3 there, its shadow lands, and a pick there names <item>#3`, () => {
    requireMetal();
    none(raisedChunk().drawn, 'at step 200 chunk 3 is picked 40 m up and its shadow darkens the deck under it, where step 199 shows the lit deck');
  }, DRAWN);

  it(`${ID} chunks 0 to 2's bounds aren't recomputed, so that step's bounds-pass count is 1`, () => {
    requireMetal();
    const { frames } = raisedChunk();
    const expected = new Map<number, number[]>([[BEFORE, [0, 1, 2, 3]], [LIFT.raiseStep, [LIFT.raisedChunk]]]);
    none(chunkListFailures(frames, 'bounds_passes', LIFTED, expected), 'the first frame bounds all four chunks, and step 200 chunk 3 alone');
    none(chunkListFailures(frames, 'chunk_uploads', LIFTED, expected), 'the first frame uploads all four chunks, and step 200 chunk 3 alone');
  }, DRAWN);

  it(`${ID} a planted mesh that keeps chunk 3's first bounds culls or clips it and fails, naming the chunk and step 200`, () => {
    requireMetal();
    failsNaming(raisedChunk('mesh_keeps_first_bounds').drawn, [/chunk 3 raised 40 m at step 200/], 'mesh_keeps_first_bounds');
  }, DRAWN);
});
