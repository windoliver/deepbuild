import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  claimId, docId, frameOf, framesOf, matrixOf, none, plainLook, putEvidence, reqId, requireMetal, rowOf, runGpu, runShow, scenarioOf, useBin, useDir, valueOf, verdict, writeAsset, writeJson,
  type JsonObject,
} from '../526-redraft-b/helpers.ts';
import {
  AC4, CURVE_END, CURVE_LENGTH, CURVE_START, FEET, HURRIED, PLANTED_FOOT, SAMPLES, SAMPLE_FPS, SPAN_S, STOP_MOVING_S, TIMEOUT, WALKER, WALK_S, fromClipSlides, summedRootTravel, walkAndStopDoc, walkerGlb,
} from './fixtures.ts';

const HIPS = `items/${WALKER}#hips/world`;
const DOC = docId(5274);
const CLAIM = claimId(5274);
const WALKER_CONTACTS = reqId(52741);
const HURRIED_CONTACTS = reqId(52742);
const contacts = (item: string): JsonObject => ({ kind: 'animation.contacts', item, bones: [...FEET], height: 0.03, speed: 0.05 });
const horizontalGap = (p: number[], q: readonly number[]): number => Math.hypot(p[0]! - q[0]!, p[2]! - q[2]!);

describe(AC4, () => {
  const gpu = useBin('deep-gpu');
  const show = useBin('deep-show');
  const dir = useDir();

  it(`${AC4} a walk placed along a 6 m curve at the default from_clip speed and then a stop with the default start: continue keep the item's arc length within 1 mm of the clips' summed root travel at 500 sampled times and bring it to rest within 1 cm of the curve's end`, () => {
    requireMetal();
    const glb = walkerGlb();
    const travel = summedRootTravel(glb);
    const short = CURVE_LENGTH - travel(SPAN_S);
    expect(short > 0 && short < 0.01, `the fixture: the clips' summed root travel ends ${short} m short of the curve's 6 m, inside it by under 1 cm`).toBe(true);
    const asset = writeAsset(dir(), glb);
    const doc = writeJson(dir(), 'walk-and-stop', { id: 'walk-and-stop-527-b', ...walkAndStopDoc(asset.sha) });
    const call: JsonObject = { call: 'view3d', doc, look: plainLook(), size: [64, 48], from: 0, frames: SAMPLES, fps: SAMPLE_FPS, assets: { [asset.sha]: asset.path }, evaluate: [HIPS] };
    const [reply] = runGpu(gpu(), dir(), [call]);
    const frames = framesOf(reply!, 'the walk and the stop');
    const dir3 = CURVE_START.map((v, k) => (CURVE_END[k]! - v) / CURVE_LENGTH);
    const failures: string[] = [];
    for (let n = 0; n < SAMPLES; n++) {
      const t = n / SAMPLE_FPS;
      const m = matrixOf(valueOf(frameOf(frames, n, 'the walk and the stop'), HIPS, 'the walk and the stop'));
      if (!m) { failures.push(`frame ${n} (t = ${t.toFixed(4)} s): ${HIPS} isn't 16 numbers`); continue; }
      const p = [m[12]!, m[13]!, m[14]!];
      const s = travel(t);
      const read = (p[0]! - CURVE_START[0]) * dir3[0]! + (p[2]! - CURVE_START[2]) * dir3[2]!;
      const onCurve = CURVE_START.map((v, k) => v + s * dir3[k]!);
      const gap = horizontalGap(p, onCurve);
      if (!(gap <= 0.001)) failures.push(`frame ${n} (t = ${t.toFixed(4)} s): ${WALKER} is ${gap.toFixed(5)} m from the curve's point at its clips' summed root travel ${s.toFixed(5)} m (its arc length reads ${read.toFixed(5)} m, ${(p[0]! - CURVE_START[0]).toFixed(5)} m off the curve's line)`);
      if (t >= WALK_S + STOP_MOVING_S) {
        const end = horizontalGap(p, CURVE_END);
        if (!(end <= 0.01)) failures.push(`frame ${n} (t = ${t.toFixed(4)} s), the stop at rest: ${WALKER} is ${end.toFixed(5)} m from the curve's end, not within 1 cm`);
      }
    }
    none(failures.length > 12 ? [...failures.slice(0, 12), `and ${failures.length - 12} more`] : failures, `${WALKER} along the curve, a walk then a stop`);
  }, TIMEOUT);

  it(`${AC4} the walk and its from_clip stop pass animation.contacts at 5 cm/s across the handoff, while the same stop given a constant speed of 1.4 m/s fails animation.contacts naming the planted foot ${PLANTED_FOOT}`, () => {
    const glb = walkerGlb();
    expect(fromClipSlides(glb), 'the fixture: with the item at the clips\' summed root travel no foot below 3 cm moves faster than 5 cm/s').toEqual([]);
    const evidence = join(dir(), 'evidence');
    mkdirSync(evidence, { recursive: true });
    const sha = putEvidence(evidence, glb);
    const claims: JsonObject = {
      [CLAIM]: { session: 'sess-alpha', deliverables: [DOC], requirements: [{ id: WALKER_CONTACTS, check: contacts(WALKER) }, { id: HURRIED_CONTACTS, check: contacts(HURRIED) }] },
    };
    const [v] = runShow(show(), scenarioOf(evidence, { [DOC]: walkAndStopDoc(sha) }, claims, [verdict(CLAIM)]));
    const walker = rowOf(v!, WALKER_CONTACTS, `animation.contacts on ${WALKER}`);
    const hurried = rowOf(v!, HURRIED_CONTACTS, `animation.contacts on ${HURRIED}`);
    const slides = (issues: typeof walker.issues) => issues.filter((i) => (i.code === 'animation.contacts' || i.check === 'animation.contacts') && (i.severity === 'error' || i.severity === 'warning'));
    const failures: string[] = [];
    if (walker.result !== 'PASS' || slides(walker.issues).length) failures.push(`${WALKER}, the walk then the from_clip stop: ${walker.result}, raising ${JSON.stringify(slides(walker.issues).map((i) => i.raw)).slice(0, 800)}, not PASS`);
    if (hurried.result !== 'FAIL') failures.push(`${HURRIED}, the stop at a constant 1.4 m/s: ${hurried.result}, not FAIL: ${JSON.stringify(hurried.raw).slice(0, 800)}`);
    if (!slides(hurried.issues).some((i) => JSON.stringify(i.raw).includes(PLANTED_FOOT))) failures.push(`${HURRIED}, the stop at a constant 1.4 m/s: no animation.contacts issue names the planted foot ${PLANTED_FOOT}: ${JSON.stringify(hurried.raw).slice(0, 800)}`);
    none(failures, 'animation.contacts across the handoff');
  }, TIMEOUT);
});
