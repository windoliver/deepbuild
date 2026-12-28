import { expect, it } from 'vitest';
import {
  AC, TIMEOUT, TOOL, WHITE_ROOM, comparisonOf, failsNaming, isObject, lightFixtures, none, oracleWorld, oursPlan, reasonOf, room, rowOf, runOracle, setPlan,
  toolPlan, toolRow, type Fault, type JsonObject,
} from './helpers.ts';

function whiteRoomRun(ours: number, tool: Fault, planted?: string): JsonObject {
  const w = oracleWorld([...lightFixtures(), room()], { [TOOL]: toolPlan('1.0', '1.0', { fixtures: { [WHITE_ROOM]: tool } }) });
  setPlan(w, 'ours', oursPlan({ [WHITE_ROOM]: { add: { base_color: ours } } }));
  return runOracle(w, planted);
}

function wallsReadOtherThan(record: JsonObject, realtime: string): string[] {
  const rows = Array.isArray(record['rows']) ? record['rows'] : [];
  const row = rows.find((r) => isObject(r) && r['fixture'] === WHITE_ROOM) as JsonObject | undefined;
  const tool = ((row?.['oracle'] as JsonObject | undefined)?.['tools'] as JsonObject | undefined)?.[TOOL] as JsonObject | undefined;
  const walls = (Array.isArray(tool?.['comparisons']) ? tool['comparisons'] : []).find((c) => isObject(c) && c['name'] === 'walls') as JsonObject | undefined;
  return walls?.['realtime'] === realtime ? [] : [`${WHITE_ROOM}: the walls comparison reads ${JSON.stringify(walls ?? null)}, not "${realtime}" in its real-time column`];
}

it(`${AC[11]} ours at 0.51 beside a real-time path at 0.50 reads "0.01 past the outside real-time path", and ours at 0.30 beside 0.10 reads "0.20 past"`, () => {
  const narrow = whiteRoomRun(0.51, { realtime: { add: { base_color: 0.5 } } });
  none(wallsReadOtherThan(narrow, '0.01 past the outside real-time path'), 'the narrow gap');
  expect(comparisonOf(rowOf(narrow, WHITE_ROOM), 'walls')['score'] as number, "ours against the tool's offline frame").toBeCloseTo(0.51, 6);
  none(wallsReadOtherThan(whiteRoomRun(0.3, { realtime: { add: { base_color: 0.1 } } }), '0.20 past the outside real-time path'), 'the wide gap');
}, TIMEOUT);

it(`${AC[11]} planted report_ours_only: a report that shows only our score fails, naming the fixture`, () => {
  failsNaming(wallsReadOtherThan(whiteRoomRun(0.51, { realtime: { add: { base_color: 0.5 } } }, 'report_ours_only'), '0.01 past the outside real-time path'), WHITE_ROOM, 'the planted report');
}, TIMEOUT);

it(`${AC[12]} a runner with no real-time renderer reads "no real-time reference" in that column, never 0`, () => {
  none(wallsReadOtherThan(whiteRoomRun(0, { realtime: null }), 'no real-time reference'), 'no real-time renderer');
}, TIMEOUT);

it(`${AC[12]} a run whose real-time and offline renderers used different effective settings is INCONCLUSIVE, naming the setting`, () => {
  const record = whiteRoomRun(0, { realtime: { effective: { bounces: 2 } } });
  expect(rowOf(record, WHITE_ROOM)['verdict']).toBe('INCONCLUSIVE');
  const tool = toolRow(record, 'white-room');
  expect(tool['verdict']).toBe('INCONCLUSIVE');
  expect(reasonOf(tool)).toMatch(/^renderers_differ/);
  expect(reasonOf(tool)).toContain('bounces');
}, TIMEOUT);
