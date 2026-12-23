import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { checkCall, onHost, refusedOf, type JsonObject } from '../190/helpers.ts';
import { HALF, SETTLED_Y } from '../251/helpers.ts';
import { FLICKS, issuesOf, namedIn, names, num, obj, putEvidence, show } from '../535/helpers.ts';
import { ITEM, LINE, LONE, QUERY, WORLD, carId, readsOf } from '../5990/fixtures.ts';
import { raceDocument, type Assets } from '../5990/helpers.ts';
import { camera, markBox, sceneDoc, type V3 } from '../1918/helpers.ts';

export const CRITERION = '#6296.184f929f';
export const DOC = (n: number): string => `01JB6296D${String(n).padStart(17, '0')}`;
export const STILL_AT = 2 * FLICKS;
export const SIZE = [640, 360];
export const UNDRAWN_LINE = 'kerb';
const CAR = 'car';
const PACER = 'pacer';
const PATHS = { car: `items/${CAR}/at/pos`, pacer: `items/${PACER}/at/pos` };
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #6296 acceptance tests.' };

export interface Shown { document: JsonObject; piece: JsonObject }
const field = (o: JsonObject, name: string): JsonObject => obj(o[name], name);

export function loneCar(evidence: string, line: string = LINE): Shown {
  const race: { document: JsonObject; assets: Assets } = raceDocument(LONE(0.8), QUERY);
  for (const b64 of Object.values(race.assets)) putEvidence(evidence, Buffer.from(b64, 'base64'));
  const world = field(field(race.document, 'worlds'), WORLD);
  const items = field(race.document, 'items');
  const rivals = field(items, ITEM);
  const params = field(rivals, 'params');
  const raced: JsonObject = { ...items, [ITEM]: { ...rivals, params: { ...params, race: { ...field(params, 'race'), line } } } };
  const seed = race.document['seed']!;
  const document = sceneDoc('One car on its line', '4s', {
    cam: camera([14, 9, -10], [0, 0, 8]),
    [CAR]: markBox(HALF.map((half) => 2 * half) as V3, [0, SETTLED_Y, 0]),
    [PACER]: markBox([0.3, 2, 0.3], [-3, 1, 0]),
    ...raced,
  }, {
    seed,
    requires: { modules: { scene3d: '^1', logic: '^1', physics: '^1' } },
    worlds: { [WORLD]: { ...world, outputs: { ...field(world, 'outputs'), car_pose: { from: carId(0), read: 'pose', to: `items/${CAR}/at` } } } },
    drivers: { paces: { target: `${PATHS.pacer}/2`, expr: 'a', vars: { a: `${ITEM}.along[0]` } } },
    assets: { rivals_program: { sha256: params['program']!, license: LICENSE } },
  });
  return { document, piece: { seed, world_reads: readsOf(1), worlds: { [WORLD]: world }, items: raced, assets: race.assets } };
}

export const frameCall = (doc: string): JsonObject => ({ call: 'eval', doc, t: STILL_AT, paths: Object.values(PATHS) });
export const stillCall = (doc: string, out: string): JsonObject => ({ call: 'export', doc, out, video: { codec: 'png_seq' }, range: { still: { t: STILL_AT } } });

export const logicIssues = (reply: JsonObject): JsonObject[] => issuesOf(reply).filter((i) => /logic\.step|"logic[._]/.test(JSON.stringify(i)));
export const errorsAtRivals = (reply: JsonObject): JsonObject[] => issuesOf(reply).filter((i) => i['severity'] === 'error' && names(namedIn(i), ITEM));

export function distancesInFrame(reply: JsonObject): { along: number; driven: number } {
  expect(reply['outcome'], `the frame is evaluated: ${show(reply)}`).toBe('evaluated');
  const values = field(reply, 'values');
  const z = (path: string): number => {
    const pos = values[path];
    return num(Array.isArray(pos) ? pos[2] : undefined, `${path}'s z in the frame, from ${show(values)}`);
  };
  return { along: z(PATHS.pacer), driven: z(PATHS.car) };
}

export function pngSizes(dir: string): number[][] {
  const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.png'));
  return files.map((f) => { const png = readFileSync(join(dir, f)); return [png.readUInt32BE(16), png.readUInt32BE(20)]; });
}

export function checkRefusals(piece: JsonObject): string[] {
  const [reply] = onHost([checkCall(piece)]);
  return refusedOf(reply!, 'the logic module\'s check of the piece').refusals.map((r) => String(r['what']));
}
