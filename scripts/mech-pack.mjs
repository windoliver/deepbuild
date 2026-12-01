import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'packs', 'mech-1.0.0');
const PACK = 'deepbuild/mech@1.0.0';
for (const d of ['objects', 'plants', 'tables', 'examples', 'twins']) rmSync(join(OUT, d), { recursive: true, force: true });

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const assets = [];
function put(path, bytes) {
  mkdirSync(dirname(join(OUT, path)), { recursive: true });
  writeFileSync(join(OUT, path), bytes);
  const sha = sha256(bytes);
  assets.push({ path, sha256: sha, size: bytes.length, license: 'Apache-2.0' });
  return sha;
}
const NUMBERS = /\[\s*(-?\d[\d.e+-]*(?:,\s*-?\d[\d.e+-]*)*)\s*\]/g;
const json = (v) => Buffer.from(`${JSON.stringify(v, null, 2).replace(NUMBERS, (_, list) => `[${list.replace(/\s+/g, ' ')}]`)}\n`);

const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))[1];
const PAGE = 65536;
const SHAPES = { gear: { pages: 192, vertices: 196608 }, rack: { pages: 32, vertices: 16384 }, cam: { pages: 32, vertices: 16384 } };
function program(shape, plant) {
  const dir = mkdtempSync(join(tmpdir(), 'mech-pack-'));
  try {
    const out = join(dir, `${shape}.wasm`);
    const memory = SHAPES[shape].pages * PAGE;
    const run = spawnSync('rustc', [
      '--target', 'wasm32-unknown-unknown', '--crate-type=cdylib', '--crate-name', 'mech', '--edition', '2021',
      '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0', '-C', 'strip=symbols',
      '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint',
      '-C', `link-arg=--initial-memory=${memory}`, '-C', `link-arg=--max-memory=${memory}`, '-C', 'link-arg=-zstack-size=524288',
      '-C', 'link-arg=--export=params_at', '-C', 'link-arg=--export=assets_at', '-C', 'link-arg=--export=out_at',
      '--cfg', shape, ...(plant ? ['--cfg', plant] : []), '-o', out, join(OUT, 'src', 'mech.rs'),
    ], { encoding: 'utf8', env: { ...process.env, RUSTUP_TOOLCHAIN: channel } });
    if (run.status !== 0) throw Error(`${plant ?? shape} doesn't build: ${run.stderr}`);
    const bytes = readFileSync(out);
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length) throw Error(`${plant ?? shape} imports something: a provider imports nothing`);
    const exported = WebAssembly.Module.exports(module).map((e) => e.name);
    for (const need of ['memory', 'gen', 'params_at', 'assets_at', 'out_at']) if (!exported.includes(need)) throw Error(`${plant ?? shape} exports no ${need}`);
    return bytes;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
function table(x, y, monotone) {
  const b = Buffer.alloc(16 + 16 * x.length);
  b.write('FTAB', 0, 'latin1');
  b.writeUInt32LE(1, 4);
  b.writeUInt32LE(monotone ? 1 : 0, 8);
  b.writeUInt32LE(x.length, 12);
  x.forEach((v, i) => b.writeDoubleLE(v, 16 + 8 * i));
  y.forEach((v, i) => b.writeDoubleLE(v, 16 + 8 * (x.length + i)));
  return b;
}
function built(bytes, params, lift) {
  const e = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  const view = new DataView(e.memory.buffer);
  Object.keys(params).sort().forEach((name, i) => {
    const v = params[name];
    if (typeof v === 'bigint') view.setBigInt64(e.params_at.value + 8 * i, v, true); else view.setFloat64(e.params_at.value + 8 * i, v, true);
  });
  let at = e.assets_at.value;
  for (const one of lift ?? []) {
    view.setUint32(at, one.length, true);
    new Uint8Array(e.memory.buffer).set(one, at + 4);
    at += 4 + one.length;
  }
  e.gen(0n);
  const out = e.out_at.value;
  const [n, ni] = [view.getUint32(out, true), view.getUint32(out + 4, true)];
  const positions = Array.from({ length: n }, (_, i) => [0, 1, 2].map((k) => view.getFloat32(out + 8 + 12 * i + 4 * k, true)));
  const indices = Array.from({ length: ni }, (_, i) => view.getUint32(out + 8 + 32 * n + 4 * i, true));
  return { positions, indices };
}
function closed(mesh, what) {
  const welded = new Map();
  const id = (p) => { const k = p.map((v) => Math.round(v / 1e-5)).join(','); if (!welded.has(k)) welded.set(k, welded.size); return welded.get(k); };
  const edges = new Map();
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const w = [0, 1, 2].map((k) => id(mesh.positions[mesh.indices[t + k]]));
    if (new Set(w).size !== 3) throw Error(`${what}: a triangle welds to nothing`);
    for (const [a, b] of [[w[0], w[1]], [w[1], w[2]], [w[2], w[0]]]) edges.set(a < b ? `${a}:${b}` : `${b}:${a}`, (edges.get(a < b ? `${a}:${b}` : `${b}:${a}`) ?? 0) + (a < b ? 1 : -1));
  }
  if (!mesh.indices.length || [...edges.values()].some((v) => v !== 0)) throw Error(`${what}: its mesh isn't closed`);
}

