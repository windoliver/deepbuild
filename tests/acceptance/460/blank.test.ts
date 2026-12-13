import { expect, it } from 'vitest';
import { entryOf, report } from '../458/suite/helpers.ts';
import {
  AC, TIMEOUT, at, fixtureName, isObject, perceptualOracleBuilt, perceptualRow, perceptualWorld, reasonOf, rowOf, runOracleLane, show, studioPicture,
  toolResult, writeWorld, type JsonValue,
} from './helpers.ts';

const BLANK = fixtureName('blank-oracle');
const NUMBERS = ['score', 'flip', 'gmsd', 'delta_e', 'iou', 'crushed'];

function numbersIn(value: JsonValue | undefined, path: string): string[] {
  if (Array.isArray(value)) return value.flatMap((each, i) => numbersIn(each, `${path}[${i}]`));
  if (!isObject(value)) return [];
  return Object.entries(value).flatMap(([key, each]) => [
    ...(NUMBERS.includes(key) && each !== null && each !== undefined ? [`${path}.${key} = ${show(each, 80)}`] : []),
    ...numbersIn(each, `${path}.${key}`),
  ]);
}

it(`${AC[1]} a black final frame from a stub oracle runner makes its fixture BLOCKED by the blank guard with every other number voided, and the release report names the blank guard`, () => {
  const w = perceptualWorld();
  writeWorld(w, [perceptualRow(w, { slug: 'blank-oracle', perceptual: { pooling: 'subject', subject: 'subject' } })], {
    ours: { [BLANK]: studioPicture() },
    tool: { [BLANK]: studioPicture({ black: true, passes: { base_color: 0.5 } }) },
  }, { lights: false });
  perceptualOracleBuilt();
  const moment = at();
  const record = runOracleLane(w, { moment });
  const row = rowOf(record, BLANK);
  const tool = toolResult(record, BLANK);
  expect(tool['verdict'], `the tool's result: ${show(tool, 900)}`).toBe('BLOCKED');
  expect(reasonOf(tool)).toMatch(/^blank_guard: .+'s final frame is blank \(.+ of its pixels at luma 0\.06 or under\)/);
  expect(tool['comparisons'], 'the passes before the final frame are voided').toEqual([]);
  expect(tool['perceptual'], 'the final frame is voided').toBeNull();
  expect(tool['first_differs'], 'no pass is named as differing').toBeNull();
  expect(numbersIn(tool, 'tool'), 'no score or perceptual number is left in the result').toEqual([]);
  expect(row['verdict'], `the fixture's row: ${show(row, 600)}`).toBe('BLOCKED');
  expect(reasonOf(row)).toMatch(/^blank_guard/);

  const entry = entryOf(report(w, moment).report, BLANK);
  expect(entry['verdict'], `the release report's entry: ${show(entry, 600)}`).toBe('BLOCKED');
  expect(reasonOf(entry)).toMatch(/^blank_guard/);
}, TIMEOUT);
