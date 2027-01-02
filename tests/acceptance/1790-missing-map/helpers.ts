import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect } from 'vitest';
import { ALPHA, PROCESSES, REPO, SESSIONS, arr, isObject, obj, run, show, str, ulid, type JsonObject } from '../138/helpers.ts';
import { imageOfOneMib, put } from '../1790/fixture.ts';
import { closureCheck, plantedReq } from '../1790/helpers.ts';

export { useEvidence } from '../138/helpers.ts';
export { CLEAN, TIMEOUT, useShows } from '../1790/helpers.ts';

export const MISSING_MAP = '#1790.3cde0728';

const DOC = ulid('01JB1790D', 8);
const CLAIM = `claim:${ulid('01JB1790C', 8)}`;
const MATERIAL = 'paper';
const WEARER = 'card';
const SUBJECT = 'hero';
const MAP_PATH = `items/${MATERIAL}/params/maps/base_color`;
const MAP_SEED = 9;
const SIZE = [320, 240];
const SOFTWARE_ADAPTER = 'libvulkan_lvp.so';
const MISSING = 'asset_missing';

export interface World { store: string; exports: string; map: string; document: JsonObject }
export interface Requirement { id: string; check: JsonObject }
export interface Opened { shown: JsonObject; rows: Map<string, JsonObject>; revision: string; exported: JsonObject; files: string[] }

const CLOSURE: Requirement = { id: plantedReq(0), check: closureCheck() };
export const READING_THE_WEARER: readonly Requirement[] = [
  CLOSURE,
  { id: plantedReq(1), check: { kind: 'camera.framing', keep: [WEARER] } },
  { id: plantedReq(2), check: { kind: 'geometry.audit', scope: 'scene', support: { floating: [WEARER] } } },
];
export const TOUCHING_THE_WEARER: readonly Requirement[] = [...READING_THE_WEARER, { id: plantedReq(3), check: { kind: 'render.exposure', subject: SUBJECT } }];
export const readingFieldsAlone = (revision: string): readonly Requirement[] => [
  { id: plantedReq(4), check: { kind: 'document.validate' } },
  { id: plantedReq(5), check: { kind: 'document.changes', since: revision, within: [], created: 'refuse' } },
];

function sceneWearing(map: string): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 1, 6], target: [0, 1, 0], fov: 40, near: 0.1, far: 200 } },
    night: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    [MATERIAL]: { kind: 'material@1', params: { base_color: [1, 1, 1, 1], unlit: true, maps: { base_color: map } } },
    [WEARER]: { kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: [0, 1, 0] }, material: MATERIAL },
  };
  return {
    format: 1, profile: 'scene', title: 'A mapped box', description: 'One box that wears a material with a base color map.',
    size: [...SIZE], camera: 'cam', transport: { span: '1s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1' }, kinds: ['material@1.1'] },
    collections: { [SUBJECT]: { members: [WEARER] } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${k}`, ...item }])),
  };
}

export function worldIn(root: string): World {
  const store = join(root, 'evidence');
  mkdirSync(store, { recursive: true });
  const map = put(store, imageOfOneMib(MAP_SEED));
  return { store, exports: join(root, 'exports'), map, document: sceneWearing(map) };
}

export function deleteMap(world: World): void {
  rmSync(join(world.store, world.map.slice(0, 2), world.map.slice(2)));
}

export function restoreMap(world: World): void {
  expect(put(world.store, imageOfOneMib(MAP_SEED)), 'the restored bytes are the map\'s own').toBe(world.map);
}

export function besideSoftwareAdapter(bin: string): string {
  const built = join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', SOFTWARE_ADAPTER);
  if (existsSync(built)) copyFileSync(built, join(dirname(bin), SOFTWARE_ADAPTER));
  return bin;
}

const filesUnder = (folder: string): string[] =>
  (existsSync(folder) ? readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => !entry.isDirectory()).map((entry) => entry.name).sort() : []);

export function openInFreshProcess(bin: string, world: World, name: string, requirements: readonly Requirement[]): Opened {
  const folder = join(world.exports, name);
  mkdirSync(folder, { recursive: true });
  const [shown, judged, exported] = run(bin, {
    evidence: world.store, sessions: SESSIONS, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } },
    claims: { [CLAIM]: { session: ALPHA.id, deliverables: [DOC], requirements: requirements.map(({ id, check }) => ({ id, check })) } },
    calls: [
      { call: 'deep_show', session: ALPHA.id, doc: DOC, document: world.document, t: '0s', size: [...SIZE], include: ['issues', 'pixels'] },
      { call: 'verdict', claim: CLAIM },
      { call: 'export', doc: DOC, out: join(folder, 'frames'), range: { still: { t: 0 } }, video: { codec: 'png_seq' } },
    ],
  });
  const rows = arr(judged!['requirements'], `${name}: the verdict's requirements`).filter(isObject);
  const revisions = arr(obj(judged!['key'], `${name}: the verdict's key`)['revisions'], `${name}: the verdict's revisions`).filter(isObject);
  return {
    shown: shown!, exported: exported!, files: filesUnder(folder),
    rows: new Map(rows.map((row) => [String(row['id']), row])),
    revision: revisions.length === 1 ? str(revisions[0]!['hash'], `${name}: the judged revision's hash`) : '',
  };
}

