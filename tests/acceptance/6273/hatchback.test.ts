import { beforeAll, expect, it } from 'vitest';
import { carGlb, RECIPE } from '../1616/car.ts';
import { GAME, Jobs, plannedJobs } from './chain.ts';
import { AC, NEW } from './helpers.ts';

const SNAP = 'parts.snap';
let jobs: Jobs;
beforeAll(async () => { jobs = await Jobs.load(); });

it(`${AC[3]} the game package registers no ${SNAP}, and asset.game plans none for the hatchback and simplifies it on ${NEW}`, () => {
  expect([...jobs.registered(GAME).jobs.keys()]).not.toContain(SNAP);
  const planned = plannedJobs(jobs.plan(RECIPE, carGlb()));
  expect(planned.map(({ kind }) => kind)).not.toContain(SNAP);
  expect([...new Set(planned.filter(({ kind }) => kind === 'simplify').map(({ tool }) => tool))]).toEqual([NEW]);
});

it(`${AC[3]} the hatchback goes through asset.game with no ${SNAP} step: each step and the delivered set pass their output checks`, async () => {
  const delivered = await jobs.recipe(RECIPE, carGlb());
  const steps = [...jobs.steps.values()];
  expect(steps.map(({ kind }) => kind)).toContain('simplify');
  expect(steps.map(({ kind }) => kind)).not.toContain(SNAP);
  expect([...steps, delivered].flatMap(({ kind, tool, findings }) => findings.map((f) => `${kind} on ${tool}: ${f}`))).toEqual([]);
  expect(Object.keys(delivered.outputs).sort()).toEqual(['asset', 'set']);
});
