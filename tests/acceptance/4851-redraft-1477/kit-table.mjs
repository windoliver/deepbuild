import { isDeepStrictEqual } from 'node:util';
import { judgeMachine, references } from '../../../scripts/benchmark.mjs';
import { GPUI_COMPONENT_KIT_RAW } from '../4851/kit-table.mjs';

const ARMS_1477_NAMES = ['blank', 'kit', 'panel', 'list-10k', 'list-100k', 'ours'];
const shown = (value) => JSON.stringify(value ?? null);
const isTime = (value) => Number.isFinite(value) && value >= 0;
const names = (text, must, mustNot) => typeof text === 'string' && must.every((word) => word.test(text)) && !mustNot.test(text);

function problemsWithGpuiBaseReading(kit) {
  if (!kit) return ['FAIL: the record holds no arms.kit'];
  const problems = [];
  if (kit.arm !== 'kit') problems.push(`FAIL: arms.kit.arm is ${shown(kit.arm)}, not "kit", the lists_1477 arm it is read from`);
  if (kit.status !== 'measured') problems.push(`FAIL: arms.kit.status is ${shown(kit.status)}, not "measured"${kit.reason ? ` (${kit.reason})` : ''}`);
  if (!isDeepStrictEqual(kit.window, [1200, 700]) || kit.seconds !== 8 || !(Number.isInteger(kit.frames) && kit.frames > 0))
    problems.push(`FAIL: arms.kit isn't a real 1,200 × 700 window's 8 s of frames as lists_1477 arm kit prints one: window ${shown(kit.window)}, seconds ${shown(kit.seconds)}, frames ${shown(kit.frames)}`);
  if (!isTime(kit.raw?.p99_ms)) problems.push(`FAIL: arms.kit.raw.p99_ms is ${shown(kit.raw?.p99_ms)}, not a time`);
  const machine = judgeMachine(kit.fingerprint ?? {});
  if (machine.status !== 'PASS') problems.push(`INCONCLUSIVE: arms.kit: ${machine.reason}`);
  const mac = references.find(({ model }) => model === kit.fingerprint?.model);
  const { start, end } = kit.load ?? {};
  if (mac && !(isTime(start) && isTime(end) && start < mac.cores && end < mac.cores))
    problems.push(`INCONCLUSIVE: arms.kit was read at a load of ${shown(start)} to ${shown(end)}, not below the ${mac.cores} cores of ${mac.name}: loaded, so no budget result`);
  if (!names(kit.table, [/gpui-base/, /\bTable\b/], /gpui-component/))
    problems.push(`FAIL: arms.kit.table is ${shown(kit.table)}: it doesn't say the reading timed gpui-base's Table`);
  return problems;
}

export function problemsWithKitTableReadingsBeside(record) {
  const problems = problemsWithGpuiBaseReading(record?.arms?.kit);
  const others = Object.keys(record?.arms ?? {}).filter((name) => !ARMS_1477_NAMES.includes(name));
  if (others.length) problems.push(`FAIL: arms holds ${others.join(', ')}, which #1477's own record test refuses: its arms are ${ARMS_1477_NAMES.join(', ')}`);
  const keys = Object.keys(record ?? {});
  if (keys.at(-1) !== 'decision') problems.push(`FAIL: the record's last key is ${shown(keys.at(-1))}, not "decision", which #1477's own record test reads as its last line`);
  const before = record?.kit_gpui_component;
  if (!before) return [...problems, 'FAIL: the record holds no kit_gpui_component, #1477\'s gpui-component reading, beside arms.kit'];
  if (!isDeepStrictEqual(before.raw, GPUI_COMPONENT_KIT_RAW))
    problems.push(`FAIL: kit_gpui_component.raw is ${shown(before.raw)}, not #1477's gpui-component reading ${shown(GPUI_COMPONENT_KIT_RAW)}`);
  if (!names(before.table, [/gpui-component/, /DataTable/], /gpui-base/))
    problems.push(`FAIL: kit_gpui_component.table is ${shown(before.table)}: it doesn't say the reading timed gpui-component's DataTable`);
  if (isDeepStrictEqual(record.arms?.kit?.raw, before.raw))
    problems.push('FAIL: arms.kit.raw is the gpui-component reading itself, relabelled, not a reading of gpui-base\'s Table');
  return problems;
}
