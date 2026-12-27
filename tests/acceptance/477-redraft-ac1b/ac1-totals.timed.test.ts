import { describe, expect, it } from 'vitest';
import { useDir, useGpu } from '../178/helpers.ts';
import { TIMEOUT, requireMetal } from '../476/helpers.ts';
import { SECONDS, envelopeCall } from './fixtures.ts';
import { AC1, judgeOtherMacs, judgeTotals, recordReading, runEnvelope, takeReading, type Judged } from './helpers.ts';

const gpu = useGpu({ release: true });
const dir = useDir();

function expectPass(judged: Judged): void {
  console.log(`${AC1}: ${judged.status} ${judged.said}`);
  expect(judged.status, judged.said).toBe('PASS');
}

describe(`${AC1} the combined envelope with rays on, timed`, () => {
  it(`${AC1} on the reference Mac the scene holds the showpiece class's frame time and GPU memory over five 60 s runs full screen with rays on beside every other pass, and this Mac's reading is recorded`, () => {
    requireMetal();
    const reading = takeReading((pixels) => runEnvelope(gpu(), dir(), envelopeCall(dir(), pixels, { seconds: SECONDS })));
    const judged = judgeTotals(reading);
    recordReading(reading, judged);
    expectPass(judged);
  }, TIMEOUT);

  it(`${AC1} the runs on an M1 and an M3 are recorded as readings beside the reference Mac's`, () => {
    expectPass(judgeOtherMacs());
  });
});
