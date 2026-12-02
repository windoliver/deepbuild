import type { JsonValue } from '@deepbuild/contracts';
import type { Random } from '../generator.js';
import { fail } from '../slot-types.js';
import type { Fixture, PlantedFill, SlotCase, SlotFill, SlotKitImpl, SlotRule } from '../slot-types.js';
import { same } from './shared.js';

const DEVICE = 'device.class@1';
const TYPES: Record<string, [number, number, number]> = {
  u8: [1, 0, 255], i8: [1, -128, 127], u16: [2, 0, 65535], i16: [2, -32768, 32767], u32: [4, 0, 4294967295], i32: [4, -2147483648, 2147483647],
};
const CAP = 256;

interface Layout { fields: Record<string, string>; bytes: number; range: Record<string, [number, number]> }
export interface DeviceFill extends SlotFill {
  slot: 'device.class@1';
  name: string;
  layout: Layout;
  admit(bytes: number[]): boolean;
}

const RULE = { id: 'layout', rule: 'A plug-in\'s class is a fixed layout of integer fields of at most 256 B, and its bridge\'s entry is taken only when it fits that layout and each field lies in the range the class declares.', message: 'admitted an entry outside its class\'s layout or range' };
const rules: SlotRule[] = [{ id: RULE.id, rule: RULE.rule }];

const read = (layout: Layout, bytes: number[]): Record<string, number> | null => {
  if (bytes.length !== layout.bytes) return null;
  const out: Record<string, number> = {};
  let at = 0;
  for (const [name, type] of Object.entries(layout.fields)) {
    const [size, lo] = TYPES[type]!;
    let v = 0;
    for (let k = size - 1; k >= 0; k--) v = v * 256 + bytes[at + k]!;
    if (lo < 0 && v >= 2 ** (8 * size - 1)) v -= 2 ** (8 * size);
    out[name] = v;
    at += size;
  }
  return out;
};
const fits = (layout: Layout, bytes: number[]): boolean => {
  const values = read(layout, bytes);
  return values !== null && Object.entries(layout.range).every(([f, [lo, hi]]) => values[f]! >= lo && values[f]! <= hi);
};
const LAYOUT: Layout = { fields: { x: 'i16', y: 'i16' }, bytes: 4, range: { x: [-900, 900], y: [-900, 900] } };
const reference = (skipsRange = false): DeviceFill => ({
  slot: DEVICE, revision: 1, name: 'ext.kit.tilt@1', layout: LAYOUT,
  admit: (bytes) => (skipsRange ? read(LAYOUT, bytes) !== null : fits(LAYOUT, bytes)),
});

const plantedFills = (): PlantedFill<DeviceFill>[] => [
  { name: 'skips-range', message: RULE.message, codes: ['device_out_of_range'], breaks: RULE.id, fill: reference(true) },
];

const le16 = (v: number): number[] => [v & 255, (v >> 8) & 255];
const toCase = (id: string, part: 'fixed' | 'seeded', bytes: number[]): SlotCase => ({ id, part, input: bytes as unknown as JsonValue, expected: null });
const cases: SlotCase[] = [
  toCase('inside', 'fixed', [...le16(900), ...le16(-900)]),
  toCase('outside', 'fixed', [...le16(901), ...le16(0)]),
  toCase('short', 'fixed', [1, 2, 3]),
  toCase('long', 'fixed', new Array<number>(CAP + 1).fill(0)),
];
const fixtures: Fixture[] = cases.map(({ id, input, expected }) => ({ id, input, expected }));

const generate = (random: Random): SlotCase[] => [toCase('seeded', 'seeded', [...le16(random.int(-2000, 2000)), ...le16(random.int(-2000, 2000))])];

function* judge(fill: DeviceFill, c: SlotCase): Generator<() => unknown, void, unknown> {
  const bytes = c.input as unknown as number[];
  const want = fill.layout.bytes <= CAP && fits(fill.layout, bytes);
  const took = yield () => fill.admit(bytes);
  if (!same(took, want)) throw fail(RULE.message, ['device_out_of_range'], `${fill.name} ${took ? 'admitted' : 'refused'} ${bytes.length} B in ${c.id}, which its layout ${want ? 'admits' : 'refuses'}`);
}

export const deviceKit = (): SlotKitImpl<DeviceFill> => ({
  slot: DEVICE, fills: 'many', revision: 1, rules, fixtures, planted: plantedFills(),
  clean: () => [reference()], generate, judge,
});
