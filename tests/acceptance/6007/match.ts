import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, arr, obj, sha256, show, str, type JsonObject, type JsonValue } from '../190/helpers.ts';
import { DOC, putPiece } from '../556/helpers.ts';
import { team } from './helpers.ts';
import { readRules, type P2, type Rules } from './rules.ts';
import type { Recorded } from './reference.ts';

const GALLERY = join(REPO, 'crates/deep-show/gallery'), NAME = 'team_01_match';
export const ITEM = 'match', SEED = 6007, RUNS = 20, RATE = 60, STEPS = 180 * RATE + 30;
const path = (name: string): string => `${ITEM}.${name}`;

export const FORM: JsonObject = {
  units: { pos: path('pos'), side: path('side'), alive: path('alive') }, controlled: path('controlled'),
  ball: { pos: path('ball'), vel: path('ball_vel'), holder: path('holder') },
  pitch: { min: [-52.5, 0, -34], max: [52.5, 10, 34] },
  goals: { 1: { min: [-54.5, 0, -3.66], max: [-52.5, 2.44, 3.66] }, 2: { min: [52.5, 0, -3.66], max: [54.5, 2.44, 3.66] } },
  score: path('score'), call: path('call'), move: 'move', pass: 'pass', shoot: 'shoot', tackle: 'tackle', switch: 'switch',
};
export const PLAY: JsonObject = {
  team: FORM,
  actions: {
    move: { control: 'pad', action: 'left', args: 'stick' }, pass: { control: 'to', args: 'row' }, shoot: { control: 'aim', args: 'point' },
    tackle: { control: 'pad', action: 'tackle', args: 'none' }, switch: { control: 'pad', action: 'switch', args: 'none' },
  },
  legal: { rows: path('rows'), count: path('count') },
  values: { over: path('over') },
};
export const playmaker = (beside: JsonObject = {}): JsonObject => ({ playmaker: { side: 1 }, ...beside });
export const WIN = 'win';
export const GOALS: JsonObject[] = [{ name: WIN, when: `over == 1 && ${path('score')}[0] > ${path('score')}[1]` }];

export interface Variant { stands?: boolean; givesOffPost?: boolean }
export interface Match { piece: JsonObject; rules: Rules }
const fixtureBytes = (v: Variant): Buffer => {
  const b = Buffer.alloc(8);
  b.writeInt32LE(Number(v.stands ?? false), 0);
  b.writeInt32LE(Number(v.givesOffPost ?? false), 4);
  return b;
};
export function matchPiece(v: Variant = {}): Match {
  const files = new Map(readdirSync(GALLERY).filter((f) => f.startsWith(NAME)).map((f) => readFileSync(join(GALLERY, f))).map((b) => [sha256(b), b]));
  expect(files.size, `${NAME}.json and its assets are in crates/deep-show/gallery`).toBeGreaterThan(0);
  const document = JSON.parse(readFileSync(join(GALLERY, `${NAME}.json`), 'utf8')) as JsonObject;
  const params = obj(obj(obj(document['items'], 'items')[ITEM], ITEM)['params'], `${ITEM}.params`);
  const [table, fixture] = arr(params['assets'], `${ITEM}.assets`).map((a) => str(a, 'an asset'));
  expect(files.get(fixture!), 'the shipped fixture is 8 zero bytes').toEqual(fixtureBytes({}));
  const planted = fixtureBytes(v), assets: Record<string, string> = { ...team().assets };
  for (const [sha, bytes] of files) assets[sha] = bytes.toString('base64');
  assets[sha256(planted)] = planted.toString('base64');
  const item: JsonObject = { kind: 'logic@1', params: { ...params, assets: [table!, sha256(planted)] } };
  const budget = document['budget'] as JsonObject | undefined;
  return { rules: readRules(files.get(table!)!), piece: { seed: document['seed']!, ...(budget?.['class'] ? { class: budget['class'] } : {}), packs: [], controls: document['controls']!, items: { [ITEM]: item }, assets } };
}

const docs = Object.values(DOC);
const kept = new Map<string, string>();
export function keep(v: Variant = {}): string {
  const key = JSON.stringify(v);
  if (!kept.has(key)) kept.set(key, putPiece(docs[kept.size]!, matchPiece(v).piece));
  return kept.get(key)!;
}

const RECORDED = ['pos', 'side', 'alive', 'ball', 'holder', 'event', 'call'] as const;
export const RECORDED_PATHS = RECORDED.map(path);
export interface Recording { frames: Recorded[]; calls: number[] }
export function recordingOf(reply: JsonObject): Recording {
  const values = obj(reply['values'], 'the play\'s values');
  const series = (name: (typeof RECORDED)[number]): number[][] => arr(values[path(name)], path(name)).map((v) => (Array.isArray(v) ? v : [v]).flat(3).map(Number));
  const [pos, side, alive, ball, holder, event, call] = RECORDED.map(series) as [number[][], number[][], number[][], number[][], number[][], number[][], number[][]];
  expect(pos.length, `a value a step: ${show(reply['steps'] as JsonValue)} steps`).toBe(STEPS);
  const frames = pos.map((p, k): Recorded => ({
    pos: side[k]!.map((_, u): P2 => [p[3 * u]!, p[3 * u + 2]!]), side: side[k]!, alive: alive[k]!,
    ball: [ball[k]![0]!, ball[k]![2]!, ball[k]![1]!], holder: holder[k]![0]!,
    events: [0, 4].map((at) => ({ kind: event[k]![at]!, unit: event[k]![at + 1]!, other: event[k]![at + 2]! })),
  }));
  return { frames, calls: call.map((c) => c[0]!) };
}
