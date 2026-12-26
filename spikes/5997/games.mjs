import { createHash } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

export const FLICKS = 705_600_000;
export const STEP = FLICKS / 60;
const CC0 = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'DeepBuild #5997' };
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const press = (k, control, value, seq = 0) => ({ t: k * STEP, seq, control, value, writer: 'you', player: 1 });
const paint = (base_color, more = {}) => ({ kind: 'material@1', params: { base_color, roughness: 0.9, ...more } });
const mark = (kind, material, size, pos, rot) => ({ kind: `mark.${kind}@1`, material, params: { size }, at: { pos, ...(rot ? { rot } : {}) } });
const lit = {
  sky: { kind: 'sky@1', params: { top: [0.25, 0.45, 0.8, 1], low: [0.8, 0.85, 0.9, 1], ambient_top: [0.55, 0.6, 0.7], ambient_low: [0.3, 0.3, 0.25] } },
  sun: { kind: 'light.sun@1', params: { illuminance: 3, shadow: true }, at: { rot: [-50, -35, 0] } },
};

function scene(id, title, span, modules, items, more) {
  const named = Object.entries(items).map(([key, item], k) => [key, { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, ...item }]);
  return {
    format: 1, id, profile: 'scene', title, description: `${title}: a game played in the web player's sets for #5997.`, size: [640, 360], camera: 'cam', seed: 5997,
    transport: { span, frame_rate: [60, 1], sample_rate: 48000 }, requires: { modules: Object.fromEntries(['input', 'logic', 'physics', 'scene3d', ...modules].map((m) => [m, '^1'])) }, ...more, items: Object.fromEntries(named),
  };
}

const counts = ({ list, hero, writes }) => `
  (block $done (loop $rows
    (br_if $done (i32.ge_u (local.get $j) (i32.load (i32.const ${list}))))
    (local.set $row (i32.add (i32.const ${list + 8}) (i32.shl (local.get $j) (i32.const 6))))
    (local.set $a (i32.load offset=8 (local.get $row)))
    (local.set $b (i32.load offset=12 (local.get $row)))
    (if (i32.and (i32.eq (i32.load offset=4 (local.get $row)) (i32.const 4)) (i32.or (i32.eq (local.get $a) (i32.const ${hero})) (i32.eq (local.get $b) (i32.const ${hero})))) (then
      (i32.store (i32.const 40000) (i32.or (i32.load (i32.const 40000)) (i32.shl (i32.const 1) (i32.sub (i32.add (local.get $a) (local.get $b)) (i32.const ${hero})))))))
    (local.set $j (i32.add (local.get $j) (i32.const 1)))
    (br $rows)))
  (i32.store (i32.const ${writes}) (i32.popcnt (i32.load (i32.const 40000))))`;
const program = (step) => `(module (memory (export "memory") 1 1) (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 32768))
  (func (export "init") (param $seed i64)) (func (export "step") (param $k i64) (local $j i32) (local $row i32) (local $a i32) (local $b i32) ${step}))`;

function sensors(bodies, shape, material) {
  return Object.fromEntries(Object.entries(bodies).map(([id, pos]) => [id, { kind: 'static', shapes: [{ shape, contact_material: material, sensor: true }], pose: { pos } }]));
}

