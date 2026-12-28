import { describe, it } from 'vitest';
import { AC, TIMEOUT, exportRamp, hdrDeliveryFailures, none, useBinary, useTemp } from './helpers.ts';

const deepShow = useBinary('deep-show');
const temp = useTemp('3967-ac1');

describe(`${AC[1]} the ramp from 0 to 1,000 cd/m² exported as 10-bit HEVC PQ and HLG`, () => {
  it(`${AC[1]} bt2020_pq is tagged nclx 9-16-9 with BT.2020 mdcv and the ramp's clli, and ffmpeg decodes all 32 patches within ±2 10-bit codes of ST 2084`, () => {
    const e = exportRamp(deepShow(), temp(), 'pq', { codec: 'hevc', color: 'bt2020_pq', bit_depth: 10 });
    none(hdrDeliveryFailures(e, 'bt2020_pq'), 'the bt2020_pq delivery');
  }, TIMEOUT);

  it(`${AC[1]} bt2020_hlg is tagged nclx 9-18-9 and ffmpeg decodes all 32 patches within ±2 10-bit codes of BT.2100 HLG at 1,000 cd/m²`, () => {
    const e = exportRamp(deepShow(), temp(), 'hlg', { codec: 'hevc', color: 'bt2020_hlg', bit_depth: 10 });
    none(hdrDeliveryFailures(e, 'bt2020_hlg'), 'the bt2020_hlg delivery');
  }, TIMEOUT);
});
