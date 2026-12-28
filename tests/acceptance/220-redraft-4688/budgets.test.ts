import { spawnSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { afterAll, describe, expect, it } from 'vitest';
import {
  BASE, COLD_MS, CORES, ENTRY, GLYPHS, ID, RUN_TARGET_MS, SVG_BYTES, TOOL_DIR, WARM_MS, benchmark, checkAnswer, decide, fiveRuns, loadNow,
  pinLoad, requireFit, tool, unpinLoad, variants, type Answer,
} from './helpers.ts';

pinLoad();
afterAll(unpinLoad);
const bench = await benchmark();

// deadline: bounds each test (a warm-up and five runs, the cold ones a fresh node process each) so a hang fails instead of holding the lane
const TEST_MS = 5 * 60_000;
// deadline: bounds one cold typeset process so a hung tool fails its run instead of holding the lane
const PROCESS_MS = 120_000;

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

describe(`${ID} the typeset job's budgets on a 40-glyph formula`, () => {
  it(`${ID} a 40-glyph formula typesets in under 50 ms warm, and its SVG is under 64 KB`, async (ctx) => {
    const { typeset } = await tool();
    const first = checkAnswer(typeset({ source: BASE }), BASE);
    const bytes = Buffer.byteLength(first.svg, 'utf8');
    console.log(`${ID} the ${GLYPHS}-glyph formula's SVG is ${bytes} bytes`);
    expect(bytes, `the SVG of the ${GLYPHS}-glyph formula ${BASE} is under ${SVG_BYTES} bytes`).toBeLessThan(SVG_BYTES);
    expect(/<text[\s>]|<use[\s>]/.test(first.svg), 'the SVG draws outlines, no <text> and no <use>').toBe(false);
    expect(loadNow(), 'the one-minute load the judge can read is planted above the cores').toBeGreaterThan(CORES);

    requireFit(ctx, bench, 'the warm typeset');

    const fresh = variants();
    const next = (): string => {
      const step = fresh.next();
      if (step.done) expect.fail('the formula variants ran out');
      return step.value;
    };
    let probeMs = 0;
    for (let k = 0; k < 5; k++) {
      const source = next();
      const started = performance.now();
      const answer = typeset({ source });
      probeMs += performance.now() - started;
      checkAnswer(answer, source);
    }
    const reps = clamp(Math.ceil(RUN_TARGET_MS / Math.max(probeMs / 5, 0.01)), 5, 400);
    console.log(`${ID} warm: ${reps} formulas a run, none set before in this process`);

    const once = (): number => {
      const answers: [string, Answer][] = [];
      let spent = 0;
      for (let k = 0; k < reps; k++) {
        const source = next();
        const started = performance.now();
        const answer = typeset({ source });
        spent += performance.now() - started;
        answers.push([source, answer]);
      }
      for (const [source, answer] of answers) checkAnswer(answer, source);
      return spent / reps;
    };
    once();
    decide(ctx, bench, `warm typeset of a ${GLYPHS}-glyph formula, mean of ${reps} formulas a run`, WARM_MS, fiveRuns(bench, once));
    // deadline: the test's bound, so a hang fails instead of holding the lane
  }, TEST_MS);

  it(`${ID} a 40-glyph formula typesets in under 1 s cold, as a fresh run of the job tool`, (ctx) => {
    const request = JSON.stringify({ params: { source: BASE }, inputs: {} });
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'NODE_OPTIONS'));
    const cold = (): number => {
      const started = performance.now();
      // deadline: a hung tool process is killed and fails its run instead of holding the lane
      const run = spawnSync(process.execPath, [ENTRY], { cwd: TOOL_DIR, env, input: request, encoding: 'utf8', timeout: PROCESS_MS, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024 });
      const spent = performance.now() - started;
      expect(run.status, `node typeset.mjs exited ${String(run.status)} ${run.error?.message ?? ''}: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
      let outputs: { svg?: string; probe?: string } = {};
      try {
        outputs = (JSON.parse(run.stdout.trim()) as { outputs?: { svg?: string; probe?: string } }).outputs ?? {};
      } catch {
        expect.fail(`node typeset.mjs answered no JSON line: ${run.stdout.slice(0, 400)}`);
      }
      const text = (b64: string | undefined): string => Buffer.from(b64 ?? '', 'base64').toString('utf8');
      const { svg } = checkAnswer({ svg: text(outputs.svg), probe: text(outputs.probe) }, BASE);
      expect(Buffer.byteLength(svg, 'utf8'), 'the cold run\'s SVG is under the size budget too').toBeLessThan(SVG_BYTES);
      return spent;
    };
    cold();
    requireFit(ctx, bench, 'the cold typeset');
    const estimate = cold();
    const perRun = clamp(Math.ceil(RUN_TARGET_MS / Math.max(estimate, 1)), 1, 10);
    console.log(`${ID} cold: ${perRun} fresh processes a run`);
    const once = (): number => {
      let spent = 0;
      for (let k = 0; k < perRun; k++) spent += cold();
      return spent / perRun;
    };
    once();
    decide(ctx, bench, `cold typeset of a ${GLYPHS}-glyph formula, a fresh node typeset.mjs each, mean of ${perRun} a run`, COLD_MS, fiveRuns(bench, once));
    // deadline: the test's bound, so a hang fails instead of holding the lane
  }, TEST_MS);
});