export function oval(f, layout, assemble) {
  const reads = [`${f.WORLD}.occurrences`], writes = { gates: { type: 'i32' } };
  const at = layout({ program: assemble('blank', program('')), reads, writes }, { occurrence_reads: reads });
  const world = f.trackWorld(f.OVAL_START);
  const gates = Object.fromEntries(Object.entries(f.OVAL_GATES).map(([name, g]) => [name, [(g.min[0] + g.max[0]) / 2, 2.15, (g.min[2] + g.max[2]) / 2]]));
  world.shapes.gate = { kind: 'box', half: [f.WIDTH / 2, 1.5, 2] };
  world.bodies = { ...world.bodies, ...sensors(gates, 'gate', 'ground') };
  world.inputs = {
    drive: { kind: 'drive', targets: [f.BODY], on: { control: 'throttle', each: 'entry' }, data: { force: `${f.DRIVE_N} * throttle` } },
    steer: { kind: 'steer', targets: [f.BODY], on: { control: 'wheel', each: 'entry' }, data: { angle: `${f.STEER_FULL} * wheel` } },
  };
  const race = assemble('race', program(counts({ list: at.reads[reads[0]].offset, hero: Object.keys(world.bodies).sort().indexOf(f.BODY), writes: 32768 + at.writes.gates.offset })));
  world.outputs = {
    kart_at: { from: f.BODY, read: 'pose', to: 'items/kart/at' }, look: { from: f.BODY, read: 'position', to: 'items/cam/params/target' },
    ...Object.fromEntries(['fl', 'fr', 'rl', 'rr'].map((w) => [`wheel_${w}`, { from: `${f.BODY}#${w}`, read: 'pose', to: `items/wheel_${w}/at` }])),
  };
  const road = {};
  const bend = ([cx, cz], from, name) => {
    for (let k = 0; k < 16; k++) {
      const t = from + (Math.PI * (k + 0.5)) / 16;
      road[`${name}_${k}`] = mark('box', k % 2 ? 'tar' : 'tar_light', [f.WIDTH, 0.04, 4.9], [cx + f.R * Math.cos(t), 0.02 + 0.002 * (k % 2), cz + f.R * Math.sin(t)], [0, (-t * 180) / Math.PI, 0]);
    }
  };
  for (const [name, x] of [['out', 0], ['back', -2 * f.R]]) for (let k = 0; k < 10; k++) road[`${name}_${k}`] = mark('box', k % 2 ? 'tar' : 'tar_light', [f.WIDTH, 0.04, 5], [x, 0.02, 2.5 + 5 * k]);
  bend(f.TOP, 0, 'top');
  bend(f.BOTTOM, Math.PI, 'bottom');
  const document = scene('01JB5997D00000000000000001', "#923's oval", '11s', [], {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [-16, 13, 24], target: [0, 0, 0], fov: 42, near: 0.1, far: 400 } }, ...lit,
    grass: paint([0.2, 0.42, 0.16, 1]), tar: paint([0.16, 0.16, 0.18, 1]), tar_light: paint([0.24, 0.24, 0.27, 1]), shell: paint([0.85, 0.12, 0.08, 1], { roughness: 0.35 }),
    rubber: paint([0.03, 0.03, 0.03, 1]), post: paint([0.95, 0.75, 0.1, 1]),
    ground: mark('box', 'grass', [200, 1, 200], [0, -0.5, 0]), ...road,
    ...Object.fromEntries(Object.entries(f.OVAL_GATES).flatMap(([name, g]) => [['a', g.min], ['b', g.max]].map(([side, p]) => [`${name}_${side}`, mark('cylinder', 'post', [0.4, 3, 0.4], [p[0], 1.5, p[2]])]))),
    kart: mark('box', 'shell', [1.6, 0.3, 3], [0, 0, 0]),
    cabin: { ...mark('box', 'tar', [1.2, 0.5, 1.2], [0, 0.4, -0.2]), parent: 'kart' },
    ...Object.fromEntries(['fl', 'fr', 'rl', 'rr'].map((w) => [`wheel_${w}`, mark('sphere', 'rubber', [0.6, 0.6, 0.6], [0, 0, 0])])),
    [f.LINE]: f.curveItem(f.ovalLine()),
    [f.RACE]: { kind: 'logic@1', params: { program: race.sha, reads, writes, step_rate: world.step_rate } },
  }, {
    controls: Object.fromEntries([['throttle', 'Throttle'], ['wheel', 'Wheel']].map(([id, label]) => [id, { kind: 'slider', class: 'document', role: 'slider', label, range: [-1, 1], default: 0 }])),
    worlds: { [f.WORLD]: world }, assets: { race_program: { sha256: race.sha, license: CC0 } },
  });
  const track = [press(3, 'throttle', 1), press(63, 'throttle', 0), press(258, 'wheel', -0.24), press(575, 'wheel', 0)];
  return { name: 'oval', document, track, bytes: [race.bytes], world: f.WORLD, logic: f.RACE, rate: world.step_rate };
}

