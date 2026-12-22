import { describe, it } from 'vitest';
import { HOUSE, houseDoc, movingCam } from './fixtures.ts';
import {
  AC, TIMEOUT, arr, expectLight, failsNaming, fmt, frameAt, hashOf, irradianceAt, look, none, obj, passesOf, pct, requireMetal, runWithRays,
  useDir, useGpu, view3d, type JsonObject, type Planted,
} from './helpers.ts';
import { pixelOf } from './reference.ts';

const gpu = useGpu();
const without = useGpu('without-indirect-history');
const dir = useDir();
const PASS = 'scene3d.gi_history';
const STOP = HOUSE.stop;
const SOUGHT = HOUSE.sought;
const LOOK = look({ live: 4, export: 64, history: true });

function carried(out: string, name: string, fields: JsonObject): JsonObject {
  return view3d(out, name, houseDoc({ carried: true, moving: true, history: true }), HOUSE.cam.size, { look: LOOK, fps: HOUSE.fps, targets: ['final'], timings: true, ...fields });
}

function historyFailures(planted?: Planted): string[] {
  const out = dir();
  const points = HOUSE.points.map(([x, y]) => pixelOf(movingCam(STOP / HOUSE.fps), [x, y, 0]));
  const [moving, rest, played, sought, back] = runWithRays(gpu(), out, [
    carried(out, 'moving', { class: 'live', from: 0, frames: STOP + 1, capture: [STOP], probe_points: points }),
    carried(out, 'rest', { class: 'render_back', from: STOP, frames: 1, capture: [STOP], probe_points: points }),
    carried(out, 'played', { class: 'live', from: 0, frames: SOUGHT + 1, capture: [SOUGHT] }),
    carried(out, 'sought', { class: 'live', from: STOP, frames: 2, capture: [SOUGHT], seeks: [{ after: STOP, to: SOUGHT }] }),
    carried(out, 'back', { class: 'render_back', from: 0, frames: SOUGHT + 1, capture: [SOUGHT] }),
  ], planted);
  const [backWithout] = runWithRays(without(), out, [carried(out, 'back-without', { class: 'render_back', from: 0, frames: SOUGHT + 1, capture: [SOUGHT] })]);
  for (const [r, what] of [[moving, 'the moving view'], [rest, 'the frame at rest'], [played, 'the played view'], [sought, 'the sought view'], [back, 'the render-back'], [backWithout, 'the render-back without indirect history']] as const) expectLight(r!, 'rays', what);
  const failures: string[] = [];
  const movingFrame = frameAt(moving!, STOP, 'the moving view');
  if (!passesOf(movingFrame, 'the moving view').includes(PASS)) failures.push(`the moving view's frame ${STOP} lists no ${PASS} pass, so indirect history did not draw it`);
  const restPoints = irradianceAt(frameAt(rest!, STOP, 'the frame at rest'), 'the frame at rest');
  irradianceAt(movingFrame, 'the moving view').forEach(({ lux }, i) => {
    const want = restPoints[i]!.lux; const [x, y] = HOUSE.points[i]!;
    if (!(Math.abs(lux - want) <= 0.1 * want)) failures.push(`at ${STOP / HOUSE.fps} s the moving view reads ${fmt(lux)} lx on the study floor at (${x}, ${y}), the history-free frame at rest ${fmt(want)} lx (${pct(lux, want)})`);
  });
  const soughtFrame = frameAt(sought!, SOUGHT, 'the sought view');
  const h = hashOf(soughtFrame, 'the sought view'); const p = hashOf(frameAt(played!, SOUGHT, 'the played view'), 'the played view');
  if (h !== p) failures.push(`the seek to frame ${SOUGHT} gives pixel hash ${h}, playing to it ${p}`);
  const history = obj(soughtFrame['history'], 'the sought frame: history');
  const rendered = arr(history['rendered'], 'history.rendered'); const window = arr(history['window'], 'history.window');
  if (rendered.length !== 8 || JSON.stringify(rendered) !== JSON.stringify(window)) failures.push(`the seek to frame ${SOUGHT} rendered ${JSON.stringify(rendered)}, its window of 8 ${JSON.stringify(window)} wanted`);
  const backFrame = frameAt(back!, SOUGHT, 'the render-back');
  const b = hashOf(backFrame, 'the render-back'); const w = hashOf(frameAt(backWithout!, SOUGHT, 'the render-back without'), 'the render-back without');
  if (b !== w) failures.push(`the render-back of frame ${SOUGHT} has pixel hash ${b}, the build with indirect history (${PASS}) compiled out ${w}`);
  if (passesOf(backFrame, 'the render-back').includes(PASS)) failures.push(`the render-back of frame ${SOUGHT} lists the pass ${PASS}`);
  return failures;
}

describe(`${AC[6]} indirect light with history while the view moves past a carried lamp`, () => {
  it(`${AC[6]} with indirect history on, the moving view one grid step after the lamp stops reads the study floor within 10% of the history-free frame at rest at 10 points, a seek renders the window again with the played hash, and the render-back equals by pixel hash the build with indirect history compiled out`, () => {
    requireMetal();
    none(historyFailures(), 'indirect history in the house');
  }, TIMEOUT);

  it(`${AC[6]} the planted render-back that reads the indirect history differs from the build without it and fails, naming ${PASS}`, () => {
    requireMetal();
    failsNaming(historyFailures('render_back_reads_indirect_history'), [PASS], 'render_back_reads_indirect_history');
  }, TIMEOUT);
});
