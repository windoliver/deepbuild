import { putEvidence, rowOf, run as runShowJudge, scenarioOf, verdict, type Row } from '../1938/helpers.ts';
import { ortho, type JsonObject as Json } from '../423/helpers.ts';
import { decodePng, drew, evidenceBytes, mode, runShow as runShowModes, scenario, scene, seed, show, type Image } from '../427/helpers.ts';
export { far, fmt, vec3 } from '../427/helpers.ts';
import { LICENSE, SESSION_LAYER, STORED_LAYER, framesOf, matrixOf, runGpu, view3dCall, writeAsset, writeDoc } from '../526/evaluation/helpers.ts';
import { useBin, useDir } from '../526/gpu/helpers.ts';
import { channelsOf, nodeIndex, readGlb, sampleChannel } from '../526/evaluation/rig.ts';
import { FEET, HIPS_Y, WALK_CYCLES, summedTravelAtFrame, type Foot, type RootTravel, type V3 } from './rigs.ts';

export { failsNaming, none, requireMetal, type JsonObject, type JsonValue } from '../423/helpers.ts';
export { useBin, useDir, type Row };

export const AC = { 4: 'AC4 #527.cb360e42', 6: 'AC6 #527.d62eae45' } as const;
export const TIMEOUT = 3_600_000;
const FLICKS = 705_600_000;

export const WALKER = 'walker';
export const PATH = 'path';
export const CURVE_POINTS: V3[] = [[0, 0, 0], [0, 0, 1.5], [0, 0, 6]];
export const CURVE_LENGTH = 6;
export const WALKING = 'walking';
export const STOPPING = 'stopping';
export const STOP_START_S = WALK_CYCLES;
export const HIPS_WORLD = `items/${WALKER}#hips/world`;

export function walkStopDocument(sha: string, stopRoot: Json, layer: { id: string; writer: string }): Json {
  const items: Record<string, Json> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [6, 2.5, 3], target: [0, 0.8, 3], fov: 60, near: 0.05, far: 200 } },
    [PATH]: { kind: 'curve@1', params: { points: CURVE_POINTS, mode: 'linear' } },
    [WALKER]: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  };
  const ordered: Json = {};
  Object.entries(items).forEach(([id, item], k) => { ordered[id] = { id, name: id, order: `a${String(k).padStart(3, '0')}`, layer: layer.id, ...item }; });
  return {
    format: 1, profile: 'scene', title: 'A walk and a stop along a 6 m curve', description: 'A walk and a stop along a 6 m curve: a #527 acceptance fixture.',
    size: [160, 120], camera: 'cam', transport: { span: '6.25s', frame_rate: [30, 1] }, requires: { modules: { scene3d: '^1' } },
    layers: { [layer.id]: { writer: layer.writer, title: 'Main', order: 'a0' } },
    assets: { rig: { sha256: sha, kind: 'mesh', license: LICENSE } },
    clips: { walk: { from_asset: { asset: 'rig', animation: 'walk' } }, stop: { from_asset: { asset: 'rig', animation: 'stop' } } },
    placements: {
      [WALKING]: { clip: 'walk', slots: { item: WALKER }, start: '0s', order: 'a0', repeat: { count: WALK_CYCLES, mode: 'wrap' }, root: { along: { curve: PATH } } },
      [STOPPING]: { clip: 'stop', slots: { item: WALKER }, start: `${STOP_START_S}s`, order: 'a1', root: stopRoot },
    },
    items: ordered,
  };
}
export const ALONG_FROM_CLIP: Json = { along: { curve: PATH } };
export const ALONG_AT_1_4: Json = { along: { curve: PATH, speed: 1.4 } };

export interface Sampled { frame: number; world: number[] | null }
export function playedHips(gpu: string, out: string, glb: Buffer, frames: number, fps: number): Sampled[] {
  const asset = writeAsset(out, glb);
  const doc = writeDoc(out, 'walk-stop', walkStopDocument(asset.sha, ALONG_FROM_CLIP, SESSION_LAYER));
  const [reply] = runGpu(gpu, out, [view3dCall(doc, asset, { size: [160, 120], frames, fps, evaluate: [HIPS_WORLD] })]);
  return framesOf(reply!, 'the walk and the stop played').map((f) => ({ frame: f.frame, world: matrixOf(f.values[HIPS_WORLD]) }));
}

