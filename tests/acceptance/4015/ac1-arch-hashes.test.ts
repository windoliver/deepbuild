import { expect, it } from 'vitest';
import { AC, READINGS, blocked, readReadings, tilde } from './helpers.ts';

it(`${AC[1]} the fields baked on arm64 and on x86_64 from the same tool tree have identical output hashes`, () => {
  const readings = readReadings();
  const arm = readings.filter((r) => r.arch === 'arm64');
  const x86 = readings.filter((r) => r.arch === 'x64');
  const pairs = arm.flatMap((a) => x86.filter((x) => x.tool_tree === a.tool_tree).map((x) => [a, x] as const));
  if (pairs.length === 0) {
    const had = readings.map((r) => `${r.platform}-${r.arch} at tool tree ${r.tool_tree}`).join(', ') || 'none';
    blocked(`${tilde(READINGS)} lacks an arm64 and an x86_64 reading of one tool tree (it holds ${had}); run ac1-sdf-bake.test.ts on each and copy the reading here`);
  }
  for (const [a, x] of pairs) {
    expect(x.hashes, `the ${x.platform}-x64 hashes equal the ${a.platform}-arm64 ones at tool tree ${a.tool_tree}`).toEqual(a.hashes);
    expect(Object.keys(a.hashes).sort(), 'both shapes were baked').toEqual(['box', 'sphere']);
  }
});
