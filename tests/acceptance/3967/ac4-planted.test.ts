import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, decodeLinear, exportRamp, hdrDeliveryFailures, hdrVideo, highlightFailures, useBinary, useTemp } from './helpers.ts';

const deepShow = useBinary('deep-show');
const temp = useTemp('3967-ac4');

describe(`${AC[4]} the planted tag writer and the planted clamping decoder fail criteria 1 and 2`, () => {
  it(`${AC[4]} planted hdr_tags_bt709: the bt2020_pq export fails with export.color_tag_mismatch, expected 9-16-9 and actual 1-1-1, leaving nothing at out`, () => {
    const e = exportRamp(deepShow(), temp(), 'pq-planted', { codec: 'hevc', color: 'bt2020_pq', bit_depth: 10 }, 'hdr_tags_bt709');
    const said = JSON.stringify(e.reply);
    expect([e.reply['outcome'], e.reply['code']], `the planted export's reply: ${said.slice(0, 1500)}`).toEqual(['failed', 'export.color_tag_mismatch']);
    expect(e.reply['expected'], `the refusal's expected tags: ${said.slice(0, 1500)}`).toEqual({ primaries: 9, transfer: 16, matrix: 9 });
    expect(e.reply['actual'], `the refusal's actual tags: ${said.slice(0, 1500)}`).toEqual({ primaries: 1, transfer: 1, matrix: 1 });
    expect(existsSync(e.out), 'the refused export leaves nothing at out').toBe(false);
    expect(hdrDeliveryFailures(e, 'bt2020_pq').length, 'criterion 1 fails on the planted export').toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC[4]} planted hdr_video_clamps: the PQ and HLG videos decode with their 1,000 cd/m² band at no more than 1.0, failing criterion 2`, () => {
    for (const input of ['pq', 'hlg'] as const) {
      const dir = temp();
      const decoded = decodeLinear(deepShow(), dir, hdrVideo(dir, input), `${input}-planted`, 'hdr_video_clamps');
      expect(typeof decoded, `the planted decoder decodes the ${input} video: ${String(decoded)}`).toBe('object');
      const failures = highlightFailures(decoded, input);
      expect(failures.some((f) => /1000 cd\/m² band reads/.test(f)), `criterion 2 fails on the planted ${input} decode, naming the highlight band; failures: ${failures.join(' | ') || 'none'}`).toBe(true);
    }
  }, TIMEOUT);
});
