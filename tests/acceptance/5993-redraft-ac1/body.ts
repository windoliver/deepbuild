import { CAR } from '../5993/fixtures.ts';
import { numbersOf, obj, rowsOf, seconds, show, statesOf, type JsonObject } from '../5993/helpers.ts';

export const FIXTURE_KG = 1000;
const ROUNDING_KG = 0.001;
const OUTPUTS = ['shell', 'mass', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'contact_fl', 'contact_fr', 'contact_rl', 'contact_rr'];

export function massChanges(reply: JsonObject, states: number, what: string): string[] {
  const read = numbersOf(reply, 'mass', states, what);
  const start = read[0]!;
  const changed = read.findIndex((m) => m !== start);
  return [
    ...(Math.abs(start - FIXTURE_KG) <= ROUNDING_KG ? [] : [`${what}: ${CAR} reads ${start} kg at the start, not ${FIXTURE_KG} kg`]),
    ...(changed < 0 ? [] : [`${what}: ${CAR} reads ${read[changed]} kg at ${seconds(changed)}, and ${start} kg before`]),
  ];
}

export function bodyDiffers(plain: JsonObject, dented: JsonObject, states: number): string[] {
  const seriesOf = (r: JsonObject): JsonObject => obj(obj(r['outputs'], 'outputs')['series'], 'outputs.series');
  const [a, b] = [seriesOf(plain), seriesOf(dented)];
  const [want, got] = [statesOf(plain, CAR, states, 'the plain car'), statesOf(dented, CAR, states, 'the dented car')];
  const moves = want.findIndex((s, k) => show(s as unknown as JsonObject) !== show(got[k] as unknown as JsonObject));
  return [
    ...(moves < 0 ? [] : [`${CAR} moves otherwise with dents, first at step ${moves}`]),
    ...OUTPUTS.filter((id) => a[id] === undefined || JSON.stringify(a[id]) !== JSON.stringify(b[id])).map((id) => `the output ${id} reads otherwise with dents`),
    ...(JSON.stringify(rowsOf(plain, 'the plain car').map((r) => r.raw)) === JSON.stringify(rowsOf(dented, 'the dented car').map((r) => r.raw)) ? [] : ['the contacts and hits differ with dents']),
  ];
}
