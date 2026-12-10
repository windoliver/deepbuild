import { describe, expect, it } from 'vitest';
import { THREE, acceptedText, namesOfThreeIn, runCanvasLint } from './helpers.ts';

const ID = '#4132.14f795e4';

describe(`${ID} the canvas lint prints no line for the three files`, () => {
  it(`${ID} node scripts/canvas-lint.mjs prints no line naming rows.rs, physics lib.rs or plot.rs, and lint/canvas/accepted.json holds none of them to silence it`, () => {
    const lint = runCanvasLint();
    expect(lint.lines.some((line) => /^(PASS|FAIL) canvas-lint: /.test(line)), `the lint ran to a verdict:\n${lint.lines.slice(-20).join('\n')}`).toBe(true);
    expect(lint.lines.filter((line) => THREE.some(({ file }) => line.includes(file))), 'lines the lint prints for the three files').toEqual([]);
    expect(namesOfThreeIn(acceptedText()), 'names of the three files or statics in lint/canvas/accepted.json').toEqual([]);
  }, 3_600_000);
});
