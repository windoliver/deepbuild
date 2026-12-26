import { availableParallelism, loadavg } from 'node:os';
import { beforeAll, describe, expect, it } from 'vitest';
import { judgeBudget } from './budget.ts';
import {
  AC, ARM, CHARACTER, LOWER_RATIOS, NO_LIMIT, POSED, RATIO, SAMPLING, TIMEOUT, armGlb, atRatio, characterGlb, crossJoint, dominantJoints, extentOf, firstRatio, inconclusive, levelOf, measuredErrors, numbersIn, replayed, reweighted,
  rigOf, runTool, triangleSet, type Asked, type Plant,
} from './helpers.ts';
import { brief, openWorld, plantTool, reading, runJob, storedOutput, type JobRun, type World } from './world.ts';

const DEFECTS = ['non_manifold_edges', 'non_manifold_vertices', 'inconsistent_edges', 'flipped_faces', 'degenerate_faces', 'boundary_edges'] as const;
const BUDGET_MS = 60_000;
const mesh = armGlb();
const input = rigOf(mesh);
const dominant = dominantJoints(input);
let w: World;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

async function failedOn(plant: Plant, asked: Asked, check = 'simplify.skin'): Promise<JobRun> {
  const run = await runJob(w, mesh, asked, await plantTool(w, plant));
  expect({ status: run.status, check: run.check }, `the job on ${plant}: ${brief(run)}`).toEqual({ status: 'failed', check });
  return run;
}

