import { readFileSync } from 'node:fs';
import { primitivesOf, readGlb, Refused, serve, writeGlb } from './glb.mjs';
import { cross, dot, isWheel, partsOf, positionsOf, span } from './parts.mjs';

const CLASSES = JSON.parse(readFileSync(new URL('./classes.json', import.meta.url), 'utf8'));
const SIMPLIFY = 'meshoptimizer@1.3.0';
const PARTS = 'game-parts@1.0.0';
const GRAVITY = 9.81;
const ROOM = 0.85;
const SIDES = 12;
const DISC = 4 * SIDES - 4;
const SAMPLES = 256;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const along = (a, d, t) => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
const middle = ([lo, hi]) => (lo + hi) / 2;
const sum = (list) => list.reduce((s, x) => s + x, 0);
const mean = (list) => sum(list) / list.length;
const mm = (x) => Math.round(x * 1e6) / 1e6;
const facesOf = (primitives) => primitives.flatMap(({ attributes: { POSITION: at }, order }) => Array.from({ length: order.length / 3 }, (_, i) => [0, 1, 2].map((k) => at[order[3 * i + k]])));
const areaOf = ([a, b, c]) => Math.hypot(...cross(sub(b, a), sub(c, a))) / 2;
const totalArea = (faces) => sum(faces.map(areaOf));

const whole = (parts, wheels) => ['body', 'glass'].every((n) => parts.some((p) => p.name === n)) && parts.some((p) => p.name.startsWith('light_')) && parts.filter(isWheel).length === wheels;
const keeps = (level) => ({ name }) => (level < 2 ? true : level === 2 ? name !== 'interior' : name !== 'interior' && name !== 'glass' && !name.startsWith('light_'));

const hullOf = (parts) => parts.flatMap((part) => part.primitives.map(() => part)).flatMap((part, k) => (keeps(3)(part) && !isWheel(part) ? [k] : []));
const meshesOf = (bytes, what) => { const glb = readGlb(bytes, what); return glb.json.scenes[0].nodes.map((n) => primitivesOf(glb, glb.json.nodes[n].mesh)); };

function plan(params, budget, inputs, given) {
  const { parts } = partsOf(inputs.mesh, params.forward);
  const named = (made) => Object.entries(made).map(([name, input]) => ({ name, ...input }));
  if (!whole(parts, params.wheels)) return named({ lod0: given.mesh, lods: given.mesh });
  const job = (kind, tool, options, made, output = 'mesh') => ({ job: { kind, tool, params: JSON.stringify(options), inputs: named(made) }, output });
  const simplified = (mesh, options, primitives) => job('simplify', SIMPLIFY, { error: 1, lock_border: true, ...options }, { mesh: job('parts.snap', PARTS, primitives ? { primitives } : {}, { mesh }) }, 'lods');
  const faces = (given.lod0 ? meshesOf(inputs.lod0, 'lod0')[0] : parts.flatMap((p) => p.primitives)).map((p) => p.order.length / 3);
  const total = sum(faces);
  const most = given.lod0 ? total : Math.min(total, Math.floor(budget.triangles[0] * 0.95));
  let car = job('parts.join', PARTS, { forward: params.forward }, { mesh: given.mesh });
  if (most < total) car = simplified(car, { levels: [{ ratio: most / total }] });
  const square = { texel_density: budget.texel[1] * 0.95, resolution: budget.texture, padding: 4 };
  const flat = job('unwrap', 'planar-unwrap@1.0.0', { uv: 'uv1', rotate_charts: false, ...square }, { mesh: job('parts.lay', PARTS, square, { mesh: car }) });
  const lod0 = given.lod0 ?? job('parts.sew', PARTS, {}, { mesh: car, flat });
  const level = (i, held, of) => ({ ratio: Math.min((ROOM * held * total) / (most * of), 0.5 ** i) });
  const hull = hullOf(parts);
  const lods = simplified(lod0, { keep: ['TEXCOORD_1'], levels: [1, 2].map((i) => level(i, budget.triangles[i], total)) });
  const far = simplified(lod0, { keep: ['TEXCOORD_1'], levels: [level(3, budget.triangles[3] - DISC * params.wheels, sum(hull.map((k) => faces[k])))] }, hull);
  return named({ lod0, lods, ...(given.lods ? {} : { hull: far }) });
}

