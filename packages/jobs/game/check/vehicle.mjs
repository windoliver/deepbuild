import { areaOf, evaluate, faces, local, point, samplesOf, surface, worlds } from './evaluate.mjs';
import { physics } from './wasm.mjs';

const GRAVITY = 9.81;
const STEPS = 360;
const TURN = Math.PI / 8;
const ON_AXLE = 0.001;
const NEAR_HUB = 0.01;
const MIRRORED = 0.004;
const BESIDE = 0.05;
const BESIDE_ORIGIN = 0.01;
const ASTRAY = 0.05;
const ACROSS = '0,0,90';
const PER_M2 = 2500;
const MOST = 100_000;

const round = (x, d = 3) => Number(x.toFixed(d));
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const span = (points, k) => points.reduce(([lo, hi], p) => [Math.min(lo, p[k]), Math.max(hi, p[k])], [Infinity, -Infinity]);
const spans = (points) => [0, 1, 2].map((k) => span(points, k));
const metres = (v) => `[${v.map((x) => round(x)).join(', ')}] m`;
const isWheel = (name) => /^wheel_/.test(name);
const isLight = (name) => /^light_/.test(name);

function partsOf({ nodes, scenes, scene = 0, meshes, accessors }) {
  const filled = ({ indices, attributes }) => accessors[indices ?? attributes.POSITION].count > 0;
  const draws = (n) => (meshes[nodes[n].mesh]?.primitives ?? []).some(filled) || (nodes[n].children ?? []).some(draws);
  const held = ({ children = [] }) => children.filter(draws);
  let top = { name: 'asset', children: scenes[scene].nodes };
  while (held(top).length === 1 && nodes[held(top)[0]].mesh === undefined) top = nodes[held(top)[0]];
  return { name: top.name, parts: held(top).map((n) => nodes[n].name ?? `node ${n}`) };
}

