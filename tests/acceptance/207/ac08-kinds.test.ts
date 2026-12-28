import { describe, expect, it } from 'vitest';
import {
  DOC, P1, P2, P3, Script, TIMEOUT, arr, atSeconds, binOf, criterion, isObject, names, none, num, obj, prebuild, presented, refusedNaming, runInput, runShow, scenario, sealRefusalOf,
  show, str, useTemp, type JsonObject,
} from './helpers.ts';
import { deviceControl, fallbackSlider, piece } from './fixtures.ts';

const CRITERION = "control@1 seals with device as its fourteenth entry; a drawing fixture whose pen control names a slider as its fallback plays from the keyboard alone through that slider, while a device control with no fallback, or whose fallback is another device control, is refused at check, naming both; a planted keyboard part that never reads fallback admits a device kind without one and fails at the seal, naming the kind; a planted device kind whose bridge entries carry a gesture serial, or whose hardware entries lose theirs, fails the kit's input part at the seal, naming the kind; and touches@1 with ten contacts fits its 128 B layout, while a test class declared at 129 B is refused at the seal, naming the class and the cap";
const AC = criterion(8, CRITERION);

prebuild('deep-show', 'deep-input');
const temp = useTemp();

const REGISTRY = 'control@1';
const BASE_KINDS = ['slider', 'toggle', 'choice', 'stages', 'transport', 'drag_along', 'turn', 'press', 'hover', 'point', 'actions', 'text', 'scroll'];
const KEYBOARD = 'input_keyboard_skips_fallback';
const BRIDGE_SERIAL = 'input_device_bridge_serial';
const HARDWARE_NO_SERIAL = 'input_device_hardware_no_serial';
const WIDE = 'input_class_129_bytes';
const WIDE_CLASS = 'test.wide@1';

function registry(name: string): JsonObject {
  const [reply] = runShow({ evidence: temp(), calls: [{ call: 'registries' }] }, 'registries');
  const row = arr(reply!['registries'], 'registries').filter(isObject).find((o) => o['kind'] === 'registry' && o['name'] === name);
  expect(row, `deep://registries lists the registry ${name}`).toBeDefined();
  return row!;
}
const entriesOf = (row: JsonObject, name: string): JsonObject[] => arr(row['entries'], `${name}.entries`).map((e, i) => obj(e, `${name}.entries[${i}]`));
function kitFailures(row: JsonObject, entry: JsonObject | undefined, name: string): string[] {
  if (!entry) return [`${String(row['name'])} holds no entry ${name}`];
  const rules = arr(row['kit'], `${String(row['name'])}.kit`).map((x, i) => str(obj(x, `kit[${i}]`)['rule'], 'a kit rule'));
  const kit = isObject(entry['kit']) ? entry['kit'] : {};
  const passed = (Array.isArray(kit['rules']) ? kit['rules'] : []).filter(isObject).filter((x) => x['verdict'] === 'PASS').map((x) => String(x['rule']));
  const out = kit['verdict'] === 'PASS' ? [] : [`${name}'s kit result is ${String(kit['verdict'])}: ${show(kit, 600)}`];
  for (const rule of rules) if (!passed.includes(rule)) out.push(`${name} has no passing kit part ${rule}`);
  return out;
}
const drawing = (evidence: string, stylus: JsonObject, more: JsonObject = {}): JsonObject => piece(evidence, {
  title: 'drawing', controls: { stylus, width: { ...fallbackSlider('Brush width'), range: [1, 9], default: 1, increment: 1 }, ...more },
});
function sealNaming(planted: string, rule: string | null, ...words: string[]): void {
  const refusal = sealRefusalOf(binOf('deep-show'), planted, `deep-show run --planted ${planted}`);
  for (const w of words) expect(names(refusal.raw, w), `the seal's refusal of ${planted} names ${w}: ${show(refusal.raw)}`).toBe(true);
  if (rule) expect(refusal.rules, `the seal's refusal of ${planted} names the kit's ${rule} part: ${show(refusal.raw)}`).toContain(rule);
}

