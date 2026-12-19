import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { expect } from 'vitest';
import { LICENSE, REPO, arr, cleanEnv, frameAt, framesOf, num, obj, str, tilde, valueOf, writeAsset, writeJson, type JsonObject, type JsonValue } from '../../526/gpu/helpers.ts';
import { matrixOf, plainLook, runShow } from '../../526-redraft-b/helpers.ts';
import { putEvidence, rowOf, scenarioOf, verdict, type Row } from '../../1938/helpers.ts';
import { BONES, type V3 } from './character.ts';

export { failsNaming, frameAt, framesOf, none, requireMetal, useBin, useDir, valueOf } from '../../526/gpu/helpers.ts';
export { runGpu } from '../../526-redraft-b/helpers.ts';
export type { JsonObject };

export const AC16 = 'AC16 #527.08aa2fff';
export const AC17 = 'AC17 #527.100009b1';
export const AC18 = 'AC18 #527.6b502bbe';
export const AC19 = 'AC19 #527.04504da4';
export const AC20 = 'AC20 #527.e010e91d';
export const TIMEOUT = 7_200_000;
const FLICKS = 705_600_000;
export const WALKER = 'walker';
export const MIRRORED = 'mirrored';
export const CURVE = 'path';
const LAYER = 'alpha-main';

export interface Rig { asset: { sha: string; path: string }; map: { sha: string; path: string }; glb: Buffer; bones: Buffer }
export interface Placed { item: string; clip: 'walk' | 'turn'; mirror?: boolean; root?: JsonObject; plants?: boolean }
interface Scene { title: string; mapSha: string; assetSha: string; placed: Placed[]; fps: number; items?: Record<string, JsonObject> }

type BoneMapJob = (params: { profiles: string[]; require: string[] }, mesh: Buffer) => { bone_map: Buffer };
async function humanoidMap(glb: Buffer): Promise<Buffer> {
  const job = (await import(join(REPO, 'packages', 'jobs', 'asset-tools', 'mesh', 'bones.mjs'))) as { boneMap: BoneMapJob };
  return job.boneMap({ profiles: ['humanoid'], require: [...BONES] }, glb).bone_map;
}

export async function rigIn(dir: string, glb: Buffer): Promise<Rig> {
  const bones = await humanoidMap(glb);
  return { asset: writeAsset(dir, glb), map: writeAsset(dir, bones), glb, bones };
}

export const placementId = (p: Placed): string => `${p.item}-${p.clip}`;

export function sceneDoc(s: Scene): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [3, 1.6, 4.5], target: [0, 0.9, 0.6], fov: 45, near: 0.1, far: 60 } },
    sky: { kind: 'sky@1', params: { top: [0.3, 0.4, 0.7, 1], low: [0.7, 0.7, 0.7, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.1, 0.1, 0.1] } },
    ...(s.items ?? {}),
    ...Object.fromEntries(s.placed.map((p) => [p.item, { kind: 'mesh.asset@1', params: { sha256: s.assetSha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } }])),
  };
  const stored: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { stored[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, layer: LAYER, ...item }; });
  const clips = [...new Set(s.placed.map((p) => p.clip))];
  return {
    format: 1, profile: 'scene', title: s.title, description: `${s.title}: a #527 acceptance fixture.`, size: [320, 240], camera: 'cam', requires: { modules: { scene3d: '^1' } },
    layers: { [LAYER]: { writer: 'agent:thread-alpha', title: 'Claude Code: the loop', order: 'a0' } },
    transport: { span: '2.4s', frame_rate: [s.fps, 1] },
    assets: { rig: { sha256: s.assetSha, kind: 'mesh', license: LICENSE, bone_map: s.mapSha } },
    clips: Object.fromEntries(clips.map((c) => [c, { from_asset: { asset: 'rig', animation: c } }])),
    placements: Object.fromEntries(s.placed.map((p) => [placementId(p), {
      clip: p.clip, slots: { item: p.item }, start: '0s', rate: 1, influence: 1, blend: 'replace',
      ...(p.mirror ? { mirror: true } : {}),
      ...(p.root ? { root: p.root } : {}),
      ...(p.plants ? { plants: { bones: ['foot_l', 'foot_r'], height: 0.03, speed: 0.05, min_gap: '0.1s' } } : {}),
    }])),
    items: stored,
  };
}

export function writeScene(dir: string, name: string, s: Scene): string {
  return writeJson(dir, name, { id: `${name}-527`, ...sceneDoc(s) });
}

interface View { doc: string; rig: Rig; fps: number; frames: number; evaluate: string[]; from?: number; seeks?: { after: number; to: number }[] }
export const view3d = (v: View): JsonObject => ({
  call: 'view3d', doc: v.doc, look: plainLook(), size: [320, 240], from: v.from ?? 0, frames: v.frames, fps: v.fps, capture: [],
  assets: { [v.rig.asset.sha]: v.rig.asset.path, [v.rig.map.sha]: v.rig.map.path }, evaluate: v.evaluate, ...(v.seeks ? { seeks: v.seeks } : {}),
});

