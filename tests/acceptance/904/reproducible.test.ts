import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, DOC, SHARE, TIMEOUT, indexOf, lampDoc, receiptOf, runCalls, shareExport, sharePng, useRun, type Codec } from './helpers.ts';

const run = useRun();

describe(`${AC[9]} exporting the same revision twice gives byte-identical index.html and share.png`, () => {
  it(`${AC[9]} two web exports and two page exports of one revision, in two runs, write byte-identical index.html and share.png per codec`, () => {
    const outs = [run.dir(), run.dir()];
    for (const [k, dir] of outs.entries()) {
      const replies = runCalls(run.bin(), run.dir(), [lampDoc()], [shareExport('web', DOC.lamp, join(dir, 'web'), SHARE), shareExport('page', DOC.lamp, join(dir, 'page'), SHARE)], `the lamp's exports, run ${k + 1}`);
      receiptOf('web', replies[0], `run ${k + 1}: the web export`);
      receiptOf('page', replies[1], `run ${k + 1}: the page export`);
    }
    for (const codec of ['web', 'page'] as Codec[]) {
      const [a, b] = outs.map((d, k) => ({ index: indexOf(join(d, codec), `run ${k + 1}: ${codec}`), still: sharePng(join(d, codec), `run ${k + 1}: ${codec}`) }));
      expect(b!.index.equals(a!.index), `${codec}: index.html is byte-identical across the two exports (${a!.index.length} and ${b!.index.length} bytes)`).toBe(true);
      expect(b!.still.sha256, `${codec}: share.png is byte-identical across the two exports`).toBe(a!.still.sha256);
    }
  }, TIMEOUT);
});
