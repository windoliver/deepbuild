import { createHash } from 'node:crypto';
import { readGlb, Refused } from './gltf.mjs';
import { lacking, mapBones, PROFILE, PROFILE_KEY } from './humanoid.mjs';

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const jsonBytes = (value) => Buffer.from(`${JSON.stringify(value)}\n`, 'utf8');

export function boneMap(params, mesh) {
  const unknown = params.profiles.filter((p) => p !== 'humanoid');
  if (unknown.length) throw new Refused(`it maps the profile humanoid only, not ${unknown.join(', ')}`);
  const { json } = readGlb(mesh);
  const mapped = mapBones(json);
  const limits = Object.fromEntries(Object.keys(mapped.bones).filter((b) => PROFILE.limits[b]).map((b) => [b, PROFILE.limits[b]]));
  const map = { profile: PROFILE.name, profile_key: PROFILE_KEY, asset: sha256(mesh), ...mapped, limits };
  lacking(map, params.require ?? []);
  return { bone_map: jsonBytes(map) };
}
