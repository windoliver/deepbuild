import { describe, expect, it } from 'vitest';
import { WEB_RUNNER, arraysAt, assemble, bakeCall, bakeOf, entryAt, inChrome, layoutFor, logicBin, onHost, piece, prebuild as prebuildLogic, requireMacArm64, webPlanCall, type Layout, type Program, type Writes } from '../190/helpers.ts';
import { layoutProbe } from '../190/programs.ts';
import { scenario } from '../490/helpers.ts';
import { binOf, prebuild, runShow, useTemp } from '../900/helpers.ts';
import { haversineKm, seeded, type LonLat } from './closed-forms.ts';
import { AC, TIMEOUT, none, obj, show, str, type JsonObject, type JsonValue } from './helpers.ts';

prebuild();
prebuildLogic(() => { logicBin(); });
const temp = useTemp();
const LIBRARY = 'geo.sphere@1.0.0';
const XIAN: LonLat = [108.94, 34.341];
const LUOYANG: LonLat = [112.454, 34.62];
const PAIRS: [LonLat, LonLat][] = (() => {
  const random = seeded(8980);
  const place = (): LonLat => [-180 + 360 * random(), -89 + 178 * random()];
  return [[[0, 0], [90, 0]], [XIAN, LUOYANG], ...Array.from({ length: 62 }, (): [LonLat, LonLat] => [place(), place()])];
})();
const WRITES: Writes = { km: { type: 'f64', count: PAIRS.length }, bearing: { type: 'f64', count: PAIRS.length } };
const bits = (values: JsonValue[]): string[] => values.map((v) => { const b = Buffer.alloc(8); b.writeDoubleBE(Number(v)); return b.toString('hex'); });

function closedFunction(exprs: JsonObject[]): JsonValue[][] {
  return runShow(binOf(), scenario(temp(), exprs.map((e) => ({ call: 'fn', ...e }))), 'AC2 the closed functions').map((r, i) => {
    expect(Array.isArray(r['values']), `fn evaluates ${String(exprs[i]!['expr'])}: ${show(r)}`).toBe(true);
    return r['values'] as JsonValue[];
  });
}
function measuring(layout: Layout): Program {
  const at = (name: string, i: number): number => 4096 + entryAt(layout, 'writes', name) + 8 * i;
  const call = (fn: string, [a, b]: [LonLat, LonLat]): string => `(call $${fn} ${[...a, ...b].map((v) => `(f64.const ${v})`).join(' ')})`;
  return assemble('measure', `
(module
  (import "env" "__linear_memory" (memory 1 1))
  (import "lib:geo.sphere" "geo_km" (func $km (param f64 f64 f64 f64) (result f64)))
  (import "lib:geo.sphere" "geo_bearing" (func $bearing (param f64 f64 f64 f64) (result f64)))
  (global $reads_at (export "reads_at") i32 (i32.const 0))
  (global $writes_at (export "writes_at") i32 (i32.const 4096))
  (func $init (export "init") (param $seed i64))
  (func $step (export "step") (param $k i64)
    ${PAIRS.flatMap((p, i) => [`(f64.store (i32.const ${at('km', i)}) ${call('km', p)})`, `(f64.store (i32.const ${at('bearing', i)}) ${call('bearing', p)})`]).join('\n    ')})
  (data (i32.const 0) "${'\\00'.repeat(8192)}"))`, 'program');
}
function library(): { name: string; asset: string; bytes: Buffer } {
  const [party] = onHost([{ call: 'first_party' }]);
  const packs = (party!['packs'] as JsonObject[]).map((p) => obj(p, 'a first-party pack'));
  const listed = packs.map((p) => (p['libs'] as JsonObject | undefined)?.[LIBRARY]).find((l) => l !== undefined);
  expect(listed, `a first-party pack carries the library ${LIBRARY} (packs: ${packs.map((p) => String(p['name'])).join(', ')})`).toBeDefined();
  const asset = str(obj(listed, LIBRARY)['asset'], `${LIBRARY}'s asset`);
  return { name: LIBRARY, asset, bytes: Buffer.from(str(obj(party!['assets'], 'first_party.assets')[asset], `the bytes of ${LIBRARY}`), 'base64') };
}

describe(`${AC[2]} geo_km in the closed functions and the logic library`, () => {
  it(`${AC[2]} geo_km(0, 0, 90, 0) is 10,007.557 km within 1 m, and Xi'an to Luoyang is 323.6 km within 0.1 km`, () => {
    const [quarter, road] = closedFunction([{ expr: 'geo_km(0, 0, 90, 0)', at: [0] }, { expr: `geo_km(${[...XIAN, ...LUOYANG].join(', ')})`, at: [0] }]);
    expect(haversineKm([0, 0], [90, 0]), 'a quarter of the equator').toBeCloseTo(10_007.557, 3);
    expect(Math.abs(Number(quarter![0]) - 10_007.557), `geo_km(0, 0, 90, 0) is ${show(quarter)}`).toBeLessThanOrEqual(0.001);
    expect(Math.abs(Number(road![0]) - 323.6), `geo_km from Xi'an to Luoyang is ${show(road)}`).toBeLessThanOrEqual(0.1);
  }, TIMEOUT);

  it(`${AC[2]} the logic library's geo_km and geo_bearing give the closed functions' bits on macOS arm64 and in headless Chrome`, async () => {
    requireMacArm64('the logic library\'s bits');
    const at = PAIRS.map(([a, b]) => ({ lon1: a[0], lat1: a[1], lon2: b[0], lat2: b[1] }));
    const [km, bearing] = closedFunction(['geo_km', 'geo_bearing'].map((f) => ({ expr: `${f}(lon1, lat1, lon2, lat2)`, at })));
    none(PAIRS.flatMap(([a, b], i) => (Math.abs(Number(km![i]) - haversineKm(a, b)) <= 1e-6 ? [] : [`geo_km from ${show(a)} to ${show(b)} is ${show(km![i])}, want ${haversineKm(a, b)}`])), 'geo_km is the haversine distance');
    const want = { km: bits(km!), bearing: bits(bearing!) };

    const lib = library();
    const measure = measuring(layoutFor(layoutProbe(), WRITES));
    const p = piece({ seed: 898, items: { measure: { program: measure, writes: WRITES, links: [{ name: lib.name, asset: lib.asset }] } }, override: { [lib.asset]: lib.bytes } });
    const [bake, runner, plan] = onHost([bakeCall(p, 1), WEB_RUNNER, webPlanCall(p, 1)]);
    const read = (arrays: Record<string, JsonValue[]>): typeof want => ({ km: bits(arrays['km']!), bearing: bits(arrays['bearing']!) });
    expect(read(arraysAt(bakeOf(bake!, 'the measuring piece on macOS arm64'), 'measure', 0)), 'macOS arm64: the library gives the closed functions\' bits').toEqual(want);

    expect(plan!['ok'], `web_plan gives the piece's request: ${show(plan)}`).toBe(true);
    const chrome = await inChrome(str(runner!['source'], 'web_runner.source'), [plan!['request']!]);
    expect(chrome.userAgent, 'the page ran in Chrome').toMatch(/Chrome/);
    const web = bakeOf(obj(chrome.replies[0], 'the reply in Chrome') as never, 'the measuring piece in headless Chrome', true);
    expect(read(arraysAt(web, 'measure', 0)), 'headless Chrome: the library gives the closed functions\' bits').toEqual(want);
  }, TIMEOUT);
});
