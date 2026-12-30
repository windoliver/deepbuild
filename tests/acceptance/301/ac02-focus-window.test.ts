import { describe, expect, it } from 'vitest';
import { TIMEOUT, arr, caught, criterion, isObject, none, obj, prebuild, runShow, scenario, sealRefusalOf, show, useTemp, type JsonObject } from './helpers.ts';
import { heldFailures, playHeld } from './play.ts';

const C2 = criterion('#301.1feb8e3e', `Focus moving to another panel and the window deactivating each write the same with cause 1; a planted router that writes a release for an action no press of yours holds fails the control kit's input part, naming the entry`);

prebuild('deep-show');
const temp = useTemp();

describe(C2, () => {
  it(`${C2}: focus moving to another panel and the window deactivating at step 300 each write fire's release and a cause 1 lock end, and the control kit refuses a release no press holds`, () => {
    none([...heldFailures(playHeld('focus', temp())), ...heldFailures(playHeld('window', temp()))], 'focus and the window leaving');

    const [reply] = runShow(scenario(temp(), [{ call: 'registries', at: 1 }]), 'the registries');
    const objects = (v: JsonObject[string] | undefined, what: string): JsonObject[] => arr(v, what).filter((x): x is JsonObject => isObject(x));
    const control = objects(reply!['registries'], 'registries').find((x) => x['name'] === 'control@1');
    const actions = objects(control?.['entries'], 'control@1 entries').find((x) => x['name'] === 'actions');
    const kit = obj(actions?.['kit'], 'the actions entry kit');
    const input = objects(kit['rules'], 'kit rules').find((x) => x['rule'] === 'input');
    expect([kit['verdict'], input?.['verdict']], `the actions kind passes its kit and its input part: ${show(kit)}`).toEqual(['PASS', 'PASS']);

    const refusal = sealRefusalOf('input_release_without_press', 'input_release_without_press');
    const text = show(refusal, 20_000);
    expect(refusal['registry'], `the refusal names control@1: ${text}`).toBe('control@1');
    expect(show(refusal['entries'] ?? null), `the refusal names the kind actions: ${text}`).toMatch(/actions/);
    expect(show(refusal['rules'] ?? null), `the refusal names the input part: ${text}`).toMatch(/input/);
    expect(text, 'the refusal names the release no press holds').toMatch(/release/);
  }, TIMEOUT);

  it(`${C2}: focus and the window leaving at one step, in either order, write one release and one cause 1 lock end, and the key-up after the return writes nothing`, () => {
    for (const order of ['focus then window', 'window then focus'] as const) {
      none(heldFailures(playHeld(order, temp())), order);
      caught(heldFailures(playHeld(order, temp(), { planted: 'router_ends_each_notice' })), /(?:fire's release|the lock end) is written 2 times, not once: .*(?:"release":1|"lock_end")/, `${order} under router_ends_each_notice`);
    }
  }, TIMEOUT);
});
