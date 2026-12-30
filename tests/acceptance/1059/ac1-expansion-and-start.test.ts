import { describe, it } from 'vitest';
import {
  AC, FPS, SINGLE_CHANGES, TIMEOUT, drawnScene, expansionFailures, gaugeOf, none, playRun, presentedFailures, putEvidence, referenceInfluence,
  referenceWeights, runShow, showCall, showScenario, stateName, statesCall, statesDoc, useBin, useDir, weightsOf, type Frame,
} from './helpers.ts';
import { ATTACK_STEP, singleChange } from './programs.ts';
import { statesRigGlb } from './rig.ts';

const FADE_WINDOW = Array.from({ length: 16 }, (_, i) => 298 + i);
const AFTER_ATTACK = Array.from({ length: 12 }, (_, i) => ATTACK_STEP + i);

function fadeFailures(frames: Map<number, Frame>): string[] {
  const out: string[] = [];
  for (const k of FADE_WINDOW) {
    const f = frames.get(k);
    if (!f) { out.push(`step ${k}: no frame`); continue; }
    const w = weightsOf(f);
    if (typeof w === 'string') { out.push(`step ${k}: ${w}`); continue; }
    const want = referenceWeights(k, 1, SINGLE_CHANGES);
    for (const v of [0, 1, 2]) if (!(Math.abs(w[v]! - (want[v] ?? 0)) <= 1e-6)) out.push(`step ${k}: ${stateName(v)} weighs ${w[v]}, not ${want[v] ?? 0} within 1e-6`);
  }
  return out;
}

function startFailures(frames: Map<number, Frame>): string[] {
  const out: string[] = [];
  for (const k of AFTER_ATTACK) {
    const f = frames.get(k);
    if (!f) { out.push(`the attack occurrence at step ${ATTACK_STEP}: no frame at step ${k}`); continue; }
    const influence = gaugeOf(f, 'g_attack');
    const clock = gaugeOf(f, 'g_clock');
    if (influence === null || clock === null) { out.push(`the attack occurrence at step ${ATTACK_STEP}: step ${k} holds no world for the attack gauges`); continue; }
    const want = referenceInfluence(k, ATTACK_STEP);
    if (!(Math.abs(influence - want) <= 1e-6)) out.push(`the attack occurrence at step ${ATTACK_STEP}: at step ${k} the attack's influence reads ${influence}, not ${want} within 1e-6`);
    if (k > ATTACK_STEP && influence > 0) {
      const local = clock / influence;
      const wantLocal = (k - ATTACK_STEP) / FPS;
      if (!(Math.abs(local - wantLocal) <= 1e-6)) out.push(`the attack occurrence at step ${ATTACK_STEP}: at step ${k} the attack clip is ${local} s in, not ${wantLocal} s`);
    }
  }
  return out;
}

describe(`${AC[1]} idle, walk and run blended by speed, and jump, with an attack one-shot on attack occurrences`, () => {
  const show = useBin('deep-show');
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[1]} the state table expands into placements, drivers, switch cases and start_on only, as deep_show lists them`, () => {
    const evidence = dir();
    const program = singleChange();
    putEvidence(evidence, program.bytes);
    const doc = statesDoc({ title: 'A state table with an attack one-shot', seconds: 8, rig: putEvidence(evidence, statesRigGlb()), program, table: 'first', oneShot: true }, 'agent');
    const [reply] = runShow(show(), showScenario(evidence, [showCall(doc)]));
    none([...presentedFailures(reply!, 'the state table'), ...expansionFailures(reply!, ['idle', 'walk', 'run', 'jump', 'attack'])], 'anim.states@1 as deep_show lists it');
  }, TIMEOUT);

  it(`${AC[1]} the change from 1 to 2 at step 300 cross-fades over 12 steps within 1e-6 of the f64 linear reference, and the attack occurrence at step 400 starts the attack clip at that step's flick; a one-shot started a frame late fails, naming the occurrence`, () => {
    const d = drawnScene(dir(), statesRigGlb(), { title: 'A state table with an attack one-shot', seconds: 8, program: singleChange(), table: 'first', oneShot: true });
    const [played] = playRun(gpu(), dir(), [statesCall(d, 420)]);
    none([...fadeFailures(played!), ...startFailures(played!)], 'the cross-fade and the one-shot start');
  }, TIMEOUT);
});
