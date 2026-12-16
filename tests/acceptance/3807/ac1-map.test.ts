import { describe, expect, it } from 'vitest';
import { cleanUpAfterTheFile, onAReferenceMac, underTheGpuLease, useApp } from '../3517/helpers.ts';
import { AC1, docId, slotAgainstRenderBack, stillShownInTheApp, type Still } from './helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const MAP_BOX: Still = { name: 'the box with a map', doc: docId(1), file: 'map-box.json', kept: ['checker.png'], size: [320, 240] };

describe(`${AC1} a document whose box samples a base-color map is painted from a GPU-layer slot, equal by pixel hash to render-back's frame`, () => {
  it(`${AC1} a box whose material's base color is read from a checker map is painted in the app's window from a GPU-layer slot whose frame is render-back's frame, by pixel hash`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, s } = await stillShownInTheApp(ctx, app(), MAP_BOX);
      expect(slotAgainstRenderBack(report, s, MAP_BOX.name, 'the app').map((f) => f.text)).toEqual([]);
    });
  }, 3_600_000);
});