describe(`${AC} device in control@1, its fallback and its kit`, () => {
  it(`${AC} control@1 seals with device as its fourteenth entry`, () => {
    const row = registry(REGISTRY);
    const entries = entriesOf(row, REGISTRY);
    const kinds = entries.map((e) => str(e['name'], 'an entry\'s name'));
    const failures: string[] = [];
    if (kinds.length !== 14) failures.push(`${REGISTRY} holds ${kinds.length} entries (${kinds.join(', ')}), want 14`);
    for (const k of [...BASE_KINDS, 'device']) if (!kinds.includes(k)) failures.push(`${REGISTRY} holds no ${k}`);
    failures.push(...kitFailures(row, entries.find((e) => e['name'] === 'device'), 'device'));
    none(failures, `the entries of ${REGISTRY}`);
  }, TIMEOUT);

  it(`${AC} a drawing fixture whose pen control names a slider as its fallback plays from the keyboard alone through that slider`, () => {
    const keys = [0, 1, 2].map((k) => ({ op: 'key', control: 'stylus', key: 'ArrowRight', t: atSeconds(1 + 0.25 * k), mods: [] }));
    const [run] = runInput(drawing(temp(), deviceControl('pen@1', { fallback: 'width' })), [60], [...keys, { op: 'advance', t: atSeconds(2) }], 'the drawing fixture played from the keyboard, its keys sent to the pen control');
    const widths = run!.track.filter((e) => e.control === 'width');
    const failures: string[] = [];
    if (widths.length !== 3) failures.push(`three Right presses on the pen control write ${widths.length} entries on its fallback slider width, want 3`);
    widths.forEach((e, k) => {
      if (e.writer !== 'you' || e.serial === null || e.serial <= 0) failures.push(`the width entry ${k} is not yours with a serial`);
      if (e.value !== 2 + k) failures.push(`the width entry ${k} holds ${show(e.value)}, want ${2 + k}: the keys move the brush width up one increment each`);
    });
    if (run!.track.some((e) => e.control === 'stylus')) failures.push('the pen control took entries from the keyboard');
    none(failures, 'the keyboard alone, through the fallback');
  }, TIMEOUT);

  it(`${AC} a device control with no fallback, or whose fallback is another device control, is refused at check, naming both`, () => {
    const evidence = temp();
    const s = new Script();
    const good = s.present(DOC(81), drawing(evidence, deviceControl('pen@1', { fallback: 'width' })));
    const missing = s.present(DOC(82), drawing(evidence, deviceControl('pen@1', { fallback: null })));
    const device = s.present(DOC(83), drawing(evidence, deviceControl('pen@1', { fallback: 'tablet' }), { tablet: deviceControl('touches@1', { fallback: 'width' }) }));
    const r = runShow(scenario(evidence, { [DOC(81)]: 'p1', [DOC(82)]: 'p2', [DOC(83)]: 'p3' }, s.calls, { panels: { p1: P1, p2: P2, p3: P3 } }), 'three drawing fixtures');
    presented(r[good]!, 'the drawing fixture whose pen control falls back to the slider');
    none([
      ...refusedNaming(r[missing]!, '', 'the pen control with no fallback', 'stylus', 'fallback'),
      ...refusedNaming(r[device]!, '', 'the pen control whose fallback is the device control tablet', 'stylus', 'tablet'),
    ], 'the refusals at check');
  }, TIMEOUT);

  it(`${AC} a planted keyboard part that never reads fallback admits a device kind without one and fails at the seal, naming the kind`, () => {
    sealNaming(KEYBOARD, null, REGISTRY, 'device');
  }, TIMEOUT);

  it(`${AC} a planted device kind whose bridge entries carry a gesture serial, or whose hardware entries lose theirs, fails the kit's input part at the seal, naming the kind`, () => {
    sealNaming(BRIDGE_SERIAL, 'input', REGISTRY, 'device');
    sealNaming(HARDWARE_NO_SERIAL, 'input', REGISTRY, 'device');
  }, TIMEOUT);

  it(`${AC} touches@1 with ten contacts fits its 128 B layout, while a test class declared at 129 B is refused at the seal, naming the class and the cap`, () => {
    const row = registry('device.class@1');
    const touches = entriesOf(row, 'device.class@1').find((e) => e['name'] === 'touches@1');
    const value = isObject(touches?.['value']) ? touches['value'] : touches;
    expect(num(value?.['bytes'], `touches@1's bytes (${show(touches, 600)})`), 'touches@1\'s ten contacts are 1 + 10 × 12 = 121 B, inside the 128 B cap').toBe(121);
    none(kitFailures(row, touches, 'touches@1'), 'touches@1 in device.class@1');
    sealNaming(WIDE, null, WIDE_CLASS, '128');
  }, TIMEOUT);
});
