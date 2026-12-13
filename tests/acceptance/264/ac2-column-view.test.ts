import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, assetsOf, frameAt, framesOf, refusalOf, requireMetal, runGpu, show, useGpu, useTemp, view3dCall, writeJson,
} from './helpers.ts';
import { LEVEL_OP, LEVEL_SIZE, constantDoc, levelDoc, levelOperator, programAsset } from './fixtures.ts';
import { LEVEL, LEVELS_WRITES, NAN_ELEMENT, NAN_FROM, REFUSAL_WRITES, levelsProgram, refusalProgram } from './programs.ts';

const gpu = useGpu();
const temp = useTemp();
const DEFAULT = 0.75;

describe(`${AC[2]} an array input through the column view`, () => {
  it(`${AC[2]} an array no logic item writes, a count that differs, an array past 256 and a vec3 read as f32 are each refused before any frame, naming the input`, () => {
    requireMetal();
    const out = temp();
    const program = refusalProgram();
    const assets = assetsOf([programAsset(out, program)]);
    const cases: [string, string, string, number, string][] = [
      ['unwritten', 'brain.nothing', 'f32', 4, 'ref_unresolved'],
      ['miscounted', 'brain.four', 'f32', 5, 'bad_column'],
      ['oversized', 'brain.big', 'f32', 257, 'bad_column'],
      ['mistyped', 'brain.points', 'f32', 4, 'bad_column'],
    ];
    const calls = cases.map(([input, source, as, count]) => view3dCall({
      doc: writeJson(out, input, levelDoc(`refused-${input}`, levelOperator(input, source, as, count, 0), program, REFUSAL_WRITES)), size: LEVEL_SIZE, assets,
    }));
    const replies = runGpu(gpu(), out, calls, 'AC2 the refusals');
    const wrong: string[] = [];
    cases.forEach(([input, source, as, count, code], k) => {
      const r = refusalOf(replies[k]!, `AC2 ${source} read as ${as} × ${count}`);
      const path = `items/${LEVEL_OP}/params/inputs/${input}`;
      if (r.code !== code || !r.reason.includes(path) || 'frames' in r.raw) wrong.push(`${source} read as ${as} × ${count}: expected ${code} naming ${path} before any frame, got ${show(r.raw, 600)}`);
    });
    expect(wrong, wrong.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} a NaN element reads as the default and raises column.out_of_range at its first step, naming the operator, the element and the step`, () => {
    requireMetal();
    const out = temp();
    const program = levelsProgram();
    const assets = assetsOf([programAsset(out, program)]);
    const doc = writeJson(out, 'levels', levelDoc('levels-264', levelOperator('lv', 'brain.levels', 'f32', 4, DEFAULT, NAN_ELEMENT), program, LEVELS_WRITES));
    const replies = runGpu(gpu(), out, [
      view3dCall({ doc, size: LEVEL_SIZE, frames: NAN_FROM + 3, capture: [NAN_FROM - 1, NAN_FROM, NAN_FROM + 1], assets }),
      view3dCall({ doc: writeJson(out, 'at-level', constantDoc('at-level-264', LEVEL)), size: LEVEL_SIZE }),
      view3dCall({ doc: writeJson(out, 'at-default', constantDoc('at-default-264', DEFAULT)), size: LEVEL_SIZE }),
    ], 'AC2 the NaN element');
    const frames = framesOf(replies[0]!, 'AC2 the levels');
    const atLevel = frameAt(framesOf(replies[1]!, 'AC2 the level drawn as a constant'), 0, 'the level as a constant');
    const atDefault = frameAt(framesOf(replies[2]!, 'AC2 the default drawn as a constant'), 0, 'the default as a constant');
    const before = frameAt(frames, NAN_FROM - 1, 'the levels');
    const first = frameAt(frames, NAN_FROM, 'the levels');
    const after = frameAt(frames, NAN_FROM + 1, 'the levels');
    expect(before.hash, `step ${NAN_FROM - 1}: element ${NAN_ELEMENT} is ${LEVEL} and reads as written`).toBe(atLevel.hash);
    expect([first.hash, after.hash], `steps ${NAN_FROM} and ${NAN_FROM + 1}: element ${NAN_ELEMENT} is NaN and reads as the default ${DEFAULT}`).toEqual([atDefault.hash, atDefault.hash]);
    const raised = (f: typeof first) => f.issues.filter((i) => i['code'] === 'column.out_of_range');
    expect(raised(before), `step ${NAN_FROM - 1} raises nothing: ${show(before.issues)}`).toEqual([]);
    expect(raised(after), `step ${NAN_FROM + 1} raises nothing new: ${show(after.issues)}`).toEqual([]);
    const issue = raised(first);
    expect(issue.length, `step ${NAN_FROM} raises column.out_of_range once: ${show(first.issues)}`).toBe(1);
    expect(issue[0], `the issue names the operator, its input, element ${NAN_ELEMENT}, the NaN as null and step ${NAN_FROM}`).toMatchObject({
      severity: 'warning', ids: [LEVEL_OP], path: `items/${LEVEL_OP}/params/inputs/lv`, reader: LEVEL_OP, column: 'lv', row: NAN_ELEMENT, value: null, step: NAN_FROM,
    });
  }, TIMEOUT);
});
