import { describe, expect, it } from 'vitest';
import { cleanUpAfterTheFile, onAReferenceMac, underTheGpuLease, useApp } from '../3517/helpers.ts';
import { AC2, docId, stillShownInTheApp, windowAgainstRenderBack, type Still } from './helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const INSET: Still = { name: 'the panel with an inset', doc: docId(2), file: 'inset-panel.json', kept: [], size: [320, 240] };
const PLANTED = 'leaves_insets_out';

describe(`${AC2} a document with an inset is painted, equal by pixel hash to render-back's frame`, () => {
  it(`${AC2} a panel with a flat picture set into its face is painted in the app's window as render-back's frame, by pixel hash`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, s } = await stillShownInTheApp(ctx, app(), INSET);
      expect(windowAgainstRenderBack(report, s, INSET.name, 'the app').map((f) => f.text)).toEqual([]);
    });
  }, 3_600_000);

  it(`${AC2} planted ${PLANTED}: a view that draws the panel without its inset's picture paints a frame that is not render-back's, and the check fails`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, s } = await stillShownInTheApp(ctx, app(), INSET, PLANTED);
      const found = windowAgainstRenderBack(report, s, INSET.name, `planted ${PLANTED}`);
      expect(found.map((f) => f.kind), `the planted view paints the layer, and its frame is not render-back's: ${found.map((f) => f.text).join('; ')}`).toEqual(['differs']);
    });
  }, 3_600_000);
});
