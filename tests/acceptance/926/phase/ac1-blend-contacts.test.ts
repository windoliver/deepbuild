import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, actualOf, bipedDoc, contactIssues, contactsRow, isObject, none, putEvidence, shown, tilde, useBin, useDir } from './helpers.ts';
import { pacerProgram } from './programs.ts';
import { BIND_FOOT_Y, FPS, PLANT_HEIGHT, PLANT_SPEED, SPEED, bipedGlb, byPhase, byTime, drawnPhaseAt, frameFlicks, rigOf, slidesOf, storedPhaseAt } from './rig.ts';

const SECONDS = 3;
const FRAMES = SECONDS * FPS;
const PLANTED = 't_based_local_time';
const UNTIL_EITHER_WRAPS = 45;

describe(`${AC[1]} a walk of 1.4 m a cycle and a run of 2.8 m a cycle blended half and half by a logic speed of 2.1 m/s`, () => {
  const show = useBin('deep-show');
  const dir = useDir();
  const blend = (): { doc: ReturnType<typeof bipedDoc>; evidence: string; glb: Buffer } => {
    const evidence = dir();
    const glb = bipedGlb();
    const doc = bipedDoc({ title: 'A walk and run blended by a logic phase', glb: putEvidence(evidence, glb), program: putEvidence(evidence, pacerProgram(false)), seconds: SECONDS, travels: true }, true);
    return { doc, evidence, glb };
  };

  it(`${AC[1]} both clips reading the logic's one phase pass animation.contacts at its defaults over all ${FRAMES} frames of each placement, no foot moving faster than 5 cm/s while its bone is below 3 cm`, () => {
    const { doc, evidence, glb } = blend();
    const rig = rigOf(glb);
    expect(slidesOf(rig, byPhase(drawnPhaseAt), FRAMES), 'the fixture: the phase read one step late keeps both feet planted').toEqual([]);
    expect(slidesOf(rig, byPhase(storedPhaseAt), FRAMES), 'the fixture: the phase as each step stored it keeps both feet planted').toEqual([]);
    expect(BIND_FOOT_Y < PLANT_HEIGHT && SPEED > PLANT_SPEED, 'the fixture: the bind pose carried at 2.1 m/s would slide both feet').toBe(true);
    const row = contactsRow(show(), evidence, doc);
    const read = (Array.isArray(row.raw['results']) ? row.raw['results'] : []).filter(isObject).map((r) => `${String(r['placement'])} over ${String(r['frames'])} frames`).sort();
    const whole = [`running over ${FRAMES} frames`, `walking over ${FRAMES} frames`];
    none([
      ...(row.result === 'PASS' && !contactIssues(row).length ? [] : [`${row.result}, raising ${tilde(JSON.stringify(contactIssues(row))).slice(0, 800)}; blocked ${tilde(shown(row.blocked)).slice(0, 800)}; issues ${tilde(JSON.stringify(row.issues.map((i) => i.raw))).slice(0, 800)}`]),
      ...(read.join('; ') === whole.join('; ') ? [] :[`it read ${read.join(', ') || 'no placement'}, not ${whole.join(' and ')}`]),
    ], 'animation.contacts on the phase-synced blend');
  }, TIMEOUT);

  it(`${AC[1]} planted ${PLANTED} plays each placement on t-based local time, slides a foot faster than 5 cm/s below 3 cm and fails animation.contacts, naming the foot and the frame`, () => {
    const { doc, evidence, glb } = blend();
    const sliding = slidesOf(rigOf(glb), byTime, UNTIL_EITHER_WRAPS);
    expect(sliding.find((s) => s.foot === 'foot_r')?.frame, 'the fixture: on t-based local time foot_r first slides at frame 5').toBe(5);
    const row = contactsRow(show(), evidence, doc, PLANTED);
    const failures: string[] = [];
    if (row.result !== 'FAIL') failures.push(`${PLANTED}: ${row.result}, not FAIL; blocked ${tilde(shown(row.blocked)).slice(0, 800)}`);
    const raised = contactIssues(row).map(actualOf);
    const named = raised.filter((a) => sliding.some((s) => a['bone'] === s.foot && a['t'] === frameFlicks(s.frame)));
    if (!named.length) failures.push(`${PLANTED}: no animation.contacts issue names a foot and a frame where it slides (${sliding.map((s) => `${s.foot}@${s.frame}`).join(', ')}); raised: ${tilde(JSON.stringify(raised)).slice(0, 800)}`);
    none(failures, `animation.contacts under ${PLANTED}`);
  }, TIMEOUT);
});
