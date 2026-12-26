import { writeGlb } from '../../../packages/jobs/game/vehicle/glb.mjs';
import { MATERIALS, R, blob, block, both, flipped, mirrored, quads, slab, tube, welded, wheel } from './buggy.mjs';

const [PAINT, MARK, RIM, GLASS, LAMP, TRIM, SEAT] = [0, 2, 3, 4, 5, 6, 7];
const of = (name, material, faces) => ({ name, primitives: [{ faces, material }] });
const pairOf = (name, material, faces) => [of(`${name}l`, material, faces), of(`${name}r`, material, mirrored(faces))];
const right = (faces) => faces.filter((f) => f.every(([x]) => x > 0));
const wheels = (half, hubs) => Object.entries(hubs).map(([name, [x, r, z, wide = half]]) => ({
  name, at: [x, r, z], primitives: wheel(x < 0 ? -1 : 1).map((p) => ({ ...p, faces: p.faces.map((f) => f.map((v) => [(v[0] * wide) / 0.13, (v[1] * r) / R, (v[2] * r) / R])) })),
}));
const mid = (p, q) => p.map((x, i) => (x + q[i]) / 2);
const finer = (faces, times) => (times ? finer(faces.flatMap(([a, b, c]) => { const [ab, bc, ca] = [mid(a, b), mid(b, c), mid(c, a)]; return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]; }), times - 1) : faces);

function screen([w0, w1], [y0, y1], [z0, z1], bow = 0.08) {
  const sheet = (d) => Array.from({ length: 5 }, (_, j) => Array.from({ length: 9 }, (_, i) => { const u = i / 4 - 1, v = j / 4; return [(w0 + (w1 - w0) * v) * u, y0 + (y1 - y0) * v, z0 + (z1 - z0) * v - bow * u * u - d]; }));
  const edge = (s) => [...s[0], ...s.slice(1).map((r) => r.at(-1)), ...[...s.at(-1)].reverse().slice(1), ...s.slice(1, -1).reverse().map((r) => r[0])];
  const [front, back] = [sheet(0), sheet(0.01)];
  return [...quads(front), ...flipped(quads(back)), ...flipped(quads([edge(front), edge(back)], true))];
}

