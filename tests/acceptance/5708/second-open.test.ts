import { describe, expect, it } from 'vitest';
import { ID, opensCall, opensOf, payload, runGpu, scratch, useDeepGpu, writeJson } from './helpers.ts';

const bin = useDeepGpu();

describe(`${ID.noPipeline} the first frame wait of a document with an operator, in a fresh process`, () => {
  it(`${ID.noPipeline} the fresh open of a document with one operator makes its pipelines, and the second open with the same program makes none`, () => {
    const out = scratch();
    const [reply] = runGpu(bin(), out, [opensCall(writeJson(out, 'payload-0', payload(0)))], 'the first frame wait in a fresh deep-gpu process');
    const { fresh, same } = opensOf(reply, 'the first frame wait in a fresh process');
    console.log(`PROOF ${ID.noPipeline} fresh open ${fresh.pipelines} pipelines, second open ${same.pipelines}`);
    expect(fresh.pipelines, 'the fresh open makes the pipelines its document draws with').toBeGreaterThan(0);
    expect(same.pipelines, `the second open with the same program makes ${same.pipelines} pipelines`).toBe(0);
  }, 1_800_000);
});
