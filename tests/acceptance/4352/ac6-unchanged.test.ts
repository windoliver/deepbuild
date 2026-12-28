import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, bakeDigest, equalAxesWorlds, fixturesOf, kitCall, kitReport, physics, prebuild, unequalAxes, wasm32, type JsonObject } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[6];
const MERGE_BASE = {
  'hinge_limit': { stepHashes: 'ad88fb7405d2befcee030aeb53af7f2362555467d9b8a87769c4649cb693eff1', bakeBytes: '709b9750c5da30326062a9d7810cfc1fcbe64caad6abdbf83d346ed8be80cbf9' },
  'slider_limit': { stepHashes: 'a1b54ce3de9ee0f8575cace2286bafd27d76fbe81e7f5e7fc7416728fe86d069', bakeBytes: 'b00b3ff527a9bf7a1260e8cd8df0066163f3cbf5fe5367f9ca834e2a00a28ea0' },
  'hinge_motor': { stepHashes: '93d7b1b0a8622094522476ad8d880550328121bb2b6804f7ff7fb215b71a0b4a', bakeBytes: '0761db51d576f45c8be0a20cbb03b8a5b668c6abb3b266e7ec2270f6138f9f6b' },
  'bar_period': { stepHashes: '1e2e63ed8d2f3c235053ec87e80973c6973829e826ae689b5b535e6e1c4c69ec', bakeBytes: 'b6e0d4879efc0b6662483bc4492f8717c9637728e94c60173bd5310502c2e407' },
  'bar_period_centre': { stepHashes: '3dc426c4fbc4684f70e3034f9a45564a5c41174613dc10508089cbb7a62f45d0', bakeBytes: '6dad728629eb557c5b3aa655d2fee61e9709e92a3874121954ac3c0518abca12' },
  'vehicle_beam': { stepHashes: '02a00e561b6b803b6b35363536c7bec9595be8538b1ef63bef71ab6e5bdaf262', bakeBytes: '85576bce47edd4d70381848ebc1c55689519d6fe64710f92cb36eaaecfe3a47f' },
  'articulated/hinge_limit': { stepHashes: '958cf0b5ae46e63b16cbdd728d9805d1115e768df56bddd1c8992c71c280eea4', bakeBytes: '621fd17719574944b31d66ba51eb84c77e6c0fd560cc771869943ad64732b66d' },
  'articulated/hinge_motor': { stepHashes: '2c1b2b1f5b1c57d5523b44a7147ce6e72d6b6343263ccf9c0505d41a50594171', bakeBytes: 'f1759fe2907f9985c1c6d5b2f8480def51f0de3a2fc50b9c46a765ea53387777' },
} as const;
const NEW_FIXTURES = ['frames/hinge', 'frames/slider', 'articulated/frames/hinge', 'articulated/frames/slider', 'articulated/frames/robot'] as const;

function newFixtureFailures(replies: JsonObject[], target: string): string[] {
  const fixtures = fixturesOf(replies[0]!, `behavior_fixtures on ${target}`);
  const kit = kitReport(replies[1]!, `behavior_kit on ${target}`);
  return NEW_FIXTURES.flatMap((name) => {
    const data = fixtures.filter((f) => f.name === name);
    const rows = kit.results.filter((r) => r.fixture === name);
    if (data.length !== 1 || rows.length !== 1) return [`${target} ${name}: the kit holds ${data.length} fixtures and ${rows.length} results of that name, not one each`];
    return [
      ...(unequalAxes(data[0]!.world).length > 0 ? [] : [`${target} ${name}: no hinge or slider of its world writes frame_b.axis apart from frame_a.axis`]),
      ...(name.startsWith('articulated/') && !data[0]!.caps.includes('articulations') ? [`${target} ${name}: its caps don't name articulations`] : []),
      ...(rows[0]!.result === 'pass' ? [] : [`${target} ${name}: reads ${rows[0]!.result}, not pass: ${rows[0]!.what}`]),
    ];
  });
}

describe(`${ID} worlds whose joints have equal frame axes keep the merge base's bytes, and the new fixtures pass on both targets`, () => {
  it(`${ID} every equal-axes hinge and slider world of the behavior kit bakes the merge base's step hashes and bake bytes, and the kit's fixtures with distinct frame_a.axis and frame_b.axis, separate, articulated and imported, pass on macOS arm64 and wasm32`, () => {
    const unchanged = equalAxesWorlds().flatMap((w) => {
      if (unequalAxes(w.world).length > 0) return [`${w.name}: its world writes frame_b.axis apart from frame_a.axis`];
      const want = MERGE_BASE[w.name as keyof typeof MERGE_BASE];
      if (!want) return [`${w.name}: no merge-base reading`];
      const got = bakeDigest(w);
      if (got.problem) return [`${w.name}: ${got.problem}`];
      return [
        ...(got.stepHashes === want.stepHashes ? [] : [`${w.name}: its step hashes digest to ${got.stepHashes}, not the merge base's ${want.stepHashes}`]),
        ...(got.bakeBytes === want.bakeBytes ? [] : [`${w.name}: its bake bytes digest to ${got.bakeBytes}, not the merge base's ${want.bakeBytes}`]),
      ];
    });
    const calls = [{ call: 'behavior_fixtures' }, kitCall()];
    const failures = [...unchanged, ...newFixtureFailures(physics(calls), 'aarch64-apple-darwin'), ...newFixtureFailures(wasm32(calls), 'wasm32-unknown-unknown')];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