const seat = (x, z) => [...blob([x, 0.86, z], [0.22, 0.08, 0.24]), ...blob([x, 1.06, z - 0.26], [0.2, 0.2, 0.06], 0.4, 12, 8, -0.2)];
export const FLEET = {
  moto: { paint: [0.62, 0.05, 0.04], height: 1.16, wheels: 2, asymmetric: ['exhaust'], parts: () => [
    of('body', PAINT, [...blob([0, 0.44, 0.02], [0.17, 0.17, 0.22], 0.35), ...blob([0, 0.76, 0.18], [0.15, 0.13, 0.26], 0.7), ...blob([0, 0.76, -0.32], [0.13, 0.06, 0.25], 0.5), ...block([[0.5, 0.05, 0.42, -0.5], [0.66, 0.05, 0.42, -0.5]], { floor: true })]),
    ...wheels(0.07, { wheel_front: [0, 0.32, 0.72, 0.06], wheel_rear: [0, 0.32, -0.72, 0.08] }),
    of('glass', GLASS, screen([0.16, 0.12], [0.92, 1.16], [0.56, 0.44], 0.05)),
    of('light_front', LAMP, blob([0, 0.84, 0.56], [0.09, 0.09, 0.07], 0.9)), of('light_rear', LAMP, blob([0, 0.76, -0.62], [0.07, 0.03, 0.03], 0.6)),
    of('forks', TRIM, [...tube([[0.1, 0.32, 0.72], [0.1, 0.9, 0.46]], 0.022, 8), ...tube([[0.36, 0.96, 0.3], [0.16, 0.92, 0.42], [0, 0.9, 0.46]], 0.026, 8), ...tube([[0.11, 0.32, -0.72], [0.11, 0.42, -0.1]], 0.024, 8)]),
    of('exhaust', RIM, right(tube([[0.2, 0.34, -0.86], [0.19, 0.27, -0.2], [0.1, 0.34, 0.1]], 0.035, 12))),
  ] },
  trike: { paint: [0.02, 0.32, 0.3], height: 1.79, wheels: 3, parts: () => [
    of('body', PAINT, [...block([[0.3, 0.42, 0.62, -1.15], [0.42, 0.52, 0.7, -1.2], [0.8, 0.52, 0.66, -1.2]], { floor: true, tail: 0.08 }), ...block([[0.64, 0.3, 1.2, 0.7], [0.98, 0.36, 1.1, 0.7]], { floor: true, nose: 0.12 }), ...block([[0.8, 0.5, -1, -1.2], [1.35, 0.46, -1.06, -1.2]])]),
    ...wheels(0.08, { wheel_f: [0, 0.27, 1.02], wheel_rl: [0.66, 0.27, -0.72], wheel_rr: [-0.66, 0.27, -0.72] }),
    of('glass', GLASS, screen([0.42, 0.4], [1, 1.66], [0.92, 0.72])),
    of('light_front', LAMP, blob([0, 0.84, 1.2], [0.1, 0.1, 0.05], 0.9)), ...pairOf('light_r', LAMP, blob([0.4, 0.62, -1.21], [0.06, 0.04, 0.03], 0.6)),
    of('interior', SEAT, [...blob([0, 0.86, 0.1], [0.2, 0.07, 0.18]), ...blob([0, 0.88, -0.78], [0.44, 0.08, 0.2])]),
    of('canopy', MARK, block([[1.68, 0.56, 0.78, -1.24], [1.74, 0.56, 0.74, -1.22], [1.79, 0.44, 0.6, -1.1]], { floor: true, nose: 0.12, tail: 0.12 })),
    of('posts', TRIM, [...tube([[0.46, 0.98, 0.86], [0.46, 1.7, 0.66]], 0.02, 8), ...tube([[0.48, 0.8, -1.12], [0.5, 1.7, -1.12]], 0.02, 8)]),
  ] },
  sedan: { paint: [0.04, 0.14, 0.42], height: 1.44, wheels: 4, parts: () => [
    of('body', PAINT, finer([...block([[0.22, 0.6, 1.95, -1.95], [0.36, 0.64, 2.12, -2.12], [0.6, 0.64, 2.16, -2.16], [0.78, 0.6, 2.05, -2.1]], { floor: true, nose: 0.2, tail: 0.16 }), ...block([[1.36, 0.52, 0.3, -1], [1.44, 0.44, 0.2, -0.9]], { floor: true, nose: 0.1, tail: 0.1 }), ...slab([0.5, 0.56], [0.78, 1.36], [-0.36, -0.28])], 4)),
    ...wheels(0.11, { wheel_fl: [0.78, 0.33, 1.3], wheel_fr: [-0.78, 0.33, 1.3], wheel_rl: [0.78, 0.33, -1.3], wheel_rr: [-0.78, 0.33, -1.3] }),
    of('glass', GLASS, [...screen([0.54, 0.45], [0.77, 1.37], [0.88, 0.25]), ...flipped(screen([0.54, 0.45], [0.77, 1.37], [1.52, 0.94]).map((f) => f.map(([x, y, z]) => [x, y, -z]))), ...both([[[0.55, 0.77, 0.78], [0.55, 0.77, -1.42], [0.47, 1.37, -0.87]], [[0.55, 0.77, 0.78], [0.47, 1.37, -0.87], [0.47, 1.37, 0.2]]])]),
    ...pairOf('light_f', LAMP, blob([0.46, 0.56, 2.13], [0.13, 0.06, 0.05], 0.7)), ...pairOf('light_r', LAMP, blob([0.48, 0.6, -2.13], [0.11, 0.05, 0.05], 0.6)),
    of('interior', SEAT, both([...seat(0.27, 0.1), ...seat(0.27, -0.72)])),
    of('pillars', PAINT, [...tube([[0.55, 0.75, 0.8], [0.44, 1.4, 0.13]], 0.028, 8), ...tube([[0.55, 0.75, -1.44], [0.44, 1.4, -0.81]], 0.028, 8)]),
  ] },
  truck: { paint: [0.75, 0.42, 0.02], height: 2.7, wheels: 6, parts: () => [
    of('body', PAINT, [...block([[1, 1.05, 2.95, 1.4], [1.7, 1.05, 3, 1.4], [2.7, 0.95, 2.62, 1.45]], { floor: true, nose: 0.14 }), ...block([[0.62, 0.42, 2.7, -2.95], [0.99, 0.42, 2.7, -2.95]], { floor: true }), ...block([[1, 1.12, 1.2, -3], [1.1, 1.12, 1.2, -3]], { floor: true }), ...slab([1.05, 1.12], [1.1, 1.65], [-2.92, 1.12]), ...block([[1.1, 1.12, 1.2, 1.12], [1.85, 1.12, 1.2, 1.12]]), ...block([[1.1, 1.12, -2.92, -3], [1.65, 1.12, -2.92, -3]])]),
    ...wheels(0.16, Object.fromEntries([2.15, -1.05, -2.2].flatMap((z, i) => [[`wheel_${i + 1}l`, [0.92, 0.48, z]], [`wheel_${i + 1}r`, [-0.92, 0.48, z]]]))),
    of('glass', GLASS, screen([0.92, 0.86], [1.78, 2.55], [3.02, 2.74], 0.02)),
    ...pairOf('light_f', LAMP, blob([0.8, 1.22, 3], [0.13, 0.09, 0.05], 0.7)), ...pairOf('light_r', LAMP, blob([0.9, 0.9, -2.98], [0.12, 0.05, 0.04], 0.6)),
  ] },
  carrier: { paint: [0.16, 0.19, 0.08], height: 2.45, wheels: 8, parts: () => [
    of('body', PAINT, [...block([[0.55, 0.7, 2.5, -3], [0.8, 0.9, 3.1, -3.2], [1.28, 0.9, 3.35, -3.2]], { floor: true }), ...block([[1.28, 1.35, 3.35, -3.2], [1.95, 1.05, 1.7, -3]], { floor: true }), ...block([[1.95, 0.7, 0.9, -0.7], [2.3, 0.5, 0.6, -0.55]], { nose: 0.3, tail: 0.3 })]),
    ...wheels(0.18, Object.fromEntries([2.25, 0.85, -0.85, -2.25].flatMap((z, i) => [[`wheel_${i + 1}l`, [1.12, 0.52, z]], [`wheel_${i + 1}r`, [-1.12, 0.52, z]]]))),
    of('glass', GLASS, both(blob([0.45, 1.86, 1.72], [0.16, 0.07, 0.05]))), ...pairOf('light_f', LAMP, blob([0.95, 1.36, 3.16], [0.09, 0.08, 0.06], 0.8)),
    of('roof', TRIM, [...blob([0, 2.12, 1.4], [0.05, 0.05, 0.85], 0.6), ...blob([0, 2.36, -0.1], [0.25, 0.09, 0.25], 0.5)]),
  ] },
  tractor: { paint: [0.03, 0.26, 0.07], height: 2.34, wheels: 4, asymmetric: ['stack'], forward: '+x', centimetres: true, parts: () => [
    of('body', PAINT, [...block([[0.62, 0.26, 1.75, 0.2], [1.2, 0.3, 1.8, 0.2], [1.36, 0.24, 1.7, 0.2]], { floor: true, nose: 0.08 }), ...block([[0.7, 0.42, 0.18, -1.15], [1.05, 0.42, 0.18, -1.2]], { floor: true }), ...block([[2.26, 0.62, 0.3, -1.1], [2.34, 0.5, 0.2, -1]], { floor: true })]),
    ...wheels(0.13, { wheel_fl: [0.72, 0.42, 1.35], wheel_fr: [-0.72, 0.42, 1.35], wheel_rl: [0.86, 0.82, -0.62, 0.24], wheel_rr: [-0.86, 0.82, -0.62, 0.24] }),
    of('glass', GLASS, screen([0.5, 0.5], [1.38, 2.24], [0.24, 0.2], 0.02)), ...pairOf('light_f', LAMP, blob([0.17, 1, 1.82], [0.07, 0.06, 0.04], 0.8)),
    of('interior', SEAT, [...blob([0, 1.14, -0.55], [0.24, 0.08, 0.24]), ...blob([0, 1.42, -0.8], [0.22, 0.24, 0.06])]),
    of('posts', TRIM, [...tube([[0.5, 1.05, 0.14], [0.52, 2.28, 0.14]], 0.025, 8), ...tube([[0.4, 1.05, -1.14], [0.5, 2.28, -1]], 0.025, 8)]),
    of('stack', TRIM, right(tube([[0.34, 2.1, 1], [0.34, 1.2, 1]], 0.035, 12))),
  ] },
};

export function drawn(name) {
  const { parts, paint, forward, centimetres } = FLEET[name];
  const put = ([x, y, z]) => (forward === '+x' ? [z, y, -x] : [x, y, z]).map((v) => v * (centimetres ? 100 : 1) + 0);
  const children = parts().map(({ name: part, at, primitives }) => ({
    name: part, ...(at && { translation: put(at) }),
    primitives: primitives.map(({ faces, material }) => { const { positions, order } = welded(faces.map((f) => f.map(put))); return { material, attributes: { POSITION: positions }, order }; }),
  }));
  const materials = MATERIALS.map((m) => (m.name === 'paint' ? { ...m, pbrMetallicRoughness: { ...m.pbrMetallicRoughness, baseColorFactor: [...paint, 1] } } : m));
  return writeGlb([{ name, ...(centimetres && { scale: [0.01, 0.01, 0.01] }), children }], { json: { materials } });
}
export const recipeOf = (name) => {
  const { height, wheels: count, forward = '+z', asymmetric = [] } = FLEET[name];
  return { class: 'vehicle', wheels: count, prompt: `a ${name}`, height, budget: 'vehicle', forward, asymmetric };
};
