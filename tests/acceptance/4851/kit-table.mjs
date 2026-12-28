import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { judgeMachine, references } from '../../../scripts/benchmark.mjs';

const RECORD = fileURLToPath(new URL('../../../docs/spikes/1477/record.json', import.meta.url));
const FOUR_MS = 4;
export const GPUI_COMPONENT_KIT_RAW = {
  p50_ms: 2.259209,
  p95_ms: 2.3981250000000003,
  p99_ms: 2.450583,
  allocations_per_frame: 5668.051201671891,
  cpu_ms_per_frame: 3.1557774294670846,
  working_set_bytes: 232440816,
  data_bytes: 39911120,
};

export function readSpikeRecord() {
  return JSON.parse(readFileSync(RECORD, 'utf8'));
}

const shown = (value) => JSON.stringify(value ?? null);
const isTime = (value) => Number.isFinite(value) && value >= 0;

function problemsWithRealWindowReading(reading, at, arm) {
  if (!reading) return [`FAIL: the record holds no ${at}`];
  const problems = [];
  if (reading.arm !== arm) problems.push(`FAIL: ${at}.arm is ${shown(reading.arm)}, not ${shown(arm)}, the lists_1477 arm it is read from`);
  if (reading.status !== 'measured') problems.push(`FAIL: ${at}.status is ${shown(reading.status)}, not "measured"${reading.reason ? ` (${reading.reason})` : ''}`);
  if (!isDeepStrictEqual(reading.window, [1200, 700]) || reading.seconds !== 8 || !(Number.isInteger(reading.frames) && reading.frames > 0))
    problems.push(`FAIL: ${at} isn't a real 1,200 × 700 window's 8 s of frames as lists_1477 arm ${arm} prints one: window ${shown(reading.window)}, seconds ${shown(reading.seconds)}, frames ${shown(reading.frames)}`);
  if (!isTime(reading.raw?.p99_ms)) problems.push(`FAIL: ${at}.raw.p99_ms is ${shown(reading.raw?.p99_ms)}, not a time`);
  const machine = judgeMachine(reading.fingerprint ?? {});
  if (machine.status !== 'PASS') problems.push(`INCONCLUSIVE: ${at}: ${machine.reason}`);
  const mac = references.find(({ model }) => model === reading.fingerprint?.model);
  const { start, end } = reading.load ?? {};
  if (mac && !(isTime(start) && isTime(end) && start < mac.cores && end < mac.cores))
    problems.push(`INCONCLUSIVE: ${at} was read at a load of ${shown(start)} to ${shown(end)}, not below the ${mac.cores} cores of ${mac.name}: loaded, so no budget result`);
  return problems;
}

const names = (text, must, mustNot) => typeof text === 'string' && must.every((word) => word.test(text)) && !mustNot.test(text);

function problemsWithGpuiBaseReading(record) {
  const kit = record?.arms?.kit;
  const problems = problemsWithRealWindowReading(kit, 'arms.kit', 'kit');
  if (kit && !names(kit.table, [/gpui-base/, /\bTable\b/], /gpui-component/))
    problems.push(`FAIL: arms.kit.table is ${shown(kit.table)}: it doesn't say the reading timed gpui-base's Table`);
  return problems;
}

export function problemsWithKitTableReadings(record) {
  const problems = problemsWithGpuiBaseReading(record);
  const before = record?.arms?.['kit-gpui-component'];
  if (!before) return [...problems, 'FAIL: the record holds no arms["kit-gpui-component"], #1477\'s gpui-component reading, beside arms.kit'];
  if (!isDeepStrictEqual(before.raw, GPUI_COMPONENT_KIT_RAW))
    problems.push(`FAIL: arms["kit-gpui-component"].raw is ${shown(before.raw)}, not #1477's gpui-component reading ${shown(GPUI_COMPONENT_KIT_RAW)}`);
  if (!names(before.table, [/gpui-component/, /DataTable/], /gpui-base/))
    problems.push(`FAIL: arms["kit-gpui-component"].table is ${shown(before.table)}: it doesn't say the reading timed gpui-component's DataTable`);
  if (isDeepStrictEqual(record.arms.kit?.raw, before.raw))
    problems.push('FAIL: arms.kit.raw is the gpui-component reading itself, relabelled, not a reading of gpui-base\'s Table');
  return problems;
}

export function problemsWithFourMsMiss(record) {
  const unread = [
    ...problemsWithGpuiBaseReading(record),
    ...problemsWithRealWindowReading(record?.arms?.blank, 'arms.blank', 'blank'),
  ];
  const kit = record?.arms?.kit;
  const blank = record?.arms?.blank;
  if (kit && blank && kit.fingerprint?.model !== blank.fingerprint?.model)
    unread.push(`FAIL: arms.blank was read on ${shown(blank.fingerprint?.model)} and arms.kit on ${shown(kit.fingerprint?.model)}, so no p99 net of the blank arm`);
  if (unread.length) return [`BLOCKED: the gpui-base table can't be judged against #1477's ${FOUR_MS} ms`, ...unread];
  const net = kit.raw.p99_ms - blank.raw.p99_ms;
  const misses = net > FOUR_MS;
  const problems = [];
  if (kit.misses_4ms !== misses)
    problems.push(`FAIL: arms.kit.misses_4ms is ${shown(kit.misses_4ms)}, but its p99 net of the blank arm is ${net.toFixed(3)} ms, so it ${misses ? 'misses' : 'is within'} #1477's ${FOUR_MS} ms`);
  if (misses && !(typeof kit.instead === 'string' && kit.instead.trim() !== '' && !/gpui-base/.test(kit.instead)))
    problems.push(`FAIL: the gpui-base table misses ${FOUR_MS} ms (p99 ${net.toFixed(3)} ms net of the blank arm), and arms.kit.instead is ${shown(kit.instead)}: it names no list the app uses instead`);
  return problems;
}