export const worldPath = (item: string, bone: string): string => `items/${item}#${bone}/world`;
export const atFrame = (n: number, fps: number): string => `frame ${n} (t = ${(n / fps).toFixed(2)} s)`;

export function positionsRead(reply: JsonObject, what: string, item: string, frames: number, bones: readonly string[]): Map<number, Map<string, V3 | null>> {
  const rows = framesOf(reply, what);
  return new Map(Array.from({ length: frames }, (_, n) => {
    const f = frameAt(rows, n, what);
    return [n, new Map(bones.map((b) => {
      const m = matrixOf(valueOf(f, worldPath(item, b), what));
      return [b, m && m.every(Number.isFinite) ? [m[12]!, m[13]!, m[14]!] as V3 : null];
    }))];
  }));
}

export function matricesRead(reply: JsonObject, what: string, path: string, frames: readonly number[]): Map<number, number[] | null> {
  const rows = framesOf(reply, what);
  return new Map(frames.map((n) => [n, matrixOf(valueOf(frameAt(rows, n, what), path, what))]));
}

export const gap = (a: V3, b: V3): number => Math.max(...a.map((x, k) => Math.abs(x - b[k]!)));
export const shownV = (p: readonly number[]): string => `(${p.map((x) => x.toFixed(6)).join(', ')})`;

export const replyText = (r: JsonObject): string => tilde(JSON.stringify(r));

export function numbersIn(text: string): number[] {
  return [...text.matchAll(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi)].map(([m]) => Number(m)).filter(Number.isFinite);
}

interface Facts { bytes: Buffer; json: JsonObject }
export function clipFacts(rig: Rig, params: JsonObject, planted?: string): Facts {
  const entry = join(REPO, 'packages', 'jobs', 'asset-tools', 'mesh', 'run-clip-facts.mjs');
  const input = JSON.stringify({ params, inputs: { mesh: rig.glb.toString('base64'), bone_map: rig.bones.toString('base64') } });
  const what = `the clip_facts job${planted ? ` planted ${planted}` : ''} on ${JSON.stringify(params)}`;
  const r = spawnSync(process.execPath, [entry], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL', env: cleanEnv(planted ? { DEEP_527_PLANT: planted } : {}) });
  expect(r.error, `${what} ran: ${r.error?.message}`).toBeUndefined();
  expect(r.status, `${what} exited 0; stdout: ${tilde((r.stdout ?? '').slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  const answer = obj(JSON.parse(lines.at(-1) ?? 'null') as JsonValue, `${what}: its answer`);
  const outputs = obj(answer['outputs'], `${what} wrote outputs, not ${tilde(JSON.stringify(answer).slice(0, 800))}`);
  const bytes = Buffer.from(str(outputs['facts'], `${what}: outputs.facts`), 'base64');
  return { bytes, json: obj(JSON.parse(bytes.toString('utf8')) as JsonValue, `${what}: the facts as JSON`) };
}

interface Footstep { name: string; bone: string; frame: number }
export function footstepsOf(facts: Facts, rate: number, what: string): Footstep[] {
  return arr(facts.json['markers'], `${what}: markers`).map((m, i) => obj(m, `${what}: markers[${i}]`))
    .filter((m) => m['bone'] === 'foot_l' || m['bone'] === 'foot_r')
    .map((m, i) => ({ name: str(m['name'], `${what}: footstep ${i}'s name`), bone: String(m['bone']), frame: Math.round((num(m['t'], `${what}: footstep ${i}'s t`) * rate) / FLICKS) }));
}

const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
const DOC = ulid('01JB0527D', 1);
const CLAIM = `claim:${ulid('01JB0527C', 1)}`;
export const reqId = (n: number): string => `req:${ulid('01JB0527Q', n)}`;

export function verdictRows(show: string, evidence: string, doc: JsonObject, requirements: { id: string; check: JsonObject }[]): Map<string, Row> {
  const claims = { [CLAIM]: { session: 'sess-alpha', deliverables: [DOC], requirements } };
  const [v] = runShow(show, scenarioOf(evidence, { [DOC]: doc }, claims, [verdict(CLAIM)]));
  return new Map(requirements.map((r) => [r.id, rowOf(v!, r.id, `the requirement ${r.id} (${JSON.stringify(r.check)})`)]));
}

export const stored = (evidence: string, bytes: Buffer): string => putEvidence(evidence, bytes);
export const raisedBy = (row: Row, kind: string): JsonObject[] =>
  row.issues.filter((i) => (i.code === kind || i.check === kind) && (i.severity === 'error' || i.severity === 'warning')).map((i) => i.raw);
