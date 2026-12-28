import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  AC4, FIXTURES, cleanUpAfterTheFile, docId, hubShowing, onMacos, proof, said, shownByTheHub, slotOf, stopHub, underTheGpuLease, useApp, windowFramesOf,
  type Report, type Size,
} from './helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const DOC = docId(4);
const RUN_MS = 6_000;
const REVISED_AT_MS = 1_500;
const RESIZED_AT_MS = 3_000;
const RESIZED_TO: Size = [400, 300];
const AT_ONCE_MS = 1_000;
const SLOT_AT_ONCE_MS = 100;
const LAST_JUDGED_MS = RUN_MS - 500;
const WAITS_FOR_ITS_TIMER = 'waits_for_its_timer';

async function sleepingThroughARevisionAndAResize(ctx: TestContext, planted = ''): Promise<{ report: Report; layer: string; rev: number }> {
  const hub = await hubShowing(DOC);
  const first = await shownByTheHub(hub, DOC, join(FIXTURES, 'hold-10s.json'));
  const revised = await shownByTheHub(hub, DOC, join(FIXTURES, 'hold-10s-revised.json'));
  await stopHub(hub);
  expect(revised.rev, 'the second deep show makes a new revision').toBeGreaterThan(first.rev);
  expect(revised.layer, 'the new revision draws the same layer').toBe(first.layer);
  const report = await windowFramesOf(ctx, app(), {
    hub, runMs: RUN_MS, revisions: [{ atMs: 0, p: first }, { atMs: REVISED_AT_MS, p: revised }], resizes: [{ atMs: RESIZED_AT_MS, window: RESIZED_TO }],
    ...(planted ? { planted } : {}),
  });
  proof(`hold-10s${planted ? `-${planted}` : ''}-report.json`, report.raw);
  return { report, layer: first.layer, rev: revised.rev };
}

function firstShownAfter(report: Report, layer: string, atMs: number): { shownMs: number; doneMs: number } | undefined {
  const fresh = report.finished.filter((d) => d.layer === layer && d.doneMs >= atMs);
  for (const f of report.frames) {
    const slot = slotOf(f, layer);
    const made = slot && fresh.find((d) => d.frameSeq === slot.frameSeq);
    if (made) return { shownMs: f.atMs, doneMs: made.doneMs };
  }
  return undefined;
}

function drawnAtOnce(report: Report, layer: string, rev: number): string[] {
  const findings: string[] = [];
  const events: [string, number | undefined][] = [[`a new revision (rev ${rev})`, report.handedAtMs.get(rev)], ['a resize', report.resizedAtMs[0]]];
  for (const [what, atMs] of events) {
    if (atMs === undefined) { findings.push(`${what}: the run says it never happened (handed, resized)`); continue; }
    const shown = firstShownAfter(report, layer, atMs);
    said(`AC4 ${what} at ${atMs.toFixed(0)} ms: ${shown ? `its frame finished at ${shown.doneMs.toFixed(0)} ms and was on screen at ${shown.shownMs.toFixed(0)} ms` : 'no frame made after it was on screen'}`);
    if (shown === undefined) findings.push(`${what}: at ${atMs.toFixed(0)} ms, no frame made after it was on screen by the run's end at ${RUN_MS} ms; the view waited for its timer`);
    else if (shown.shownMs - atMs > AT_ONCE_MS) findings.push(`${what}: at ${atMs.toFixed(0)} ms, on screen ${(shown.shownMs - atMs).toFixed(0)} ms later, past ${AT_ONCE_MS} ms`);
  }
  for (const d of report.finished.filter((x) => x.layer === layer && x.doneMs <= LAST_JUDGED_MS)) {
    const on = report.frames.find((f) => f.atMs >= d.doneMs && (slotOf(f, layer)?.frameSeq ?? -1) >= d.frameSeq);
    if (on === undefined) findings.push(`a finished slot: frame_seq ${d.frameSeq} finished at ${d.doneMs.toFixed(0)} ms and was not on screen by the run's end at ${RUN_MS} ms; the view waited for its timer`);
    else if (on.atMs - d.doneMs > SLOT_AT_ONCE_MS) findings.push(`a finished slot: frame_seq ${d.frameSeq} finished at ${d.doneMs.toFixed(0)} ms and was on screen ${(on.atMs - d.doneMs).toFixed(0)} ms later, past ${SLOT_AT_ONCE_MS} ms`);
  }
  return findings;
}

describe(`${AC4} a new revision, a resize and a slot that finishes while the view sleeps are each drawn at once`, () => {
  it(`${AC4} while a box holds toward a change at 10 s, a revision at 1.5 s, a resize at 3 s and each finished slot are on screen at once`, async (ctx) => {
    onMacos(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, layer, rev } = await sleepingThroughARevisionAndAResize(ctx);
      expect(report.finished.filter((d) => d.layer === layer).length, 'the view finished at least one frame for the layer').toBeGreaterThan(0);
      expect(drawnAtOnce(report, layer, rev)).toEqual([]);
    });
  }, 3_600_000);

  it(`${AC4} planted ${WAITS_FOR_ITS_TIMER}: a view that waits for its timer fails, naming the revision, the resize and the finished slot it waited on`, async (ctx) => {
    onMacos(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, layer, rev } = await sleepingThroughARevisionAndAResize(ctx, WAITS_FOR_ITS_TIMER);
      const told = drawnAtOnce(report, layer, rev).join('\n');
      expect(told, 'the failure names the new revision it waited on').toContain(`a new revision (rev ${rev}): at`);
      expect(told, 'the failure names the resize it waited on').toContain('a resize: at');
      expect(told, 'the failure names a finished slot it waited on').toContain('a finished slot: frame_seq');
    });
  }, 3_600_000);
});
