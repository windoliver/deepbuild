import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  AC1, FIXTURES, appShowing, capturedFrames, cleanUpAfterTheFile, docId, flicks, framesPainting, howTheyDiffer, hubShowing, onAReferenceMac, playheadAt, proof,
  reasonsPainted, said, screenScale, shownWithItsRenderBack, slotSize, stopHub, underTheGpuLease, useApp, windowOnScreen, type Box, type Hub, type JsonObject,
  type Report, type Size, type Staged,
} from './helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const FILE = join(FIXTURES, 'stage-shot.json');
const SHOTS = Object.keys((JSON.parse(readFileSync(FILE, 'utf8')) as { shots: Record<string, unknown> }).shots);
const DOC = docId(1);
const DOCUMENT_SIZE: Size = [320, 240];
const PANEL: Box = [0, 0, 320, 240];
const AT_SECONDS = 6;
const RUN_MS = 10_000;
const PAUSE_HANDED_MS = 500;
const CAPTURE_MS = 8_000;
const PLANTED = 'drops_camera_from_shot_items';
const UNRESOLVED = 'ref_unresolved';

interface Stage extends Staged { hub: Hub; paused: JsonObject }
let staged: Promise<Stage> | undefined;

async function stage(size: Size): Promise<Stage> {
  const hub = await hubShowing([{ doc: DOC, panel: 'main', rect: PANEL }]);
  const shown = await shownWithItsRenderBack(hub, DOC, FILE, { t: `${AT_SECONDS}s`, size }, 'the document whose shots name its camera');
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

const shotNamedBy = (reason: string): string => SHOTS.find((name) => reason.includes(`shots/${name}/`)) ?? '';

interface Finding { kind: 'unresolved' | 'unpainted' | 'differs'; text: string }

function findings(report: Report, s: Stage, who: string): Finding[] {
  const out: Finding[] = [];
  const unresolved = [...new Set(report.frames.flatMap((f) => (f.reasons ?? []).map((r) => r.reason)).filter((r) => r.startsWith(UNRESOLVED)))];
  for (const reason of unresolved) {
    const shot = shotNamedBy(reason);
    out.push({ kind: 'unresolved', text: `shot "${shot}": the view refused the document whose shots name its camera with "${reason}"${shot === '' ? ', naming no shot of the document' : ''}` });
  }
  if (framesPainting(report, s.p.layer).length === 0) {
    out.push({ kind: 'unpainted', text: `the document whose shots name its camera is not painted from a GPU-layer slot; in its layer's place the panel painted ${reasonsPainted(report, s.p.layer)}` });
    return out;
  }
  const on = windowOnScreen(capturedFrames(report)[0], s.p.layer, 'the document whose shots name its camera');
  if (typeof on === 'string') return [...out, { kind: 'unpainted', text: on }];
  proof(`ac1-${who.replaceAll(' ', '-')}-window.png`, on.window.bytes);
  said(`AC1 ${who}: the window's capture ${on.window.pixelHash} (${on.window.image.width} × ${on.window.image.height} px at scale ${report.scale}, slot t ${on.slot.t}); render-back's at ${AT_SECONDS} s ${s.back.pixelHash}`);
  if (on.slot.t !== flicks(AT_SECONDS)) out.push({ kind: 'differs', text: `the captured window frame's slot was evaluated at t ${on.slot.t}, not the set ${flicks(AT_SECONDS)} flicks (${AT_SECONDS} s)` });
  if (on.window.pixelHash !== s.back.pixelHash) {
    out.push({ kind: 'differs', text: `the view's frame in the window (pixel hash ${on.window.pixelHash}) is not render-back's frame of revision ${s.p.rev} at ${AT_SECONDS} s (${s.back.pixelHash}): ${howTheyDiffer(on.window.image, s.back.image)}` });
  }
  return out;
}

describe(`${AC1} a document whose shots name its camera draws in the app's view, equal by pixel hash to render-back's frame at a set t`, () => {
  it(`${AC1} a document with a camera, a timeline shot and a stage's shot naming it, a group, 3D items and a drawn 2D text is painted with no ${UNRESOLVED}, the window at ${AT_SECONDS} s equal to render-back's frame by pixel hash`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, s } = await shownInTheApp(ctx);
      expect(findings(report, s, 'the app').map((f) => f.text)).toEqual([]);
    });
  }, 3_600_000);

  it(`${AC1} planted ${PLANTED}: a view that drops the camera from the items it evaluates a shot with fails the check, naming the shot`, async (ctx) => {
    await onAReferenceMac(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, s } = await shownInTheApp(ctx, PLANTED);
      const found = findings(report, s, `planted ${PLANTED}`);
      const named = found.filter((f) => f.kind === 'unresolved' && /^shot "[^"]+"/.test(f.text));
      expect(named.map((f) => f.text), `the planted view is refused with ${UNRESOLVED} at a shot of the document (${SHOTS.join(', ')}); the check found: ${found.map((f) => f.text).join('; ')}`).not.toEqual([]);
      for (const f of named) expect(f.text, 'the failure names the shot whose camera did not resolve').toMatch(new RegExp(`^shot "(${SHOTS.join('|')})": .*shots/(${SHOTS.join('|')})/camera`));
    });
  }, 3_600_000);
});
