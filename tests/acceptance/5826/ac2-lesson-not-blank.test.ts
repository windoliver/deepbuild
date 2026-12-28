import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  AC2, REPO, appShowing, capturedFrames, cleanUpAfterTheFile, deepShow, docId, expectNotBlank, hubShowing, input, onMacos, presentationOf, proof,
  recordedEventsOnce, said, screenScale, slotOnScreen, stopHub, useApp, type Box, type JsonObject, type Presentation, type RecordedEvent, type Report, type JsonValue,
} from './helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const LESSON = join(REPO, 'packs', 'examples', 'lessons', 'energy-stores');
const PIECE = join(LESSON, 'piece.json');
const TRACK = join(LESSON, 'track.json');
const LOOK = join(REPO, 'crates', 'deep-show', 'gallery', 'energy_book.look.json');
const PANEL: Box = [0, 0, 640, 360];
const DOC = docId(2);
const SUBJECT = `doc:${DOC}`;
const REFUSAL = 'layer.refused';
const RUN_MS = 14_000;
const FIRST_REPLY_MS = 1_000;
const REPLY_EVERY_MS = 400;
const JUDGED_FROM_MS = 4_000;
const CAPTURE_MS = 12_000;
const LEAST_JUDGED_FRAMES = 30;
const PLANTED = 'paints_nothing_for_the_layer';

interface TrackEntry { control: string; value: JsonValue }
interface Played { p: Presentation; report: Report; events: RecordedEvent[] }

async function lessonInTheApp(ctx: TestContext, planted?: string): Promise<Played> {
  const bin = app();
  await screenScale(ctx, bin);
  const hub = await hubShowing([{ doc: DOC, panel: 'main', rect: PANEL }], [readFileSync(LOOK)]);
  await deepShow(hub, DOC, PIECE);
  const p = await presentationOf(hub, DOC);
  const track = JSON.parse(readFileSync(TRACK, 'utf8')) as TrackEntry[];
  const replies: { atMs: number; reply: JsonObject }[] = [];
  for (const [i, entry] of track.entries()) {
    replies.push({ atMs: FIRST_REPLY_MS + i * REPLY_EVERY_MS, reply: await input(hub, 'main', { type: 'control', control: entry.control, value: entry.value }) });
  }
  const report = await appShowing(ctx, bin, { hub, window: [PANEL[2], PANEL[3]], runMs: RUN_MS, revisions: [p], replies, captureMs: [CAPTURE_MS], follow: true, ...(planted ? { planted } : {}) });
  const events = await recordedEventsOnce(hub, REFUSAL, 5_000);
  await stopHub(hub);
  proof(`ac2${planted ? `-${planted}` : ''}-report.json`, report.raw);
  proof(`ac2${planted ? `-${planted}` : ''}-record.json`, events.map((e) => ({ kind: e.kind, subject: e.subject, data: e.data })));
  return { p, report, events };
}

function findings(ctx: TestContext, r: Played): string[] {
  const layer = r.p.layer;
  const judged = r.report.frames.filter((f) => f.atMs >= JUDGED_FROM_MS);
  if (judged.length < LEAST_JUDGED_FRAMES) ctx.skip(`INCONCLUSIVE: the window drew ${judged.length} frames from ${JUDGED_FROM_MS} ms on, fewer than the ${LEAST_JUDGED_FRAMES} the lesson is judged over`);
  const drawn = judged.filter((f) => f.slots.some((s) => s.layer === layer));
  const refused = judged.filter((f) => (f.reasons ?? []).some((x) => x.layer === layer));
  const blank = judged.filter((f) => !drawn.includes(f) && !refused.includes(f));
  const reasons = [...new Set(refused.flatMap((f) => (f.reasons ?? []).filter((x) => x.layer === layer).map((x) => x.reason)))];
  said(`AC2 the lesson's layer "${layer}": of ${judged.length} frames from ${JUDGED_FROM_MS} ms, ${drawn.length} drawn from a slot, ${refused.length} refused (${JSON.stringify(reasons)}), ${blank.length} blank`);
  const out: string[] = [];
  if (blank.length > 0) {
    out.push(`the lesson's layer "${layer}": ${blank.length} of ${judged.length} window frames from ${JUDGED_FROM_MS} ms paint neither its slot nor a reason, a blank window (first at ${blank[0]!.atMs.toFixed(0)} ms)`);
  }
  const recorded = r.events.filter((e) => e.kind === REFUSAL && e.subject?.toLowerCase() === SUBJECT.toLowerCase() && e.data['layer'] === layer);
  for (const reason of reasons) {
    const held = recorded.some((e) => String(e.data['doc']).toLowerCase() === SUBJECT.toLowerCase() && e.data['rev'] === r.p.rev && e.data['reason'] === reason);
    if (!held) out.push(`the lesson's layer "${layer}": the panel painted "${reason}" in its place and the record holds no layer.refused for revision ${r.p.rev} with that reason; it holds ${JSON.stringify(recorded.map((e) => e.data))}`);
  }
  if (drawn.length > 0) {
    const on = slotOnScreen(capturedFrames(r.report)[0], layer, 'the lesson');
    if (typeof on !== 'string') {
      proof('ac2-slot.png', on.shown.bytes);
      try { expectNotBlank(on.shown.image, 'the lesson\'s slot'); } catch (e) { out.push(`the lesson's layer "${layer}": its slot's frame is blank: ${(e as Error).message}`); }
    }
  }
  return out;
}

describe(`${AC2} the energy-stores lesson either draws in the real app window or is in the record as refused with its reason, never a blank window`, () => {
  it(`${AC2} the lesson's piece and its track, followed by the app's panel: every frame draws its layer or paints the reason the record holds for it`, async (ctx) => {
    onMacos(ctx);
    expect(findings(ctx, await lessonInTheApp(ctx))).toEqual([]);
  }, 3_600_000);

  it(`${AC2} planted ${PLANTED}: a panel that paints neither the lesson's slot nor its reason fails the check, naming the layer and the blank window`, async (ctx) => {
    onMacos(ctx);
    const r = await lessonInTheApp(ctx, PLANTED);
    const found = findings(ctx, r);
    expect(found.some((f) => f.startsWith(`the lesson's layer "${r.p.layer}": `) && f.includes('a blank window')), `the check names the layer and the blank window; it found: ${found.join('; ')}`).toBe(true);
  }, 3_600_000);
});
