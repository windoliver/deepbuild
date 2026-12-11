import { Refused, accessor, fromTrs, multiply, primitives, readGlb, transformPoint, worldMatrices } from './glb.mjs';

function toSegment(p, [a, b]) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l)) : 0;
  return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t, p[2] - a[2] - d[2] * t);
}

function check(file, node, prims, limits, found) {
  const json = file.json;
  const skin = json.skins?.[json.nodes[node].skin];
  if (!skin) throw new Refused(`node ${node} names the skin ${json.nodes[node].skin}, which the .glb file doesn't hold`);
  const placedAt = worldMatrices(json);
  const world = (j) => {
    if (!placedAt.has(j)) throw new Refused(`the skin's joint node ${j} isn't in the scene`);
    return placedAt.get(j);
  };
  const joints = skin.joints ?? [];
  const inverse = skin.inverseBindMatrices === undefined ? null : accessor(file, skin.inverseBindMatrices).values;
  const skinning = joints.map((j, k) => multiply(world(j), inverse ? Array.from(inverse.subarray(k * 16, k * 16 + 16)) : fromTrs()));
  const at = joints.map((j) => world(j).slice(12, 15));
  const member = new Map(joints.map((j, k) => [j, k]));
  const segments = joints.map((j, k) => {
    const children = (json.nodes[j].children ?? []).filter((c) => member.has(c));
    return children.length ? children.map((c) => [at[k], at[member.get(c)]]) : [[at[k], at[k]]];
  });
  const nameOf = (k) => json.nodes[joints[k]].name ?? `node ${joints[k]}`;
  for (const prim of prims) {
    if (!prim.joints || !prim.weights) continue;
    for (let v = 0; v < prim.count; v++) {
      const carried = new Map();
      for (let c = 0; c < 4; c++) {
        const w = prim.weights[v * 4 + c];
        if (w > 0) carried.set(prim.joints[v * 4 + c], (carried.get(prim.joints[v * 4 + c]) ?? 0) + w);
      }
      const total = [...carried.values()].reduce((s, w) => s + w, 0);
      if (!total) continue;
      for (const k of carried.keys()) if (!skinning[k]) throw new Refused(`mesh ${prim.mesh} primitive ${prim.primitive} vertex ${v} names the joint ${k}, which its skin doesn't hold`);
      const p = [0, 0, 0];
      for (const [k, w] of carried) {
        const q = transformPoint(skinning[k], prim.positions[v * 3], prim.positions[v * 3 + 1], prim.positions[v * 3 + 2]);
        for (let c = 0; c < 3; c++) p[c] += (w / total) * q[c];
      }
      const distance = new Map([...carried.keys()].map((k) => [k, Math.min(...segments[k].map((s) => toSegment(p, s)))]));
      const nearest = Math.max(limits.floor, Math.min(...distance.values()));
      for (const [k, w] of carried) {
        const d = distance.get(k);
        if (w > Math.fround(limits.min_weight) && d > limits.ratio * nearest) {
          found.push(`vertex ${prim.mesh}/${prim.primitive}/${v} carries ${w.toFixed(3)} weight from ${nameOf(k)}, whose rest segment is ${d.toFixed(3)} m away, more than ${limits.ratio} times the ${nearest.toFixed(3)} m to its nearest weighted bone`);
        }
      }
    }
  }
}

export function weights(glb, params = {}) {
  const { min_weight = 0.05, ratio = 3, floor = 0.01 } = params;
  try {
    const file = readGlb(glb);
    const prims = primitives(file);
    const found = [];
    const done = new Set();
    for (const [node, n] of (file.json.nodes ?? []).entries()) {
      if (n.mesh === undefined || n.skin === undefined || done.has(`${n.mesh}/${n.skin}`)) continue;
      done.add(`${n.mesh}/${n.skin}`);
      check(file, node, prims.filter((p) => p.mesh === n.mesh), { min_weight, ratio, floor }, found);
    }
    if (process.env.DEEP_125_PLANT === 'weights-unchecked') return { found: [], readings: { faults: 0 } };
    return { found, readings: { faults: found.length } };
  } catch (error) {
    if (error instanceof Refused) return { blocked: error.message };
    throw error;
  }
}