const mm = (about, more = {}) => ({ type: 'number', unit: 'mm', default: null, about, ...more });
const header = (name, title, description) => ({ id: `mech.${name}`, version: '1.0', title, license: 'Apache-2.0', author: 'DeepBuild', description });
const body = (provider, params, more = {}) => ({
  body: { op: 'builder', kind: 'mesh.asset@1', parent: 'instance', params: { sha256: { gen: `\\mech.${provider}`, params, ...more }, paint: { fill: { role: 'accent' } } } },
});

const gear = {
  ...header('gear', 'Spur gear', 'A spur gear built from its tooth count, module and pressure angle: involute flanks on its base circle, an addendum of 1 module and a dedendum of 1.25 modules, each tooth thinned by the backlash. Its axis is its own z, through its origin, and a tooth points along its own x. Below 17 teeth at 20 degrees the flank under the base circle is radial, with no undercut.'),
  inputs: {
    teeth: { type: 'integer', default: null, min: 8, max: 400, about: 'how many teeth' },
    module: mm('the pitch diameter over the tooth count', { min: 0.25, max: 50 }),
    pressure_angle: { type: 'number', unit: 'deg', default: 20, min: 14.5, max: 25, about: 'the pressure angle at the pitch circle' },
    width: mm('the face width, along the axis', { min: 0.5, max: 500 }),
    bore: mm('the diameter of the hole on the axis; 0 for none', { default: 0, min: 0 }),
    backlash: mm('how much thinner than half the pitch each tooth is, along the pitch circle', { default: 0.05, min: 0, max: 0.5 }),
  },
  steps: body('gear', { teeth: 'teeth', module: 'module', pressure_angle: 'pressure_angle', width: 'width', bore: 'bore', backlash: 'backlash' }),
  outputs: {
    parts: ['body'],
    values: {
      pitch_radius: 'teeth * module / 2',
      base_radius: 'teeth * module / 2 * cos(rad(pressure_angle))',
      tip_radius: 'teeth * module / 2 + module',
      root_radius: 'teeth * module / 2 - 1.25 * module',
    },
  },
};

const rack = {
  ...header('rack', 'Rack', 'A rack whose teeth are the straight-sided basic rack of its module and pressure angle. Its pitch line is its own x through its origin, its teeth point along its own y, it is as wide as a gear along its own z, and its height runs from its tooth tips to its back.'),
  inputs: {
    teeth: { type: 'integer', default: null, min: 1, max: 400, about: 'how many teeth' },
    module: mm('the pitch over pi', { min: 0.25, max: 50 }),
    pressure_angle: { type: 'number', unit: 'deg', default: 20, min: 14.5, max: 25, about: 'the angle of each flank from the tooth\'s center line' },
    width: mm('the face width', { min: 0.5, max: 500 }),
    height: mm('from the tooth tips to the back; more than 2.25 modules'),
  },
  steps: body('rack', { teeth: 'teeth', module: 'module', pressure_angle: 'pressure_angle', width: 'width', height: 'height' }),
  outputs: { parts: ['body'], values: { pitch: 'pi * module', length: 'teeth * pi * module' } },
};

