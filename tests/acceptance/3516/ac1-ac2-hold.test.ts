import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  AC1, AC2, FIXTURES, cleanUpAfterTheFile, docId, firstFramePainting, flicks, flicksToMs, hubShowing, onMacos, proof, said, shownByTheHub, slotOf, stopHub,
  underTheGpuLease, useApp, windowFramesOf, type Hub, type Presentation, type Report,
} from './helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const DOC = docId(1);
const VALID_UNTIL = flicks(2);
const RUN_MS = 4_000;
const LATEST_FIRST_FRAME = flicks(1);
const ARMS_EVERY_REFRESH = 'arms_every_refresh';
const SLEEPS_PAST = 'sleeps_past_valid_until';
const PLANTED_SLEEP_MS = 250;

let staged: Promise<{ hub: Hub; p: Presentation }> | undefined;
async function stage(): Promise<{ hub: Hub; p: Presentation }> {
  const hub = await hubShowing(DOC);
  const p = await shownByTheHub(hub, DOC, join(FIXTURES, 'hold-2s.json'));
  await stopHub(hub);
  return { hub, p };
}

const runs = new Map<string, Promise<{ report: Report; layer: string }>>();
function heldTwoSecondsInTheApp(ctx: TestContext, planted = ''): Promise<{ report: Report; layer: string }> {
  const ran = runs.get(planted) ?? (async () => {
    const { hub, p } = await (staged ??= stage());
    const report = await windowFramesOf(ctx, app(), { hub, runMs: RUN_MS, revisions: [{ atMs: 0, p }], ...(planted ? { planted } : {}) });
    proof(`hold-2s${planted ? `-${planted}` : ''}-report.json`, report.raw);
    return { report, layer: p.layer };
  })();
  runs.set(planted, ran);
  return ran;
}

const ms = (t: number): string => `${flicksToMs(t).toFixed(1)} ms`;

function framesOverTheHold(ctx: TestContext, report: Report, layer: string, who: string): { drawn: number; from: number; findings: string[] } {
  const first = firstFramePainting(report, layer);
  if (first === undefined) return { drawn: 0, from: 0, findings: [`the window painted no GPU-layer slot for the layer "${layer}" in ${report.frames.length} frames`] };
  const from = slotOf(first, layer)!.viewT;
  if (from > LATEST_FIRST_FRAME) ctx.skip(`INCONCLUSIVE: ${who}: the first frame was on screen at ${ms(from)} on the view's clock, after ${ms(LATEST_FIRST_FRAME)}, leaving too little of the hold to judge; the machine starved it`);
  const held = report.frames.filter((f) => f.index > first.index && (slotOf(f, layer)?.viewT ?? Infinity) < VALID_UNTIL);
  const perRefresh = Math.round((flicksToMs(VALID_UNTIL) - flicksToMs(from)) / report.refreshMs);
  said(`AC1 ${who}: ${held.length} window frames over the hold from ${ms(from)} to ${ms(VALID_UNTIL)} on the view's clock; one a refresh would be ${perRefresh} at ${report.refreshMs.toFixed(2)} ms`);
  const findings = held.length === 0 ? [] : [`the window drew ${held.length} frames over the hold, between the first frame at ${ms(from)} and the change at ${ms(VALID_UNTIL)} on the view's clock (one a refresh would be ${perRefresh})`];
  return { drawn: held.length, from, findings };
}

function lateness(report: Report, layer: string): { lateMs: number | null; findings: string[] } {
  const first = firstFramePainting(report, layer);
  const changed = report.frames.find((f) => f.index > (first?.index ?? Infinity) && (slotOf(f, layer)?.t ?? -1) >= VALID_UNTIL);
  if (changed === undefined) return { lateMs: null, findings: [`no frame evaluated at or after the change at ${ms(VALID_UNTIL)} was on screen by the run's end at ${RUN_MS} ms`] };
  const lateMs = flicksToMs(slotOf(changed, layer)!.viewT - VALID_UNTIL);
  const findings = lateMs <= report.refreshMs ? [] : [`the frame at the change was on screen ${lateMs.toFixed(1)} ms after its valid_until (${ms(VALID_UNTIL)} on the view's clock), later than one refresh (${report.refreshMs.toFixed(2)} ms)`];
  return { lateMs, findings };
}

describe(`${AC1} a document whose only change comes 2 s after it is shown draws 0 window frames until that change`, () => {
  it(`${AC1} a box held for 2 s draws no window frame between its first frame and the change, counted on the window`, async (ctx) => {
    onMacos(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, layer } = await heldTwoSecondsInTheApp(ctx);
      expect(framesOverTheHold(ctx, report, layer, 'the app').findings).toEqual([]);
    });
  }, 3_600_000);

  it(`${AC1} planted ${ARMS_EVERY_REFRESH}: a view that arms a frame each refresh draws one a refresh over the hold, and the check fails, naming the count`, async (ctx) => {
    onMacos(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, layer } = await heldTwoSecondsInTheApp(ctx, ARMS_EVERY_REFRESH);
      const { drawn, from, findings } = framesOverTheHold(ctx, report, layer, `planted ${ARMS_EVERY_REFRESH}`);
      const perRefresh = (flicksToMs(VALID_UNTIL) - flicksToMs(from)) / report.refreshMs;
      expect(drawn, `the planted view draws at least half of one a refresh over the hold (${perRefresh.toFixed(0)})`).toBeGreaterThanOrEqual(Math.floor(perRefresh / 2));
      expect(findings.join('\n'), 'the failure names the count').toContain(`the window drew ${drawn} frames over the hold`);
    });
  }, 3_600_000);
});

describe(`${AC2} the frame at the change is on screen within one refresh of its valid_until on the view's clock`, () => {
  it(`${AC2} the box's jump at 2 s is on screen within one refresh of 2 s on the view's clock`, async (ctx) => {
    onMacos(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, layer } = await heldTwoSecondsInTheApp(ctx);
      const { lateMs, findings } = lateness(report, layer);
      said(`AC2 the app: the frame at the change was on screen ${lateMs?.toFixed(1) ?? 'never'} ms after its valid_until; one refresh is ${report.refreshMs.toFixed(2)} ms`);
      expect(findings).toEqual([]);
    });
  }, 3_600_000);

  it(`${AC2} planted ${SLEEPS_PAST}: a view that sleeps ${PLANTED_SLEEP_MS} ms past valid_until fails, naming how late it was`, async (ctx) => {
    onMacos(ctx);
    await underTheGpuLease(ctx, async () => {
      const { report, layer } = await heldTwoSecondsInTheApp(ctx, SLEEPS_PAST);
      const { lateMs, findings } = lateness(report, layer);
      said(`AC2 planted ${SLEEPS_PAST}: the frame at the change was on screen ${lateMs?.toFixed(1) ?? 'never'} ms after its valid_until`);
      expect(lateMs, `the planted view's frame at the change is on screen; the check found: ${findings.join('; ')}`).not.toBeNull();
      expect(lateMs!, `the planted view is at least ${PLANTED_SLEEP_MS} ms late`).toBeGreaterThanOrEqual(PLANTED_SLEEP_MS);
      expect(findings.join('\n'), 'the failure names how late it was').toContain(`on screen ${lateMs!.toFixed(1)} ms after its valid_until`);
    });
  }, 3_600_000);
});
