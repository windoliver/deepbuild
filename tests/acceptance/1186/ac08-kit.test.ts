import { describe, expect, it } from 'vitest';
import { TIMEOUT, arr, criterion, isObject, names, none, num, obj, prebuild, runShow, sealRefusalOf, show, str, useTemp, type JsonObject } from './helpers.ts';
import { HANDS, HANDS_BYTES } from './fixtures.ts';

const CRITERION = "control@1 seals with a hands@1 device control whose entries carry no gesture serial; a planted hands@1 backend that gives its entries a serial fails the kit's input part at the seal, naming the class, and a planted pen@1 backend whose entries lose their serial still fails it, naming pen@1";
const AC = criterion(8, CRITERION);

prebuild('plain');
const temp = useTemp();

const REGISTRY = 'control@1';
const HANDS_SERIAL = 'input_hands_hardware_serial';
const PEN_NO_SERIAL = 'input_pen_hardware_no_serial';

function registry(name: string): JsonObject {
  const [reply] = runShow({ evidence: temp(), calls: [{ call: 'registries' }] }, 'registries', { build: 'plain' });
  const row = arr(reply!['registries'], 'registries').filter(isObject).find((o) => o['kind'] === 'registry' && o['name'] === name);
  expect(row, `deep://registries lists the registry ${name}`).toBeDefined();
  return row!;
}
const entriesOf = (row: JsonObject, name: string): JsonObject[] => arr(row['entries'], `${name}.entries`).map((e, i) => obj(e, `${name}.entries[${i}]`));

describe(`${AC} the control kit's input part and hands@1`, () => {
  it(`${AC} control@1 seals with a hands@1 device control whose entries carry no gesture serial`, () => {
    const failures: string[] = [];
    const classes = registry('device.class@1');
    const hands = entriesOf(classes, 'device.class@1').find((e) => e['name'] === HANDS);
    if (!hands) failures.push(`device.class@1 holds no ${HANDS}`);
    else {
      const value = isObject(hands['value'] ?? null) ? (hands['value'] as JsonObject) : hands;
      if (num(value['bytes'], `${HANDS}'s bytes (${show(hands, 600)})`) !== HANDS_BYTES) failures.push(`${HANDS} is ${String(value['bytes'])} B, want ${HANDS_BYTES}`);
      if (value['max_per_step'] !== 4) failures.push(`${HANDS}'s max_per_step is ${show(value['max_per_step'])}, want 4`);
    }
    const controls = registry(REGISTRY);
    const device = entriesOf(controls, REGISTRY).find((e) => e['name'] === 'device');
    const kit = isObject(device?.['kit'] ?? null) ? (device!['kit'] as JsonObject) : {};
    if (kit['verdict'] !== 'PASS') failures.push(`${REGISTRY}'s device kind has the kit result ${show(kit, 600)}, want PASS`);
    const input = (Array.isArray(kit['rules']) ? kit['rules'] : []).filter(isObject).find((r) => r['rule'] === 'input');
    if (!input || input['verdict'] !== 'PASS') failures.push(`the device kind's input part is ${show(input ?? null, 600)}, want PASS`);
    const cases = (input && Array.isArray(input['cases']) ? input['cases'] : []).filter(isObject);
    const of = (cls: string): JsonObject | undefined => cases.find((c) => c['class'] === cls && c['source'] === 'hardware');
    if (of(HANDS)?.['serial'] !== false) failures.push(`the input part holds no case of ${HANDS}'s hardware entries with no gesture serial: ${show(cases, 800)}`);
    if (of('pen@1')?.['serial'] !== true) failures.push(`the input part holds no case of pen@1's hardware entries with their gesture serial: ${show(cases, 800)}`);
    none(failures, `${REGISTRY} sealed with a ${HANDS} device control`);
  }, TIMEOUT);

  it(`${AC} a planted hands@1 backend that gives its entries a serial fails the kit's input part at the seal, naming the class`, () => {
    const refusal = sealRefusalOf(HANDS_SERIAL, `deep-show run --planted ${HANDS_SERIAL}`);
    expect(names(refusal.raw, HANDS), `the seal's refusal names ${HANDS}: ${show(refusal.raw)}`).toBe(true);
    expect(refusal.rules, `the seal's refusal names the kit's input part: ${show(refusal.raw)}`).toContain('input');
    expect(str(refusal.registry, 'the registry'), 'the refusal is control@1\'s').toBe(REGISTRY);
  }, TIMEOUT);

  it(`${AC} a planted pen@1 backend whose entries lose their serial still fails it, naming pen@1`, () => {
    const refusal = sealRefusalOf(PEN_NO_SERIAL, `deep-show run --planted ${PEN_NO_SERIAL}`);
    expect(names(refusal.raw, 'pen@1'), `the seal's refusal names pen@1: ${show(refusal.raw)}`).toBe(true);
    expect(refusal.rules, `the seal's refusal names the kit's input part: ${show(refusal.raw)}`).toContain('input');
    expect(str(refusal.registry, 'the registry'), 'the refusal is control@1\'s').toBe(REGISTRY);
  }, TIMEOUT);
});