function nearest(p, [a, b, c]) {
  const [ab, ac, ap, bp, cp] = [sub(b, a), sub(c, a), sub(p, a), sub(p, b), sub(p, c)];
  const [d1, d2, d3, d4, d5, d6] = [dot(ab, ap), dot(ac, ap), dot(ab, bp), dot(ac, bp), dot(ab, cp), dot(ac, cp)];
  if (d1 <= 0 && d2 <= 0) return a;
  if (d3 >= 0 && d4 <= d3) return b;
  if (d6 >= 0 && d5 <= d6) return c;
  const [va, vb, vc] = [d3 * d6 - d5 * d4, d5 * d2 - d1 * d6, d1 * d4 - d3 * d2];
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return along(a, ab, d1 / (d1 - d3));
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return along(a, ac, d2 / (d2 - d6));
  if (va <= 0 && d4 >= d3 && d5 >= d6) return along(b, sub(c, b), (d4 - d3) / (d4 - d3 + d5 - d6));
  return along(along(a, ab, vb / (va + vb + vc)), ac, vc / (va + vb + vc));
}

function errorOf(faces, source) {
  const corners = source.flat();
  const diagonal = Math.hypot(...[0, 1, 2].map((k) => { const [lo, hi] = span(corners, k); return hi - lo; }));
  const near = source.map((face) => { const at = [0, 1, 2].map((k) => mean(face.map((q) => q[k]))); return { face, at, reach: Math.max(...face.map((q) => Math.hypot(...sub(q, at)))) }; });
  const areas = faces.map(areaOf);
  const total = sum(areas);
  let [far, t, walked] = [0, 0, areas[0]];
  for (let k = 0; k < SAMPLES; k += 1) {
    while (walked < ((k + 0.5) / SAMPLES) * total && t < faces.length - 1) walked += areas[++t];
    let [u, v] = [(k * 0.6180339887) % 1, (k * 0.7548776662) % 1];
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    const [a, b, c] = faces[t];
    const p = along(along(a, sub(b, a), u), sub(c, a), v);
    far += near.reduce((least, { face, at, reach }) => (Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) - reach < least ? Math.min(least, Math.hypot(...sub(p, nearest(p, face)))) : least), Infinity);
  }
  return far / SAMPLES / diagonal;
}

function measured(wheel) {
  const faces = facesOf(wheel.primitives);
  const [y, z] = [1, 2].map((k) => faces.reduce((s, f) => s + (areaOf(f) * (f[0][k] + f[1][k] + f[2][k])) / 3, 0) / totalArea(faces));
  const points = positionsOf(wheel);
  const off = ([, py, pz]) => Math.hypot(py - y, pz - z);
  const radius = points.reduce((m, p) => Math.max(m, off(p)), 0);
  const width = span(points, 0);
  return { hub: [middle(span(points.filter((p) => off(p) > 0.9 * radius), 0)), y, z], radius, width };
}

function disc(wheel, { hub: [, y, z], radius, width: [x0, x1] }) {
  const ring = (x) => Array.from({ length: SIDES }, (_, k) => [x, y + radius * Math.cos((2 * Math.PI * k) / SIDES), z + radius * Math.sin((2 * Math.PI * k) / SIDES)]);
  const fan = Array.from({ length: SIDES - 2 }, (_, k) => [0, k + 1, k + 2]);
  const side = Array.from({ length: SIDES }, (_, k) => [k, (k + 1) % SIDES, SIDES + ((k + 1) % SIDES), k, SIDES + ((k + 1) % SIDES), SIDES + k]);
  return [
    { at: [(x0 + x1) / 2, y + radius, z], points: [...ring(x0), ...ring(x1)], order: side.flat() },
    { at: [x0, y + radius / 2, z], points: ring(x0), order: fan.map(([a, b, c]) => [a, c, b]).flat() },
    { at: [x1, y + radius / 2, z], points: ring(x1), order: fan.flat() },
  ].map(({ at, points, order }) => {
    let best = { d: Infinity };
    for (const p of wheel.primitives) p.attributes.POSITION.forEach((q, i) => { const d = Math.hypot(...sub(q, at)); if (d < best.d) best = { d, p, i }; });
    const { POSITION, NORMAL, ...worn } = best.p.attributes;
    return { material: best.p.material, attributes: { POSITION: points, ...Object.fromEntries(Object.entries(worn).map(([name, rows]) => [name, points.map(() => rows[best.i])])) }, order };
  });
}

function bodyOf(wheels, body, shape, budget) {
  const { suspension, density } = budget;
  const sag = GRAVITY / (2 * Math.PI * suspension.hz) ** 2;
  const front = wheels.reduce((m, w) => Math.max(m, w.hub[2] - w.radius), -Infinity);
  const raised = ({ hub: [x, y, z] }, by) => [mm(x), mm(y + by), mm(z)];
  const half = ({ width: [lo, hi] }) => mm((hi - lo) / 2);
  const [x, y, z] = [0, 1, 2].map((k) => span(positionsOf(body), k));
  return {
    shapes: { body: shape, ...Object.fromEntries(wheels.map((w) => [w.name, { kind: 'cylinder', half_height: half(w), radius: mm(w.typed) }])) },
    body: {
      kind: 'vehicle', mass: Math.round(density * (x[1] - x[0]) * (y[1] - y[0]) * (z[1] - z[0])),
      centre_of_mass: [0, 1, 2].map((k) => mm(mean(wheels.map((w) => w.hub[k])))),
      shapes: [{ shape: 'body' }, ...wheels.map((w) => ({ shape: w.name, offset: { pos: raised(w, suspension.travel - sag), rot: [0, 0, 90] } }))],
      vehicle: { wheels: Object.fromEntries(wheels.map((w) => [w.name, { at: raised(w, suspension.rest - sag), radius: mm(w.typed), suspension, steers: w.hub[2] >= front, drives: w.hub[2] < front }])) },
    },
  };
}

