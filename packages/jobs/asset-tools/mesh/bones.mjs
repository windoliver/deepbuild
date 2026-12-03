import { createHash } from 'node:crypto';
import { readGlb, Refused } from './gltf.mjs';
import { lacking, mapBones } from './humanoid.mjs';

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const jsonBytes = (value) => Buffer.from(`${JSON.stringify(value)}\n`, 'utf8');

export function boneMap(params, mesh) {
  const unknown = params.profiles.filter((p) => p !== 'humanoid');
  if (unknown.length) throw new Refused(`it maps the profile humanoid only, not ${unknown.join(', ')}`);
  const { json } = readGlb(mesh);
  const map = { profile: 'humanoid', asset: sha256(mesh), ...mapBones(json) };
  lacking(map, params.require);
  return { bone_map: jsonBytes(map) };
}