const turned = (item) => {
  const [x, y, z] = [0, 1, 2].map((k) => `rad(${item}_at.rot[${k}])`);
  return {
    axis: [`cos(${z}) * sin(${y}) * cos(${x}) + sin(${z}) * sin(${x})`, `sin(${z}) * sin(${y}) * cos(${x}) - cos(${z}) * sin(${x})`, `cos(${y}) * cos(${x})`],
    up: [`cos(${z}) * sin(${y}) * sin(${x}) - sin(${z}) * cos(${x})`, `sin(${z}) * sin(${y}) * sin(${x}) + cos(${z}) * cos(${x})`, `cos(${y}) * sin(${x})`],
  };
};
const between = [0, 1, 2].map((k) => `1000 * (driven_at.pos[${k}] - driver_at.pos[${k}])`);
const dot = (a, b) => `(${a[0]}) * (${b[0]}) + (${a[1]}) * (${b[1]}) + (${a[2]}) * (${b[2]})`;
const mesh = {
  ...header('mesh', 'Mesh', 'A driving gear paired with a driven gear or rack. Its ratio is what a driver on the driven part reads: the driver\'s teeth over the driven gear\'s, or for a rack the driver\'s pitch radius in mm per radian. It draws nothing; its rules hold the pair to one module and pressure angle, to parallel axes and to its center distance.'),
  inputs: {
    driver: { type: 'ID', default: null, about: 'the driving mech.gear' },
    driven: { type: 'ID', default: null, about: 'the driven mech.gear or mech.rack' },
  },
  let: {
    to_rack: 'has(driven_params, height)',
    angle_a: 'has(driver_params, pressure_angle) ? driver_params.pressure_angle : 20',
    angle_b: 'has(driven_params, pressure_angle) ? driven_params.pressure_angle : 20',
    pitch_a: 'driver_params.teeth * driver_params.module / 2',
    pitch_b: 'to_rack ? 0 : driven_params.teeth * driven_params.module / 2',
    ax: turned('driver').axis[0], ay: turned('driver').axis[1], az: turned('driver').axis[2],
    bx: turned('driven').axis[0], by: turned('driven').axis[1], bz: turned('driven').axis[2],
    ux: turned('driven').up[0], uy: turned('driven').up[1], uz: turned('driven').up[2],
    dx: between[0], dy: between[1], dz: between[2],
    along: dot(['dx', 'dy', 'dz'], ['ax', 'ay', 'az']),
  },
  steps: {},
  outputs: {
    values: {
      ratio: 'to_rack ? pitch_a : driver_params.teeth / driven_params.teeth',
      same_module: 'driver_params.module == driven_params.module && angle_a == angle_b',
      parallel: `1 - pow(${dot(['ax', 'ay', 'az'], ['bx', 'by', 'bz'])}, 2) <= 0.00000001`,
      distance: `to_rack ? 0 - (${dot(['dx', 'dy', 'dz'], ['ux', 'uy', 'uz'])}) : sqrt(max(0, dx * dx + dy * dy + dz * dz - along * along))`,
      wanted: 'pitch_a + pitch_b',
    },
  },
};

