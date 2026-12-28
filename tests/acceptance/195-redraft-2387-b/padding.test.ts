import { describe, expect, it } from 'vitest';
import { CELL, ID, PADDING, SIZE, runPacker, sha256 } from './helpers.ts';

type Verdict = { outcome: string; failures: { message: string }[] };
type Check = (spec: unknown) => Promise<Verdict>;

async function registeredChecks(): Promise<Map<string, Check>> {
  const checks = new Map<string, Check>();
  const plugin = (await import('../../../packages/jobs/asset-tools/index.ts')).default as (deep: unknown) => Promise<void>;
  await plugin({
    registerCheck: async (name: string, run: Check) => { checks.set(name, run); },
    registerJob: async () => undefined,
    registerJobTool: async () => undefined,
  });
  return checks;
}

async function paddingVerdict(env: Record<string, string>): Promise<{ verdict: Verdict; atlas: Buffer; index: Record<string, unknown> }> {
  const packed = runPacker(env);
  const check = (await registeredChecks()).get('atlas.pack.padding');
  expect(check, 'the asset-tools plug-in registers atlas.pack.padding').toBeDefined();
  const verdict = await check!({
    job: { params: { cell: [CELL, CELL], padding: PADDING, size: SIZE } },
    outputs: { atlas: packed.atlas.toString('base64'), index: packed.indexBytes.toString('base64') },
  });
  return { verdict, atlas: packed.atlas, index: packed.index };
}

describe(`${ID} atlas.pack's own padding check`, () => {
  it(`${ID} the packer's atlas passes atlas.pack.padding, and its index records the image's hash`, async () => {
    const { verdict, atlas, index } = await paddingVerdict({});
    expect(verdict.outcome, `every padding ring repeats its tile's edge: ${JSON.stringify(verdict.failures)}`).toBe('passed');
    expect(index.atlas, "the index records the atlas image's hash").toBe(sha256(atlas));
  });

  it(`${ID} a planted packer that leaves the padding empty fails atlas.pack.padding naming the first tile, door_open`, async () => {
    const { verdict, atlas, index } = await paddingVerdict({ DEEP_195_PLANT: 'atlas_padding_empty' });
    expect(index.atlas, "the planted packer's index records the hash of its own image").toBe(sha256(atlas));
    expect(verdict.outcome, 'the empty padding fails the check').toBe('failed');
    expect(verdict.failures[0]?.message, 'the failure names the first tile in index order').toMatch(/"door_open"/);
  });
});
