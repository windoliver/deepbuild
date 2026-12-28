import { describe, expect, it } from 'vitest';
import { answerOutputs, inconclusive, linuxImage, linuxMissing, request, runToolOnLinux, runToolOnce, sha256, toolFiles } from '../220/helpers.ts';
import { displayFormula, paramsOfParts, texTokens } from './formula.ts';
import { AC, TIMEOUT, judged, measured } from './helpers.ts';

const LIMIT_MS = 0.3;
const FORMULA = displayFormula(123, 456);

describe(`${AC[2]} a 100-token display formula is typeset under 0.3 ms p95, the same on macOS and x86_64 Linux`, () => {
  it(`${AC[2]} the 100-token display formula, each call a formula not set before, is typeset in the tool's process under 0.3 ms p95 by judgeLimit`, async () => {
    expect(texTokens(FORMULA).length, `the fixture is 100 tokens as TeX reads them: ${FORMULA}`).toBe(100);
    const files = await toolFiles();
    const readings = measured(['layout', files.entry]);
    await judged(LIMIT_MS, readings, 'the 100-token display formula, typeset(params) p95 per run');
  }, TIMEOUT);

  it(`${AC[2]} the 100-token display formula's SVG and probe have the same SHA-256 on this Mac and in a linux/amd64 container`, async () => {
    const files = await toolFiles();
    const req = request(paramsOfParts([FORMULA]));
    const macAnswer = await runToolOnce(files, req, 'this Mac');
    const mac = answerOutputs(macAnswer, 'this Mac');
    expect(mac.svg.length > 0 && typeof mac.probe['glyphs'] === 'number' && mac.probe['glyphs'] > 0, `this Mac typesets the formula: ${JSON.stringify(mac.probe).slice(0, 800)}`).toBe(true);
    const missing = linuxMissing();
    if (missing) inconclusive(missing);
    const linux = runToolOnLinux(files, req);
    if ('open' in linux) inconclusive(linux.open);
    const there = answerOutputs(linux.answer, `${linuxImage()} (linux/amd64)`);
    const probeBytes = (answer: typeof macAnswer) => Buffer.from(String(answer['outputs']['probe']), 'base64');
    expect(sha256(there.svg), `the SVG's SHA-256 in ${linuxImage()} (linux/amd64) is this Mac's, so every glyph sits in the same place`).toBe(sha256(mac.svg));
    expect(sha256(probeBytes(linux.answer)), `the probe's SHA-256 in ${linuxImage()} (linux/amd64) is this Mac's: ${JSON.stringify(there.probe).slice(0, 400)}`).toBe(sha256(probeBytes(macAnswer)));
  }, TIMEOUT);
});
