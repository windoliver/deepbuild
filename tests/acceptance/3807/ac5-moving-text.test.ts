import { describe, expect, it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  appShowing, capturedFrames, cleanUpAfterTheFile, flicks, framesPainting, hubShowing, luma, onAReferenceMac, playheadAt, reasonsPainted, screenScale,
  shownWithItsRenderBack, slotSize, stopHub, underTheGpuLease, useApp, type Box, type Hub, type Image, type JsonObject, type Report, type Size, type Staged,
} from '../3517/helpers.ts';
import { AC5, docId, fixture, keptAsProof, said, windowOf } from './helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const DOCUMENT_SIZE: Size = [480, 360];
const PANEL: Box = [0, 0, 480, 360];
const DOC = docId(5);
const AT_SECONDS = 4;
const PAUSE_HANDED_MS = 500;
const CAPTURE_MS = 6_000;
const RUN_MS = 8_000;
const INK_BELOW_LUMA = 110;
const LEAST_INK = 20_000;
const WITHIN_PX = 0.5;
const PLANTED = 'draws_items_at_zero';

interface Ink { mass: number; x: number; y: number }
function inkCentre(image: Image): Ink {
  let mass = 0;
  let sx = 0;
  let sy = 0;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const ink = Math.max(0, INK_BELOW_LUMA - luma(image, y * image.width + x));
      mass += ink;
      sx += ink * (x + 0.5);
      sy += ink * (y + 0.5);
    }
  }
  return { mass, x: mass === 0 ? NaN : sx / mass, y: mass === 0 ? NaN : sy / mass };
}

interface Stage extends Staged { hub: Hub; paused: JsonObject; drawn: Ink }
let staged: Promise<Stage> | undefined;

async function stage(size: Size): Promise<Stage> {
  const hub = await hubShowing([{ doc: DOC, panel: 'main', rect: PANEL }]);
  const shown = await shownWithItsRenderBack(hub, DOC, fixture('moving-text.json'), { t: `${AT_SECONDS}s`, size }, 'the sliding word');
  const paused = await playheadAt(hub, 'main', flicks(AT_SECONDS));
  await stopHub(hub);
  keptAsProof('ac5-render-back-at-4s.png', shown.back.bytes);
  return { ...shown, hub, paused, drawn: inkCentre(shown.back.image) };
}

async function pausedInTheApp(ctx: TestContext, planted?: string): Promise<{ report: Report; s: Stage }> {
  const bin = app();
  const size = slotSize(DOCUMENT_SIZE, PANEL, await screenScale(ctx, bin));
  const s = await (staged ??= stage(size));
  const report = await appShowing(ctx, bin, {
    hub: s.hub, window: [PANEL[2], PANEL[3]], runMs: RUN_MS, revisions: [s.p], replies: [{ atMs: PAUSE_HANDED_MS, reply: s.paused }], captureMs: [CAPTURE_MS],
    ...(planted ? { planted } : {}),
  });
  keptAsProof(`ac5${planted ? `-${planted}` : ''}-report.json`, report.raw);
  return { report, s };
}

function textOff(report: Report, s: Stage, who: string): { painted: string[]; off: number } {
  const layer = s.p.layer;
  if (framesPainting(report, layer).length === 0) return { painted: [`the sliding word's layer is not painted from a GPU-layer slot; in its place the panel painted ${reasonsPainted(report, layer)}`], off: NaN };
  const window = windowOf(capturedFrames(report)[0], 'the sliding word');
  if (typeof window === 'string') return { painted: [window], off: NaN };
  keptAsProof(`ac5-${who.replaceAll(' ', '-')}-window.png`, window.bytes);
  const seen = inkCentre(window.image);
  if (seen.mass <= LEAST_INK) return { painted: [`the window shows no text over the layer: ink ${seen.mass.toFixed(0)}, at most ${LEAST_INK}`], off: NaN };
  const dx = seen.x * (s.back.image.width / window.image.width) - s.drawn.x;
  const dy = seen.y * (s.back.image.height / window.image.height) - s.drawn.y;
  said(`AC5 ${who}: render-back draws the word at ${AT_SECONDS} s centred at (${s.drawn.x.toFixed(3)}, ${s.drawn.y.toFixed(3)}) px of its ${s.back.image.width} × ${s.back.image.height} frame; the window shows it (${dx.toFixed(3)}, ${dy.toFixed(3)}) px from there`);
  return { painted: [], off: Math.max(Math.abs(dx), Math.abs(dy)) };
}

describe(`${AC5} a 3D document whose text item moves is painted with the text within 0.5 px of where render-back draws it at that time`, () => {
  it(`${AC5} a word sliding over a box, the session paused at ${AT_SECONDS} s, shows in the app's window within ${WITHIN_PX} px of where render-back draws it at ${AT_SECONDS} s`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, s } = await pausedInTheApp(ctx);
      expect(s.drawn.mass, 'render-back\'s frame holds the word: the ink it reads, the darkness of every pixel below the fixture\'s box and sky').toBeGreaterThan(LEAST_INK);
      const { painted, off } = textOff(report, s, 'the app');
      expect(painted).toEqual([]);
      expect(off, `the word in the window is within ${WITHIN_PX} px of where render-back draws it at ${AT_SECONDS} s`).toBeLessThanOrEqual(WITHIN_PX);
    });
  }, 3_600_000);

  it(`${AC5} planted ${PLANTED}: a view that draws a 3D layer's flat items as they stand at t = 0 shows the word away from where render-back draws it at ${AT_SECONDS} s, and the check fails`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, s } = await pausedInTheApp(ctx, PLANTED);
      const { painted, off } = textOff(report, s, `planted ${PLANTED}`);
      expect(painted, 'the planted view paints the layer and the word').toEqual([]);
      expect(off, `the planted view's word is more than ${WITHIN_PX} px from where render-back draws it`).toBeGreaterThan(WITHIN_PX);
    });
  }, 3_600_000);
});
