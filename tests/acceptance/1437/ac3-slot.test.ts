import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { only, readPng, runGpu } from '../424/helpers.ts';
import { AC, CANVAS_LOOK, SLOT, SLOT_PX, SLOT_SCALE, TIMEOUT, device, knobDoc, notBlank, replica, rgbOf, slotFixture, slotPixels, useBuild, type Image } from './helpers.ts';

const replicaBin = useBuild('replica');
const gpuBin = useBuild('gpu');

describe(`AC3 ${AC[3]} a 3D control in a chrome slot against the headless scene`, () => {
  it(`AC3 ${AC[3]} the knob in a chrome slot draws with the canvas's look and agx tone map, every pixel inside the slot's clip equal to the headless scene's`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'deep-1437-slot-'));
    try {
      const doc = join(dir, 'knob.json');
      writeFileSync(doc, JSON.stringify(knobDoc()));
      const gpu = gpuBin();
      const out = join(dir, 'gpu');
      mkdirSync(out);
      const [agx, none] = runGpu(gpu, out, [
        { call: 'view3d', doc, look: CANVAS_LOOK, size: SLOT_PX, frames: 1, capture: [0] },
        { call: 'view3d', doc, look: { ...CANVAS_LOOK, id: 'canvas-1437-none', tone_map: 'none' }, size: SLOT_PX, frames: 1, capture: [0] },
      ]);
      const scene: Image = readPng(out, only(agx!, 'the headless scene with agx').final, 'the headless scene');
      const untoned: Image = readPng(out, only(none!, 'the headless scene with no tone map').final, 'the scene with no tone map');
      expect([scene.width, scene.height], 'the headless scene is the slot in device px').toEqual(SLOT_PX);
      notBlank(scene, 'the headless scene of the knob');
      const [sx, sy] = device(SLOT, SLOT_SCALE);
      const pixels = [...slotPixels()];
      expect(pixels.some(([x, y]) => [0, 1, 2].some((c) => Math.abs(rgbOf(scene, x - sx, y - sy)[c]! - rgbOf(untoned, x - sx, y - sy)[c]!) >= 8)), 'the look\'s agx tone map changes the scene by 8 code values somewhere, so a slot drawn without it can be told apart').toBe(true);
      const drawn = replica(replicaBin(), slotFixture(doc)).pngs[0]!;
      const off: string[] = [];
      for (const [x, y] of pixels) {
        const got = rgbOf(drawn, x, y); const want = rgbOf(scene, x - sx, y - sy);
        if (got.some((v, c) => v !== want[c])) { off.push(`pixel (${x}, ${y}): slot ${JSON.stringify(got)}, headless scene ${JSON.stringify(want)}`); if (off.length >= 5) break; }
      }
      console.log(`AC3 ${AC[3]} parity report: ${pixels.length} slot pixels against the headless scene, bit for bit: ${off.length === 0 ? 'all equal' : `first ${off[0]}`}`);
      expect(off, 'slot pixels that differ from the headless scene (the GPU layer\'s parity bound: bit for bit)').toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
