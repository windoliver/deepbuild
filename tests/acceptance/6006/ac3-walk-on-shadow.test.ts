import { describe, expect, it } from 'vitest';
import { one } from '../213/helpers.ts';
import {
  AC, DOC, NONE, TIMEOUT, answersAt, binOf, failsNaming, handle, lit, none, probeHandles, played, sceneDoc, shadeParams, useBuilds, useTemp,
  type JsonObject, type ShowPlanted, type Vec3,
} from './helpers.ts';
import { CUBE_EXTRA, cubeItems } from './fixtures.ts';
import { ASKER_WRITES, WALKER_WRITES, asker, walker } from './programs.ts';

const ID = AC[3];
useBuilds(['show']);
const temp = useTemp();

const STEPS = 100;
const POINTS: { at: Vec3; lit: boolean }[] = [{ at: [2, 0, 0.5], lit: false }, { at: [3.2, 0, 0.5], lit: true }, { at: [0.5, 0, 0.5], lit: true }];
const xAt = (k: number): number => 1.5 + k / 60;

function walkDoc(evidence: string, walk: { bytes: Buffer }, ask: { bytes: Buffer }): JsonObject {
  return sceneDoc(evidence, {
    title: 'Walk on the shadow', span: '2s', items: cubeItems(), extra: CUBE_EXTRA,
    logic: { walker: { program: walk, params: shadeParams(1, WALKER_WRITES) }, asker: { program: ask, params: shadeParams(3, ASKER_WRITES) } },
  });
}
function walk(planted?: ShowPlanted): string[] {
  const bin = binOf('show');
  const evidence = temp();
  const h = probeHandles(bin, evidence, walkDoc(evidence, asker('walk_probe', [], 1), asker('points_probe', [], 3)), 'the walk');
  const sun = handle(h, 'sun45', 'the walk');
  const cube = handle(h, 'cube', 'the walk');
  const ask = asker('three_points', [POINTS.map((p) => lit(sun, p.at))], 3);
  const run = played(bin, evidence, DOC(3), walkDoc(evidence, walker(sun), ask), STEPS, 'the walk', { regions: true, ...(planted ? { planted } : {}) });
  const out: string[] = [];
  const answers = answersAt(run.steps, 1, 'asker', 3, 'the three points');
  expect(answers.length, 'step 1 reads the answers to step 0\'s three lit requests').toBe(3);
  POINTS.forEach((p, i) => {
    const a = answers[i]!;
    const by = p.lit ? NONE : cube;
    if (a.refused !== 'none' || a.lit !== p.lit || a.by !== by) out.push(`lit at ${JSON.stringify(p.at)} under sun45 answers lit ${String(a.lit)} by ${a.by} (refused ${String(a.refused)}), want lit ${String(p.lit)} by ${p.lit ? 'none' : `cube (${cube})`}`);
  });
  for (let k = 1; k < STEPS; k++) {
    const s = run.steps[k]!;
    const asked = k - 1;
    const answer = one(s, 'walker.answer', 'the walk');
    const fallen = one(s, 'walker.fallen', 'the walk');
    const from = one(s, 'walker.fell_from', 'the walk');
    if (fallen === 1 && from <= 89) out.push(`the body falls at step ${k}, from the answer to step ${from} (x = ${xAt(from).toFixed(3)} m), but it stands through step 89 (x = 2.983 m)`);
    if (asked <= 89 && (answer !== 1 || (one(s, 'walker.by', 'the walk') >>> 0) !== cube)) out.push(`the answer to step ${asked}'s lit at the feet (x = ${xAt(asked).toFixed(3)} m) reads ${answer === 2 ? 'lit' : answer === 1 ? `shadowed by ${one(s, 'walker.by', 'the walk') >>> 0}` : 'nothing'}, want shadowed by cube`);
    if (asked === 91 && answer !== 2) out.push(`the answer to step 91's lit at the feet (x = 3.017 m) reads ${answer === 1 ? 'shadowed' : 'nothing'}, want lit`);
    if (k >= 92 && (fallen !== 1 || from < 90 || from > 91)) out.push(`at step ${k} the body ${fallen === 1 ? `fell from the answer to step ${from}` : 'still stands'}; it falls from the answer to step 91 (x = 3.017 m), or step 90's at the edge`);
  }
  return out;
}

describe(`${ID} lit answers whether a point sees the sun, and a piece holds a body only in shadow`, () => {
  it(`${ID} lit is false at (2, 0, 0.5) naming the cube and true at (3.2, 0, 0.5) and (0.5, 0, 0.5); the body walking +x from 1.5 m stands through step 89 and falls from the answer to step 91`, () => {
    none(walk(), 'the real service\'s lit answers and the walk');
  }, TIMEOUT);

  it(`${ID} a planted service that tests the cube's own floor square drops the body at step 0 and fails, naming the step`, () => {
    failsNaming(walk('shade_tests_own_floor_square'), [/the answer to step 0\b/], 'shade_tests_own_floor_square');
  }, TIMEOUT);
});
