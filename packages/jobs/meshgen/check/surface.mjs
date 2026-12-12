import { readGlb } from './glb.mjs';

export function textured(bytes) {
  const { json } = readGlb(bytes);
  const used = new Set((json.meshes ?? []).flatMap((m) => (m.primitives ?? []).map((p) => p.material)).filter((m) => m !== undefined));
  return [...used].some((m) => json.materials?.[m]?.pbrMetallicRoughness?.baseColorTexture !== undefined);
}
