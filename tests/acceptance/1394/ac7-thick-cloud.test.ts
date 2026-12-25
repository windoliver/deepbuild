import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLOUD, thickCloudDoc } from './fixtures.ts';
import {
  AC, EVIDENCE, TIMEOUT, arr, finalCall, firstFrame, idsOf, liveCall, luminance, mediaOf, num, obj, pictureOf, requireMetal, runWithRays, sub, useDir, useGpu, writeJson,
} from './helpers.ts';
import { meanLog2 } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const SAMPLES = 256;
const LIMIT = 0.33;

describe(`${AC[7]} the thick cloud's reading`, () => {
  it(`${AC[7]} a cloud of optical depth 18, live at one scatter and in a final at many, is recorded with its exposure gap to final.match's limit, both of one medium by its hash`, () => {
    requireMetal();
    const out = dir(); const doc = writeJson(out, 'cloud', thickCloudDoc());
    const [live, final] = runWithRays(gpu(), out, [liveCall({ doc, size: CLOUD.size }), finalCall({ doc, size: CLOUD.size, samples: SAMPLES, bounces: 128, store: sub(out, 'store') })]);
    const a = firstFrame(live!, 'the live cloud'); const b = firstFrame(final!, 'the cloud\'s final'); const receipt = obj(obj(final!['receipt'], 'the final\'s receipt')['final'], 'receipt.final');
    const pictures = [pictureOf(out, a['linear'], CLOUD.size, 'the live cloud'), pictureOf(out, b['linear'], CLOUD.size, 'the cloud\'s final')] as const; const ids = idsOf(out, a, 'the live cloud');
    pictures.forEach((p, k) => {
      let open = 0; let lit = 0;
      for (let y = 0; y < CLOUD.size[1]; y++) for (let x = 0; x < CLOUD.size[0]; x++) if (ids(x, y) === null) { open += 1; if (luminance(p(x, y)) > 1e-3) lit += 1; }
      expect(open, 'the cloud fills over half the frame').toBeGreaterThan((CLOUD.size[0] * CLOUD.size[1]) / 2);
      expect(lit / open, `the share of the cloud's pixels lit ${k ? 'in the final' : 'live'}, before a black sky`).toBeGreaterThan(0.9);
    });
    const media = [mediaOf(obj(a['volumes'], 'the live volumes')['media'], 'layer', 'live'), mediaOf(receipt['media'], 'layer', 'the final')] as const;
    expect(media[1], 'live and the final read one medium').toEqual(media[0]);
    const matched = arr(receipt['match'], 'final.match').map((m, i) => num(obj(m, `final.match[${i}]`)['ev'], `final.match[${i}].ev`));
    expect(matched.length, 'final.match read the frame').toBeGreaterThan(0);
    const [liveLog, finalLog] = pictures.map((p) => meanLog2(p, CLOUD.size)) as [number, number]; const ev = finalLog - liveLog;
    expect(Math.abs(matched[0]! - ev), `final.match reads ${matched[0]} EV, the pictures ${ev}`).toBeLessThan(0.01);
    const reading = {
      criterion: '#1394.706e6f3e', optical_depth: (CLOUD.top - CLOUD.bottom) * CLOUD.sigma, samples: SAMPLES, medium: media[0].hash, majorant: media[0].majorant,
      live_mean_log2: liveLog, final_mean_log2: finalLog, ev, match_limit_ev: LIMIT, past_limit_ev: Math.abs(ev) - LIMIT,
    };
    for (const [k, v] of Object.entries(reading)) if (typeof v === 'number') expect(Number.isFinite(v), `the reading's ${k} is finite`).toBe(true);
    mkdirSync(EVIDENCE, { recursive: true });
    writeFileSync(join(EVIDENCE, 'thick-cloud.json'), `${JSON.stringify(reading, null, 2)}\n`);
    console.log(`${AC[7]} ${JSON.stringify(reading)}`);
  }, TIMEOUT);
});