export function unfit(mesh, { wheels, height }) {
  const { name, parts } = partsOf(mesh.json);
  const held = parts.filter(isWheel).length;
  const twice = parts.find((n, i) => parts.indexOf(n) < i);
  const unaddressed = parts.filter((n) => isWheel(n) && /[#/]/.test(n));
  const missing = [...['body', 'glass'].filter((n) => !parts.includes(n)), ...(parts.some(isLight) ? [] : ['light_*']), ...(held === wheels ? [] : [`${wheels} parts wheel_*, where it has ${held}`]), ...(twice ? [`one part ${twice}, where it has ${parts.filter((n) => n === twice).length}`] : []), ...(unaddressed.length ? [`wheel names without # or /, where it has ${unaddressed.join(' and ')}`] : [])];
  if (missing.length) return ['vehicle.parts', `the asset ${name} has the parts ${parts.join(', ') || 'none'}, and its recipe needs ${missing.join(', and ')}`];
  const [across, [low, high], along] = spans(mesh.json.scenes[mesh.json.scene ?? 0].nodes.flatMap((root) => evaluate(mesh, root)).flatMap((p) => p.positions));
  if (Math.abs(high - low - height) > 0.02 * height) return ['height', `the asset ${name} is ${round(high - low)} m tall, off the recipe's ${height} m by more than 2%`];
  const beside = Math.hypot(...[across, along].map(([lo, hi]) => Math.max(lo, -hi, 0)));
  return beside > BESIDE_ORIGIN && ['pivot', `the asset ${name} stands ${round(beside)} m from its origin`];
}

function keptAt(level, name) {
  if (level < 2 || isWheel(name)) return true;
  return name !== 'interior' && (level === 2 || !(name === 'glass' || isLight(name)));
}

function measured(tris) {
  const points = tris.flat();
  const total = tris.reduce((s, t) => s + areaOf(t), 0);
  const [y, z] = [1, 2].map((k) => tris.reduce((s, t) => s + (areaOf(t) * (t[0][k] + t[1][k] + t[2][k])) / 3, 0) / total);
  const off = (p) => Math.hypot(p[1] - y, p[2] - z);
  const radius = points.reduce((m, p) => Math.max(m, off(p)), 0);
  const [x0, x1] = span(points.filter((p) => off(p) > 0.9 * radius), 0);
  const [left, right] = span(points, 0);
  const turned = ([px, py, pz]) => [px, y + (py - y) * Math.cos(TURN) - (pz - z) * Math.sin(TURN), z + (py - y) * Math.sin(TURN) + (pz - z) * Math.cos(TURN)];
  const near = surface(tris);
  return { hub: [(x0 + x1) / 2, y, z], radius, width: right - left, worst: samplesOf(tris, 64).reduce((m, p) => Math.max(m, near(turned(p))), 0) };
}

function skewed(parts, tagged, centre) {
  const [near, aside] = [parts, tagged].map((list) => surface(list.flatMap((p) => p.tris)));
  const area = parts.reduce((s, p) => p.tris.reduce((t, f) => t + areaOf(f), s), 0);
  const density = Math.min(PER_M2, MOST / area);
  return parts.flatMap(({ name, tris }) => {
    const points = [...tris.flat(), ...samplesOf(tris, Math.ceil(density * tris.reduce((s, t) => s + areaOf(t), 0)))];
    const off = points.map((p) => ({ p, q: [2 * centre - p[0], p[1], p[2]] })).map(({ p, q }) => ({ p, q, d: near(q) })).filter(({ q, d }) => d > MIRRORED && aside(q) > BESIDE);
    return [(x) => x >= centre, (x) => x < centre].map((side) => off.filter(({ p }) => side(p[0]))).filter((list) => list.length)
      .map((list) => ({ name, worst: list.reduce((m, { d }) => Math.max(m, d), 0), bounds: [0, 1, 2].map((k) => span(list.map(({ p }) => p), k)) }));
  });
}

const worldOf = (shapes, bodies, outputs) => ({
  kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -GRAVITY, 0], seed: 1616, mode: 'dynamic',
  capacity: { bodies: 4, shapes: 32, joints: 4, contacts: 256, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' },
  contact_materials: { ground: { friction: 0.8, restitution: 0, density: 1000 } }, shapes, bodies, ...(outputs && { outputs }),
});

const sag = ({ suspension: { hz } }) => GRAVITY / (2 * Math.PI * hz) ** 2;

function setDown({ body, wheels, shapes, held, ask }) {
  const car = { ...body, sleep: false, pose: { pos: [0, Math.max(...wheels.map((w) => sag(w.made))), 0] }, shapes: body.shapes.map((s) => ({ ...s, contact_material: 'ground' })), ...(held && { locks: { angular: [true, true, true] } }) };
  const floor = { kind: 'static', pose: { pos: [0, -0.1, 0] }, shapes: [{ shape: 'floor', contact_material: 'ground' }] };
  const poses = Object.fromEntries(wheels.map((w) => [w.name, { from: `car#${w.name}`, read: 'pose' }]));
  const rested = ask('bake', worldOf({ ...shapes, floor: { kind: 'box', half: [200, 0.1, 200] } }, { floor, car }, poses), { steps: STEPS, read: ['car'] });
  const last = rested.bodies?.car?.at(-1);
  if (!last) return [`wasn't set down: ${JSON.stringify(rested).slice(0, 400)}`];
  const frame = local({ translation: last.pos, rotation: last.rot });
  return wheels.flatMap((w) => {
    const hub = rested.wheels[`car#${w.name}`].at(-1).pos;
    const sunk = w.made.suspension.rest - apart(point(frame, w.made.at), hub);
    if (Math.abs(sunk - sag(w.made)) > 0.02 * sag(w.made)) return [`set down at rest sinks ${round(sunk, 4)} m on the spring of ${w.name}, where g ÷ (2π·hz)² is ${round(sag(w.made), 4)} m`];
    return apart(hub, w.hub) > NEAR_HUB ? [`set down at rest holds the hub of ${w.name} at ${metres(hub)}, ${round(apart(hub, w.hub))} m from the drawn hub`] : [];
  });
}

export function judgeVehicle({ mesh, asset, assetBytes, sha, levels, name, params, set, source, tool, simplified, say, readings }) {
  const { nodes, scenes } = asset.json;
  const roots = scenes[asset.json.scene ?? 0].nodes;
  const [lod0] = levels;
  const names = nodes[roots[0]].children.map((n) => nodes[n].name);
  const inLevel = (i, n) => (i ? `${n}_LOD${i}` : n);
  const middleOf = (i, n) => spans(levels[i].filter((p) => p.name === inLevel(i, n)).flatMap((p) => p.positions)).map(([lo, hi]) => (lo + hi) / 2);
  const long = Math.hypot(...spans(lod0.flatMap((p) => p.positions)).map(([lo, hi]) => hi - lo));
  const { parts: given } = partsOf(mesh.json);
  roots.forEach((root, i) => {
    const held = nodes[root].children.map((n) => nodes[n].name);
    const due = given.filter((n) => keptAt(i, n)).map((n) => inLevel(i, n));
    const [gone, extra] = [due.filter((n) => !held.includes(n)), held.filter((n) => !due.includes(n))];
    if (gone.length || extra.length) say('lod.parts', `LOD ${i} of ${name} ${[gone.length && `lacks ${gone.join(', ')}`, extra.length && `holds ${extra.join(', ')}`].filter(Boolean).join(' and ')}, against the class's keep rules; it comes from ${i ? simplified : source}`);
    const astray = names.map((n) => ({ n, off: apart(middleOf(i, n), middleOf(0, n)) })).filter(({ off }) => off > ASTRAY * long);
    if (astray.length) say('lod.parts', `LOD ${i} of ${name} draws ${astray.map(({ n, off }) => `${n} ${round(off)} m`).join(', ')} from where LOD 0 does, over ${ASTRAY} of its diagonal; the set comes from ${tool}`);
  });

  const parts = names.map((n) => ({ name: n, tris: faces(lod0.filter((p) => p.name === n)) }));
  const world = worlds(asset.json);
  const written = set.vehicle.body.vehicle.wheels;
  const wheels = parts.filter((p) => isWheel(p.name)).map((p) => ({ name: p.name, ...measured(p.tris), pivots: roots.map((_, i) => world[nodes.findIndex((n) => n.name === inLevel(i, p.name))]?.slice(12, 15)), made: written[p.name] }));
  let tied = true;
  const untied = (text) => { tied = false; say('wheel.physics', `${text} ${tool}`); };
  for (const { name: wheel, hub, radius, width, worst, pivots, made } of wheels) {
    const [pivot, ...later] = pivots;
    const offset = pivot.map((x, k) => x - hub[k]);
    readings[`${wheel}_radius_m`] = radius;
    readings[`${wheel}_pivot_m`] = Math.hypot(offset[1], offset[2]);
    if (worst > ON_AXLE) say('wheel.pivot', `the wheel ${wheel} of ${name} isn't round about its axle: a point of its surface turned by 1/16 lands ${round(worst, 4)} m off it; the wheel comes from ${source}`);
    if (Math.hypot(offset[1], offset[2]) > ON_AXLE || Math.abs(offset[0]) > NEAR_HUB) say('wheel.pivot', `the wheel ${wheel} of ${name} has its pivot ${round(Math.hypot(...offset))} m from its hub centre, offset ${metres(offset)}; the wheel comes from ${source}`);
    const turned = later.findIndex((at) => at && apart(at, pivot) > ON_AXLE);
    if (turned >= 0) say('wheel.pivot', `LOD ${turned + 1} of ${name} turns the wheel ${wheel} about ${metres(later[turned])}, ${round(apart(later[turned], pivot))} m from LOD 0's pivot; the set comes from ${tool}`);
    if (!made) untied(`the vehicle body of ${name} has no wheel ${wheel}; the body comes from`);
    else {
      const settled = [made.at[0], made.at[1] - made.suspension.rest + sag(made), made.at[2]];
      const top = [hub[0], hub[1] + made.suspension.travel - sag(made), hub[2]];
      const { offset: { pos = [0, 0, 0], rot } = {}, half_height: half, radius: rolls = 0 } = { ...set.vehicle.body.shapes.filter((s) => s.shape === wheel).map((s) => ({ ...set.vehicle.shapes[wheel], ...s }))[0] };
      const typed = [made.radius, rolls].find((r) => Math.abs(r - radius) > 0.01 * radius);
      if (typed !== undefined) untied(`the wheel ${wheel} of ${name} has the physics radius ${round(typed)} m and the drawn radius ${round(radius)} m, more than 1% apart; the physics radius comes from`);
      if (apart(settled, hub) > NEAR_HUB) untied(`the wheel ${wheel} of ${name} mounts its hub at ${metres(settled)}, ${round(apart(settled, hub))} m from the drawn hub ${metres(hub)}; the mount comes from`);
      if (typed === undefined && (apart(pos, top) > NEAR_HUB || Math.abs(2 * half - width) > NEAR_HUB || String(rot) !== ACROSS)) untied(`the wheel ${wheel} of ${name} has its cylinder at ${metres(pos)}, ${round(2 * half)} m wide and turned [${rot}]°, where the drawn wheel at the top of its travel is at ${metres(top)}, ${round(width)} m wide and turned [${ACROSS}]°; the cylinder comes from`);
    }
  }

  const shapes = Object.fromEntries(Object.entries(set.vehicle.shapes).map(([id, s]) => [id, s.from ? { ...s, from: { ...s.from, asset: sha } } : s]));
  const ask = (call, world, rest) => physics({ call, scene: { worlds: { set: world }, 'physics.assets': { [sha]: assetBytes.toString('base64') } }, world: 'set', ...rest });
  const stood = { kind: 'static', shapes: set.vehicle.body.shapes.filter((s) => s.shape === 'body').map((s) => ({ ...s, contact_material: 'ground' })) };
  const agreed = ask('agree', worldOf({ body: shapes.body }, { body: stood }), { shapes: ['body'], grid: 64 });
  readings.agree_rays = agreed.result?.rays ?? 0;
  const { largest } = agreed;
  if (agreed.ok !== true || agreed.verdict !== 'PASS') say('physics.agree', `the body of ${name} as ${shapes.body?.kind} ${agreed.verdict === 'FAIL' ? `misses its drawn surface${largest ? ` by up to ${round(largest.gap, 4)} m at ${metres(largest.at)}` : ''}: ${JSON.stringify(agreed.failures).slice(0, 400)}` : `wasn't judged: ${JSON.stringify(agreed).slice(0, 400)}`}; the shape comes from ${tool}`);

  for (const why of tied ? setDown({ body: set.vehicle.body, wheels, shapes, held: params.wheels < 3, ask }) : []) say('vehicle.sag', `${name} ${why}; the vehicle body comes from ${tool}`);

  const centre = wheels.reduce((s, w) => s + w.hub[0], 0) / wheels.length;
  const [tagged, mirrored] = [true, false].map((is) => parts.filter((p) => !isWheel(p.name) && p.name !== 'interior' && (params.asymmetric ?? []).includes(p.name) === is));
  for (const { name: part, worst, bounds } of skewed(mirrored, tagged, centre)) {
    say('vehicle.symmetry', `the part ${part} of ${name} doesn't mirror across its centreline x = ${round(centre)} in the region ${bounds.map(([lo, hi], k) => `${'xyz'[k]} ${round(lo)} to ${round(hi)}`).join(', ')}, up to ${round(worst, 4)} m off, over ${MIRRORED} m; it comes from ${source}`);
  }
}
