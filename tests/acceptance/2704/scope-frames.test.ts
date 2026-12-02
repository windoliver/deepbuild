import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTING, SCOPE_SAMPLES, SIZE, SUB_SAMPLES, TIMEOUT, WALL_BOXES, WALL_CAM, aoOn, drawn, fixtureDoc, fixtureLook, frameAt, holdsSamples, requireReferenceGpu, useGpuBin, useOut, writeJson,
  type JsonObject,
} from './helpers.ts';

const gpu = useGpuBin();
const out = useOut();

describe(SCOPE_SAMPLES, () => {
  it('Scope: the directions move from the sample index alone, and at one sample a frame nothing reads a frame number or an earlier frame, as today', async () => {
    await requireReferenceGpu();
    const doc = writeJson(out(), 'wall-still.json', fixtureDoc('wall-2704-still', WALL_BOXES, WALL_CAM));
    const ao = aoOn(DEFAULT_SETTING);
    const one = (look: JsonObject, from: number, frames: number): JsonObject =>
      ({ call: 'view3d', doc, look, size: SIZE, fps: 30, from, frames, targets: ['linear'], capture: Array.from({ length: frames }, (_, i) => from + i) });
    const sixteen = (from: number, frames: number): JsonObject =>
      ({ ...one({ ...fixtureLook(ao), samples: { live: 1, export: SUB_SAMPLES, at_rest: 'none' }, vary: ['pixel', 'light'] }, from, frames), class: 'export' });
    const [played, sought, plain, exported, soughtExport] = drawn(gpu.bin(), out(), [one(fixtureLook(ao), 0, 3), one(fixtureLook(ao), 2, 1), one(fixtureLook('none'), 0, 1), sixteen(0, 2), sixteen(1, 1)]);
    const linear = (reply: JsonObject, n: number, what: string, samples: number): string => {
      const frame = frameAt(reply, n, what);
      holdsSamples(frame, samples, `${what}, frame ${n}`);
      expect(typeof frame.raw['linear'], `${what}, frame ${n}: the linear target is written`).toBe('string');
      return frame.raw['linear'] as string;
    };
    const still = linear(played!, 0, 'one sample a frame, played', 1);
    expect(still, 'the occlusion is drawn: the frame differs from the same frame with ao none').not.toBe(linear(plain!, 0, 'ao none', 1));
    expect([1, 2].map((n) => linear(played!, n, 'one sample a frame, played', 1)), 'at one sample a frame, frames 1 and 2 of a still document are frame 0: the pattern reads no frame number').toEqual([still, still]);
    expect(linear(sought!, 2, 'one sample a frame, sought', 1), 'at one sample a frame, frame 2 sought is frame 2 played: nothing comes from an earlier frame').toBe(still);
    const settled = linear(exported!, 0, `${SUB_SAMPLES} samples per frame, played`, SUB_SAMPLES);
    expect(settled, `the ${SUB_SAMPLES} sub-samples are drawn: the frame differs from the one-sample frame`).not.toBe(still);
    expect(linear(exported!, 1, `${SUB_SAMPLES} samples per frame, played`, SUB_SAMPLES), `at ${SUB_SAMPLES} samples per frame with \`light\` in \`vary\`, frame 1 of a still document is frame 0: the directions come from the sample index alone`).toBe(settled);
    expect(linear(soughtExport!, 1, `${SUB_SAMPLES} samples per frame, sought`, SUB_SAMPLES), `at ${SUB_SAMPLES} samples per frame, frame 1 sought is frame 1 played`).toBe(settled);
  }, TIMEOUT);
});
