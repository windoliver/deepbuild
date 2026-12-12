import { expect, it } from 'vitest';
import { CRITERION, FORTY_GLYPHS, typesetInFreshTool } from './tool.ts';

const SVG_CEILING_BYTES = 64_000;

it(
  `${CRITERION} a 40-glyph formula typeset by typst-mitex writes an SVG under 64 KB`,
  async () => {
    const run = await typesetInFreshTool([FORTY_GLYPHS]);
    expect(run.status, run.told).toBe(0);
    const answer = run.answers[0];
    expect(answer, run.told).toBeDefined();
    if (!answer) return;
    expect(answer.probe['issues'], `the probe raises no issue: ${JSON.stringify(answer.probe)}`).toEqual([]);
    expect(answer.probe['glyphs'], `the formula is the 40-glyph one: ${FORTY_GLYPHS}`).toBe(40);
    expect(answer.svg.startsWith('<svg'), `the output is an SVG: ${answer.svg.slice(0, 200)}`).toBe(true);
    const bytes = Buffer.byteLength(answer.svg, 'utf8');
    expect(bytes, `the SVG of ${FORTY_GLYPHS} is ${bytes} bytes`).toBeLessThan(SVG_CEILING_BYTES);
  },
  // deadline: one cold tool process answers in about a second; a hung tool fails the test instead of holding the lane
  90_000,
);
