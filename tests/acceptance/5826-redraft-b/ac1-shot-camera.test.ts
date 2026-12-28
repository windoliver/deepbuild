import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  AC1, FIXTURES, appShowing, capturedFrames, cleanUpAfterTheFile, docId, flicks, framesPainting, howTheyDiffer, hubShowing, onAReferenceMac, playheadAt, proof,
  reasonsOf, said, screenScale, shownWithItsRenderBack, slotOnScreen, slotSize, stopHub, underTheGpuLease, useApp, type Box, type Hub, type JsonObject, type Report,
  type Size, type Staged,
} from './helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const FIXTURE = join(FIXTURES, 'shot-by-stage.json');
const SHOT = 'close-box';
const PLANTED = 'drops_camera_from_shot_items';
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
  const shown = await shownWithItsRenderBack(hub, DOC, FIXTURE, { t: `${AT_SECONDS}s`, size }, 'the document whose shot names its camera');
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

interface Finding { kind: 'unreported' | 'unresolved' | 'unpainted' | 'differs'; text: string }

function shotNamedBy(reason: string): string {
  const named = /shots\/([^/\s"]+)\/camera/.exec(reason);
  return named ? `shot \`${named[1]}\`` : 'no shot';
}

function findings(report: Report, s: Stage, who: string): Finding[] {
  const found: Finding[] = [];
  const reasons = reasonsOf(report, s.p.layer);
  if (reasons === null) found.push({ kind: 'unreported', text: `the app's report gives no reasons, so a \`ref_unresolved\` in the layer "${s.p.layer}" can't be ruled out` });
  for (const reason of (reasons ?? []).filter((r) => r.includes('ref_unresolved'))) {
    found.push({ kind: 'unresolved', text: `${shotNamedBy(reason)}: the view refuses the layer "${s.p.layer}" with "${reason}"` });
  }
  if (framesPainting(report, s.p.layer).length === 0) {
    found.push({ kind: 'unpainted', text: `the layer "${s.p.layer}" is not painted from a GPU-layer slot; its reasons: ${JSON.stringify(reasons)}` });
    return found;
  }
  const on = slotOnScreen(capturedFrames(report)[0], s.p.layer, 'the document whose shot names its camera');
  if (typeof on === 'string') return [...found, { kind: 'unpainted', text: on }];
  proof(`ac1-${who.replaceAll(' ', '-')}-slot.png`, on.shown.bytes);
  said(`AC1 ${who}: the slot's frame ${on.shown.pixelHash} (t ${on.slot.t}); render-back's at ${AT_SECONDS} s ${s.back.pixelHash}`);
  if (on.shown.pixelHash !== s.back.pixelHash) {
    found.push({
      kind: 'differs',
      text: `the view's frame (pixel hash ${on.shown.pixelHash}) is not render-back's frame of revision ${s.p.rev} at ${AT_SECONDS} s (${s.back.pixelHash}): ${howTheyDiffer(on.shown.image, s.back.image)}`,
    });
  }
  return found;
}

describe(`${AC1} a document whose shot names its camera draws in the app's view with no ref_unresolved, equal by pixel hash to render-back's frame`, () => {
  it(`${AC1} a document with a 2D-kind group and a shot named by a stage draws from a GPU-layer slot with no ref_unresolved, its frame render-back's at ${AT_SECONDS} s by pixel hash`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, s } = await shownInTheApp(ctx);
      expect(findings(report, s, 'the app').map((f) => f.text)).toEqual([]);
    });
  }, 3_600_000);

  it(`${AC1} planted ${PLANTED}: a view that drops the camera from the items it evaluates a shot with fails, naming the shot ${SHOT}`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, s } = await shownInTheApp(ctx, PLANTED);
      const found = findings(report, s, `planted ${PLANTED}`);
      const unresolved = found.filter((f) => f.kind === 'unresolved');
      expect(unresolved.length, `the planted view refuses the layer with ref_unresolved; it found: ${found.map((f) => f.text).join('; ')}`).toBeGreaterThan(0);
      expect(unresolved.map((f) => f.text).join('; '), 'the failure names the shot').toContain(`shot \`${SHOT}\``);
    });
  }, 3_600_000);
});
