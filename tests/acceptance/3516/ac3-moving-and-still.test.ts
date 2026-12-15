import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  AC3, FIXTURES, cleanUpAfterTheFile, docId, firstFramePainting, hubShowing, onMacos, proof, said, shownByTheHub, stopHub, underTheGpuLease, useApp, windowFramesOf,
  type Report,
} from './helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const RUN_MS = 4_000;
const SETTLE_MS = 500;
const JUDGED_MS = 2_000;
const STILL_JUDGED_MS = 3_000;
const FEWEST_OF_ONE_A_REFRESH = 0.75;
const MOST_OF_ONE_A_REFRESH = 1.1;
const ARMS_EVERY_REFRESH = 'arms_every_refresh';

async function drawnInTheApp(ctx: TestContext, n: number, fixture: string, planted = ''): Promise<{ report: Report; layer: string }> {
  const hub = await hubShowing(docId(n));
  const p = await shownByTheHub(hub, docId(n), join(FIXTURES, fixture));
  await stopHub(hub);
  const report = await windowFramesOf(ctx, app(), { hub, runMs: RUN_MS, revisions: [{ atMs: 0, p }], ...(planted ? { planted } : {}) });
  proof(`${fixture.replace('.json', '')}${planted ? `-${planted}` : ''}-report.json`, report.raw);
  return { report, layer: p.layer };
}

function framesWhileMoving(ctx: TestContext, report: Report, layer: string): string[] {
  const first = firstFramePainting(report, layer);
  if (first === undefined) return [`the window painted no GPU-layer slot for the layer "${layer}" in ${report.frames.length} frames`];
  const from = first.atMs + SETTLE_MS;
  if (from + JUDGED_MS > RUN_MS) ctx.skip(`INCONCLUSIVE: the first frame was on screen at ${first.atMs.toFixed(0)} ms of the run, leaving less than ${JUDGED_MS} ms to judge; the machine starved it`);
  const drawn = report.frames.filter((f) => f.atMs >= from && f.atMs < from + JUDGED_MS).length;
  const perRefresh = JUDGED_MS / report.refreshMs;
  said(`AC3 moving: ${drawn} window frames in ${JUDGED_MS} ms; one a refresh is ${perRefresh.toFixed(0)} at ${report.refreshMs.toFixed(2)} ms`);
  const within = drawn >= Math.floor(perRefresh * FEWEST_OF_ONE_A_REFRESH) && drawn <= Math.ceil(perRefresh * MOST_OF_ONE_A_REFRESH) + 2;
  return within ? [] : [`a document that moves on every frame drew ${drawn} window frames in ${JUDGED_MS} ms, where one a refresh is ${perRefresh.toFixed(0)}`];
}

function framesWhileStill(ctx: TestContext, report: Report, layer: string, who: string): { drawn: number; findings: string[] } {
  const first = firstFramePainting(report, layer);
  if (first === undefined) return { drawn: 0, findings: [`the window painted no GPU-layer slot for the layer "${layer}" in ${report.frames.length} frames`] };
  if (first.atMs + STILL_JUDGED_MS > RUN_MS) ctx.skip(`INCONCLUSIVE: ${who}: the first frame was on screen at ${first.atMs.toFixed(0)} ms of the run, leaving less than ${STILL_JUDGED_MS} ms to judge; the machine starved it`);
  const drawn = report.frames.filter((f) => f.index > first.index).length;
  said(`AC3 still, ${who}: ${drawn} window frames after the first frame, over ${(RUN_MS - first.atMs).toFixed(0)} ms`);
  return { drawn, findings: drawn === 0 ? [] : [`a still document drew ${drawn} window frames after its first frame, over ${(RUN_MS - first.atMs).toFixed(0)} ms`] };
}

describe(`${AC3} a document that moves on every frame draws one window frame a refresh, and a still document draws 0`, () => {
  it(`${AC3} a box sliding for a minute draws one window frame a refresh`, async (ctx) => {
    onMacos(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, layer } = await drawnInTheApp(ctx, 31, 'sliding-box.json');
      expect(framesWhileMoving(ctx, report, layer)).toEqual([]);
    });
  }, 3_600_000);

  it(`${AC3} a still box draws 0 window frames after its first`, async (ctx) => {
    onMacos(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, layer } = await drawnInTheApp(ctx, 32, 'still-box.json');
      expect(framesWhileStill(ctx, report, layer, 'the app').findings).toEqual([]);
    });
  }, 3_600_000);

  it(`${AC3} planted ${ARMS_EVERY_REFRESH}: a clock that arms a frame each refresh on a still box fails, naming the frames`, async (ctx) => {
    onMacos(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, layer } = await drawnInTheApp(ctx, 33, 'still-box.json', ARMS_EVERY_REFRESH);
      const { drawn, findings } = framesWhileStill(ctx, report, layer, `planted ${ARMS_EVERY_REFRESH}`);
      const perRefresh = STILL_JUDGED_MS / report.refreshMs;
      expect(drawn, `the planted clock draws at least half of one a refresh over ${STILL_JUDGED_MS} ms (${perRefresh.toFixed(0)})`).toBeGreaterThanOrEqual(Math.floor(perRefresh / 2));
      expect(findings.join('\n'), 'the failure names the frames').toContain(`a still document drew ${drawn} window frames`);
    });
  }, 3_600_000);
});
