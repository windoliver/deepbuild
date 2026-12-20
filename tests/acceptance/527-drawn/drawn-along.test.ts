import { expect, it } from 'vitest';
import { ITEM, place, requireMetal, sceneDoc, useBin, useDir, view3d, worldPath, writeAsset, writeDoc } from '../527/placements/helpers.ts';
import { WALK_REPEATS, pathItem, walkerGlb } from '../527/placements/walker.ts';
import { frameAt, framesOf, runGpu } from '../526/gpu/helpers.ts';

const FPS = 10;
const LAST = WALK_REPEATS * FPS - 1;
const BODY = `${ITEM}#body`;

const gpu = useBin('deep-gpu');
const dir = useDir();

it('a walker placed along a curve is drawn where its bones have walked to, not where the document stands it', () => {
  requireMetal();
  const file = writeAsset(dir(), walkerGlb());
  const doc = writeDoc(dir(), 'drawn-along', sceneDoc({
    title: 'A walk drawn along a curve', span: `${WALK_REPEATS}s`, fps: FPS, rig: { sha: file.sha },
    clips: { walk: 'walk' }, items: { path: pathItem() },
    placements: { walking: place('walk', { repeat: { count: WALK_REPEATS, mode: 'wrap' }, root: { along: { curve: 'path' } } }) },
  }));
  const call = { ...view3d({ doc, files: [file], evaluate: [worldPath('hips')], frames: 1, fps: FPS, from: LAST }), world: [BODY] };
  const frame = frameAt(framesOf(runGpu(gpu(), dir(), [call])[0]!, 'the walk along the curve'), LAST, 'the walk along the curve');
  const hips = (frame['values'] as Record<string, number[]>)[worldPath('hips')]!;
  const drawn = (frame['world'] as Record<string, number[][]>)[BODY]!;
  const centre = [0, 2].map((k) => drawn.reduce((sum, v) => sum + v[k]!, 0) / drawn.length);
  expect(Math.hypot(hips[12]!, hips[14]!), 'the hips have walked off the start').toBeGreaterThan(3);
  expect(Math.hypot(centre[0]! - hips[12]!, centre[1]! - hips[14]!), `${BODY}'s drawn vertices centre on the hips`).toBeLessThan(0.15);
}, 7_200_000);