const NEXT = '(xs[1 + k % last] - xs[k] + (k == last) * span)';
const BACK = '(xs[k] - xs[k - 1])';
const RISE = `((ys[1 + k % last] - ys[k]) / ${NEXT})`;
const FELL = `((ys[k] - ys[k - 1]) / ${BACK})`;
const SLOPE = `((ys[1 + k % last] - ys[k - 1]) / (${NEXT} + ${BACK}) * per_radian)`;
const CURVE = `(2 * (${RISE} - ${FELL}) / (${NEXT} + ${BACK}) * per_radian * per_radian)`;
const REACH = '(base_radius + roller + ys[k])';
const BEND = `(${REACH} * ${REACH} + 2 * ${SLOPE} * ${SLOPE} - ${REACH} * ${CURVE})`;
const FLAT = `(base_radius + ys[k] + ${CURVE})`;
const ROLLER = `(${BEND} <= 0 ? 1 : pow(${REACH} * ${REACH} + ${SLOPE} * ${SLOPE}, 1.5) / ${BEND} - roller)`;
const every = (pick, term) => `${pick}(j, 0, floor((last - 1) / 256), ${pick}(k, j * 256 + 1, min(last, j * 256 + 256), ${term}))`;
const where = (rides) => [every('least', `(${rides} <= 0 ? xs[k] : 720)`), every('most', `(${rides} <= 0 ? xs[k] : 0 - 360)`)];
const cam = {
  ...header('cam', 'Cam', 'A plate cam whose lobe is built from its lift table: at cam angle a, turning counterclockwise about its own z, a follower along its own y stands base_radius + lift(a) from the axis. The table runs from 0 to 360 degrees and ends where it starts; it is re-exported as <item>.lift for drivers. A flat follower needs base_radius + s + s″ above 0 at every angle, s″ per radian squared across each knot of the table; a roller needs the pitch curve to turn no tighter than its radius.'),
  inputs: {
    lift: { type: 'record', default: null, about: 'a function table {x, y, mode}: cam angle in degrees, 0 to 360, to lift in mm, equal at both ends' },
    base_radius: mm('the lobe\'s radius where the lift is 0', { min: 1, max: 1000 }),
    follower: { type: 'record', default: null, about: '{flat: {face: mm}} or {roller: {radius: mm}}' },
    width: mm('the lobe\'s width, along the axis', { min: 0.5, max: 500 }),
  },
  let: {
    roller: 'has(follower, roller) ? follower.roller.radius : 0',
    xs: 'lift.x',
    ys: 'lift.y',
    last: 'len(lift.x) - 1',
    span: 'lift.x[len(lift.x) - 1] - lift.x[0]',
    per_radian: 180 / Math.PI,
  },
  steps: body('cam', { base_radius: 'base_radius', roller_radius: 'roller', width: 'width' }, { tables: ['lift'] }),
  outputs: {
    parts: ['body'],
    values: {
      flat_rides: `roller > 0 ? 1 : ${every('least', FLAT)}`,
      flat_from: `roller > 0 ? 0 : ${where(FLAT)[0]}`,
      flat_to: `roller > 0 ? 0 : ${where(FLAT)[1]}`,
      roller_rides: `roller > 0 ? ${every('least', ROLLER)} : 1`,
      roller_from: `roller > 0 ? ${where(ROLLER)[0]} : 0`,
      roller_to: `roller > 0 ? ${where(ROLLER)[1]} : 0`,
    },
  },
};

const recipes = { gear, rack, mesh, cam };
for (const [name, recipe] of Object.entries(recipes)) writeFileSync(join(OUT, `${name}@1.json`), json(recipe));

const SCENE = { format: 1, profile: 'scene', size: [640, 480], requires: { modules: { scene3d: '^1', motion: '^1', input: '^1' } }, packs: [PACK] };
function scene(title, description, items) {
  const held = Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }]));
  return { ...SCENE, title, description, items: held };
}
const at = (pos, rot = [0, 0, 0]) => ({ at: { pos, rot } });
const gearItem = (teeth, module, more = {}) => ({ kind: 'mech.gear@1', params: { teeth, module, width: 6 }, ...at([0, 0, 0]), ...more });
const pair = (driven, wheel, apart, rot) => ({
  pinion: gearItem(18, 1.5),
  [driven]: gearItem(36, wheel, at([apart / 1000, 0, 0], rot)),
  pair: { kind: 'mech.mesh@1', params: { driver: 'pinion', driven } },
});
const cycloid = (h, span, t) => h * (t / span - Math.sin((2 * Math.PI * t) / span) / (2 * Math.PI));
function liftOf(h, rise) {
  const x = Array.from({ length: 721 }, (_, i) => i / 2);
  const y = x.map((deg) => (deg <= rise ? cycloid(h, rise, deg) : deg <= 2 * rise ? h - cycloid(h, rise, deg - rise) : 0));
  return { x, y: y.map((v) => Number(v.toFixed(9))), mode: 'monotone' };
}
const camItem = (lift, base, follower) => ({ kind: 'mech.cam@1', params: { lift, base_radius: base, follower, width: 8 }, ...at([0, 0, 0]) });

