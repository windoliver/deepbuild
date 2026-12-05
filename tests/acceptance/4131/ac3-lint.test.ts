import { describe, expect, it } from 'vitest';
import { AC, LINT_TIMEOUT, canvasLint } from './helpers.ts';

describe(`${AC[3]} the canvas lint passes the tree`, () => {
  it(`${AC[3]} node scripts/canvas-lint.mjs exits 0 and prints its PASS line`, () => {
    const run = canvasLint();
    expect(run.status, `node scripts/canvas-lint.mjs exits 0; its output:\n${run.output.slice(-8000)}`).toBe(0);
    expect(run.lines.some((l) => l.startsWith('PASS canvas-lint:')), `node scripts/canvas-lint.mjs prints a PASS line; its output:\n${run.output.slice(-8000)}`).toBe(true);
  }, LINT_TIMEOUT);
});
