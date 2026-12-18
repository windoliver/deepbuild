import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };
type Benchmark = { judgeMachine: (machine: Json) => { status: string; reason?: string } };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const RECORD = 'docs/spikes/1477/record.json';
const AC1 = '#4851.e70900da';
const ROWS = 100_000;
const COLUMNS = 8;
const WINDOW = [1200, 700];
const GPUI_COMPONENT_RAW: JsonObject = {
  p50_ms: 2.259209,
  p95_ms: 2.3981250000000003,
  p99_ms: 2.450583,
  allocations_per_frame: 5668.051201671891,
  cpu_ms_per_frame: 3.1557774294670846,
  working_set_bytes: 232440816,
  data_bytes: 39911120,
};
const REFERENCE_MAC_AT_NOMINAL: JsonObject = {
  model: 'Mac15,7',
  chip: 'Apple M3 Pro',
  memoryBytes: 38654705664,
  power: 'ac',
  lowPowerMode: false,
  thermalState: 'nominal',
  macosBuild: '25G241',
};

const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const shown = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 600);
const tableOf = (reading: JsonObject): string => (typeof reading['table'] === 'string' ? reading['table'].trim() : '');
const namesGpuiComponent = (table: string): boolean => /gpui-component/.test(table);
const namesGpuiComponentsDataTable = (table: string): boolean => namesGpuiComponent(table) && /DataTable/.test(table);
const namesAnotherTable = (table: string): boolean => /table/i.test(table) && !namesGpuiComponent(table) && !/DataTable/.test(table);

async function judgeMachine(machine: Json): Promise<{ status: string; reason?: string }> {
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  return bench.judgeMachine(machine);
}

function readCommittedRecord(): JsonObject {
  const record = JSON.parse(readFileSync(join(REPO, RECORD), 'utf8')) as Json;
  if (!isObject(record)) throw new Error(`${RECORD} is not a JSON object`);
  return record;
}

function kitReadingProblems(reading: JsonObject, what: string): string[] {
  const out: string[] = [];
  if (tableOf(reading) === '') out.push(`${what} doesn't say which table it timed: its table is ${shown(reading['table'])}`);
  if (reading['arm'] !== 'kit') out.push(`${what} is lists_1477's ${shown(reading['arm'])} arm, not its kit arm`);
  if (reading['status'] !== 'measured') out.push(`${what} reads ${shown(reading['status'])}, not measured`);
  if (shown(reading['window']) !== shown(WINDOW)) out.push(`${what} ran in a ${shown(reading['window'])} window, not the real ${WINDOW.join(' × ')} window`);
  if (typeof reading['frames'] !== 'number' || !(reading['frames'] > 0)) out.push(`${what} counted ${shown(reading['frames'])} frames`);
  if (reading['rows'] !== ROWS || reading['columns'] !== COLUMNS) out.push(`${what} timed ${shown(reading['rows'])} rows × ${shown(reading['columns'])} columns, not ${ROWS} × ${COLUMNS}`);
  const raw = reading['raw'];
  if (!isObject(raw) || !['p50_ms', 'p95_ms', 'p99_ms'].every((k) => typeof raw[k] === 'number' && Number.isFinite(raw[k]) && raw[k] > 0)) out.push(`${what} has no p50, p95 and p99 update times: raw is ${shown(raw)}`);
  return out;
}

async function kitTablesProblems(record: JsonObject, what: string): Promise<string[]> {
  const list = record['kit_tables'];
  if (!Array.isArray(list)) return [`${what} holds no kit_tables list beside the gpui-component reading; its top-level keys are ${Object.keys(record).join(', ')}`];
  if (list.length !== 2 || !list.every(isObject)) return [`${what}'s kit_tables holds ${list.length} entries (${shown(list)}), not the two kit readings: gpui-component's DataTable and the table lists_1477's kit_table arm draws now`];
  const readings = list as JsonObject[];
  const out = readings.flatMap((reading, k) => kitReadingProblems(reading, `${what}'s kit_tables[${k}] (${shown(tableOf(reading))})`));
  const gpuiComponent = readings.filter((reading) => namesGpuiComponent(tableOf(reading)));
  const remeasured = readings.filter((reading) => namesAnotherTable(tableOf(reading)));
  if (gpuiComponent.length !== 1 || remeasured.length !== 1) {
    out.push(`${what}'s kit_tables names the tables ${shown(readings.map(tableOf))}: one must name gpui-component's DataTable and the other a table that isn't gpui-component's`);
    return out;
  }
  const [old] = gpuiComponent as [JsonObject];
  const [now] = remeasured as [JsonObject];
  if (!namesGpuiComponentsDataTable(tableOf(old))) out.push(`${what}'s gpui-component reading names ${shown(tableOf(old))}, not gpui-component's DataTable`);
  if (shown(old['raw']) !== shown(GPUI_COMPONENT_RAW)) out.push(`${what}'s gpui-component reading has raw ${shown(old['raw'])}, not #1477's reading of gpui-component's DataTable ${shown(GPUI_COMPONENT_RAW)}`);
  const machine = await judgeMachine(now['fingerprint'] ?? null);
  if (machine.status !== 'PASS') out.push(`${what}'s re-measured kit reading (${shown(tableOf(now))}) counts on no reference Mac at nominal thermal state: ${machine.reason ?? machine.status}`);
  return out;
}

function plantedRecord(thermalState: string): JsonObject {
  const reading = (table: string, raw: JsonObject, fingerprint: JsonObject): JsonObject => ({
    table,
    arm: 'kit',
    status: 'measured',
    window: WINDOW,
    seconds: 8,
    elapsed_s: 8.004,
    frames: 958,
    scroll_px_per_frame: 64,
    raw,
    rows: ROWS,
    columns: COLUMNS,
    fingerprint,
    load: { start: 3.1, end: 3.4 },
  });
  return {
    spike: 1477,
    kit_tables: [
      reading("gpui-component's DataTable with a TableDelegate", GPUI_COMPONENT_RAW, { ...REFERENCE_MAC_AT_NOMINAL, power: 'battery' }),
      reading("the toolkit's semantic table over a uniform list drawn from Rust", { ...GPUI_COMPONENT_RAW, p50_ms: 1.41, p95_ms: 1.52, p99_ms: 1.63 }, { ...REFERENCE_MAC_AT_NOMINAL, thermalState }),
    ],
    decision: 'build: planted',
  };
}

describe(`${AC1} lists_1477's kit_table arm is measured in a real window on a reference Mac at nominal thermal state, and the reading sits beside the gpui-component reading in docs/spikes/1477/, saying which table each one timed`, () => {
  it(`${AC1} ${RECORD}'s kit_tables holds #1477's reading of gpui-component's DataTable and one of lists_1477's kit arm, each naming the table it timed, the second in a real 1,200 × 700 window over ${ROWS} rows of ${COLUMNS} columns on a reference Mac on mains power, Low Power Mode off, at nominal thermal state`, async () => {
    expect(await kitTablesProblems(readCommittedRecord(), RECORD)).toEqual([]);
  });

  it(`${AC1} (wrong program): a planted record whose re-measured kit reading ran at a fair thermal state fails the kit_tables check that the same record at nominal passes`, async () => {
    expect(await kitTablesProblems(plantedRecord('nominal'), 'the planted record at nominal')).toEqual([]);
    const twin = await kitTablesProblems(plantedRecord('fair'), 'the planted record at fair');
    expect(twin).toHaveLength(1);
    expect(twin[0]).toContain('thermal state is "fair", not "nominal"');
  });
});
