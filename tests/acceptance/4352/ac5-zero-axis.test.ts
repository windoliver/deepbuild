import { describe, expect, it } from 'vitest';
import { AC, B_REST, TIMEOUT, checkIssues, pairWorld, prebuild, type Vec3 } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[5];
const ZERO: Vec3 = [0, 0, 0];
const CASES = (['hinge', 'slider'] as const).flatMap((kind) => (['frame_a', 'frame_b'] as const).map((frame) => ({ kind, frame })));

describe(`${ID} a hinge or slider with a zero-length axis is refused at check`, () => {
  it(`${ID} a hinge or a slider with frame_a.axis [0, 0, 0] or frame_b.axis [0, 0, 0] is refused with out_of_range, naming the field`, () => {
    const failures = CASES.flatMap(({ kind, frame }) => {
      const world = pairWorld({ kind, bRot: B_REST, ...(frame === 'frame_a' ? { axisA: ZERO } : { axisB: ZERO }) });
      const { problem, issues } = checkIssues(world);
      if (problem) return [`${kind} ${frame}.axis: ${problem}`];
      const hit = issues.some((i) => i['code'] === 'out_of_range' && i['path'] === `joints/pin/${frame}/axis`);
      return hit ? [] : [`${kind} with ${frame}.axis [0, 0, 0]: the check raises no out_of_range at joints/pin/${frame}/axis; its issues are ${JSON.stringify(issues).slice(0, 400)}`];
    });
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
