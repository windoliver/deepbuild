import { expect, it } from 'vitest';
import { FPS, REACHED, SOUGHT_FROM, interiorCornerDoc } from './corner.ts';
import { AC2, TIMEOUT, framesLitBy, lastAt, look, pixelHash, runWithRayQueriesWithheld, useDir, useGpu, writeJson, type JsonObject, type Size } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [480, 300];
const PLAYED: JsonObject = { from: 0, frames: REACHED + 1 };
const SOUGHT: JsonObject = { from: SOUGHT_FROM, frames: 2, seeks: [{ after: SOUGHT_FROM, to: REACHED }] };

function renderedBack(out: string, name: string, reached: JsonObject): JsonObject {
  return {
    call: 'view3d', class: 'render_back', doc: writeJson(out, name, interiorCornerDoc(SIZE, 'sdf_fallback', 'passing')), look: look(4),
    size: SIZE, fps: FPS, capture: [REACHED], targets: ['final'], receipt: true, ...reached,
  };
}

it(`${AC2} with ray queries withheld, the SDF fallback's render-back of the corner at 2.5 s, as a lamp passes, reports light sdf_fallback and has one pixel hash played from 0 and sought from 5 s`, () => {
  const out = dir();
  const [played, sought] = runWithRayQueriesWithheld(gpu(), out, [renderedBack(out, 'played', PLAYED), renderedBack(out, 'sought', SOUGHT)]);
  const playedHash = pixelHash(lastAt(framesLitBy(played!, 'sdf_fallback', 'the render-back played from 0'), REACHED, 'the render-back played from 0'), 'the render-back played from 0');
  const soughtHash = pixelHash(lastAt(framesLitBy(sought!, 'sdf_fallback', 'the render-back sought from 5 s'), REACHED, 'the render-back sought from 5 s'), 'the render-back sought from 5 s');
  expect(soughtHash, 'at 2.5 s the frame sought from 5 s hashes as the frame played from 0').toBe(playedHash);
}, TIMEOUT);
