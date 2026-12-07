import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, checkIssues, otherJointWorld, physics, prebuild, type Planted } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[4];
const NAMED = ['outputs/tie_speed/from', 'outputs/tie_speed/read'];

function refusalFailures(planted?: Planted): string[] {
  const kinds = ['fixed', 'ball'] as const;
  const replies = physics(kinds.map((k) => ({ call: 'check', world: otherJointWorld(k) })), planted);
  return kinds.flatMap((kind, i) => {
    const issues = checkIssues(replies[i]);
    if (typeof issues === 'string') return [`${kind}: ${issues}`];
    const hit = issues.some((x) => x.code === 'out_of_range' && NAMED.includes(x.path));
    return hit ? [] : [`${kind}: no out_of_range issue names ${NAMED.join(' or ')}; issues: ${JSON.stringify(issues.map((x) => x.raw)).slice(0, 600)}`];
  });
}

describe(`${ID} joint_velocity is refused on a joint other than a hinge or slider`, () => {
  it(`${ID} joint_velocity on a fixed joint and on a ball joint is refused at check with out_of_range, naming the output`, () => {
    const failures = refusalFailures();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} (planted: joint_velocity_on_any_joint) a backend accepting joint_velocity on any joint fails on both`, () => {
    const failures = refusalFailures('joint_velocity_on_any_joint');
    expect(['fixed', 'ball'].every((k) => failures.some((f) => f.startsWith(`${k}: no out_of_range issue`))), failures.join('\n')).toBe(true);
  }, TIMEOUT);
});
