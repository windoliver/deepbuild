import { describe, expect, it } from 'vitest';
import {
  AC, CAMERA, CONTROL, HIGHLIGHT, OBJECTS, TIMEOUT, cameraOf, dist, entries, evalAt, lesson, onPiece, secs, sorted, textsOf, track, useFolders, useShow, valuesOf,
  type JsonObject,
} from './helpers.ts';

const ID = AC[10];
const bin = useShow();
const folder = useFolders();
const FRAME = secs(1 / 60);
const GLIDE = secs(0.8);
const COUNTER_ID = 'counter';
const CAPTION_ID = 'caption';

describe(`${ID} in stage 5 each tap glides to its object's close-up, highlights its jar and counts`, () => {
  it(`${ID} each of the eight taps glides over 0.8 s from the pose shown (within 1e-6 m) to its close-up, lights its jar and names its store, and the counter goes 0/8 to 8/8`, () => {
    const piece = lesson();
    const list = track();
    const taps = entries(list).filter((e) => e.control === CONTROL.tap);
    expect(taps.map((e) => e.value).sort(), 'the track taps each of the eight objects once').toEqual(Object.keys(OBJECTS).sort());
    const calls: JsonObject[] = taps.flatMap((e) => [
      evalAt(e.t - FRAME, { film: true, track: list }),
      evalAt(e.t, { film: true, track: list }),
      evalAt(e.t + GLIDE, { film: true, track: list }),
      evalAt(e.t + GLIDE + secs(0.5), { film: true, texts: true, paths: Object.values(OBJECTS).map(HIGHLIGHT), track: list }),
    ]);
    const r = onPiece(bin(), folder(), piece, [evalAt(taps[0]!.t - FRAME, { texts: true, track: list }), ...calls], 'stage 5');
    expect(textsOf(r[0], 'before the first tap')[COUNTER_ID], 'the counter reads 0/8 before the first tap').toBe('0/8');
    const failures: string[] = [];
    taps.forEach((e, i) => {
      const id = String(e.value);
      const store = OBJECTS[id]!;
      const [before, start, end, settled] = [0, 1, 2, 3].map((k) => r[1 + 4 * i + k]);
      const shown = cameraOf(before, CAMERA, `${id}: the frame before the tap`).position;
      const first = cameraOf(start, CAMERA, `${id}: the tap's frame`).position;
      const last = cameraOf(end, CAMERA, `${id}: 0.8 s after the tap`).position;
      const close = cameraOf(settled, CAMERA, `${id}: settled`).position;
      if (dist(first, shown) > 1e-6) failures.push(`${id}: the glide starts ${dist(first, shown)} m from the pose shown`);
      if (dist(last, close) > 1e-6) failures.push(`${id}: 0.8 s after the tap the camera is ${dist(last, close)} m from the close-up`);
      if (dist(shown, close) < 0.01) failures.push(`${id}: the close-up is the pose shown before the tap; the camera did not move`);
      const lit = valuesOf(settled, `${id}: settled`);
      for (const s of Object.values(OBJECTS)) if ((lit[HIGHLIGHT(s)] === 1) !== (s === store)) failures.push(`${id}: ${HIGHLIGHT(s)} is ${String(lit[HIGHLIGHT(s)])}`);
      const texts = textsOf(settled, `${id}: settled`);
      if (!new RegExp(store, 'i').test(texts[CAPTION_ID] ?? '')) failures.push(`${id}: the caption "${texts[CAPTION_ID] ?? ''}" doesn't name the ${store} store`);
      if (texts[COUNTER_ID] !== `${i + 1}/8`) failures.push(`${id}: the counter reads "${texts[COUNTER_ID] ?? ''}" after ${i + 1} taps`);
    });
    expect(failures, 'the eight taps').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a second tap on an object already tapped leaves the counter unchanged`, () => {
    const piece = lesson();
    const list = track();
    const taps = entries(list).filter((e) => e.control === CONTROL.tap);
    const again = { ...taps[0]!.raw, t: taps[1]!.t + secs(1.5), seq: 1 };
    const more = sorted([...list, again]);
    const r = onPiece(bin(), folder(), piece, [evalAt(again.t + secs(1), { texts: true, track: more })], 'a second tap');
    expect(textsOf(r[0], 'after the second tap on the first object')[COUNTER_ID], 'two objects tapped, one twice').toBe('2/8');
  }, TIMEOUT);
});
