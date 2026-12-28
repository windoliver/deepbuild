import { describe, expect, it } from 'vitest';
import { cleanUpAfterTheFile, onAReferenceMac, underTheGpuLease, useApp } from '../3517/helpers.ts';
import { AC2, oneSessionAfterTheLook, paintedAfterTheLook, ROLE_BOX } from './helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const PLANTED = 'paint_roles_in_the_clean_look';

describe(`${AC2} in the same session, a look-less document whose 3D item fills with a paint role is painted equal by pixel hash to render-back's frame`, () => {
  it(`${AC2} the look-less box filled in accent, shown after the brick look and the overlays in one hub session, is painted in the app's window as render-back's frame, by pixel hash`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const session = await oneSessionAfterTheLook(ctx, app());
      const found = await paintedAfterTheLook(ctx, app(), session, session.roleBox, ROLE_BOX);
      expect(found.map((f) => f.text)).toEqual([]);
    });
  }, 3_600_000);

  it(`${AC2} planted ${PLANTED}: a view that fills a look-less document's 3D items by their paint roles in the shipped clean look paints a frame that is not render-back's, and the check fails`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const session = await oneSessionAfterTheLook(ctx, app());
      const found = await paintedAfterTheLook(ctx, app(), session, session.roleBox, ROLE_BOX, PLANTED);
      expect(found.map((f) => f.kind), `the planted view paints the layer, and its frame is not render-back's: ${found.map((f) => f.text).join('; ')}`).toEqual(['differs']);
    });
  }, 3_600_000);
});
