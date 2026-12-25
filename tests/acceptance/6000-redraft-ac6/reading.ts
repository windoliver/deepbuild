import { CRATE, LEAST, TO_WALL, WALL, type JsonObject, type JsonValue } from './scene.ts';

interface Clearance { item: string; metres: number }
interface Share { item: string; share: number; occluders: string[] }
export interface Reading { result: string; clearances: Clearance[]; shares: Share[] }

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const objectsIn = (v: JsonValue | undefined): JsonObject[] => (Array.isArray(v) ? v.filter(isObject) : []);
const itemOf = (v: JsonValue | undefined): string => String(v).split('#')[0]!;

export function readingOf(row: JsonObject): Reading {
  const listed = (key: string): JsonObject[] => objectsIn(row['results']).flatMap((r) => objectsIn(r[key]));
  return {
    result: String(row['result']),
    clearances: listed('paths').filter((p) => p['measure'] === 'clearance').map((p) => ({ item: itemOf(p['item']), metres: Number(p['value']) })),
    shares: listed('occluded').map((o) => ({ item: itemOf(o['item']), share: Number(o['share']), occluders: Array.isArray(o['occluders']) ? o['occluders'].map(itemOf) : [] })),
  };
}

const notPassed = (scene: string, { result }: Reading): string[] => (result === 'PASS' ? [] : [`${scene}: the row reads ${result}, not PASS`]);
export function shareFaults(reading: Reading): string[] {
  const read = reading.shares.filter((s) => s.item === CRATE);
  return [
    ...notPassed('the hidden crate', reading),
    ...(read.length > 0 ? [] : [`the hidden crate: no occluded share is listed for ${CRATE}`]),
    ...read.filter((s) => s.share !== 0 || s.occluders.length > 0).map((s) => `the hidden crate: its occluded share reads ${s.share}, not 0, hidden by ${s.occluders.join(', ') || 'nothing it names'}`),
  ];
}
export function clearanceFaults(reading: Reading): string[] {
  return [
    ...notPassed('the eye at the wall', reading),
    ...(reading.clearances.some((c) => c.item === WALL && Math.abs(c.metres - TO_WALL) < 1e-6) ? [] : [`the eye at the wall: no clearance of ${TO_WALL} m to ${WALL} is listed`]),
    ...reading.clearances.filter((c) => !(c.metres >= LEAST)).map((c) => `the eye at the wall: its clearance reads ${c.metres} m to ${c.item}, under ${LEAST} m`),
  ];
}
