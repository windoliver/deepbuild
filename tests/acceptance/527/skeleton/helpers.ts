import { buildGlb, octahedronVerts, quat } from '../../526/evaluation/rig.ts';
import { LICENSE, useBin } from '../../526/gpu/helpers.ts';
import {
  decodePng, drew, evidenceBytes, far, fmt, mode, rowsOf, scene, sun, vec3, type Image, type JsonObject, type V3,
} from '../../427/helpers.ts';

export { drew, failsNaming, far, fmt, none, quietProblems, requireMetal, runShow, scenario, seed, show, useDir } from '../../427/helpers.ts';
export type { JsonObject, V3 };
export { useBin };

export const AC6 = 'AC6 #527.d62eae45';
export const AC7 = 'AC7 #527.2ed96492';
export const TIMEOUT = 3_600_000;

export const ARM = 'arm';
export const WRIST = `${ARM}#wrist`;
export const BENT_WRIST: V3 = [0.3, 0.25, 0];
export const BIND_WRIST: V3 = [0.55, 0, 0];
export const TOLERANCE = 1e-6;
export const BIND_POSE_TWIN = 'skeleton_draws_bind_pose';
export const PLAY_FPS = 20;

const RIG = 'arm_rig';
const CENTRE_PX = 6;
const CHANGED_LEVEL = 16;

export function twoBoneArmGlb(): Buffer {
  return buildGlb({
    nodes: [
      { name: 'upper_arm' },
      { name: 'forearm', parent: 'upper_arm', t: [0.3, 0, 0] },
      { name: 'wrist', parent: 'forearm', t: [0.25, 0, 0] },
    ],
    joints: ['upper_arm', 'forearm', 'wrist'],
    ...octahedronVerts([0, 0, 0], 0.03, 'upper_arm'),
    animations: { bend: [{ node: 'forearm', path: 'rotation', times: [0, 1], values: [quat([0, 0, 1], 0), quat([0, 0, 1], 90)] }] },
  });
}

function armItems(sha: string): Record<string, JsonObject> {
  return {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [BENT_WRIST[0], BENT_WRIST[1], 1.5], target: BENT_WRIST, fov: 40, near: 0.05, far: 50 } },
    key: sun(),
    [ARM]: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  };
}
const armScene = (title: string, sha: string, extra: JsonObject): JsonObject => scene(title, armItems(sha), {
  description: `${title}: a #527 skeleton mode fixture.`,
  assets: { [RIG]: { sha256: sha, kind: 'mesh', license: LICENSE } },
  ...extra,
});

export const bendingArmDoc = (sha: string): JsonObject => armScene('A two-bone arm bending its elbow', sha, {
  transport: { span: '2s', frame_rate: [PLAY_FPS, 1] },
  clips: { bend: { from_asset: { asset: RIG, animation: 'bend' } } },
  placements: { 'arm-bend': { clip: 'bend', slots: { item: ARM }, start: '0s', order: 'a0' } },
});
export const restingArmDoc = (sha: string): JsonObject => armScene('A two-bone arm at rest', sha, {});

export const skeletonAt = (t: string): JsonObject => mode('skeleton', { t });
export const playTimes = (): string[] => Array.from({ length: PLAY_FPS + 1 }, (_, k) => (k === 0 ? '0s' : `${k / PLAY_FPS}s`));

export interface Reading { rows: number; pos: V3 | null }
export function wristReading(reply: JsonObject, what: string): Reading {
  const rows = rowsOf(drew(reply, what).rows, WRIST, 'joint');
  return { rows: rows.length, pos: rows.length === 1 ? vec3(rows[0]!['pos']) : null };
}
export const shownReading = (r: Reading): string => (r.rows === 1 ? fmt(r.pos) : `${r.rows} joint rows for it`);

function changedNearCentre(a: Image, b: Image): number {
  const cx = Math.floor(a.width / 2);
  const cy = Math.floor(a.height / 2);
  let changed = 0;
  for (let y = cy - CENTRE_PX; y < cy + CENTRE_PX; y++) {
    for (let x = cx - CENTRE_PX; x < cx + CENTRE_PX; x++) {
      const o = (y * a.width + x) * 4;
      if ([0, 1, 2].some((c) => Math.abs(a.rgba[o + c]! - b.rgba[o + c]!) > CHANGED_LEVEL)) changed++;
    }
  }
  return changed;
}

export function bentWristProblems(evidence: string, atStart: JsonObject, atOne: JsonObject, what: string): string[] {
  const problems: string[] = [];
  const wrist = wristReading(atOne, `${what}: skeleton at 1 s`);
  if (far(wrist.pos, BENT_WRIST, TOLERANCE)) problems.push(`${WRIST}: in skeleton mode at 1 s the joint reads ${shownReading(wrist)}, not ${fmt(BENT_WRIST)} m within ${TOLERANCE}`);
  const picture = (reply: JsonObject, at: string): Image => {
    const { sha } = drew(reply, `${what}: skeleton at ${at}`);
    return decodePng(evidenceBytes(evidence, sha, `${what}: the skeleton snapshot at ${at}`));
  };
  const one = picture(atOne, '1 s');
  const start = picture(atStart, '0 s');
  if (one.width !== start.width || one.height !== start.height) problems.push(`${WRIST}: the skeleton snapshots at 0 s and 1 s differ in size`);
  else if (changedNearCentre(one, start) === 0) problems.push(`${WRIST}: the skeleton snapshot at 1 s draws nothing at the joint's place ${fmt(BENT_WRIST)}, the frame's centre, that the one at 0 s lacks`);
  return problems;
}
