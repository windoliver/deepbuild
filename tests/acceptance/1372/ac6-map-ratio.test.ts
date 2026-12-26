import { describe, it } from 'vitest';
import { MAP, MAP_RATIO_PATH, mapRatioDoc } from './fixtures.ts';
import { AC, TIMEOUT, attempt, docId, fmt, mentions, none, obj, plantedFails, presented, raisedBy, rowOf, run, scenario, show, shown, useShow, verdict, type JsonObject } from './helpers.ts';

const ID = AC[6];
const shows = useShow();
const [BOUND, TYPED] = [docId(1), docId(2)];
const RATIO = 250_000;
const TOLERANCE = 0.005;
const HONEST = { kind: 'honest_numbers' };
const TEXT = `items/${MAP.ratio}/params/text`;
const at = (doc: string): JsonObject => ({ call: 'eval', doc, t: 0, paths: [MAP_RATIO_PATH, TEXT] });

function numberIn(text: unknown): number | null {
  if (typeof text !== 'string') return null;
  const found = /1\s*:\s*([\d,\s]+)/.exec(text);
  return found ? Number(found[1]!.replace(/[,\s]/g, '')) : null;
}

function ratioFailures(plant?: string): { bound: string[]; typed: string[] } {
  const bound: string[] = [];
  const typed: string[] = [];
  const evidence = shows.folder();
  const r = run(shows.bin(), scenario(evidence, [BOUND, TYPED], [show(BOUND, mapRatioDoc(true)), show(TYPED, mapRatioDoc(false)), at(BOUND), verdict(1), verdict(2)], [{ doc: BOUND, check: HONEST }, { doc: TYPED, check: HONEST }]), 'the 200 mm map of 50 km', plant);
  attempt(bound, 'the map with a bound ratio', () => presented(r[0]!, 'the map whose ratio is bound to map_ratio'));
  attempt(bound, 'map_ratio', () => {
    const reply = r[2]!;
    if (reply['outcome'] !== 'evaluated') { bound.push(`the map's ratio is not evaluated: ${shown(reply, 600)}`); return; }
    const values = obj(reply['values'], 'values');
    const ratio = values[MAP_RATIO_PATH];
    if (typeof ratio !== 'number') bound.push(`item ${MAP.projection}: map_ratio has no number: ${shown(ratio)}`);
    else if (Math.abs(ratio / RATIO - 1) > TOLERANCE) bound.push(`item ${MAP.projection}: map_ratio reads 1:${fmt(ratio, 0)}, not 1:250,000 within 0.5%`);
    const said = numberIn(values[TEXT]);
    if (said === null || typeof ratio !== 'number' || Math.abs(said - ratio) > 0.5) bound.push(`item ${MAP.ratio}: shows ${shown(values[TEXT])}, not the map_ratio it is bound to`);
  });
  attempt(bound, 'honest numbers on the bound ratio', () => {
    const row = rowOf(obj(r[3]!, 'the verdict'), 1, 'honest numbers on the bound ratio');
    if (row.result !== 'PASS') bound.push(`honest numbers on the bound ratio is ${row.result}, not PASS: ${shown(row.raw, 900)}`);
  });
  attempt(typed, 'honest numbers on the typed ratio', () => {
    const row = rowOf(obj(r[4]!, 'the verdict'), 2, 'honest numbers on the typed ratio');
    if (row.result === 'PASS') typed.push(`honest numbers on the typed ratio is PASS: ${shown(row.raw, 900)}`);
    const raised = [...raisedBy(r[1]!), ...row.issues];
    if (!raised.some((i) => i['code'] === 'number_unsourced' && i['severity'] === 'error' && mentions(i, MAP.ratio))) typed.push(`no number_unsourced error names item ${MAP.ratio}, whose ratio is typed: ${shown(raised, 900)}`);
  });
  return { bound, typed };
}

describe(`${ID} a bound map_ratio reads 1:n from the page width and geo_km`, () => {
  it(`${ID} a 200 mm wide map of 50 km reads 1:250,000 within 0.5%, its bound text shows it and passes honest numbers, and the same ratio typed in fails honest numbers naming the item`, () => {
    const { bound, typed } = ratioFailures();
    none([...bound, ...typed], 'the bound ratio reads 1:250,000 and passes; the typed one fails');
  }, TIMEOUT);

  it(`${ID} a planted ratio that reads the map's width as screen px fails, naming map_ratio`, () => {
    plantedFails(ratioFailures('ratio_from_px').bound, 'map_ratio reads', 'ratio_from_px');
  }, TIMEOUT);
});
