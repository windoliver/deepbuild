import { expect, it } from 'vitest';
import { runShow } from '../213/helpers.ts';
import {
  DOC, SERVICE, TIMEOUT, answersAt, arr, binOf, footprint, handle, logicCall, none, presented, probeHandles, rectangleFailures, scenarioOf, sceneDoc, shadeParams,
  show, showCall, showSteps, useBuilds, useTemp, type JsonObject,
} from '../6006/helpers.ts';
import { CUBE_EXTRA, cubeItems } from '../6006/fixtures.ts';
import { ASKER_WRITES, asker } from '../6006/programs.ts';

useBuilds(['show']);
const temp = useTemp();

const MAX_PER_STEP = 16;
const EIGHT_AT = 10;
const NINE_AT = 20;
const ASKED_STEPS = 30;
const CUBE_SHADOW = { x0: 1, x1: 3, z0: 0, z1: 1, area: 2 };

const floodDoc = (evidence: string, program: { bytes: Buffer }): JsonObject =>
  sceneDoc(evidence, { title: 'A flood of footprints', span: '1s', items: cubeItems(), extra: CUBE_EXTRA, logic: { flood: { program, params: shadeParams(MAX_PER_STEP, ASKER_WRITES) } } });

it('AC4 #6006.1b91e6ab a step that asks 9 footprints traps services, naming light.shade@1 and the count 9, where a step that asks 8 has all 8 answered', () => {
  const bin = binOf('show');
  const evidence = temp();
  const handles = probeHandles(bin, evidence, floodDoc(evidence, asker('flood_idle', [], MAX_PER_STEP)), 'the flood');
  const cubeUnderSun = footprint(handle(handles, 'sun45', 'the flood'), handle(handles, 'cube', 'the flood'));
  const batches = Array.from({ length: NINE_AT + 1 }, (_, k) => Array.from({ length: k === EIGHT_AT ? 8 : k === NINE_AT ? 9 : 0 }, () => cubeUnderSun));
  const doc = DOC(61);
  const [shown, ran] = runShow(bin, scenarioOf(evidence, [doc], [showCall(doc, floodDoc(evidence, asker('flood', batches, MAX_PER_STEP))), logicCall(doc, ASKED_STEPS, { regions: true })]), 'the flood');
  presented(shown, 'the flood');
  expect(arr(ran!['traps'] ?? [], 'the flood: traps'), `the replay's one trap names the service and the count: ${show(ran!['traps'] ?? ran)}`)
    .toEqual([expect.objectContaining({ item: 'flood', step: NINE_AT, kind: 'services', service: SERVICE, count: 9 })]);
  const steps = showSteps(ran, NINE_AT + 1, 'the flood, whose replay ends at the step that trapped');
  const answers = answersAt(steps, EIGHT_AT + 1, 'flood', MAX_PER_STEP, 'the flood');
  expect(answers.length, `step ${EIGHT_AT + 1} reads an answer to each of step ${EIGHT_AT}'s 8 footprints`).toBe(8);
  none(answers.flatMap((a, i) => rectangleFailures(a, CUBE_SHADOW, 1e-9, `the answer to step ${EIGHT_AT}'s footprint ${i}`)), 'each of the 8 answers is the cube\'s shadow');
}, TIMEOUT);