const DOC = '01JB0527D00000000000000001';
const CLAIM = 'claim:01JB0527C00000000000000001';
const REQ = 'req:01JB0527Q00000000000000001';
export const CONTACTS_CHECK: Json = { kind: 'animation.contacts', item: WALKER, bones: ['foot_l', 'foot_r'], speed: 0.05 };
export function contactsRow(showBin: string, evidence: string, glb: Buffer, stopRoot: Json): Row {
  const sha = putEvidence(evidence, glb);
  const doc = walkStopDocument(sha, stopRoot, STORED_LAYER);
  const claims = { [CLAIM]: { session: 'sess-alpha', deliverables: [DOC], requirements: [{ id: REQ, check: CONTACTS_CHECK }] } };
  const [v] = runShowJudge(showBin, scenarioOf(evidence, { [DOC]: doc }, claims, [verdict(CLAIM)]));
  return rowOf(v!, REQ, `animation.contacts on ${WALKER} (${JSON.stringify(stopRoot)} on the stop)`);
}
export const contactIssues = (row: Row): Json[] =>
  row.issues.filter((i) => i.code === 'animation.contacts' && (i.severity === 'error' || i.severity === 'warning')).map((i) => i.raw);
export const flicksOf = (seconds: number): number => Math.round(seconds * FLICKS);

export interface FootSample { t: number; pos: V3 }
export function referenceFeet(glb: Buffer, travel: RootTravel, fps: number, frames: number): Record<Foot, FootSample[]> {
  const g = readGlb(glb);
  const channel = (clip: string, foot: Foot) => channelsOf(g, clip).find((c) => c.node === nodeIndex(g, foot) && c.path === 'translation')!;
  const out = { foot_l: [] as FootSample[], foot_r: [] as FootSample[] };
  for (const foot of Object.keys(FEET) as Foot[]) {
    for (let n = 0; n < frames; n++) {
      const walking = n < WALK_CYCLES * fps;
      const local = walking ? (n % fps) / fps : (n - WALK_CYCLES * fps) / fps;
      const [x, y, z] = sampleChannel(channel(walking ? 'walk' : 'stop', foot), local);
      out[foot].push({ t: n / fps, pos: [x!, HIPS_Y + y!, summedTravelAtFrame(travel, n, fps) + z!] });
    }
  }
  return out;
}
export function slidingFrames(track: FootSample[], fps: number, height: number, speed: number): number[] {
  const at = (a: number, b: number): number => Math.hypot(...track[b]!.pos.map((v, k) => v - track[a]!.pos[k]!)) * fps;
  return track.flatMap((s, n) => {
    if (s.pos[1] >= height) return [];
    const back = n > 0 ? at(n - 1, n) : 0;
    const forward = n < track.length - 1 ? at(n, n + 1) : 0;
    return Math.max(back, forward) > speed ? [n] : [];
  });
}

export const ARM_ITEM = 'arm';
export const WRIST = `${ARM_ITEM}#wrist`;
export const SKELETON_SIZE: [number, number] = [240, 240];
const VIEW_CENTRE: V3 = [0.275, 0.125, 0];
const VIEW_WIDTH_M = 0.8;
export function armDocument(sha: string): Json {
  return scene('A two-bone arm bending its elbow', {
    cam: ortho(VIEW_CENTRE, VIEW_WIDTH_M),
    [ARM_ITEM]: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  }, {
    size: SKELETON_SIZE, transport: { span: '2s' },
    assets: { rig: { sha256: sha, kind: 'mesh', license: LICENSE } },
    clips: { bend: { from_asset: { asset: 'rig', animation: 'bend' } } },
    placements: { bending: { clip: 'bend', slots: { item: ARM_ITEM }, start: '0s' } },
  });
}
export const pixelOf = (p: V3): [number, number] => {
  const perMetre = SKELETON_SIZE[0] / VIEW_WIDTH_M;
  return [SKELETON_SIZE[0] / 2 + (p[0] - VIEW_CENTRE[0]) * perMetre, SKELETON_SIZE[1] / 2 - (p[1] - VIEW_CENTRE[1]) * perMetre];
};

export interface SkeletonFrame { sha: string; rows: Json[] }
export function skeletonFrames(showBin: string, evidence: string, glb: Buffer, times: string[], planted?: string): SkeletonFrame[] {
  const sha = seed(evidence, glb);
  const calls = [show(armDocument(sha)), ...times.map((t) => mode('skeleton', { t, size: SKELETON_SIZE }))];
  return runShowModes(showBin, scenario(evidence, calls), planted).slice(1).map((reply, i) => drew(reply, `skeleton mode at ${times[i]}`));
}
export const snapshotImage = (evidence: string, sha: string, what: string): Image => decodePng(evidenceBytes(evidence, sha, what));
export function largestChangeNear(a: Image, b: Image, centre: [number, number], radius: number): number {
  let most = 0;
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      if (Math.abs(x + 0.5 - centre[0]) > radius || Math.abs(y + 0.5 - centre[1]) > radius) continue;
      const o = (y * a.width + x) * 4;
      for (let c = 0; c < 3; c++) most = Math.max(most, Math.abs(a.rgba[o + c]! - b.rgba[o + c]!));
    }
  }
  return most;
}