function png(size, at) {
  const rows = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) rows.set(at(x, y), y * (size * 3 + 1) + 1 + x * 3);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

function tune(notes, each) {
  const count = Math.round(each * 48000), data = Buffer.alloc(notes.length * count * 2), head = Buffer.alloc(44);
  notes.forEach((hz, n) => { for (let i = 0; i < count; i++) data.writeInt16LE(Math.round(9000 * Math.exp((-5 * i) / count) * Math.sin((2 * Math.PI * hz * i) / 48000)), (n * count + i) * 2); });
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8, 'latin1');
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(48000, 24);
  head.writeUInt32LE(96000, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36, 'latin1');
  head.writeUInt32LE(data.length, 40);
  return { bytes: Buffer.concat([head, data]), seconds: notes.length * each };
}

const SIDE = 40;
const HILLS = '0.9 * sin(position.x * 0.35) * cos(position.z * 0.25)';
const hill = (x, z) => 0.9 * Math.sin(x * 0.35) * Math.cos(z * 0.25);
const FLAGS = [-8, -3, 4, 9];

export function walker(layout, assemble) {
  const reads = ['land.occurrences'], writes = { passed: { type: 'i32' } };
  const at = layout({ program: assemble('blank', program('')), reads, writes }, { occurrence_reads: reads });
  const walk = assemble('walk', program(counts({ list: at.reads[reads[0]].offset, hero: 5, writes: 32768 + at.writes.passed.offset })));
  const noise = (x, y) => ((Math.imul(x * 374761393 + y * 668265263, 1274126177) >>> 24) / 255 - 0.5) * 8;
  const turf = png(64, (x, y) => ((x < 32) === (y < 32) ? [88, 138, 62] : [74, 120, 52]).map((v) => Math.round(v + noise(x, y))));
  const bark = png(64, (x, y) => [150, 104, 62].map((v) => Math.round(v + noise(x >> 2, y) + (y % 16 < 2 ? -50 : 0))));
  const music = tune([262, 330, 392, 523, 392, 330, 294, 349], 0.25), hop = tune([523, 784], 0.09);
  const heights = [];
  for (let z = -SIDE / 2; z <= SIDE / 2; z++) for (let x = -SIDE / 2; x <= SIDE / 2; x++) heights.push(Number(hill(x, z).toFixed(6)));
  const start = -10.5, ground = hill(start, 0) + 0.95;
  const fixed = (shape, pos, material = 'soil') => ({ kind: 'static', shapes: [{ shape, contact_material: material }], pose: { pos } });
  const land = {
    kind: 'physics.world@1', dimensions: 3, step_rate: 60, substeps: 4, gravity: [0, -9.81, 0], seed: 5997, mode: 'dynamic',
    capacity: { bodies: 8, shapes: 8, joints: 0, contacts: 64, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { soil: { friction: 0.6, restitution: 0, density: 1000 } },
    shapes: { hills: { kind: 'heightfield', cols: SIDE + 1, rows: SIDE + 1, heights, scale: [SIDE, 1, SIDE] }, log: { kind: 'box', half: [0.4, 0.4, 2] }, gate: { kind: 'box', half: [0.1, 1.5, 1.5] }, capsule: { kind: 'capsule', half_height: 0.6, radius: 0.3 } },
    bodies: {
      ...sensors(Object.fromEntries(FLAGS.map((x, k) => [`flag_${k}`, [x, hill(x, 0) + 1.5, 0]])), 'gate', 'soil'),
      ground: fixed('hills', [0, 0, 0]), log: fixed('log', [0.5, hill(0.5, 0) + 0.2, 0]),
      hero: { kind: 'character', shapes: [{ shape: 'capsule', contact_material: 'soil' }], pose: { pos: [start, ground, 0] }, character: {} },
    },
    inputs: {
      walk: { kind: 'move', targets: ['hero'], on: { control: 'run', each: 'entry' }, data: { velocity: 'vec3(3 * run, 0, 0)' } },
      hop: { kind: 'jump', targets: ['hero'], on: { control: 'jump', each: 'entry' }, data: { height: 1.2 } },
    },
    outputs: { hero_at: { from: 'hero', read: 'position', to: 'items/hero/at/pos' } },
    checkpoint: { every: 60 },
  };
  const strip = (sound, more) => ({ track: 1, src: { asset: sha256(sound.bytes) }, start: 0, in: 0, out: Math.round(sound.seconds * FLICKS), ...more });
  const document = scene('01JB5997D00000000000000002', 'A walk over the hills', '10s', ['marks2d', 'media', 'text'], {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 8, 17], target: [0, 0.4, 0], fov: 62, near: 0.1, far: 200 } }, ...lit,
    turf: paint([1, 1, 1, 1], { maps: { base_color: sha256(turf) } }), bark: paint([1, 1, 1, 1], { maps: { base_color: sha256(bark) } }),
    coat: paint([0.85, 0.2, 0.12, 1]), skin: paint([0.93, 0.72, 0.55, 1]), pole: paint([0.9, 0.9, 0.9, 1]), cloth: paint([0.1, 0.35, 0.85, 1]),
    ground: { kind: 'plate@1', material: 'turf', params: { terrain: { height: HILLS, size: [SIDE, SIDE], spacing: 1, tile: 20, lod_levels: 1 } } },
    log: mark('box', 'bark', [0.8, 0.8, 4], [0.5, hill(0.5, 0) + 0.2, 0]),
    hero: mark('cylinder', 'coat', [0.6, 1.3, 0.6], [start, ground, 0]),
    head: { ...mark('sphere', 'skin', [0.5, 0.5, 0.5], [0, 0.85, 0]), parent: 'hero' },
    ...Object.fromEntries(FLAGS.flatMap((x, k) => [
      [`pole_${k}`, mark('cylinder', 'pole', [0.08, 2, 0.08], [x, hill(x, -1.2) + 1, -1.2])], [`flag_${k}`, mark('box', 'cloth', [0.7, 0.45, 0.04], [x + 0.38, hill(x, -1.2) + 1.75, -1.2])],
    ])),
    card: { kind: 'frame@1', params: { box: [0, 0, 190, 26] } },
    words: { kind: 'text@1', parent: 'card', params: { text: { copy: 'flags[game.passed]' }, size: 15, align: 'center', box: { w: 190, h: 24 }, paint: { fill: { role: 'ink' } } }, at: { pos: [0, 4, 0] } },
    sign: { kind: 'overlay.frame@1', params: { frame: 'card', anchor: { item: 'log' }, offset: [-95, -175] } },
    game: { kind: 'logic@1', params: { program: walk.sha, reads, writes } },
  }, {
    controls: {
      run: { kind: 'slider', class: 'document', role: 'slider', label: 'Run', range: [-1, 1], default: 0 }, jump: { kind: 'press', class: 'document', role: 'button', label: 'Jump', keys: { Space: 1 } },
    },
    locale: 'en', data: { copy: { en: { flags: Object.fromEntries([0, 1, 2, 3, 4].map((n) => [n, `Flags passed: ${n} of 4`])) } } },
    worlds: { land }, strips: { music: strip(music, { loop: true, gain: -12 }), hop: strip(hop, { track: 2, start_on: { control: 'jump', each: 'entry' } }) },
    assets: Object.fromEntries(Object.entries({ walk_program: walk.bytes, turf_map: turf, bark_map: bark, music: music.bytes, hop: hop.bytes }).map(([name, bytes]) => [name, { sha256: sha256(bytes), license: CC0 }])),
  });
  const track = [press(60, 'run', 1), press(236, 'jump', 1), press(330, 'run', 0.5), press(390, 'run', 1), press(420, 'jump', 1), press(510, 'run', 0)];
  return { name: 'walker', document, track, bytes: [walk.bytes, turf, bark, music.bytes, hop.bytes], world: 'land', logic: 'game', rate: land.step_rate };
}
