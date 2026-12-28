import { describe, expect, it } from 'vitest';
import {
  AC, BALL, CHILD, FLICKS, LOGIC, REMAP, TIMEOUT, bakedOf, camera, childAt, childOf, docId, failsFirstNaming, logicItem, logicRemap, markBox, none,
  poseOut, presentedFailures, putEvidence, rulesProgram, runShow, scenario, sceneDoc, secs, showCall, useBin, useFolders, v3Of, valuesOf, world,
  dynamicBody, evalCall, worldCall, type JsonObject, type Planted, type Program, type Schedule, type V3,
} from './helpers.ts';

const SPANS: Schedule = [[0, 1], [120, 0.25], [360, 1]];
const WHOLE: Schedule = [[0, 1]];
const END = 8;
const CHILD_AT_END = 3_528_000_000;
const STEPS_AT_END = 600;
const POSE_TOL = 1e-6;
const SKY = 'sky';
const BALL_POS = `items/${BALL}/at/pos`;

const show = useBin('deep-show');
const folders = useFolders();

function flightDoc(p: Program, fps: number): JsonObject {
  return sceneDoc({
    title: 'A ball thrown through three rates', span: END, fps, programs: [p],
    items: { cam: camera([20, 120, 260], [20, 120, 0]), [BALL]: markBox([0.4, 0.4, 0.4], [0, 200, 0]), [LOGIC]: logicItem(p) },
    worlds: { [SKY]: world({ shapes: { sphere: { kind: 'sphere', radius: 0.2 } }, bodies: { [BALL]: dynamicBody('sphere', 'ground', [0, 200, 0], { mass: 1, sleep: false, velocity: { linear: [3, 0, 1] } }) }, outputs: { [BALL]: poseOut(BALL) } }) },
    remaps: { [REMAP]: logicRemap(SKY) },
  });
}
const frames = (fps: number): number[] => Array.from({ length: END * fps + 1 }, (_, f) => f);
const frameT = (fps: number, f: number): number => (f * FLICKS) / fps;

interface Spans { c30: number[]; c144: number[]; endPos: V3; wholePos: V3; steps: number; hashes: number }
function spansRun(planted?: Planted): Spans {
  const spans = rulesProgram({ name: 'spans', rates: SPANS });
  const whole = rulesProgram({ name: 'whole', rates: WHOLE });
  const ev = folders();
  putEvidence(ev, [spans, whole]);
  const [d30, d144, dw] = [docId(21), docId(22), docId(23)];
  const calls: JsonObject[] = [
    showCall(d30, flightDoc(spans, 30)), showCall(d144, flightDoc(spans, 144)), showCall(dw, flightDoc(whole, 30)),
    ...frames(30).map((f) => evalCall(d30, frameT(30, f), [CHILD, BALL_POS])),
    ...frames(144).map((f) => evalCall(d144, frameT(144, f), [CHILD])),
    evalCall(dw, 5 * FLICKS, [BALL_POS]),
    worldCall(d30, SKY),
  ];
  const r = runShow(show(), scenario(ev, [d30, d144, dw], calls, planted), 'the three rates');
  none([0, 1, 2].flatMap((i) => presentedFailures(r[i]!, `document ${i + 1}`)), 'the three documents are presented');
  const n30 = frames(30).length;
  const n144 = frames(144).length;
  const c30 = frames(30).map((f) => childOf(valuesOf(r[3 + f]!, `30 fps frame ${f}`), `30 fps frame ${f}`));
  const c144 = frames(144).map((f) => childOf(valuesOf(r[3 + n30 + f]!, `144 fps frame ${f}`), `144 fps frame ${f}`));
  const endPos = v3Of(valuesOf(r[3 + n30 - 1]!, 'the 30 fps frame at 8.0 s'), BALL_POS, 'the 30 fps frame at 8.0 s');
  const wholePos = v3Of(valuesOf(r[3 + n30 + n144]!, 'the rate 1 run at 5.0 s'), BALL_POS, 'the rate 1 run at 5.0 s');
  const baked = bakedOf(r[4 + n30 + n144]!, 'the world at 30 fps');
  return { c30, c144, endPos, wholePos, steps: baked.steps, hashes: baked.hashes.length };
}

function childFailures(s: Spans): string[] {
  const out: { t: number; order: number; text: string }[] = [];
  s.c30.forEach((c, f) => {
    const t = frameT(30, f);
    if (f % 5 === 0) {
      const m = (f * 24) / 5;
      const other = s.c144[m];
      if (other !== c) out.push({ t, order: 0, text: `frame ${f} at 30 fps and frame ${m} at 144 fps (t = ${secs(t)}): two child times, ${c} and ${other} flicks` });
    }
    if (c !== childAt(SPANS, t)) out.push({ t, order: 1, text: `frame ${f} at 30 fps (t = ${secs(t)}): child time ${c}, not ${childAt(SPANS, t)} flicks` });
  });
  s.c144.forEach((c, m) => {
    const t = frameT(144, m);
    if (c !== childAt(SPANS, t)) out.push({ t, order: 2, text: `frame ${m} at 144 fps (t = ${secs(t)}): child time ${c}, not ${childAt(SPANS, t)} flicks` });
  });
  return out.sort((a, b) => a.t - b.t || a.order - b.order).map((x) => x.text);
}

describe(`${AC[2]} with 1/4 from step 120 and 1 from step 360, child time at 8.0 s is 5.0 s, the world has taken 600 steps, the drawn pose is the rate 1 run's at 5.0 s, and 30 and 144 frames a second give one child time`, () => {
  it(`${AC[2]} child time at t = 8.0 s is exactly 3,528,000,000 flicks, the world has taken 600 steps, the ball's drawn pose equals the rate 1 run's at 5.0 s within 1e-6 m, and every frame at 30 and 144 frames a second gives the one child time`, () => {
    expect(childAt(SPANS, END * FLICKS), 'the closed form: 2.0 s + 4.0 s × 1/4 + 2.0 s').toBe(CHILD_AT_END);
    const s = spansRun();
    const out: string[] = [];
    if (s.c30[END * 30] !== CHILD_AT_END) out.push(`t = 8.0 s: child time ${s.c30[END * 30]} flicks, not ${CHILD_AT_END}`);
    if (s.steps !== STEPS_AT_END || s.hashes !== STEPS_AT_END + 1) out.push(`t = 8.0 s: the world has taken ${s.steps} steps (${s.hashes} hashes), not ${STEPS_AT_END}`);
    const gap = Math.max(...s.endPos.map((v, i) => Math.abs(v - s.wholePos[i]!)));
    if (!(gap <= POSE_TOL)) out.push(`t = 8.0 s: the ball is drawn at ${s.endPos.join(', ')}, ${gap} m from the rate 1 run's ${s.wholePos.join(', ')} at 5.0 s`);
    out.push(...childFailures(s));
    none(out, 'the three rates');
  }, TIMEOUT);

  it(`${AC[2]} a planted remap that sums frame lengths (remap_sums_frame_lengths) gives two child times for one t and fails, naming the frame`, () => {
    failsFirstNaming(childFailures(spansRun('remap_sums_frame_lengths')), /^frame 60 at 30 fps and frame 288 at 144 fps \(t = 2\.0000 s\): two child times/, 'the remap that sums frame lengths');
  }, TIMEOUT);
});
