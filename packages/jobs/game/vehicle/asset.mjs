import { readFileSync } from 'node:fs';
import { flatShaded, isFlatShaded } from './corners.mjs';
import { primitivesOf, readGlb, Refused, serve, writeGlb } from './glb.mjs';
import { along, areaOf, cutter, distanceTo, facesOf, meets, RUNGS, sub, trianglesIn } from './levels.mjs';
import { isWheel, partsOf, positionsOf, span } from './parts.mjs';

const CLASSES = JSON.parse(readFileSync(new URL('./classes.json', import.meta.url), 'utf8'));
const SIMPLIFY = 'meshoptimizer@1.3.1';
const PARTS = 'game-parts@1.0.0';
const GRAVITY = 9.81;
const SIDES = [48, 24, 12];
const SAMPLES = 256;
const SHOWS = 0.005;
const RISE = 1e-6;
const LOOKS = 32;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

const middle = ([lo, hi]) => (lo + hi) / 2;
const sum = (list) => list.reduce((s, x) => s + x, 0);
const mean = (list) => sum(list) / list.length;
const mm = (x) => Math.round(x * 1e6) / 1e6;
const totalArea = (faces) => sum(faces.map(areaOf));

const whole = (parts, wheels) => parts.filter(isWheel).every((p) => !/[#/]/.test(p.name)) && ['body', 'glass'].every((n) => parts.some((p) => p.name === n)) && parts.some((p) => p.name.startsWith('light_')) && parts.filter(isWheel).length === wheels && new Set(parts.map((p) => p.name)).size === parts.length;
const asTall = (parts, height) => { const [low, high] = span(parts.flatMap(positionsOf), 1); return Math.abs(high - low - height) <= 0.02 * height; };
const overOrigin = (parts) => [0, 2].every((k) => { const [low, high] = span(parts.flatMap(positionsOf), k); return low <= 0.01 && high >= -0.01; });
const fits = (parts, { wheels, height }) => whole(parts, wheels) && asTall(parts, height) && overOrigin(parts);
const keeps = (level) => ({ name }) => (level < 2 ? true : level === 2 ? name !== 'interior' : name !== 'interior' && name !== 'glass' && !name.startsWith('light_'));

const meshesOf = (bytes, what) => { const glb = readGlb(bytes, what); return glb.json.scenes[0].nodes.map((n) => primitivesOf(glb, glb.json.nodes[n].mesh)); };

function plan(params, budget, inputs, given) {
  const { parts } = partsOf(inputs.mesh, params.forward);
  const named = (made) => Object.entries(made).map(([name, input]) => ({ name, ...input }));
  if (!fits(parts, params)) return named({ lod0: given.mesh, lods: given.mesh });
  const job = (kind, tool, options, made, output = 'mesh') => ({ job: { kind, tool, params: JSON.stringify(options), inputs: named(made) }, output });
  const simplified = (mesh, options) => job('simplify', SIMPLIFY, { error: 1, lock_border: true, ...options }, { mesh }, 'lods');
  const [most] = budget.triangles;
  const joined = (options, lods) => job('parts.join', PARTS, { forward: params.forward, ...options }, { mesh: given.mesh, ...lods });
  let car = joined();
  if (trianglesIn(parts.flatMap((p) => p.primitives)) > most) car = joined({ triangles: most }, { lods: simplified(car, { levels: RUNGS }) });
  const square = { texel_density: budget.texel[1] * 0.95, resolution: budget.texture, padding: 4 };
  const flat = job('unwrap', 'planar-unwrap@1.0.1', { uv: 'uv1', rotate_charts: false, ...square }, { mesh: job('parts.lay', PARTS, square, { mesh: car }) });
  const lod0 = given.lod0 ?? job('parts.sew', PARTS, {}, { mesh: car, flat });
  return named({ lod0, lods: simplified(lod0, { keep: ['TEXCOORD_1'], levels: RUNGS }) });
}

function errorFrom(faces) {
  const areas = faces.map(areaOf);
  const total = sum(areas);
  let [t, walked] = [0, areas[0]];
  const points = Array.from({ length: SAMPLES }, (_, k) => {
    while (walked < ((k + 0.5) / SAMPLES) * total && t < faces.length - 1) walked += areas[++t];
    let [u, v] = [(k * 0.6180339887) % 1, (k * 0.7548776662) % 1];
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    const [a, b, c] = faces[t];
    return along(along(a, sub(b, a), u), sub(c, a), v);
  });
  return (level) => mean(points.map(distanceTo(facesOf(level))));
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

function disc(wheel, { hub: [, y, z], radius, width: [x0, x1] }, sides) {
  const half = sides / 2;
  const ring = (x, r, n) => Array.from({ length: n }, (_, k) => [x, y + r * Math.cos((2 * Math.PI * k) / n), z + r * Math.sin((2 * Math.PI * k) / n)]);
  const tread = Array.from({ length: sides }, (_, k) => [k, (k + 1) % sides, sides + ((k + 1) % sides), k, sides + ((k + 1) % sides), sides + k]).flat();
  const wall = Array.from({ length: half }, (_, k) => { const [a, b, c, d, e] = [2 * k, 2 * k + 1, (2 * k + 2) % sides, sides + k, sides + ((k + 1) % half)]; return [a, b, d, b, e, d, b, c, e]; }).flat();
  const fan = Array.from({ length: half - 2 }, (_, k) => [0, k + 1, k + 2]).flat();
  const faces = wheel.primitives.flatMap((p) => facesOf([p]).map((face) => ({ p, at: meets(face) })));
  const round = (r, k) => [y + r * Math.cos(k * GOLDEN), z + r * Math.sin(k * GOLDEN)];
  const seen = (look) => Array.from({ length: LOOKS }, (_, k) => {
    const [from, way] = look(k);
    const { p, t } = faces.reduce((first, face) => { const t = face.at(from, way); return t < first.t ? { p: face.p, t } : first; }, { t: Infinity });
    return { p, point: along(from, way, t) };
  }).filter(({ p }) => p);
  const most = (looks) => {
    const [first] = wheel.primitives;
    return [...Map.groupBy(looks, ({ p }) => p).values()].reduce((a, b) => (b.length >= a.length ? b : a), [{ p: first, point: first.attributes.POSITION[0] }]);
  };
  const nearest = (points, to) => { const off = points.map((q) => Math.hypot(...sub(q, to))); return off.reduce((a, d, i) => (d < off[a] ? i : a), 0); };
  const piece = (looks, facing, points, order) => {
    const { material, flat, attributes: { POSITION, NORMAL, ...worn } } = looks[0].p;
    const vertices = looks.map(({ point }) => nearest(POSITION, point));
    const [at, corners] = [new Map(), []];
    const drawn = order.map((v, n) => {
      const face = order.slice(n - (n % 3), n - (n % 3) + 3).map((k) => points[k]);
      const shown = vertices[nearest(looks.map(({ point }) => point), [0, 1, 2].map((k) => mean(face.map((q) => q[k]))))];
      const corner = Object.fromEntries([['POSITION', points[v]], ['NORMAL', facing(points[v])], ...Object.entries(worn).map(([name, rows]) => [name, rows[shown]])]);
      const key = JSON.stringify(corner);
      if (!at.has(key)) at.set(key, corners.push(corner) - 1);
      return at.get(key);
    });
    return { material, flat, attributes: Object.fromEntries(Object.keys(corners[0]).map((name) => [name, corners.map((corner) => corner[name])])), order: drawn };
  };
  const side = (x, out, turned) => {
    const between = (low, high) => seen((k) => [[x + out * radius, ...round(Math.sqrt(low ** 2 + ((k + 0.5) / LOOKS) * (high ** 2 - low ** 2)), k)], [-out, 0, 0]]);
    const middle = new Set(between(0, radius / 2).map(({ p }) => p));
    middle.delete(most(between(0.8 * radius, 0.95 * radius))[0].p);
    const reach = [...middle].flatMap((p) => p.attributes.POSITION).reduce((m, [, py, pz]) => Math.max(m, Math.hypot(py - y, pz - z)), 0);
    const edge = reach > 0 && reach < 0.95 * radius ? reach : (2 / 3) * radius;
    const outward = () => [out, 0, 0];
    return [piece(most(between(edge, 0.95 * radius)), outward, [...ring(x, radius, sides), ...ring(x, edge, half)], turned(wall)), piece(most(between(0, edge)), outward, ring(x, edge, half), turned(fan))];
  };
  const tyre = most(seen((k) => [[x0 + ((k + 0.5) / LOOKS) * (x1 - x0), ...round(2 * radius, k)], [0, -Math.cos(k * GOLDEN), -Math.sin(k * GOLDEN)]]));
  const radial = ([, py, pz]) => [0, (py - y) / radius, (pz - z) / radius];
  return [piece(tyre, radial, [...ring(x0, radius, sides), ...ring(x1, radius, sides)], tread), ...side(x0, -1, (order) => order.toReversed()), ...side(x1, 1, (order) => order)];
}

function bodyOf(wheels, body, shape, budget) {
  const { suspension, density } = budget;
  const sag = GRAVITY / (2 * Math.PI * suspension.hz) ** 2;
  const front = wheels.reduce((m, w) => Math.max(m, w.hub[2] - w.radius), -Infinity);
  const raised = ({ hub: [x, y, z] }, by) => [mm(x), mm(y + by), mm(z)];
  const half = ({ width: [lo, hi] }) => mm((hi - lo) / 2);
  const weight = [0, 1, 2].map((k) => span(positionsOf(body), k)).reduce((w, [lo, hi]) => w * (hi - lo), density);
  return {
    shapes: { body: shape, ...Object.fromEntries(wheels.map((w) => [w.name, { kind: 'cylinder', half_height: half(w), radius: mm(w.typed) }])) },
    body: {
      kind: 'vehicle', mass: Math.round(weight) || mm(weight),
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
  if (!fits(parts, params)) return { asset: inputs.mesh, set: text(recipe) };
  const given = parts.flatMap((p) => p.primitives);
  const rungs = [...meshesOf(inputs.lod0, 'lod0'), ...meshesOf(inputs.lods, 'lods')];
  rungs.forEach((rung, i) => { if (rung.length !== given.length) throw new Refused(`${i ? `level ${i} of lods` : 'lod0'} holds ${rung.length} primitives, and the mesh's parts hold ${given.length}`); });
  let next = 0;
  const held = parts.map((part) => ({ ...part, own: part.primitives.map(() => next++) }));
  const flat = given.map(isFlatShaded);
  const drawnAs = (now, some) => some.map(({ own, ...part }) => ({ ...part, primitives: own.map((k) => ({ ...now[k], material: given[k].material, flat: flat[k] })) }));
  const full = drawnAs(rungs[0], held);
  const wheels = full.filter(isWheel).map((w) => ({ name: w.name, ...measured(w) })).map((w, i) => ({ ...w, typed: plant === 'game-types-wheel-radius' && i === 0 ? 0.25 : w.radius }));
  const source = facesOf(given);
  const long = Math.hypot(...[0, 1, 2].map((k) => { const [lo, hi] = span(source.flat(), k); return hi - lo; }));
  const errorOf = errorFrom(source);
  const levels = cutter(rungs);
  const drawn = [full];
  budget.triangles.slice(1).forEach((most, i) => {
    const every = held.filter(keeps(i + 1));
    const now = drawnAs(levels.now(), every);
    const rolled = i === 2 || levels.least(every.flatMap((p) => p.own)) > most ? full.filter(isWheel) : [];
    const discs = rolled.map((part, w) => ({ ...part, primitives: disc(part, wheels[w], SIDES[i]) })).filter((d) => trianglesIn(d.primitives) < trianglesIn(now.find((part) => part.name === d.name).primitives));
    const kept = every.filter((part) => !discs.some((d) => d.name === part.name));
    const own = kept.flatMap((p) => p.own);
    const level = () => [...drawnAs(levels.now(), kept), ...discs];
    const before = drawn[i].flatMap((p) => p.primitives);
    const due = (now) => trianglesIn(now) > most || (trianglesIn(now) > trianglesIn(before) / 2 && levels.next(own) <= SHOWS * 2 ** i * long) || errorOf(now) < errorOf(before) + RISE * long;
    while (levels.next(own) < Infinity && due(level().flatMap((p) => p.primitives))) levels.cut(own);
    drawn.push(level());
  });
  const nodeOf = (part, i) => (i ? `${part.name}_LOD${i}` : part.name);
  const roots = drawn.map((level, i) => ({ name: `${name}_LOD${i}`, children: level.map((part) => ({
    name: nodeOf(part, i), ...(isWheel(part) && { translation: part.at }),
    primitives: part.primitives.map((p) => (p.flat ? flatShaded(p) : p)).map((p) => (isWheel(part) ? { ...p, attributes: { ...p.attributes, POSITION: p.attributes.POSITION.map((v) => sub(v, part.at)) } } : p)),
  })) }));
  const shape = { kind: 'decompose', max_hulls: 8, from: { part: ['body'] } };
  const vehicle = bodyOf(wheels, drawn[0].find((p) => p.name === 'body'), shape, budget);
  const wide = (k) => { const [lo, hi] = span(wheels.map((w) => w.hub), k); return mm(hi - lo); };
  const [clearance] = span(drawn[0].filter((p) => !isWheel(p)).flatMap(positionsOf), 1);
  const set = {
    ...recipe, pivot: 'floor', root: { rotation: [0, 0, 0, 1], translation: [0, 0, 0] },
    lods: drawn.map((level) => level.flatMap((p) => p.primitives)).map((level) => ({ triangles: trianglesIn(level), error: Math.round((errorOf(level) / long) * 1e9) / 1e9 })),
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
