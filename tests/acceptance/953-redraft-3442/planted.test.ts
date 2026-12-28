import { describe, expect, it } from 'vitest';
import { arr, bins, isObject, onMac, prebuild, show, type JsonObject } from '../546/helpers.ts';
import { DEADLINE_MS, ID, IFACE, firstParty } from './helpers.ts';

prebuild(() => { bins(); });

const packCheck = (pack: JsonObject, assets: Record<string, string>): JsonObject => ({ call: 'pack_check', pack, assets });

describe(`${ID} ${IFACE}'s planted library`, () => {
  it(`${ID} the interface's planted library fails one of its fixtures, or the pack is refused, naming the interface`, () => {
    const m = firstParty();
    expect(m.fixtures.length, `${IFACE} ships at least one fixture`).toBeGreaterThan(0);
    expect(m.planted.length, `${IFACE} ships at least one planted library`).toBeGreaterThan(0);
    expect(m.planted.includes(m.ref.asset), `the reference library ${m.ref.name} is not one of ${IFACE}'s planted libraries`).toBe(false);
    const passing: JsonObject = {
      ...m.pack,
      interfaces: { ...(m.pack['interfaces'] as JsonObject), [IFACE]: { ...m.iface, planted: [m.ref.asset] } },
    };
    const [shipped, refused] = onMac([packCheck(m.pack, m.assets), packCheck(passing, m.assets)]);

    expect([shipped!['ok'], shipped!['pack']], `${m.id} passes its own pack check: ${show(shipped)}`).toEqual([true, m.id]);
    const entry = arr(shipped!['interfaces'] ?? [], `${m.id}'s check: interfaces`).filter(isObject).find((e) => e['name'] === IFACE);
    expect(entry, `${m.id}'s check judges ${IFACE}: ${show(shipped!['interfaces'])}`).toBeDefined();
    const judged = arr(entry!['judged'] ?? [], `${IFACE}: judged`).filter(isObject).map((j) => ({ planted: j['planted'], fails: j['fails'] }));
    expect(judged.map((j) => j.planted).sort(), `the check runs each of ${IFACE}'s planted libraries on its fixtures`).toEqual([...m.planted].sort());
    const held = judged.filter((j) => !(typeof j.fails === 'string' && m.fixtures.includes(j.fails)));
    expect(held, `each planted library fails one of ${IFACE}'s fixtures (${m.fixtures.join(', ')}), which the check names`).toEqual([]);

    expect([refused!['ok'], refused!['code']], `${m.id} with the reference library as its planted one, which fails no fixture, is refused: ${show(refused)}`).toEqual([false, 'pack_refused']);
    const named = arr(refused!['refusals'] ?? [], 'the refusal: refusals').filter(isObject).filter((r) => r['interface'] === IFACE && r['rule'] === 'interface');
    expect(named.length, `the refusal names ${IFACE}: ${show(refused!['refusals'])}`).toBeGreaterThan(0);
  // deadline: bounds a first cargo build of deep-logic and deep-show and two deep-logic runs; the test ends when they answer
  }, DEADLINE_MS);
});
