import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect } from 'vitest';
import { decodePng, getEvidence, putEvidence, sha256, type Image } from '../501/helpers.ts';
import { REPO, blocked, isObject, obj, present, presented, runShow, scenarioOf, show, str, type JsonObject, type JsonValue } from '../169/helpers.ts';
import { sawtoothPlateDoc } from '../5327/helpers.ts';
import { chairsDocument, chairsUsda, waterXyz } from '../517-redraft-ac9/fixtures.ts';

export const AC = '#5472.09392e30';
export const PLANT = 'view_skips_instances';
export const MIN_SUBJECT_SHARE = 0.01;

const ulid = (n: number): string => `01JB5472D${String(n).padStart(17, '0')}`;

export interface Shown { name: string; document: JsonObject; subjects: string[]; kept: Buffer[] }

function importOutputs(tool: string, from: string, file: Buffer): Map<string, Buffer> {
  const env = { ...process.env };
  delete env['DEEP_517_PLANT'];
  const line = JSON.stringify({ params: { from }, inputs: { file: file.toString('base64') } });
  const run = spawnSync(process.execPath, [join(REPO, 'packages', 'jobs', 'import', tool)], { cwd: REPO, input: `${line}\n`, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  expect(run.status, `${tool} runs: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = obj(JSON.parse((run.stdout ?? '').trim()) as JsonValue, `${tool}'s answer`);
  const outputs = obj(answer['outputs'], `${tool} converts ${from}: ${show(answer, 600)}`);
  return new Map(Object.entries(outputs).map(([name, b64]) => [name, Buffer.from(str(b64, `${tool}'s ${name} output`), 'base64')]));
}

const named = (items: Record<string, JsonObject>): JsonObject =>
  Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }]));

export function ballShown(): Shown {
  const document: JsonObject = {
    format: 1, id: ulid(1), profile: 'scene', title: 'One ball', description: 'One visible ball and a camera: a #5472 acceptance fixture.',
    size: [1280, 720], camera: 'cam', requires: { modules: { scene3d: '^1' } },
    items: named({
      ball: { kind: 'ball@1', params: { radius: 1 } },
      cam: { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0, 0], orbit: { azimuth: 30, elevation: 20, distance: 6 }, fov: 40, near: 0.1, far: 100 } },
    }),
  };
  return { name: 'the ball', document, subjects: ['ball'], kept: [] };
}

export function plateShown(): Shown {
  return { name: 'the #5327 plate', document: { ...sawtoothPlateDoc(), id: ulid(2) }, subjects: ['ground'], kept: [] };
}

export function waterShown(): Shown {
  const out = importOutputs('molecule/molecule.mjs', 'molecule', waterXyz());
  const fragment = obj(JSON.parse(out.get('fragment')!.toString('utf8')) as JsonValue, 'the water fragment');
  delete fragment['layers'];
  for (const item of Object.values(obj(fragment['items'], 'the water fragment\'s items'))) if (isObject(item)) delete item['layer'];
  fragment['id'] = ulid(3);
  return { name: 'the water molecule', document: fragment, subjects: ['atoms', 'bonds'], kept: [...out.values()] };
}

export function chairsShown(): Shown {
  const mesh = importOutputs('scene/scene.mjs', 'scene', chairsUsda()).get('mesh');
  expect(mesh, 'the chairs import writes a mesh output').toBeDefined();
  const document = chairsDocument(sha256(mesh!));
  const items = obj(document['items'], 'the chairs document\'s items');
  items['sky'] = { id: 'sky', name: 'sky', order: 'a0003', kind: 'sky@1', params: { top: [0.75, 0.82, 0.92, 1], low: [0.92, 0.92, 0.9, 1], ambient_top: [0.5, 0.5, 0.55], ambient_low: [0.35, 0.33, 0.3] } };
  document['id'] = ulid(4);
  return { name: 'the three chairs', document, subjects: ['chairs'], kept: [mesh!] };
}

function withoutSubjects(s: Shown, id: string): JsonObject {
  const hidden = JSON.parse(JSON.stringify(s.document)) as JsonObject;
  hidden['id'] = id;
  const items = obj(hidden['items'], `${s.name}: items`);
  for (const subject of s.subjects) obj(items[subject], `${s.name}: the item ${subject}`)['visible'] = false;
  return hidden;
}

const temps: string[] = [];
afterEach(() => { for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true }); });