const kept = (folder, name, doc) => put(`${folder}/${name}.json`, json(doc));
const examples = {
  gear: [kept('examples', 'gear', scene('A 20-tooth gear', 'A spur gear of 20 teeth and module 2 mm.', { gear: gearItem(20, 2) }))],
  rack: [kept('examples', 'rack', scene('A rack', 'A rack of 10 teeth and module 2 mm.', { rack: { kind: 'mech.rack@1', params: { teeth: 10, module: 2, width: 6, height: 10 }, ...at([0, 0, 0]) } }))],
  mesh: [kept('examples', 'pair', scene('An 18 and a 36-tooth gear meshing', 'Two gears of module 1.5 mm with their centers 40.5 mm apart.', pair('wheel', 1.5, 40.5)))],
  cam: [
    kept('examples', 'cam', scene('A cam for a flat follower', 'A 6 mm cycloidal rise and fall over 90 degrees each on a 15 mm base circle.', { cam: camItem(liftOf(6, 90), 15, { flat: { face: 30 } }) })),
    kept('examples', 'cam-roller', scene('A cam for a roller follower', 'The same lift under a roller of 4 mm radius.', { cam: camItem(liftOf(6, 90), 15, { roller: { radius: 4 } }) })),
  ],
};
const twins = {
  mesh: [
    { example: kept('twins', 'pair-two-modules', scene('Two gears of two modules', 'A gear of module 1.5 mm paired with one of module 2 mm.', pair('coarse_wheel', 2, 49.5))), expect: 'mech.same_module' },
    { example: kept('twins', 'pair-apart', scene('Two gears too far apart', 'The pair with its centers 41 mm apart, 0.5 mm past its pitch circles.', pair('far_wheel', 1.5, 41))), expect: 'mech.center_distance' },
    { example: kept('twins', 'pair-askew', scene('Two gears askew', 'The pair with the driven gear tipped 10 degrees about its own x.', pair('tipped_wheel', 1.5, 40.5, [10, 0, 0]))), expect: 'mech.parallel_axes' },
  ],
  cam: [
    { example: kept('twins', 'cam-concave', scene('A cam a flat follower cannot ride', 'The rise and fall shortened to 30 degrees each on the 15 mm base circle.', { cam: camItem(liftOf(6, 30), 15, { flat: { face: 30 } }) })), expect: 'mech.cam_convex' },
    { example: kept('twins', 'cam-undercut', scene('A cam its roller cannot ride', 'The 30 degree rise and fall under a roller of 12 mm radius.', { cam: camItem(liftOf(6, 30), 15, { roller: { radius: 12 } }) })), expect: 'mech.follower_contact' },
  ],
};

const programs = {};
for (const shape of Object.keys(SHAPES)) programs[shape] = program(shape);
const disc = table([0, 360], [0, 0], false);
const liftBytes = (l) => table(l.x, l.y, l.mode === 'monotone');
closed(built(programs.gear, { teeth: 20n, module: 2, pressure_angle: 20, width: 6, bore: 0, backlash: 0.05 }), 'the 20-tooth gear');
closed(built(programs.rack, { teeth: 10n, module: 2, pressure_angle: 20, width: 6, height: 10 }), 'the rack');
closed(built(programs.cam, { base_radius: 15, roller_radius: 0, width: 8 }, [disc, liftBytes(liftOf(6, 90))]), 'the flat follower\'s cam');
closed(built(programs.cam, { base_radius: 15, roller_radius: 4, width: 8 }, [disc, liftBytes(liftOf(6, 90))]), 'the roller\'s cam');

