import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { useBinary, useTemp } from '../499/video/helpers.ts';
import { answered, importCall, scenario, sha256, showRun, type JsonObject } from '../1488/helpers.ts';
import { GAMMA_SIDE, PLANT, assetImage, gammaPng, intakeOf, pixelFailures } from './helpers.ts';

const showBin = useBinary('deep-show');
const temp = useTemp('2380-gamma');
// deadline: one deep-show run of two small imports, far under an hour even on a loaded machine
const TIMEOUT = 3_600_000;
const GREY = (): { expected: [number, number, number]; stored: [number, number, number] } => ({ expected: [188, 188, 188], stored: [128, 128, 128] });

function gammaRun(planted?: string): { linear: JsonObject; kept: JsonObject; files: string[]; evidence: string } {
  const dir = temp();
  const files = [join(dir, 'gamma-1.0.png'), join(dir, 'gamma-0.45455.png')];
  writeFileSync(files[0]!, gammaPng(1));
  writeFileSync(files[1]!, gammaPng(0.45455));
  const evidence = join(dir, 'evidence');
  const [linear, kept] = answered(showRun(showBin(), scenario(evidence, files.map(importCall), planted)), `${planted ? `planted ${planted}: ` : ''}the intakes of the gamma 1.0 and gamma 0.45455 PNGs`) as [JsonObject, JsonObject];
  return { linear, kept, files, evidence };
}

describe('AC3 #2380.a483fcd4 a PNG\'s gamma with no profile applied at intake', () => {
  it('AC3 #2380.a483fcd4 a PNG with a gamma of 1.0 and no profile whose pixels are 128 converts to pixels of 188 within one code, and a PNG with a gamma of 0.45455 keeps its bytes', () => {
    const r = gammaRun();
    const linear = intakeOf(r.linear, r.evidence, r.files[0]!, 'the gamma 1.0 PNG');
    const img = assetImage(linear, 'the gamma 1.0 PNG\'s asset');
    expect([img.width, img.height], `the converted PNG keeps the fixture's ${GAMMA_SIDE} × ${GAMMA_SIDE}`).toEqual([GAMMA_SIDE, GAMMA_SIDE]);
    const failures = pixelFailures(img, GREY, 'the gamma 1.0 PNG\'s asset');
    expect(failures, failures.slice(0, 6).join(' | ')).toEqual([]);
    const kept = intakeOf(r.kept, r.evidence, r.files[1]!, 'the gamma 0.45455 PNG');
    expect(kept.sha, 'the gamma 0.45455 PNG keeps its bytes: the asset is the file, by its SHA-256').toBe(sha256(readFileSync(r.files[1]!)));
    console.log(`AC3 #2380.a483fcd4 gamma 1.0: ${linear.sha}; gamma 0.45455 kept as ${kept.sha}`);
  }, TIMEOUT);

  it('AC3 #2380.a483fcd4 planted intake_ignores_gamma leaves the gamma 1.0 PNG at 128 and fails, naming the pixel', () => {
    const r = gammaRun(PLANT.ignoresGamma);
    const linear = intakeOf(r.linear, r.evidence, r.files[0]!, `planted ${PLANT.ignoresGamma}: the gamma 1.0 PNG`);
    const failures = pixelFailures(assetImage(linear, `planted ${PLANT.ignoresGamma}`), GREY, `planted ${PLANT.ignoresGamma}: the gamma 1.0 PNG's asset`);
    const named = failures.filter((f) => f.includes('the pixel (0, 0) is (128, 128, 128)') && f.includes('(188, 188, 188)'));
    expect(named.length, `the check fails on the plant at the pixel (0, 0), naming 128 and 188: ${failures.slice(0, 4).join(' | ') || 'no failure'}`).toBe(1);
    console.log(`AC3 #2380.a483fcd4 planted ${PLANT.ignoresGamma} fails as it should: ${named[0]}`);
  }, TIMEOUT);
});
