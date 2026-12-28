import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  AC1, FIXTURES, appShowing, capturedFrames, cleanUpAfterTheFile, docId, flicks, framesPainting, howTheyDiffer, hubShowing, onAReferenceMac, playheadAt, proof,
  reasonsFor, said, screenScale, shownWithItsRenderBack, slotOnScreen, slotSize, stopHub, underTheGpuLease, useApp, type Box, type Hub, type JsonObject,
  type Report, type Size, type Staged,
} from './helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const FIXTURE = join(FIXTURES, 'staged-shot.json');
const SHOT = 'close-slab';
const PLANT = 'drops_camera_from_shot_items';
const DOC = docId(1);
const DOCUMENT_SIZE: Size = [320, 240];
const PANEL: Box = [0, 0, 320, 240];
const AT_SECONDS = 2;
const RUN_MS = 10_000;
const PAUSE_HANDED_MS = 500;
const CAPTURE_MS = 8_000;

interface Stage extends Staged { hub: Hub; paused: JsonObject }
let staged: Promise<Stage> | undefined;

async function stage(size: Size): Promise<Stage> {
  const hub = await hubShowing([{ doc: DOC, panel: 'main', rect: PANEL }]);
  const shown = await shownWithItsRenderBack(hub, DOC, FIXTURE, `${AT_SECONDS}s`, size, 'the document whose shot names its camera');
  const paused = await playheadAt(hub, 'main', flicks(AT_SECONDS));
  await stopHub(hub);
  proof('ac1-render-back.png', shown.back.bytes);
  return { ...shown, hub, paused };
}

async function shownInTheApp(ctx: TestContext, planted?: string): Promise<{ report: Report; s: Stage }> {
  const bin = app();
  const size = slotSize(DOCUMENT_SIZE, PANEL, await screenScale(ctx, bin));
  const s = await (staged ??= stage(size));
  const report = await appShowing(ctx, bin, {
    hub: s.hub, window: [PANEL[2], PANEL[3]], runMs: RUN_MS, revisions: [s.p], replies: [{ atMs: PAUSE_HANDED_MS, reply: s.paused }], captureMs: [CAPTURE_MS],
    ...(planted ? { planted } : {}),
  });
  proof(`ac1${planted ? `-${planted}` : ''}-report.json`, report.raw);
  return { report, s };
}

interface Finding { kind: 'unresolved' | 'unpainted' | 'differs'; text: string }

function shotNamedBy(reason: string): string | null {
  return /shots\/([^/\s]+)\/camera/.exec(reason)?.[1] ?? null;
}

function findings(report: Report, s: Stage, who: string): Finding[] {
  const reasons = reasonsFor(report, s.p.layer);
  const unresolved = reasons.filter((r) => r.includes('ref_unresolved'));
  if (unresolved.length > 0) {
    return unresolved.map((r) => {
      const shot = shotNamedBy(r);
      return { kind: 'unresolved', text: `${shot === null ? 'a reference that names no shot' : `shot \`${shot}\``}: in the layer's place the view painted "${r}"` };
    });
  }
  if (framesPainting(report, s.p.layer).length === 0) {
    return [{ kind: 'unpainted', text: `no frame painted a GPU-layer slot for the layer; in its place the panel painted ${reasons.length === 0 ? 'no reason' : reasons.map((r) => `"${r}"`).join(', ')}` }];
  }
  const on = slotOnScreen(capturedFrames(report)[0], s.p.layer, 'the document whose shot names its camera');
  if (typeof on === 'string') return [{ kind: 'unpainted', text: on }];
  proof(`ac1-${who.replaceAll(' ', '-')}-slot.png`, on.shown.bytes);
  said(`AC1 ${who}: the slot's frame ${on.shown.pixelHash} (t ${on.slot.t}); render-back's at ${AT_SECONDS} s ${s.back.pixelHash}`);
  if (on.shown.pixelHash === s.back.pixelHash) return [];
  return [{ kind: 'differs', text: `the view's frame (pixel hash ${on.shown.pixelHash}) is not render-back's frame of revision ${s.p.rev} at ${AT_SECONDS} s (${s.back.pixelHash}): ${howTheyDiffer(on.shown.image, s.back.image)}` }];
}

describe(`${AC1} a document whose shots name its camera draws in the app's view, equal by pixel hash to render-back's frame`, () => {
  it(`${AC1} a document beside 2D items whose stage names shot ${SHOT} on its camera is painted from a GPU-layer slot with no ref_unresolved, equal by pixel hash to render-back's frame at ${AT_SECONDS} s`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, s } = await shownInTheApp(ctx);
      expect(findings(report, s, 'the app').map((f) => f.text)).toEqual([]);
    });
  }, 3_600_000);

  it(`${AC1} planted ${PLANT}: a view that drops the camera from the items it evaluates a shot with fails, naming shot ${SHOT}`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, s } = await shownInTheApp(ctx, PLANT);
      const found = findings(report, s, `planted ${PLANT}`);
      expect(found.map((f) => f.kind), `the planted view paints ref_unresolved in the layer's place: ${found.map((f) => f.text).join('; ')}`).toContain('unresolved');
      expect(found.filter((f) => f.kind === 'unresolved').map((f) => f.text).join('; '), 'the failure names the shot').toContain(`shot \`${SHOT}\``);
    });
  }, 3_600_000);
});
