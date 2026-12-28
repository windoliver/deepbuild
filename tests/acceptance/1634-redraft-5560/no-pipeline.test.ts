import { describe, expect, it } from 'vitest';
import {
  AC, PLAIN_LOOK, SWITCH, TIMEOUT, WRITER, answered, fillOf, frameAt, framesOf, inconclusive, lane, none, num, obj, objs, payload, requireMetal, runGpu,
  switchDoc, switchPatches, useDir, useGpu, view3dCall, writeJson,
} from '../1634/helpers.ts';

const ID = AC[4];
const bin = useGpu();
const dir = useDir();

function whyThisMachineIsNoReferenceMac(): string {
  const v = obj(lane('return b.judgeMachine();'), 'judgeMachine on this machine');
  return v['status'] === 'PASS' ? '' : String(v['reason'] ?? v['status']);
}

function metalSwitchProblems(): string[] {
  const out = dir();
  const counts = { call: 'envelope_counts', look: PLAIN_LOOK, writer: WRITER, doc: writeJson(out, 'switch-off', payload(switchDoc(false))), render: { seconds: SWITCH.frames / SWITCH.fps, pixels: SWITCH.size }, fps: SWITCH.fps, patches: switchPatches() };
  const peak = view3dCall({ doc: writeJson(out, 'switch-on', switchDoc(true)), look: PLAIN_LOOK, size: SWITCH.size, targets: [], light_cut: true });
  const [played, lit] = runGpu(bin(), out, [counts, peak], { lane: 'metal', timeoutMs: 6_600_000 });
  const failures: string[] = [];
  const rows = objs(answered(played!, 'the switches on metal')['frames'], 'envelope_counts: frames');
  expect(rows.map((r) => r['frame']), `a row for each of the ${SWITCH.frames} frames, in order`).toEqual(Array.from({ length: SWITCH.frames }, (_, i) => i));
  for (const r of rows.slice(1)) {
    const made = num(r['pipelines'], `frame ${String(r['frame'])}: pipelines`);
    if (made !== 0) failures.push(`frame ${String(r['frame'])} creates ${made} pipeline${made === 1 ? '' : 's'}; no frame after the first creates one`);
  }
  const fill = fillOf(frameAt(framesOf(out, lit!, SWITCH.size, 'every lamp on'), 0, 'every lamp on'), 'every lamp on');
  if (fill.length !== SWITCH.lamps) failures.push(`with every lamp on the view shades ${fill.length} fill lights, not ${SWITCH.lamps}`);
  console.log(`${ID} on metal: ${rows.length} frames, ${failures.length} problems`);
  return failures;
}

describe(`${ID} switching fill lamps on and off creates no pipeline after the first frame`, () => {
  it(`${ID} on the reference Mac's Metal device, the same switches create no pipeline after frame 0`, () => {
    requireMetal();
    const off = whyThisMachineIsNoReferenceMac();
    if (off) inconclusive(`the count is the reference Mac's: ${off}`);
    none(metalSwitchProblems(), 'the switches on the reference Mac');
  }, 2 * TIMEOUT);
});