function assemble(params, budget, inputs, plant) {
  const { glb, name, parts } = partsOf(inputs.mesh, params.forward);
  const text = (set) => Buffer.from(`${JSON.stringify(set)}\n`);
  const recipe = { class: params.class, budget: { class: params.budget, ...budget } };
  if (!whole(parts, params.wheels)) return { asset: inputs.mesh, set: text(recipe) };
  const given = parts.flatMap((p) => p.primitives);
  const hull = hullOf(parts);
  const made = [...meshesOf(inputs.lod0, 'lod0'), ...meshesOf(inputs.lods, 'lods')];
  made.forEach((level, i) => { if (level.length !== given.length) throw new Refused(`LOD ${i} holds ${level.length} primitives, and the mesh's parts hold ${given.length}`); });
  if (inputs.hull?.length) made.push(...meshesOf(inputs.hull, 'hull').map((level) => given.map((_, k) => level[hull.indexOf(k)])));
  const levels = made.map((_, i) => {
    let next = 0;
    return parts.map((part) => ({ ...part, primitives: part.primitives.map(({ material }) => {
      const k = next++;
      return { ...made.slice(0, i + 1).findLast((level) => level[k]?.order.length)[k], material };
    }) })).filter(keeps(i));
  });
  const wheels = levels[0].filter(isWheel).map((w) => ({ name: w.name, ...measured(w) })).map((w, i) => ({ ...w, typed: plant === 'game-types-wheel-radius' && i === 0 ? 0.25 : w.radius }));
  const drawn = levels.map((level, i) => (i < 3 ? level : level.map((part) => (isWheel(part) ? { ...part, primitives: disc(levels[0].find((p) => p.name === part.name), wheels.find((w) => w.name === part.name)) } : part))));
  const nodeOf = (part, i) => (i ? `${part.name}_LOD${i}` : part.name);
  const roots = drawn.map((level, i) => ({ name: `${name}_LOD${i}`, children: level.map((part) => ({
    name: nodeOf(part, i), ...(isWheel(part) && { translation: part.at }),
    primitives: part.primitives.map((p) => (isWheel(part) ? { ...p, attributes: { ...p.attributes, POSITION: p.attributes.POSITION.map((v) => sub(v, part.at)) } } : p)),
  })) }));
  const shape = { kind: 'decompose', max_hulls: 8, from: { part: ['body'] } };
  const source = facesOf(given);
  const vehicle = bodyOf(wheels, drawn[0].find((p) => p.name === 'body'), shape, budget);
  const wide = (k) => { const [lo, hi] = span(wheels.map((w) => w.hub), k); return mm(hi - lo); };
  const [clearance] = span(drawn[0].filter((p) => !isWheel(p)).flatMap(positionsOf), 1);
  const set = {
    ...recipe, pivot: 'floor', root: { rotation: [0, 0, 0, 1], translation: [0, 0, 0] },
    lods: drawn.map((level) => { const faces = facesOf(level.flatMap((p) => p.primitives)); return { triangles: faces.length, error: Math.round(errorOf(faces, source) * 1e9) / 1e9 }; }),
    shape, vehicle,
    assumptions: [
      { field: 'wheelbase', value: wide(2), what: 'm between the front-most and the rear-most drawn hub centres' },
      { field: 'track', value: wide(0), what: 'm between the left-most and the right-most drawn hub centres' },
      { field: 'clearance', value: mm(clearance), what: 'm under the lowest drawn part but the wheels, at rest sag' },
      { field: 'mass', value: vehicle.body.mass, what: `kg, ${budget.density} kg/m³ of the body's bounds, since a mesh doesn't say what it weighs` },
    ],
  };
  return { asset: writeGlb(roots, glb), set: text(set) };
}

await serve((params, inputs) => {
  const budget = { ...CLASSES[params.budget], ...params.override };
  const ask = inputs['#plan'] && JSON.parse(inputs['#plan'].toString('utf8'));
  if (!inputs.mesh?.length) throw new Refused('asset.game: a vehicle needs the input mesh, whose nodes name its parts');
  return ask ? { plan: Buffer.from(JSON.stringify(plan(params, budget, inputs, ask.given))) } : assemble(params, budget, inputs, inputs['#plant']?.toString('utf8'));
});
