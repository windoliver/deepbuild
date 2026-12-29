import { join } from 'node:path';
import { REPO, arr, derivedOf, isObject, runShow, scenario, show, shown, type JsonObject, type JsonValue, type Pack } from '../433/helpers.ts';

export const SOURCE = {
  project: 'Godot Engine',
  commit: 'ed1daf0bf001b61586d9930840f2f1394092c079',
  file: 'tests/scene/test_box_container.cpp',
  lines: '535-600',
  testCase: '[SceneTree][BoxContainer] VBoxContainer, subcase "Expanding children"',
  use: 'port: no upstream code is copied; its setup and assertions are re-expressed on our documents with its numbers',
  license: 'MIT',
  notice: 'Copyright (c) 2014-present Godot Engine contributors (see AUTHORS.md). Copyright (c) 2007-2014 Juan Linietsky, Ariel Manzur.',
} as const;

export const SLOW = 3_600_000;
export const PACK: Pack = { id: 'deepbuild/scene_m', version: '1.3.0', dir: join(REPO, 'packs', 'scene_m-1.3.0') };
export const PLANTED = 'scene2d_expand_dropped';
export const SESSION = 'sess-alpha';

export const BOX = 'vbox_container';
export const FIRST = 'child_control_1';
export const SECOND = 'child_control_2';
export const COLUMN = { size: [100, 100], separation: 0 } as const;

export interface Stage { title: string; first: JsonObject; second: JsonObject; want: { first: Placed; second: Placed } }
export interface Placed { x: number; y: number; height: number }
export interface Seen { stage: Stage; shown: JsonObject; first: JsonObject; second: JsonObject }

const docId = (n: number): string => `01JB2038B${String(n).padStart(17, '0')}`;

function columnDoc(stage: Stage): JsonObject {
  const written: Record<string, JsonObject> = {
    [BOX]: { kind: 'VBoxContainer', params: { position: [0, 0], size: [...COLUMN.size], separation: COLUMN.separation } },
    [FIRST]: { kind: 'Control', parent: BOX, params: stage.first },
    [SECOND]: { kind: 'Control', parent: BOX, params: stage.second },
  };
  const items: JsonObject = {};
  Object.entries(written).forEach(([id, item], i) => { items[id] = { id, name: id, order: `a${String(i).padStart(3, '0')}`, ...item }; });
  return {
    format: 1, profile: 'figure', title: stage.title, description: `${stage.title}: the column of ${SOURCE.file} at ${SOURCE.commit.slice(0, 10)}, in u.`,
    size: [...COLUMN.size], packs: [`${PACK.id}@${PACK.version}`], items,
  };
}

const frameOf = (instance: string): string => `${instance}.frame`;
const boundsCall = (doc: string, id: string): JsonObject => ({ call: 'deep_query', session: SESSION, doc, paths: [`items/${id}/bounds`], at: ['0s'] });

export function layOut(bin: string, evidence: string, stages: Stage[], planted?: string): Seen[] {
  const ids = stages.map((_, i) => docId(i + 1));
  const calls = stages.flatMap((stage, i) => [show(ids[i]!, columnDoc(stage)), boundsCall(ids[i]!, frameOf(FIRST)), boundsCall(ids[i]!, frameOf(SECOND))]);
  const sc = scenario(evidence, ids, calls, [PACK]);
  if (planted) sc['planted'] = planted;
  const replies = runShow(bin, sc);
  return stages.map((stage, i) => ({ stage, shown: replies[3 * i]!, first: replies[3 * i + 1]!, second: replies[3 * i + 2]! }));
}

const listed = (reply: JsonObject, key: 'issues' | 'notices'): JsonObject[] => (Array.isArray(reply[key]) ? arr(reply[key], key).filter(isObject) : []);

export function admissionProblems(s: Seen): string[] {
  const out: string[] = [];
  const errors = listed(s.shown, 'issues').filter((i) => i['severity'] === 'error');
  const unknown = listed(s.shown, 'notices').filter((n) => n['code'] === 'unknown_kind');
  if (s.shown['outcome'] !== 'presented') out.push(`${s.stage.title}: the revision was ${shown(s.shown['outcome'])}, not presented`);
  if (errors.length) out.push(`${s.stage.title}: check raised ${shown(errors)}`);
  if (unknown.length) out.push(`${s.stage.title}: unknown_kind for ${shown(unknown)}`);
  for (const instance of [BOX, FIRST, SECOND]) {
    const frame = derivedOf(s.shown, instance).find((d) => d.id === frameOf(instance));
    if (frame?.kind !== 'frame@1') out.push(`${s.stage.title}: ${instance} expands to ${shown(derivedOf(s.shown, instance).map((d) => `${d.id} ${d.kind}`))}, with no frame@1 ${frameOf(instance)}`);
  }
  return out;
}

function boxOf(reply: JsonObject, id: string): [number, number, number, number] | string {
  const path = `items/${id}/bounds`;
  const values = isObject(reply['values']) ? reply['values'] : {};
  const read = values[path];
  const box: JsonValue | undefined = Array.isArray(read) && read.length === 1 ? read[0] : read;
  if (!Array.isArray(box) || box.length !== 2) return `deep_query answers ${shown(reply)} for ${path}`;
  const [lo, hi] = [box[0], box[1]];
  if (!Array.isArray(lo) || !Array.isArray(hi)) return `deep_query answers ${shown(reply)} for ${path}`;
  const numbers = [lo[0], lo[1], hi[0], hi[1]];
  if (!numbers.every((n) => typeof n === 'number' && Number.isFinite(n))) return `deep_query answers ${shown(reply)} for ${path}`;
  return numbers as [number, number, number, number];
}

const fmt = (x: number): string => String(Math.round(x * 1e4) / 1e4);

function placedProblems(title: string, instance: string, reply: JsonObject, want: Placed, tolerance: number): string[] {
  const box = boxOf(reply, frameOf(instance));
  if (typeof box === 'string') return [`${title}: ${instance} has no evaluated box: ${box}`];
  const [x0, y0, , y1] = box;
  const out: string[] = [];
  if (Math.abs(y1 - y0 - want.height) > tolerance) out.push(`${title}: ${instance} is ${fmt(y1 - y0)} u tall, not ${want.height} u within ${tolerance} u`);
  if (Math.abs(x0 - want.x) > tolerance || Math.abs(y0 - want.y) > tolerance) out.push(`${title}: ${instance} sits at (${fmt(x0)}, ${fmt(y0)}) u, not (${want.x}, ${want.y}) u within ${tolerance} u`);
  return out;
}

export const heightProblems = (s: Seen, tolerance: number): string[] => [
  ...placedProblems(s.stage.title, FIRST, s.first, s.stage.want.first, tolerance),
  ...placedProblems(s.stage.title, SECOND, s.second, s.stage.want.second, tolerance),
];

export const sourceLine = `${SOURCE.project} ${SOURCE.file}:${SOURCE.lines} at ${SOURCE.commit} (${SOURCE.license}; ${SOURCE.notice})`;
