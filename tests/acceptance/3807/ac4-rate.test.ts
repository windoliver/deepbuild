import { describe, expect, it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  appShowing, capturedFrames, cleanUpAfterTheFile, flicks, framesPainting, howTheyDiffer, hubShowing, input, onAReferenceMac, playheadAt, reasonsPainted,
  screenScale, shownWithItsRenderBack, slotOnScreen, slotSize, stopHub, underTheGpuLease, useApp, type Box, type Hub, type JsonObject, type Report, type Size,
  type Staged,
} from '../3517/helpers.ts';
import { AC4, docId, evaluatedAt, fixture, keptAsProof, said } from './helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const DOCUMENT_SIZE: Size = [320, 240];
const PANEL: Box = [0, 0, 320, 240];
const DOC = docId(4);
const RATE = 2;
const AFTER_THE_SEEK_SECONDS = 3;
const EXPECTED_SECONDS = 6;
const EXPECTED = flicks(EXPECTED_SECONDS);
const RATE_HANDED_MS = 500;
const SEEK_HANDED_MS = 1_000;
const CAPTURE_MS = SEEK_HANDED_MS + AFTER_THE_SEEK_SECONDS * 1_000;
const RUN_MS = CAPTURE_MS + 1_000;
const PLANTED = 'ignores_the_rate';

interface Stage extends Staged { hub: Hub; rated: JsonObject; sought: JsonObject; played: JsonObject }
let staged: Promise<Stage> | undefined;

async function stage(size: Size): Promise<Stage> {
  const hub = await hubShowing([{ doc: DOC, panel: 'main', rect: PANEL }]);
  const shown = await shownWithItsRenderBack(hub, DOC, fixture('rate-box.json'), { t: `${EXPECTED_SECONDS}s`, size }, 'the sliding box');
  const rated = await input(hub, 'main', { type: 'control', control: 'rate', value: RATE });
  const sought = await playheadAt(hub, 'main', 0);
  const played = await input(hub, 'main', { type: 'control', control: 'playhead', value: null });
  await stopHub(hub);
  keptAsProof('ac4-render-back-at-6s.png', shown.back.bytes);
  return { ...shown, hub, rated, sought, played };
}

async function seekedAtRateTwoInTheApp(ctx: TestContext, planted?: string): Promise<{ report: Report; s: Stage }> {
  const bin = app();
  const size = slotSize(DOCUMENT_SIZE, PANEL, await screenScale(ctx, bin));
  const s = await (staged ??= stage(size));
  const report = await appShowing(ctx, bin, {
    hub: s.hub, window: [PANEL[2], PANEL[3]], runMs: RUN_MS, revisions: [s.p],
    replies: [{ atMs: RATE_HANDED_MS, reply: s.rated }, { atMs: SEEK_HANDED_MS, reply: s.sought }, { atMs: SEEK_HANDED_MS, reply: s.played }],
    captureMs: [CAPTURE_MS], ...(planted ? { planted } : {}),
  });
  keptAsProof(`ac4${planted ? `-${planted}` : ''}-report.json`, report.raw);
  return { report, s };
}

function findings(report: Report, s: Stage, who: string): string[] {
  const layer = s.p.layer;
  if (framesPainting(report, layer).length === 0) return [`the sliding box is not painted from a GPU-layer slot; in its layer's place the panel painted ${reasonsPainted(report, layer)}`];
  const on = slotOnScreen(capturedFrames(report)[0], layer, `${AFTER_THE_SEEK_SECONDS} s after the seek`);
  if (typeof on === 'string') return [on];
  keptAsProof(`ac4-${who.replaceAll(' ', '-')}-after-the-seek.png`, on.shown.bytes);
  said(`AC4 ${who}: ${AFTER_THE_SEEK_SECONDS} s after the seek at rate ${RATE} the frame on screen ${on.shown.pixelHash}, evaluated at ${evaluatedAt(on.slot.t)}; render-back's at ${EXPECTED_SECONDS} s ${s.back.pixelHash}`);
  if (on.shown.pixelHash === s.back.pixelHash) return [];
  return [
    `${AFTER_THE_SEEK_SECONDS} s after a seek to 0 at rate ${RATE} the session's time is ${evaluatedAt(EXPECTED)} and the frame on screen was evaluated at ${evaluatedAt(on.slot.t)}: it (pixel hash ${on.shown.pixelHash}) is not render-back's frame at ${EXPECTED_SECONDS} s (${s.back.pixelHash}): ${howTheyDiffer(on.shown.image, s.back.image)}`,
  ];
}

describe(`${AC4} with the session's rate at 2, the frame on screen 3 s after a seek to 0 is the frame at 6 s`, () => {
  it(`${AC4} a sliding box played at rate ${RATE} from a seek to 0 shows render-back's frame at ${EXPECTED_SECONDS} s ${AFTER_THE_SEEK_SECONDS} s later`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, s } = await seekedAtRateTwoInTheApp(ctx);
      expect(findings(report, s, 'the app')).toEqual([]);
    });
  }, 3_600_000);

  it(`${AC4} planted ${PLANTED}: a view that ignores the rate shows another frame ${AFTER_THE_SEEK_SECONDS} s after the seek, and the check fails, naming both times`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, s } = await seekedAtRateTwoInTheApp(ctx, PLANTED);
      const found = findings(report, s, `planted ${PLANTED}`);
      const own = capturedFrames(report)[0]?.slots.find((slot) => slot.layer === s.p.layer)?.t ?? null;
      expect(own, `the planted view says the time its frame on screen was evaluated at (slots[].t); the check found: ${found.join('; ')}`).not.toBeNull();
      expect(found.join('\n'), 'the failure names both times').toContain(`the session's time is ${evaluatedAt(EXPECTED)} and the frame on screen was evaluated at ${evaluatedAt(own)}`);
    });
  }, 3_600_000);
});