const number = (def, range, unit = 'mm') => ({ type: 'f64', unit, default: def, range });
const out = (shape) => ({ mesh: { max_vertices: SHAPES[shape].vertices, closed: true } });
const budget = (shape) => ({ fuel: 1000000000, memory: SHAPES[shape].pages / 16 });
const providers = {
  gear: {
    program: put('objects/gear.wasm', programs.gear),
    params: {
      backlash: number(0.05, [0, 0.5]), bore: number(0, [0, 30]), module: number(2, [0.25, 50]),
      pressure_angle: number(20, [14.5, 25], 'deg'), teeth: { type: 'u32', default: 20, range: [8, 400] }, width: number(10, [0.5, 500]),
    },
    out: out('gear'), budget: budget('gear'),
  },
  rack: {
    program: put('objects/rack.wasm', programs.rack),
    params: {
      height: number(120, [5, 1000]), module: number(2, [0.25, 50]), pressure_angle: number(20, [14.5, 25], 'deg'),
      teeth: { type: 'u32', default: 10, range: [1, 400] }, width: number(10, [0.5, 500]),
    },
    out: out('rack'), budget: budget('rack'),
  },
  cam: {
    program: put('objects/cam.wasm', programs.cam),
    params: { base_radius: number(15, [1, 1000]), roller_radius: number(0, [0, 500]), width: number(8, [0.5, 500]) },
    assets: [put('tables/disc.fn-table', disc)],
    out: out('cam'), budget: budget('cam'),
  },
};
put('plants/straight_teeth/gear.wasm', program('gear', 'straight_teeth'));
put('plants/other_table/cam.wasm', program('cam', 'other_table'));

const rule = (code, expr, fix, more = {}) => ({ code: `mech.${code}`, expr, at: 'rest', fix, ...more });
const GEARS = { gears: ['driver', 'driven'] };
const rules = {
  gear: [],
  rack: [],
  mesh: [
    rule('same_module', 'same_module == 1', 'Give both parts one module and one pressure angle.', { refuses: true, names: GEARS }),
    rule('center_distance', 'abs(distance - wanted) <= 0.01', 'Set the centers the two pitch radii apart, or the rack\'s pitch line one pitch radius from the gear\'s center on its tooth side.', { names: { ...GEARS, distance: 'distance', pitch_radii: 'wanted' } }),
    rule('parallel_axes', 'parallel == 1', 'Turn the driven part until its axis is parallel to the driver\'s.', { names: GEARS }),
  ],
  cam: [
    rule('cam_convex', 'flat_rides > 0', 'Raise the base radius or lengthen the rise and fall until base_radius + s + s″ stays above 0 at every angle.', { refuses: true, names: { range: ['flat_from', 'flat_to'] } }),
    rule('follower_contact', 'roller_rides > 0', 'Lengthen the rise and fall, raise the base radius or take a smaller roller, so the follower stays on the lobe at every angle.', { names: { range: ['roller_from', 'roller_to'] } }),
  ],
};
const COST = { gear: [0.2, 0.5, 1], rack: [0.2, 0.5, 1], mesh: [0.05, 0.05, 0], cam: [0.2, 0.5, 1] };
const kinds = Object.fromEntries(Object.keys(recipes).map((name) => [`mech.${name}@1`, {
  minor: 0, recipe: `mech.${name}@1`, children: [], capabilities: { pickable: true, snap: false },
  rules: rules[name], examples: examples[name], twins: twins[name] ?? [], migrate: {},
  cost: { class: 'figure', at_defaults: { cpu_ms: COST[name][0], gpu_ms: COST[name][1], items: COST[name][2] } },
}]));

writeFileSync(join(OUT, 'pack.json'), json({
  name: 'mech', version: '1.0.0', license: 'Apache-2.0',
  description: 'mech@1 (#902): spur gears, racks and cams built from the numbers an engineer quotes, each a pack kind whose mesh the pack\'s gen@1 providers write at check and whose values drivers and labels read, with a mesh\'s and a cam\'s rules and a planted twin per rule. The providers\' source is src/mech.rs, built by scripts/mech-pack.mjs; plants/ holds the two planted providers the proof swaps in.',
  requires: { core: '>=0.0.0', modules: { scene3d: '>=0.0.0', sandbox: '>=0.0.0' } },
  recipes: Object.fromEntries(Object.keys(recipes).map((name) => [`mech.${name}@1`, `${name}@1.json`])),
  kinds, providers, assets,
}));
console.log(`PASS mech-pack: ${assets.length} assets, ${Object.keys(kinds).length} kinds, ${Object.keys(providers).length} providers`);
