import { describe, it } from 'vitest';
import { DOC, TIMEOUT, binOf, failsNaming, none, useBuilds, useTemp } from '../213/helpers.ts';
import {
  CAPSULE_SWEEP, CRITERIA, PLANTED, RAY_DOWN_ONTO_BALL, everyStep, everyStepWrites, bytesOf, firstDifferingByte, galleryRequests, galleryScene,
  probeGalleryHandle, runLogic, syncParams, type RunOptions,
} from './helpers.ts';

const ID = CRITERIA[4];
useBuilds(['show']);
const temp = useTemp();

const STEPS = 40;
const ITEMS = ['left', 'right'] as const;
const NAMES = ['the ray down onto the ball', 'the capsule sweep down onto the ball'];

function determinismFailures(o: RunOptions, what: string): string[] {
  const bin = binOf('show');
  const evidence = temp();
  const all = galleryRequests(probeGalleryHandle(bin, evidence, what).world);
  const requests = [all[RAY_DOWN_ONTO_BALL]!, all[CAPSULE_SWEEP]!];
  const program = everyStep(requests, 'ball');
  const scene = galleryScene(evidence, Object.fromEntries(ITEMS.map((id) => [id, { program, params: syncParams(requests.length, { writes: everyStepWrites(requests.length), budget: { fuel: 4_000_000 } }) }])));
  const { steps } = runLogic(bin, evidence, DOC(41), scene, STEPS, what, { threads: 2, itemOrder: 'concurrent', ...o });
  const fails: string[] = [];
  steps.forEach((s, k) => {
    const at = firstDifferingByte(bytesOf(s, 'left.seen', what), bytesOf(s, 'right.seen', what));
    if (at >= 0) fails.push(`step ${k}: left and right asked the same queries of the same step and read different bytes, first in ${NAMES[Math.floor(at / 520)]} byte ${at % 520}`);
  });
  return fails;
}

describe(`${ID} two logic items asking the same synchronous queries in one step read the same bytes; a service reading live physics memory fails that`, () => {
  it(`${ID} with the real service the two concurrent items read identical bytes at every step`, () => {
    none(determinismFailures({}, 'the real service'), 'two concurrent items\' synchronous answers');
  }, TIMEOUT);

  it(`${ID} (planted ${PLANTED}) a service answering from the live world, which steps on while the step's items run, gives the two concurrent items different bytes and fails, naming the step`, () => {
    failsNaming(determinismFailures({ planted: PLANTED }, `the planted ${PLANTED}`), [/step \d+: left and right/], `the planted ${PLANTED}`);
  }, TIMEOUT);
});
