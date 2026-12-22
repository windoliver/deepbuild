import { join } from 'node:path';
import { expect, it } from 'vitest';
import { CORRIDOR, CORRIDOR_PLAY } from '../../../packages/jobs/train/fixture.ts';
import { AC, REPO, TIMEOUT, TOOL, TOOL_FOLDER, TYRE, besideRoad, none, registeredTools, toolAtBase, train, trainingFaults } from './helpers.ts';

const STEPS = 400;
const lesson = { ...besideRoad(CORRIDOR), play: CORRIDOR_PLAY, reward: 'won', steps: STEPS, seed: 1 };

it(`${AC[1]} the train job's tool, registered as ${TOOL}, trains its corridor beside a world that holds a car with tyres`, async () => {
  expect(await registeredTools(), 'the tool the train job registers').toEqual([TOOL]);
  none(trainingFaults(train(join(REPO, TOOL_FOLDER), lesson), STEPS), 'a policy trained beside a car with tyres');
}, TIMEOUT);

it(`${AC[1]} planted: the tool as it was at the base commit refuses the same piece at the car's tyre, with unknown_field`, () => {
  const [fault] = trainingFaults(train(toolAtBase(), lesson), STEPS);
  expect(fault, "the base's tool is caught").toMatch(/unknown_field/);
  expect(fault).toContain(TYRE);
}, TIMEOUT);
