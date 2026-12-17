import { references } from '../../../scripts/benchmark.mjs';
import { GPUI_COMPONENT_KIT_RAW } from './kit-table.mjs';

const machineOf = (model, conditions) => {
  const { chip, memoryBytes } = references.find((reference) => reference.model === model);
  return { model, chip, memoryBytes, macosBuild: '25G241', ...conditions };
};
const onReferenceMac = machineOf('Mac15,7', { power: 'ac', lowPowerMode: false, thermalState: 'nominal' });

const realWindowReading = (arm, p99, extra = {}) => ({
  arm,
  status: 'measured',
  window: [1200, 700],
  seconds: 8,
  elapsed_s: 8.004,
  frames: 958,
  scroll_px_per_frame: 64,
  raw: { p50_ms: p99 * 0.9, p95_ms: p99 * 0.95, p99_ms: p99, allocations_per_frame: 300, cpu_ms_per_frame: p99 * 1.2, working_set_bytes: 230000000, data_bytes: arm === 'blank' ? 0 : 39911120 },
  fingerprint: onReferenceMac,
  load: { start: 3.2, end: 3.9 },
  ...extra,
});

const gpuiComponentReading = {
  arm: 'kit',
  status: 'measured',
  window: [1200, 700],
  seconds: 8,
  elapsed_s: 8.008276083,
  frames: 957,
  scroll_px_per_frame: 64,
  raw: GPUI_COMPONENT_KIT_RAW,
  rows: 100000,
  columns: 8,
  fingerprint: machineOf('Mac15,7', { power: 'battery', lowPowerMode: false, thermalState: 'nominal' }),
  load: { start: 29.94091796875, end: 30.2470703125 },
  table: "gpui-component's DataTable with a TableDelegate",
};

export function plantedRecord({ kitP99, misses_4ms, instead }) {
  return {
    spike: 1477,
    arms: {
      blank: realWindowReading('blank', 0.12),
      kit: realWindowReading('kit', kitP99, { rows: 100000, columns: 8, table: "gpui-base's Table (gpui_kit::base::{Table, TableRow, TableCell})", misses_4ms, ...(instead ? { instead } : {}) }),
      'kit-gpui-component': gpuiComponentReading,
    },
  };
}

export const withinFourMs = () => plantedRecord({ kitP99: 3.1, misses_4ms: false });
export const missingFourMsSaid = () => plantedRecord({ kitP99: 4.6, misses_4ms: true, instead: "deep-app's table::view::TableView" });

export function readAtThermalFair() {
  const record = withinFourMs();
  record.arms.kit.fingerprint = { ...record.arms.kit.fingerprint, thermalState: 'fair' };
  return record;
}

export function gpuiComponentRelabelled() {
  const record = withinFourMs();
  record.arms.kit = { ...gpuiComponentReading, table: record.arms.kit.table, misses_4ms: false };
  return record;
}

export function missingFourMsUnsaid() {
  const record = missingFourMsSaid();
  record.arms.kit.misses_4ms = false;
  delete record.arms.kit.instead;
  return record;
}
