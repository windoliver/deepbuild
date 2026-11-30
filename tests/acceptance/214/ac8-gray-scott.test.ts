import { describe, expect, it } from 'vitest';
import { TORUS, TORUS_VIEW, clickAt, pixelOf, sessionDoc, torusItems } from './fixtures.ts';
import { AC, DRAWN, assembled, assetOf, frameAt, framesOf, none, requireMetal, runGpu, useBins, useOut, view3d, writeJson } from './helpers.ts';
import { chunkListFailures, clickFailures, projectionFailures, seekFailures, type Click, type JsonObject } from './judges.ts';
import { ONE_SPOT, SCOTT, changedChunks, scottChunkTop, scottColorsThrough } from './models.ts';
import { grayScott } from './programs.ts';

const ID = AC[8];
const bin = useBins(['deep-gpu']);
const out = useOut();
const LAST = 48;
const HALFWAY = 24;
const EVERY_CHUNK = Array.from({ length: SCOTT.chunks }, (_, c) => c);
const TOPS = EVERY_CHUNK.map(scottChunkTop);
const ON_EACH_CHUNK: Click[] = TOPS.map((top, c) => ({ what: `chunk ${c}'s top`, at: clickAt(TORUS_VIEW, top), pick: `${TORUS}#${c}` }));

function torusDrawn(what: string, order: Partial<Parameters<typeof view3d>[0]>): JsonObject[] {
  const program = assembled(grayScott(ONE_SPOT));
  const dir = out();
  const doc = writeJson(dir, 'torus', sessionDoc('gray-scott-torus', TORUS_VIEW.size, torusItems(program.sha)));
  const [reply] = runGpu(bin('deep-gpu'), dir, [view3d({ doc, size: TORUS_VIEW.size, assets: assetOf(dir, program), ...order })], what);
  return framesOf(reply!, what);
}
let playedOnce: JsonObject[] | null = null;
const played = (): JsonObject[] => (playedOnce ??= torusDrawn('the torus played straight for 48 steps', {
  frames: LAST + 1, counts: true, project: TOPS, clicks: ON_EACH_CHUNK.map((c) => ({ frame: LAST, at: c.at })),
}));
function changedByStep(): Map<number, number[]> {
  const colors = scottColorsThrough(ONE_SPOT, LAST);
  return new Map(colors.map((now, k) => [k, k === 0 ? EVERY_CHUNK : changedChunks(colors[k - 1]!, now, 4, SCOTT.maxVertices)]));
}

describe(`${ID} a 128 × 256 Gray-Scott on a torus, its colors written by logic`, () => {
  it(`${ID} a 128 × 256 Gray-Scott on a torus writes 32,768 colors a step, and only changed chunks upload`, () => {
    requireMetal();
    expect(SCOTT.chunks * SCOTT.maxVertices, 'the colors array holds one color for each of the 128 × 256 cells').toBe(32_768);
    const changed = changedByStep();
    expect([changed.get(1), changed.get(HALFWAY), changed.get(LAST)], 'the spot spreads from chunk 3 into its neighbours while the other chunks keep their colors').toEqual([[3], [2, 3, 4], [1, 2, 3, 4, 5]]);
    const frames = played();
    none(projectionFailures(frameAt(frames, 0, 'played straight'), TOPS.map((top) => pixelOf(TORUS_VIEW, top)), 'the torus camera'), 'the camera frames the torus where this suite clicks it');
    none(clickFailures(frameAt(frames, LAST, 'played straight'), ON_EACH_CHUNK), 'every chunk of the torus is drawn');
    none(chunkListFailures(frames, 'chunk_uploads', TORUS, changed), 'each step uploads the chunks whose colors it changed, and no other');
  }, DRAWN);

  it(`${ID} seeking equals playing by hash`, () => {
    requireMetal();
    const seeked = torusDrawn('the torus opened at step 50 and sought to 48, then 24', { from: LAST + 2, frames: 3, seeks: [{ after: LAST + 2, to: LAST }, { after: LAST, to: HALFWAY }] });
    none(seekFailures(played(), seeked, [HALFWAY, LAST], TORUS), 'the frames at steps 24 and 48, played straight and after a seek');
  }, DRAWN);
});