const objectsIn = (value: unknown): JsonObject[] => (Array.isArray(value) ? value.filter(isObject) : []);

export function loadFailures(opened: Opened, world: World): string[] {
  const { shown } = opened;
  const { issues, ...reply } = shown;
  const at = [...objectsIn(issues), reply].filter((said) => said['code'] === MISSING && said['path'] === MAP_PATH);
  return [
    ...(at.length > 0 ? [] : [`the load reports no ${MISSING} at ${MAP_PATH} for the deleted map ${world.map}: ${show(shown, 2000)}`]),
    ...(at.length === 0 || at.some((said) => JSON.stringify(said).includes(world.map)) ? [] : [`the load's ${MISSING} at ${MAP_PATH} doesn't name the hash ${world.map}: ${show(at, 1500)}`]),
    ...(shown['outcome'] === 'presented' ? [`the load presents a picture with something drawn in place of the map ${world.map}`] : []),
  ];
}

export function notBlocked(opened: Opened, requirements: readonly Requirement[]): string[] {
  return requirements.filter(({ id }) => opened.rows.get(id)?.['result'] !== 'BLOCKED')
    .map(({ id, check }) => `${String(check['kind'])} reads ${show(opened.rows.get(id) ?? 'no row', 1200)}, not BLOCKED`);
}

export function blocked(opened: Opened, requirements: readonly Requirement[]): string[] {
  return requirements.filter(({ id }) => [undefined, 'BLOCKED'].includes(opened.rows.get(id)?.['result'] as string | undefined))
    .map(({ id, check }) => `${String(check['kind'])} reads ${show(opened.rows.get(id) ?? 'no row', 1200)}, where it isn't to be BLOCKED`);
}

export function closureFailures(opened: Opened, world: World): string[] {
  const row = opened.rows.get(CLOSURE.id);
  const why = [...objectsIn(row?.['blocked']), ...objectsIn(row?.['issues'])];
  return why.some((said) => said['code'] === MISSING && JSON.stringify(said).includes(world.map)) ? [] : [`document.closure gives no ${MISSING} naming the map ${world.map}: ${show(row, 1500)}`];
}

export function noFileFailures(opened: Opened, world: World): string[] {
  const none = opened.exported['outcome'] !== 'exported' && opened.files.length === 0;
  return none ? [] : [`without the map ${world.map} at ${MAP_PATH} the export answers ${String(opened.exported['outcome'])} and writes ${opened.files.length} files, where it was to write 0`];
}

export function completedFailures(opened: Opened): string[] {
  const whole = opened.exported['outcome'] === 'exported' && opened.files.filter((file) => file.endsWith('.png')).length === 1;
  return whole ? [] : [`the export doesn't complete with 1 PNG frame; its files are ${opened.files.join(', ') || 'none'}: ${show(opened.exported, 2000)}`];
}
