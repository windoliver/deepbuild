import { describe, expect, it } from 'vitest';
import {
  AC, ALONG_AT_1_4, ALONG_FROM_CLIP, CURVE_LENGTH, STOP_START_S, TIMEOUT, contactIssues, contactsRow, failsNaming, flicksOf, none, playedHips,
  referenceFeet, requireMetal, slidingFrames, useBin, useDir, type Row,
} from './helpers.ts';
import { PLANTED_AT_HANDOFF, STOP_S, STOP_TRAVEL, WALK_CYCLES, rootTravelOf, summedTravelAtFrame, walkerGlb } from './rigs.ts';

const showBin = useBin('deep-show');
const gpuBin = useBin('deep-gpu');
const dir = useDir();
const SAMPLE_FPS = 80;
const SAMPLES = 500;
const CHECK_FPS = 30;
const REST_FROM_FRAME = (STOP_START_S + 2) * SAMPLE_FPS;

function guardFixture(glb: Buffer): void {
  const travel = rootTravelOf(glb);
  const last = summedTravelAtFrame(travel, SAMPLES - 1, SAMPLE_FPS);
  expect(SAMPLES / SAMPLE_FPS, 'the fixture: the 500 samples cover the walk and the stop').toBe(WALK_CYCLES + STOP_S);
  expect(Math.abs(last - (WALK_CYCLES * 1.2 + STOP_TRAVEL)), 'the fixture: four 1.2 m walk cycles and the stop sum to 5.995 m').toBeLessThan(1e-5);
  expect(CURVE_LENGTH - last, 'the fixture: the clips end 5 mm short of the curve\'s end, so nothing travels past it').toBeGreaterThan(0.004);
  const feet = referenceFeet(glb, travel, CHECK_FPS, Math.floor((WALK_CYCLES + STOP_S) * CHECK_FPS));
  expect({ foot_l: slidingFrames(feet.foot_l, CHECK_FPS, 0.03, 0.05), foot_r: slidingFrames(feet.foot_r, CHECK_FPS, 0.03, 0.05) }, 'the fixture: moved by the summed root travel, no foot under 3 cm moves faster than 5 cm/s').toEqual({ foot_l: [], foot_r: [] });
  const handoff = feet[PLANTED_AT_HANDOFF][STOP_START_S * CHECK_FPS]!;
  expect(handoff.pos[1], `the fixture: ${PLANTED_AT_HANDOFF} is planted under 3 cm at the handoff`).toBeLessThan(0.03);
}

function arcLengthFailures(glb: Buffer): string[] {
  const travel = rootTravelOf(glb);
  const sampled = playedHips(gpuBin(), dir(), glb, SAMPLES, SAMPLE_FPS);
  const failures: string[] = [];
  if (sampled.length !== SAMPLES) failures.push(`the run sampled ${sampled.length} times, not ${SAMPLES}`);
  let rest: number | null = null;
  for (const { frame, world } of sampled) {
    const at = `t = ${(frame / SAMPLE_FPS).toFixed(4)} s`;
    if (!world) { failures.push(`${at}: the item's root reads no world matrix`); continue; }
    const want = summedTravelAtFrame(travel, frame, SAMPLE_FPS);
    const [x, , z] = [world[12]!, world[13]!, world[14]!];
    if (Math.abs(z - want) > 1e-3 || Math.abs(x) > 1e-3) failures.push(`${at}: the item is ${z.toFixed(5)} m along the curve and ${x.toFixed(5)} m off it, where the clips' summed root travel is ${want.toFixed(5)} m`);
    if (frame >= REST_FROM_FRAME) {
      rest ??= z;
      if (Math.abs(z - CURVE_LENGTH) > 0.01) failures.push(`${at}: the stopped item is ${(CURVE_LENGTH - z).toFixed(5)} m from the curve's end, not within 1 cm`);
      if (Math.abs(z - rest) > 1e-6) failures.push(`${at}: the stopped item still moves, ${(z - rest).toExponential(3)} m from where it came to rest`);
    }
  }
  return failures;
}

function contactsPassFailures(row: Row): string[] {
  const failures: string[] = [];
  if (row.result !== 'PASS') failures.push(`animation.contacts at 5 cm/s across the walk and the stop is ${row.result}, not PASS: ${JSON.stringify(row.raw).slice(0, 800)}`);
  for (const issue of contactIssues(row)) failures.push(`animation.contacts raises ${JSON.stringify(issue['actual'] ?? issue).slice(0, 300)}`);
  return failures;
}

function plantedFootFailures(row: Row): string[] {
  const failures: string[] = [];
  if (row.result !== 'FAIL') failures.push(`animation.contacts on the stop at a constant 1.4 m/s is ${row.result}, not FAIL`);
  const named = contactIssues(row).map((i) => (i['actual'] && typeof i['actual'] === 'object' && !Array.isArray(i['actual']) ? i['actual'] : {}) as Record<string, unknown>);
  const onStop = named.filter((a) => a['bone'] === PLANTED_AT_HANDOFF && !(Number(a['t']) < flicksOf(STOP_START_S)));
  if (onStop.length === 0) failures.push(`animation.contacts names no slide of ${PLANTED_AT_HANDOFF}, the foot planted across the handoff, on the stop; it names ${JSON.stringify(named).slice(0, 600)}`);
  return failures;
}

describe(`${AC[4]} a walk and a stop chained along a 6 m curve by root motion`, () => {
  it(`${AC[4]} the walk along the 6 m curve at from_clip and the stop with start continue keep the item's arc length within 1 mm of the clips' summed root travel at 500 times, bring it to rest within 1 cm of the curve's end and pass animation.contacts at 5 cm/s across the handoff`, () => {
    requireMetal();
    const glb = walkerGlb();
    guardFixture(glb);
    none([...arcLengthFailures(glb), ...contactsPassFailures(contactsRow(showBin(), dir(), glb, ALONG_FROM_CLIP))], 'the walk and the stop along the curve');
  }, TIMEOUT);

  it(`${AC[4]} the same stop given a constant speed of 1.4 m/s fails animation.contacts, naming the foot planted across the handoff`, () => {
    const glb = walkerGlb();
    const row = contactsRow(showBin(), dir(), glb, ALONG_AT_1_4);
    none(plantedFootFailures(row), 'the stop at a constant 1.4 m/s');
    failsNaming(contactsPassFailures(row), [PLANTED_AT_HANDOFF], 'the stop at a constant 1.4 m/s judged as the walk and the stop at from_clip are');
  }, TIMEOUT);
});