describe(`${AC[1]} the job's own check of a skinned level`, () => {
  it(`${AC[1]} aware at 10% is done with its posed error within the job's error, and ignore at the same ratio fails simplify.skin naming lod1 and the elbow, its higher posed error kept on the receipt`, async () => {
    const aware = await runJob(w, mesh, atRatio(RATIO, ARM.error));
    expect(aware.status, brief(aware)).toBe('done');
    const mine = measuredErrors(input, rigOf(storedOutput(w, aware, 'lods'), 'lod1'), POSED.bend);
    expect(Math.abs(reading(aware, 'lod1.posed_error') - mine.posed), `lod1.posed_error against ${mine.posed} measured here`).toBeLessThan(SAMPLING);
    expect(reading(aware, 'lod1.posed_error')).toBeLessThanOrEqual(ARM.error);

    const ignore = await runJob(w, mesh, atRatio(RATIO, ARM.error, 'ignore'));
    expect({ status: ignore.status, check: ignore.check }, brief(ignore)).toEqual({ status: 'failed', check: 'simplify.skin' });
    expect(ignore.reason).toContain('lod1');
    expect(ignore.reason).toContain('elbow');
    expect(reading(ignore, 'lod1.posed_error')).toBeGreaterThan(Math.max(ARM.error, reading(aware, 'lod1.posed_error')));
    expect(reading(ignore, 'lod1.bind_error')).toBeLessThan(ARM.error);
  }, TIMEOUT);

  it(`${AC[1]} the planted aware mode that skips the joint test reports 0 and fails on the recount, naming an edge it collapsed across the elbow`, async () => {
    const planted = firstRatio(LOWER_RATIOS, 'skips-joint-test collapsed no edge across the elbow', (ratio) => {
      const level = levelOf(runTool(mesh, atRatio(ratio, NO_LIMIT), 'skips-joint-test'));
      const crossed = crossJoint(level.log, dominant);
      return crossed.length ? { ratio, crossed, reported: level.row['cross_joint_collapses'] } : undefined;
    });
    expect(planted.reported, 'the plant\'s own count').toBe(0);
    const { reason } = await failedOn('skips-joint-test', atRatio(planted.ratio, NO_LIMIT));
    const said = numbersIn(reason);
    expect(planted.crossed.some(([v, onto]) => said.has(v) && said.has(onto)), `the reason names one of the ${planted.crossed.length} crossing edges, such as ${planted.crossed[0]!.join(' onto ')}: ${reason}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[1]} the planted tool whose log leaves a collapse out fails the replay, naming lod1`, async () => {
    const level = levelOf(runTool(mesh, atRatio(RATIO, NO_LIMIT), 'log-leaves-one-out'));
    expect(triangleSet(replayed(input.indices, level.log)), 'the short log\'s replay').not.toEqual(triangleSet(level.rig.indices));
    const { reason } = await failedOn('log-leaves-one-out', atRatio(RATIO, NO_LIMIT));
    expect(reason).toContain('lod1');
  }, TIMEOUT);

  it(`${AC[1]} the planted aware mode that measures only the bind pose passes a webbed level of its own and fails, naming lod1 and the elbow`, async () => {
    const errors = [ARM.error, ARM.error / 2, ARM.error / 3];
    const asked = firstRatio(LOWER_RATIOS, `bind-pose-only passed no level webbed past ${errors.join(', ')}`, (ratio) => errors.map((error) => atRatio(ratio, error)).find((a) => {
      const level = levelOf(runTool(mesh, a, 'bind-pose-only'));
      return Number(level.row['posed_error']) <= a.error && measuredErrors(input, level.rig, POSED.bend).posed > a.error + SAMPLING;
    }));
    const { reason } = await failedOn('bind-pose-only', asked);
    expect(reason).toContain('lod1');
    expect(reason).toContain('elbow');
  }, TIMEOUT);
});

describe(`${AC[2]} ${AC[3]} ${AC[5]} what a level may not change`, () => {
  it(`${AC[2]} the planted tool that writes lod1 a vertex buffer of its own fails, naming lod1`, async () => {
    expect((await failedOn('new-vertex-buffer', atRatio(RATIO, NO_LIMIT))).reason).toContain('lod1');
  }, TIMEOUT);

  it(`${AC[3]} the planted tool that requantizes weights fails, naming a vertex whose weights changed`, async () => {
    const changed = reweighted(levelOf(runTool(mesh, atRatio(RATIO, NO_LIMIT), 'requantizes-weights')).rig, input);
    expect(changed.length, 'kept vertices whose weights the plant changed').toBeGreaterThan(0);
    const run = await runJob(w, mesh, atRatio(RATIO, NO_LIMIT), await plantTool(w, 'requantizes-weights'));
    expect(run.status, brief(run)).toBe('failed');
    const named = [...run.reason.matchAll(/vert(?:ex|ices)\D{0,24}(\d+)/g)].map((m) => Number(m[1]));
    expect(named.some((v) => changed.includes(v)), `the reason names one of the ${changed.length} changed vertices, such as ${changed[0]}: ${run.reason}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[5]} three aware levels add no defect of geometry.shading to the arm's, and the planted level with a flipped triangle fails naming flipped_faces`, async () => {
    const clean = await runJob(w, mesh, { levels: [{ ratio: 0.5 }, { ratio: 0.2 }, { ratio: RATIO }], error: NO_LIMIT, skin: 'aware' });
    expect(clean.status, brief(clean)).toBe('done');
    for (const defect of DEFECTS) expect(reading(clean, `shading.output.${defect}`), `${defect} on the worst level against the input`).toBeLessThanOrEqual(reading(clean, `shading.input.${defect}`));
    const { reason } = await failedOn('flips-triangle', atRatio(RATIO, NO_LIMIT), 'simplify.shading');
    expect(reason).toContain('flipped_faces');
    expect(reason).toContain('lod1');
  }, TIMEOUT);
});

describe(`${AC[6]} the same bytes from the cache, and three levels of a full character in under a minute`, () => {
  it(`${AC[6]} the same arm with the same params again is a cache hit on the same bytes`, async () => {
    const asked = atRatio(RATIO, ARM.error);
    const first = await runJob(w, mesh, asked);
    const again = await runJob(w, mesh, asked);
    expect({ first: first.status, again: again.status, cache: again.receipt['cache'], outputs: again.outputs }, brief(again)).toEqual({ first: 'done', again: 'done', cache: 'hit', outputs: first.outputs });
    expect(Object.keys(first.outputs).sort()).toEqual(['collapses', 'lods', 'receipt']);
  }, TIMEOUT);

  it(`${AC[6]} an 87-joint, 40,000-triangle character's three levels with their posed errors finish in under 60 s`, async () => {
    const glb = characterGlb();
    const character = rigOf(glb);
    expect({ joints: character.jointNames.length, triangles: character.indices.length / 3 }, 'the character').toEqual(CHARACTER);
    const ratios = [0.5, 0.25, 0.1];
    const load = loadavg()[0]!;
    const from = performance.now();
    const run = await runJob(w, glb, { levels: ratios.map((ratio) => ({ ratio })), error: NO_LIMIT, skin: 'aware' });
    const ms = performance.now() - from;
    expect(run.status, brief(run)).toBe('done');
    const receipt = JSON.parse(storedOutput(w, run, 'receipt').toString('utf8')) as { levels: { posed_error: number; worst_joint: string }[] };
    expect(receipt.levels.length).toBe(ratios.length);
    receipt.levels.forEach((level, k) => {
      expect(character.jointNames, `lod${k + 1}'s worst joint`).toContain(level.worst_joint);
      expect(level.posed_error, `lod${k + 1}'s posed error, a fraction of ${extentOf(character).toFixed(2)} m`).toBeGreaterThan(0);
    });
    const budget = judgeBudget({ ms, load, cores: availableParallelism() }, BUDGET_MS);
    console.log(`${AC[6]}: ${budget.status}: ${budget.said}`);
    if (budget.status === 'INCONCLUSIVE') inconclusive(budget.said);
    expect(budget.status, budget.said).toBe('PASS');
  }, TIMEOUT);
});
