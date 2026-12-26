import { afterAll, describe, expect, it } from 'vitest';
import { judge, isObject, namesItem, strings, type Fig, type Row } from '../1183/helpers.ts';
import { geometry, presented, run, scenarioOf, show as deepShow } from '../2014/helpers.ts';
import { strip } from '../506/helpers.ts';
import { CLAMP, PLACES, spikeScene } from './fixtures.ts';
import { AC, TIMEOUT, arr, binary, none, num, obj, plantedFails, removeTemps, show, temp, withPlant, type JsonObject, type JsonValue, type Planted } from './helpers.ts';

afterAll(removeTemps);

const docId = (n: number): string => `01JB1371D${String(n).padStart(17, '0')}`;
const valid = PLACES.filter((p) => Number.isFinite(p.people));
const peopleOf = (place: string): number => PLACES.find((p) => p.place === place)!.people;

function boxFailures(reply: JsonObject): string[] {
  expect(reply['code'], `the spike map's geometry answers: ${show(reply)}`).toBeUndefined();
  const row = arr(reply['items'], 'the geometry reply\'s items').map((r, i) => obj(r, `items[${i}]`)).find((r) => r['id'] === 'spikes');
  expect(row, `the geometry reply has a row for spikes: ${show(reply)}`).toBeDefined();
  const heights = Object.fromEntries(Object.entries(obj(row!['rows'], 'spikes: rows')).map(([key, r]) => [key, num(obj(r, `spikes: rows.${key}`)['height'], `spikes: rows.${key}.height`)]));
  const failures: string[] = [];
  const keys = Object.keys(heights).sort();
  const want = valid.map((p) => p.place).sort();
  if (JSON.stringify(keys) !== JSON.stringify(want)) failures.push(`the map draws ${keys.length} boxes, ${show(keys)}, want one for each of the ${want.length} valid rows, ${show(want)}`);
  const ratio = (heights['town'] ?? Number.NaN) / (heights['hamlet'] ?? Number.NaN);
  if (!(Math.abs(ratio - peopleOf('town') / peopleOf('hamlet')) <= 1e-6)) failures.push(`the box of 1,000 people is ${heights['town']} and the box of 100 people ${heights['hamlet']} world units tall, a ratio of ${ratio}, want 10 within 1e-6`);
  return failures;
}

function refusalFailures(reply: JsonObject): string[] {
  const issues = (Array.isArray(reply['issues']) ? reply['issues'] : []).filter(isObject);
  const naming = issues.filter((i) => i['severity'] === 'error' && i['code'] === 'geo.height_scale' && (strings(i['ids']).includes('spikes') || String(i['path'] ?? '').startsWith('items/spikes')));
  return naming.length ? [] : [`the log height scale is not refused with a geo.height_scale error naming spikes: ${show(reply)}`];
}

function clampFailures(row: Row | undefined): string[] {
  const label = 'the clamp on spikes';
  if (!row) return [`${label}: the figure has no honest-numbers row`];
  const numbers = (Array.isArray(row.raw['numbers']) ? row.raw['numbers'] : []).filter(isObject);
  const own = numbers.filter((n) => namesItem(n['item'], 'clamp_note'));
  const shown = (value: number): JsonValue[] => own.filter((n) => typeof n['text'] === 'string' && Number(n['text'].replace(/[,\s]/g, '')) === value);
  const traced = (list: JsonValue[]): boolean => list.some((n) => isObject(n) && strings(n['source']).some((s) => s === 'spikes' || s.startsWith('items/spikes')));
  return [
    ...(traced(shown(CLAMP.clipped)) ? [] : [`${label}: no number clamp_note shows reads the ${CLAMP.clipped} clipped rows, traced to spikes: ${show(own)} (all numbers: ${show(numbers, 800)})`]),
    ...(traced(shown(CLAMP.max)) ? [] : [`${label}: no number clamp_note shows reads the bound ${CLAMP.max}, traced to spikes: ${show(own)}`]),
  ];
}
const clampRow = (planted?: Planted): Row | undefined => {
  const fig: Fig = { name: 'the clamped spike map', doc: docId(3), document: spikeScene(docId(3), { scale: 'linear', clamp: true, key: false }, 'you:you'), stored: [] };
  const bin = binary('deep-show');
  return withPlant(planted, () => judge(bin, temp('evidence'), [fig]).judged[fig.name]?.row);
};

describe(`${AC[6]} a spike map of people per place on map boxes`, () => {
  it(`${AC[6]} heights of 100 and 1,000 people differ by exactly 10 times in world units, the box count equals the valid rows, and a log height scale is refused, naming the item`, () => {
    const [linear, log] = [docId(1), docId(2)];
    const replies = withPlant(undefined, () => run(binary('deep-show'), scenarioOf(temp('evidence'), [linear, log], [
      deepShow(linear, strip(spikeScene(linear, { scale: 'linear', clamp: false, key: false }))),
      geometry(linear, ['spikes']),
      deepShow(log, strip(spikeScene(log, { scale: 'log', clamp: false, key: false }))),
    ])));
    presented(replies[0]!, 'the linear spike map');
    none([...boxFailures(replies[1]!), ...refusalFailures(replies[2]!)], 'the spike heights and the log scale');
  }, TIMEOUT);

  it(`${AC[6]} a clamp shows the clipped row count and its bound on screen, and a planted hidden clamp fails`, () => {
    none(clampFailures(clampRow()), 'the clamp\'s disclosure');
    plantedFails(clampFailures(clampRow('hidden_clamp')), 'the clamp on spikes', 'hidden_clamp');
  }, TIMEOUT);
});
