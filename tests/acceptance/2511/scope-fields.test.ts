import { describe, expect, it } from 'vitest';
import {
  ARM_CAM, DISPLAY_FACE_Z, DRAW_LIMIT, FLUSH, TYPE_REFUSALS, contentShows, controlsDoc, flushDoc, framesOf, frameAt, none, picture, project, refusedNaming, requireGpu,
  rgbOf, runGpu, show, takenFailures, typeDoc, useBins, useDir, view3d, writeJson, type JsonObject,
} from './helpers.ts';

const bin = useBins();
const dir = useDir();
const still = (out: string, name: string, doc: JsonObject, size: [number, number]): JsonObject => view3d({ doc: writeJson(out, name, doc), size });

describe('Scope: the fields no criterion reaches are taken in the design\'s form and refused outside it', () => {
  it('Scope: Inset `px_per_unit: proxy: auto`', () => {
    requireGpu();
    const out = dir();
    const path = 'items/monitor-inset/params/px_per_unit';
    const [auto, word, other] = runGpu(bin('deep-gpu'), out, [
      still(out, 'proxy-auto', flushDoc({ proxy: 'auto' }), FLUSH.cam.size),
      still(out, 'proxy-fine', flushDoc({ proxy: 'fine' }), FLUSH.cam.size),
      still(out, 'dense', flushDoc('dense'), FLUSH.cam.size),
    ]);
    const failures = takenFailures(auto!, 'an inset with px_per_unit {proxy: auto}');
    if (failures.length === 0) {
      const im = picture(out, frameAt(framesOf(auto!, 'the inset with px_per_unit {proxy: auto}'), 0, 'the inset'), 'the inset with px_per_unit {proxy: auto}');
      const centre = project(FLUSH.cam, [0, 1.2, DISPLAY_FACE_Z]);
      const read = rgbOf(im, Math.floor(centre.x), Math.floor(centre.y));
      if (!contentShows(read)) failures.push(`an inset with px_per_unit {proxy: auto} shows ${show(read)} at its window's centre, not its content`);
    }
    failures.push(...refusedNaming(word!, path, 'an inset with px_per_unit {proxy: fine}'), ...refusedNaming(other!, path, 'an inset with px_per_unit "dense"'));
    none(failures, 'px_per_unit takes px per m or {proxy: auto}');
  }, DRAW_LIMIT);

  it('Scope: Overlay `overlay.controls@1` and `controls: [control ID]`', () => {
    requireGpu();
    const out = dir();
    const path = 'items/panel/params/controls';
    const [held, missing, word] = runGpu(bin('deep-gpu'), out, [
      still(out, 'controls', controlsDoc(['show-arm']), ARM_CAM.size),
      still(out, 'controls-missing', controlsDoc(['show-leg']), ARM_CAM.size),
      still(out, 'controls-word', controlsDoc('show-arm'), ARM_CAM.size),
    ]);
    none([
      ...takenFailures(held!, 'an overlay.controls@1 whose controls name the document\'s control show-arm'),
      ...refusedNaming(missing!, path, 'an overlay.controls@1 whose controls name show-leg, no control of the document'),
      ...refusedNaming(word!, path, 'an overlay.controls@1 whose controls is a word, not a list'),
    ], 'overlay.controls@1 takes a list of the document\'s control IDs');
  }, DRAW_LIMIT);

  it('Scope: Overlay `runs`, `max_width`, `role`, `font`; `below`; `margin`', () => {
    requireGpu();
    const out = dir();
    const subject = 'line-caption';
    const replies = runGpu(bin('deep-gpu'), out, [
      still(out, 'type', typeDoc(), ARM_CAM.size),
      ...TYPE_REFUSALS.map((c) => still(out, `type-${c.field}`, typeDoc({ id: subject, ...c }), ARM_CAM.size)),
    ]);
    expect(replies.length, 'one reply for the document as the design writes it and one per field given a value outside its form').toBe(TYPE_REFUSALS.length + 1);
    const failures = takenFailures(replies[0]!, 'five text overlays, one per role, each with font, max_width and margin, four with runs and below');
    TYPE_REFUSALS.forEach((c, k) => failures.push(...refusedNaming(replies[k + 1]!, `items/${subject}/params/${c.field}`, `the same document with ${subject}'s ${c.field} set to ${show(c.value)}`)));
    none(failures, 'overlay.text@1 takes role, font, runs, max_width, below and margin in the design\'s forms');
  }, DRAW_LIMIT);
});