export interface Pictures { view: Image; eval: Image; bare: Image; hashes: { view: string; eval: string } }

function snapshotOf(reply: JsonObject | undefined, key: 'snapshot' | 'snapshots', what: string): string {
  const r = obj(reply, what);
  const snap = key === 'snapshot' ? r['snapshot'] : Array.isArray(r['snapshots']) ? r['snapshots'][0] : undefined;
  if (!isObject(snap) || typeof snap['sha256'] !== 'string') blocked(`${what} gave no picture (a GPU is needed): ${show(r, 2000)}`);
  return snap['sha256'] as string;
}

export function pictures(bin: string, s: Shown, planted?: string): Pictures {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-5472-'));
  temps.push(evidence);
  for (const bytes of s.kept) putEvidence(evidence, bytes);
  const doc = str(s.document['id'], `${s.name}: its id`);
  const bareDoc = ulid(9);
  const calls: JsonObject[] = [
    present(doc, s.document),
    present(bareDoc, withoutSubjects(s, bareDoc)),
    { call: 'view', panel: 'main' },
    { call: 'eval', doc, t: 0, pixels: true },
    { call: 'eval', doc: bareDoc, t: 0, pixels: true },
  ];
  const r = runShow(bin, scenarioOf({ evidence, docs: [doc, bareDoc], calls, ...(planted ? { planted } : {}) }), s.name);
  presented(r[0], `${s.name}: the deep show`);
  presented(r[1], `${s.name} without ${s.subjects.join(', ')}: the deep show`);
  for (const k of [3, 4]) expect(r[k]!['outcome'], `${s.name}: the eval is evaluated: ${show(r[k], 2000)}`).toBe('evaluated');
  const viewSha = snapshotOf(r[2], 'snapshot', `${s.name}: the view of the main panel`);
  const evalSha = snapshotOf(r[3], 'snapshots', `${s.name}: the eval with pixels`);
  const bareSha = snapshotOf(r[4], 'snapshots', `${s.name} without ${s.subjects.join(', ')}: the eval with pixels`);
  const read = (sha: string, what: string): Image => decodePng(getEvidence(evidence, sha, what));
  return {
    view: read(viewSha, `${s.name}: the view`), eval: read(evalSha, `${s.name}: the eval`), bare: read(bareSha, `${s.name} without its subject: the eval`),
    hashes: { view: viewSha, eval: evalSha },
  };
}

const samePixel = (a: Image, b: Image, i: number): boolean =>
  a.rgba[i] === b.rgba[i] && a.rgba[i + 1] === b.rgba[i + 1] && a.rgba[i + 2] === b.rgba[i + 2] && a.rgba[i + 3] === b.rgba[i + 3];

export function differences(s: Shown, p: Pictures): string[] {
  const { width, height } = p.eval;
  const sizes = [p.view, p.bare].map((img) => `${img.width} × ${img.height}`);
  if (sizes.some((size) => size !== `${width} × ${height}`)) return [`${s.name}: the view is ${sizes[0]} px, eval's picture ${width} × ${height} px and eval's picture without ${s.subjects.join(', ')} ${sizes[1]} px`];
  const total = width * height;
  let subject = 0; let apart = 0; let apartOnSubject = 0; let bareOnSubject = 0;
  for (let i = 0; i < total * 4; i += 4) {
    const onSubject = !samePixel(p.eval, p.bare, i);
    if (onSubject) subject++;
    if (samePixel(p.view, p.eval, i)) continue;
    apart++;
    if (!onSubject) continue;
    apartOnSubject++;
    if (samePixel(p.view, p.bare, i)) bareOnSubject++;
  }
  const problems: string[] = [];
  const least = Math.ceil(total * MIN_SUBJECT_SHARE);
  const hashes = `view ${p.hashes.view}, eval ${p.hashes.eval}`;
  if (subject < least) problems.push(`${s.name}: eval draws ${s.subjects.join(', ')} at ${subject} px of ${total}, under the ${least} a known foreground needs`);
  if (apartOnSubject > 0) problems.push(`${s.name}: where eval draws ${s.subjects.join(', ')} (${subject} px), the view differs at ${apartOnSubject} px, ${bareOnSubject} of them as the frame without ${s.subjects.join(', ')} (${hashes})`);
  if (apart > apartOnSubject) problems.push(`${s.name}: the view differs from eval's picture at ${apart - apartOnSubject} px outside ${s.subjects.join(', ')} (${hashes})`);
  return problems;
}
