import { describe, expect, it } from 'vitest';
import { cleanUpAfterTheFile, onAReferenceMac, underTheGpuLease, useApp } from '../3517/helpers.ts';
import { AC1, OVERLAYS, oneSessionAfterTheLook, paintedAfterTheLook } from './helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const PLANTED = 'overlays_in_the_clean_look';

describe(`${AC1} after a document that names its own look, a look-less document with overlay.view@1 and overlay.frame@1 is painted equal by pixel hash to render-back's frame`, () => {
  it(`${AC1} the look-less view with a view overlay and a pinned tag, shown after the brick look in one hub session, is painted in the app's window as render-back's frame, by pixel hash`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const session = await oneSessionAfterTheLook(ctx, app());
      const found = await paintedAfterTheLook(ctx, app(), session, session.overlays, OVERLAYS);
      expect(found.map((f) => f.text)).toEqual([]);
    });
  }, 3_600_000);

  it(`${AC1} planted ${PLANTED}: a view that draws the overlays of a look-less document in the shipped clean look paints a frame that is not render-back's, and the check fails`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const session = await oneSessionAfterTheLook(ctx, app());
      const found = await paintedAfterTheLook(ctx, app(), session, session.overlays, OVERLAYS, PLANTED);
      expect(found.map((f) => f.kind), `the planted view paints the layer, and its frame is not render-back's: ${found.map((f) => f.text).join('; ')}`).toEqual(['differs']);
    });
  }, 3_600_000);
});
