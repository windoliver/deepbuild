import { deflateSync } from 'node:zlib';
import { sha256, type Case, type Json, type Obj } from './sweep.ts';

const camera: Obj = { kind: 'camera@1', params: { projection: 'perspective', position: [6, 5, 8], target: [0, 0.5, 0], fov: 40 } };

function scene(items: { [id: string]: Obj }, extra: Obj = {}): Obj {
  const all: { [id: string]: Obj } = { cam: camera, ...items };
  const placed: Obj = {};
  Object.entries(all).forEach(([id, item], n) => {
    placed[id] = { ...structuredClone(item), id, name: id, order: `a${String(n).padStart(3, '0')}` };
  });
  const building = Object.values(all).some((i) => String(i['kind']).startsWith('arch.'));
  return {
    format: 1, profile: 'scene', title: 'A sweep fixture', description: 'One item whose path a patch changes.',
    size: [480, 360], camera: 'cam', requires: { modules: building ? { scene3d: '^1', building: '^1' } : { scene3d: '^1' } },
    items: placed, ...extra,
  };
}

const item = (kind: string, params: Obj): Obj => ({ kind, params });
const slab = (x: number): Obj => ({ kind: 'slab@1', params: { size: [0.5, 0.5, 0.5], paint: { fill: { role: 'muted' } } }, at: { pos: [x, 0, 0] } });

function leb(n: number): number[] {
  const out: number[] = [];
  do {
    let byte = n & 0x7f;
    n >>>= 7;
    if (n) byte |= 0x80;
    out.push(byte);
  } while (n);
  return out;
}
const section = (id: number, body: number[]): number[] => [id, ...leb(body.length), ...body];
const named = (s: string): number[] => [...leb(s.length), ...Buffer.from(s)];

export function idleProgram(): Buffer {
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, [1, 0x60, 1, 0x7e, 0]),
    ...section(3, [2, 0, 0]),
    ...section(5, [1, 1, 1, 1]),
    ...section(6, [2, 0x7f, 0, 0x41, ...sleb(1024), 0x0b, 0x7f, 0, 0x41, ...sleb(8192), 0x0b]),
    ...section(7, [5, ...named('memory'), 2, 0, ...named('reads_at'), 3, 0, ...named('writes_at'), 3, 1, ...named('init'), 0, 0, ...named('step'), 0, 1]),
    ...section(10, [2, 2, 0, 0x0b, 2, 0, 0x0b]),
  ]);
}
function sleb(n: number): number[] {
  const out: number[] = [];
  for (;;) {
    const byte = n & 0x7f;
    n >>= 7;
    if ((n === 0 && !(byte & 0x40)) || (n === -1 && byte & 0x40)) return [...out, byte];
    out.push(byte | 0x80);
  }
}

function crc32(bytes: Buffer): number {
  let c = ~0;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
export function png(r: number, g: number, b: number): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(2, 0);
  header.writeUInt32BE(2, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = [0, r, g, b, r, g, b];
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.from([...row, ...row]))), chunk('IEND', Buffer.alloc(0)),
  ]);
}

export const ies = (peak: number): Buffer =>
  Buffer.from(`IESNA:LM-63-2002\n[TEST] sweep\nTILT=NONE\n1 1000 1 3 1 1 2 0 0 0\n1 1 100\n0 45 90\n0\n${peak} ${peak * 0.7} ${peak * 0.2}\n`);

function own(kind: string, path: string, document: Obj, from: Json, to: Json, more: { assets?: Buffer[]; tied?: [string, string, Json][]; listed?: boolean } = {}): Case {
  const listed = more.listed ? { ...document, assets: Object.fromEntries((more.assets ?? []).map((bytes, n) => [`asset${n}`, { sha256: sha256(bytes), license: 'CC0-1.0' }])) } : document;
  return { kind, path, document: listed, item: 'it', from, to, assets: more.assets, tied: more.tied };
}

function logic(writes: { [name: string]: [string, number] }, program: string): Obj {
  const w: Obj = {};
  for (const [name, [type, count]] of Object.entries(writes)) w[name] = { type, count };
  return item('logic@1', { program, writes: w });
}

export function ownCases(): Case[] {
  const program = idleProgram();
  const prog = sha256(program);
  const red = png(255, 0, 0), blue = png(0, 0, 255);
  const iesA = ies(1000), iesB = ies(600);
  const cases: Case[] = [];
  const add = (...c: Case[]): void => { cases.push(...c); };
  const lit = { collections: { lit: { members: ['box'] } } };
  const box: Obj = slab(1);

  const line = scene({ cube: slab(0), it: item('mark.line@1', { points: [[0, 0, 0], [1, 1, 0]], width: 2, paint: { fill: { role: 'ink' } } }) });
  add(
    own('mark.line@1', 'params/hidden', line, { dash: [4, 4], paint: { fill: { role: 'muted' } } }, { dash: [2, 6], paint: { fill: { role: 'ink' } } }),
    own('mark.line@1', 'params/trail', line, { of: 'cube', span: 1, segments: 8, width: 2 }, { of: 'cube', span: 2, segments: 16, width: 3 }),
    own('mark.line@1', 'params/fog', line, true, false),
    own('mark.point@1', 'params/fog', scene({ it: item('mark.point@1', { size: 4, paint: { fill: { role: 'ink' } } }) }), true, false),
    own('mark.text@1', 'params/fog', scene({ it: item('mark.text@1', { text: 'Block', size: 13, paint: { fill: { role: 'ink' } } }) }), true, false),
    own('mark.image@1', 'params/fog', scene({ it: item('mark.image@1', { asset: sha256(red), alt: 'A picture', size: [64, 64] }) }), true, false, { assets: [red] }),
  );

  for (const kind of ['light.sun@1', 'light.point@1', 'light.spot@1', 'light.area@1']) {
    const base: Obj = kind === 'light.sun@1' ? { illuminance: 10000 } : kind === 'light.area@1' ? { power: 800, size: [1, 1] } : { power: 800 };
    const doc = scene({ box, it: item(kind, base) }, lit);
    add(own(kind, 'params/receivers', doc, 'all', 'lit'), own(kind, 'params/casters', doc, 'all', 'lit'));
    if (kind === 'light.sun@1') continue;
    add(
      own(kind, 'params/distribution', scene({ box, it: item(kind, base) }), sha256(iesA), sha256(iesB), { assets: [iesA, iesB], listed: true }),
      own(kind, 'params/function', scene({ box, it: item(kind, base) }), 'studio.gobo@1', 'studio.blinds@1'),
    );
  }

  const material = (params: Obj): Obj => scene({ it: item('material@1', { base_color: [0.8, 0.8, 0.8], ...params }) });
  add(
    own('material@1', 'params/alpha_cutoff', material({ alpha_mode: 'mask' }), 0.5, 0.3),
    own('material@1', 'params/sheen', material({}), { weight: 0.5, color: 'base', roughness: 0.5 }, { weight: 0.8, color: 'base', roughness: 0.3 }),
    own('material@1', 'params/anisotropy', material({}), { strength: 0.5, rotation: 0 }, { strength: -0.3, rotation: 45 }),
    own('material@1', 'params/translucency', material({}), { kind: 'thin', amount: 0.5, color: 'base', wrap: 0.5 }, { kind: 'thin', amount: 0.8, color: 'base', wrap: 0.5 }),
    own('material@1', 'params/absorption', material({}), { thickness: 0.01, attenuation: { color: [1, 0.5, 0.5], distance: 1 } }, { thickness: 0.02, attenuation: { color: [1, 0.5, 0.5], distance: 1 } }),
    own('material@1', 'params/iridescence', material({}), { weight: 0.5, ior: 1.3, thickness: 400 }, { weight: 0.5, ior: 1.3, thickness: 600 }),
    own('material@1', 'params/flakes', material({}), { weight: 0.5, size: 0.001, tilt: 10, color: 'base' }, { weight: 0.8, size: 0.001, tilt: 10, color: 'base' }),
    own('material@1', 'params/subsurface', material({}), { weight: 0.5, color: 'base', radius: [0.01, 0.01, 0.01], thin: false }, { weight: 0.8, color: 'base', radius: [0.01, 0.01, 0.01], thin: false }),
    own('material@1', 'params/mirror', material({}), { strength: 0.5, blur: 2 }, { strength: 0.8, blur: 4 }),
    own('material@1', 'params/water', material({}), { waves: { speed: 2, direction: 30 } }, { waves: { speed: 4, direction: 30 } }),
    own('material@1', 'params/op', scene({ g1: item('material@1', { base_color: [1, 0, 0] }), g2: item('material@1', { base_color: [0, 0, 1] }), it: item('material@1', { base_color: [0.8, 0.8, 0.8] }) }), 'g1', 'g2'),
    own('material@1', 'params/maps', material({}), { base_color: sha256(red) }, { base_color: sha256(blue) }, { assets: [red, blue] }),
    own('material@1', 'params/normal_map', material({}), sha256(red), sha256(blue), { assets: [red, blue] }),
  );

  const sky = (items: { [id: string]: Obj } = {}): Obj => scene({ ...items, it: item('sky@1', { top: [0.2, 0.4, 0.8, 1], low: [0.8, 0.8, 0.7, 1] }) });
  add(
    own('sky@1', 'params/moon', sky(), { azimuth: 30, elevation: 20, radius: 0.5 }, { azimuth: 30, elevation: 40, radius: 0.5 }),
    own('sky@1', 'params/sun', sky({ s1: item('light.sun@1', { illuminance: 10000 }), s2: item('light.sun@1', { illuminance: 20000 }) }), 's1', 's2'),
    own('sky@1', 'params/exposure', sky(), 12, 14),
    own('sky@1', 'params/environment', sky(), { from: 'sky', intensity: 1 }, { from: 'sky', intensity: 2 }),
    own('sky@1', 'params/background_ground', sky(), { height: 2, radius: 50 }, { height: 3, radius: 60 }),
  );

  const plate = (params: Obj, items: { [id: string]: Obj } = {}, extra: Obj = {}): Obj =>
    scene({ ...items, it: item('plate@1', { grid: [4, 3], size: [2, 1.5], paint: { fill: { role: 'accent' } }, ...params }) }, extra);
  add(
    own('plate@1', 'params/overlays', plate({ terrain: { height: 0, size: [4, 4] } }, { lg: logic({ cells: ['i32', 12] }, prog) }), [{ grid: 'lg.cells', size: [4, 3], roles: ['accent', 'muted'] }], [{ grid: 'lg.cells', size: [4, 3], roles: ['muted', 'accent'] }], { assets: [program] }),
    own('plate@1', 'params/cover', plate({}, { m1: item('material@1', { base_color: [1, 0, 0] }), m2: item('material@1', { base_color: [0, 1, 0] }) }), [{ material: 'm1' }], [{ material: 'm2' }]),
    own('plate@1', 'params/tracks', plate({ terrain: { height: 0, size: [4, 4] } }, { box }, lit), { items: 'lit', width: 0.2, depth: 0.05 }, { items: 'lit', width: 0.3, depth: 0.05 }),
  );

  add(own('hull@1', 'params/of', scene({ a: slab(-1), b: { ...item('ball@1', { radius: 0.4 }), at: { pos: [1, 0, 0] } }, it: item('hull@1', { paint: { fill: { role: 'accent' } } }) }), 'a', 'b'));

  const implicit = scene({ it: item('surface@1', { zero: 'x*x + y*y + z*z - 1', box: [[-1.5, 1.5], [-1.5, 1.5], [-1.5, 1.5]], max_cells: 4096, tolerance: 0.2, paint: { fill: { role: 'accent' } } }) });
  const formula = (params: Obj): Obj => scene({ it: item('surface@1', { fn: { x: 'u', y: '0.1 * sin(3 * u) * v', z: 'v' }, u: [0, 1], v: [0, 1], max: [16, 16], paint: { fill: { role: 'accent' } }, ...params }) });
  add(
    own('surface@1', 'params/zero', implicit, 'x*x + y*y + z*z - 1', 'x*x + y*y + z*z - 0.64'),
    own('surface@1', 'params/box', implicit, [[-1.5, 1.5], [-1.5, 1.5], [-1.5, 1.5]], [[-2, 2], [-2, 2], [-2, 2]]),
    own('surface@1', 'params/max_cells', implicit, 4096, 2048),
    own('surface@1', 'params/vars', formula({ fn: { x: 'u', y: 'a * sin(3 * u) * v', z: 'v' } }), { a: 0.1 }, { a: 0.2 }),
    own('surface@1', 'params/checker', formula({}), { roles: ['accent', 'muted'], cells: [4, 4] }, { roles: ['accent', 'muted'], cells: [8, 8] }),
  );

  add(own('curve@1', 'params/fn', scene({ it: item('curve@1', {}) }), { x: 's', y: 'sin(s)', z: '0', over: [0, 3] }, { x: 's', y: 'cos(s)', z: '0', over: [0, 3] }));
  add(own('mesh.asset@1', 'params/overrides', scene({ it: item('mesh.asset@1', { sha256: 'a'.repeat(64), node: 0 }) }), { m0: { base_color: [1, 0, 0] } }, { m0: { base_color: [0, 1, 0] } }));

  const protos = { p1: slab(0), p2: { ...item('ball@1', { radius: 0.3 }) } };
  const written = (params: Obj): Obj => scene({ ...protos, it: item('instance@1', { of: ['p1', 'p2'], proto: [0, 1], ids: [1, 2], pos: [[0, 0, 0], [1, 0, 0]], ...params }) });
  const fed = (params: Obj): Obj => scene({
    ...protos,
    lg: logic({ pos: ['vec3', 4], live: ['bool', 4], gen: ['i32', 4], seen: ['i32', 4], yaw: ['f64', 4], phase: ['f64', 4], live2: ['bool', 4], gen2: ['i32', 4], seen2: ['i32', 4] }, prog),
    it: item('instance@1', { of: ['p1'], pos: { array: 'lg.pos' }, live: { array: 'lg.live' }, gen: { array: 'lg.gen' }, ...params }),
  });
  const withProgram = { assets: [program] };
  add(
    own('instance@1', 'params/of', written({}), ['p1', 'p2'], ['p2', 'p1']),
    own('instance@1', 'params/proto', written({}), [0, 1], [1, 0]),
    own('instance@1', 'params/ids', written({}), [1, 2], [5, 7]),
    own('instance@1', 'params/pos', written({}), [[0, 0, 0], [1, 0, 0]], [[0, 0, 0], [2, 0, 0]]),
    own('instance@1', 'params/rot', written({}), [[0, 0, 0, 1], [0, 0, 0, 1]], [[0, 0.7071068, 0, 0.7071068], [0, 0, 0, 1]]),
    own('instance@1', 'params/yaw', written({}), [0, 90], [45, 90]),
    own('instance@1', 'params/scale', written({}), 1, 2),
    own('instance@1', 'params/attrs', written({}), { w: [0.1, 0.2] }, { w: [0.3, 0.4] }),
    own('instance@1', 'params/hidden', written({}), [1], [2]),
    own('instance@1', 'params/from', scene({ ...protos, ground: item('plate@1', { grid: [4, 4], size: [4, 4] }), it: item('instance@1', { of: ['p1'] }) }),
      { distribute: { on: 'ground', mode: 'random', spacing: 1, max: 8, seed: 1 } }, { distribute: { on: 'ground', mode: 'random', spacing: 1, max: 8, seed: 2 } }),
    own('instance@1', 'params/live', fed({}), { array: 'lg.live' }, { array: 'lg.live2' }, withProgram),
    own('instance@1', 'params/gen', fed({}), { array: 'lg.gen' }, { array: 'lg.gen2' }, withProgram),
    own('instance@1', 'params/seen', fed({}), { array: 'lg.seen' }, { array: 'lg.seen2' }, withProgram),
    own('instance@1', 'params/parts', fed({}), { p1: { yaw: { array: 'lg.yaw' } } }, { p1: { yaw: { array: 'lg.phase' } } }, withProgram),
    own('instance@1', 'params/cycle', written({}), { phase: 'hashed', rate: [1, 1] }, { phase: 'hashed', rate: [0.5, 2] }),
  );

  add(own('cutaway@1', 'params/applies_to', scene({ box, it: item('cutaway@1', { planes: [{ normal: [1, 0, 0], offset: 0 }] }) }, lit), 'all', 'lit'));
  add(
    own('effect@1', 'params/kind', scene({ it: item('effect@1', { flare: { from: 'lights', ghosts: 4 }, dof: { focus: 5 } }) }), 'flare', 'dof'),
    own('effect@1', 'params/anchor', scene({ a: slab(-1), b: slab(1), it: item('effect@1', { kind: 'plume', plume: { radius: 0.2, reach: 2 } }) }), 'a', 'b'),
  );

  const inset = scene({
    panel: item('display@1', { size: [0.6, 0.4], bezel: 0.02 }),
    other: item('display@1', { size: [0.6, 0.4], bezel: 0.02 }),
    it: item('inset@1', { face: 'panel#screen', size: [0.3, 0.2], px_per_unit: 200, content: { ground: { kind: 'rect@1', order: 'a0', params: { box: [0, 0, 60, 40], paint: { fill: { role: 'accent' } } } } } }),
  });
  add(
    own('inset@1', 'params/recess', inset, { depth: 0.01 }, { depth: 0.02 }),
    own('inset@1', 'params/view', inset, { camera: 'cam' }, { camera: 'none' }),
    own('inset@1', 'params/overflow', inset, null, 'mask'),
    own('inset@1', 'params/project', inset, { from: 'down' }, { from: 'axis' }),
  );

  const grid8 = Buffer.from([0, 32, 64, 96, 128, 160, 192, 255]);
  const grid8b = Buffer.from([255, 192, 160, 128, 96, 64, 32, 0]);
  const grid16 = Buffer.from([0, 16, 32, 48, 64, 80, 96, 112, 128, 144, 160, 176, 192, 208, 224, 255]);
  const ramp = [{ at: 0, role: 'muted', opacity: 0 }, { at: 1, role: 'accent', opacity: 1 }];
  const data = (params: Obj): Obj => scene({ it: item('volume@1', { kind: 'data', size: [2, 2, 2], grid: sha256(grid8), dims: [2, 2, 2], dtype: 'u8', window: [0, 1], ramp, ...params }) });
  const fog = (params: Obj, items: { [id: string]: Obj } = {}): Obj => scene({ ...items, it: item('volume@1', { kind: 'fog', size: [2, 2, 2], density: 0.1, ...params }) });
  const grids = { assets: [grid8, grid8b, grid16] };
  add(
    own('volume@1', 'params/noise', fog({}), { scale: 1, amount: 0.5 }, { scale: 1, amount: 0.8 }),
    own('volume@1', 'params/grid', data({}), sha256(grid8), sha256(grid8b), grids),
    own('volume@1', 'params/dims', data({}), [2, 2, 2], [4, 2, 1], grids),
    own('volume@1', 'params/dtype', data({ grid: sha256(grid16), dims: [4, 2, 2] }), 'u8', 'u16', { ...grids, tied: [['it', 'params/dims', [2, 2, 2]]] }),
    own('volume@1', 'params/window', data({}), [0, 1], [0, 0.5], grids),
    own('volume@1', 'params/ramp', data({}), ramp, [{ at: 0, role: 'accent', opacity: 0 }, { at: 1, role: 'muted', opacity: 1 }], grids),
    own('volume@1', 'params/slice_planes', data({}), [{ normal: [1, 0, 0], offset: 0 }], [{ normal: [1, 0, 0], offset: 0.5 }], grids),
    own('volume@1', 'params/kind', fog({}), 'fog', 'smoke'),
    own('volume@1', 'params/mode', data({}), 'composite', 'max', grids),
    own('volume@1', 'params/fallback', fog({}, { fb: slab(0) }), 'none', 'fb'),
  );

  const units = (extra: { [id: string]: Obj }): Obj => scene({
    p1: slab(0),
    lg: logic({ pos: ['vec3', 4], live: ['bool', 4], gen: ['i32', 4], hp: ['f64', 4], hp2: ['f64', 4] }, prog),
    units: item('instance@1', { of: ['p1'], pos: { array: 'lg.pos' }, live: { array: 'lg.live' }, gen: { array: 'lg.gen' } }),
    units2: item('instance@1', { of: ['p1'], pos: { array: 'lg.pos' }, live: { array: 'lg.live' }, gen: { array: 'lg.gen' } }),
    ...extra,
  });
  const bar = units({ it: item('mark.bar@1', { anchor: 'units', fill: { array: 'lg.hp' } }) });
  add(
    own('mark.bar@1', 'params/anchor', bar, 'units', 'units2', withProgram),
    own('mark.bar@1', 'params/fill', bar, { array: 'lg.hp' }, { array: 'lg.hp2' }, withProgram),
    own('mark.bar@1', 'params/offset', bar, 12, 16, withProgram),
    own('mark.bar@1', 'params/hide_at', bar, 0.99, 0.5, withProgram),
    own('mark.bar@1', 'params/role', bar, 'health', 'accent', withProgram),
  );

  const arrays = (n: string, chunks: number, v: number, i: number): { [name: string]: [string, number] } => ({
    [`pos${n}`]: ['vec3', chunks * v], [`nrm${n}`]: ['vec3', chunks * v], [`uvs${n}`]: ['vec2', chunks * v], [`col${n}`]: ['quat', chunks * v],
    [`idx${n}`]: ['i32', chunks * i], [`cnt${n}`]: ['i32', chunks * 2],
  });
  const meshDoc = (chunks: number, v: number, i: number): Obj => scene({
    lg: logic({ ...arrays('', chunks, v, i), ...arrays('2', chunks, v, i), sk: ['vec3', 252], sk2: ['vec3', 252] }, prog),
    lg2: logic(arrays('', chunks, v, i), prog),
    it: item('mesh.logic@1', { logic: 'lg', chunks, max_vertices: v, max_indices: i, positions: 'pos', normals: 'nrm', uv0: 'uvs', colors: 'col', indices: 'idx', counts: 'cnt' }),
  });
  const mesh = meshDoc(2, 4, 6);
  const countsOf = (chunks: number, v: number, i: number): [string, string, Json][] => [
    ...Object.entries({ ...arrays('', chunks, v, i), ...arrays('2', chunks, v, i) }).map(([name, [, count]]): [string, string, Json] => ['lg', `params/writes/${name}/count`, count]),
    ...Object.entries(arrays('', chunks, v, i)).map(([name, [, count]]): [string, string, Json] => ['lg2', `params/writes/${name}/count`, count]),
  ];
  add(
    own('mesh.logic@1', 'params/logic', mesh, 'lg', 'lg2', withProgram),
    own('mesh.logic@1', 'params/positions', mesh, 'pos', 'pos2', withProgram),
    own('mesh.logic@1', 'params/normals', mesh, 'nrm', 'nrm2', withProgram),
    own('mesh.logic@1', 'params/uv0', mesh, 'uvs', 'uvs2', withProgram),
    own('mesh.logic@1', 'params/colors', mesh, 'col', 'col2', withProgram),
    own('mesh.logic@1', 'params/indices', mesh, 'idx', 'idx2', withProgram),
    own('mesh.logic@1', 'params/counts', mesh, 'cnt', 'cnt2', withProgram),
    own('mesh.logic@1', 'params/chunks', meshDoc(2, 4, 6), 2, 1, { ...withProgram, tied: countsOf(1, 4, 6) }),
    own('mesh.logic@1', 'params/max_vertices', meshDoc(2, 4, 6), 4, 8, { ...withProgram, tied: countsOf(2, 8, 6) }),
    own('mesh.logic@1', 'params/max_indices', meshDoc(2, 4, 6), 6, 12, { ...withProgram, tied: countsOf(2, 4, 12) }),
    own('mesh.logic@1', 'params/skin', mesh, { logic: 'lg', positions: 'sk', lattice: { ball: 4 } }, { logic: 'lg', positions: 'sk2', lattice: { ball: 4 } }, withProgram),
  );

  const ribbon = scene({
    a: slab(-1), b: slab(1), c: slab(-2), d: slab(2),
    cv1: item('curve@1', { points: [[-1, 0, 0], [0, 1, 0], [1, 0, 0]] }),
    it: item('mesh.ribbon@1', { from: 'a', to: 'b', via: 'auto', value: 1, scale: 0.1, profile: 'flat', dash: 'none' }),
  });
  add(
    own('mesh.ribbon@1', 'params/from', ribbon, 'a', 'c'),
    own('mesh.ribbon@1', 'params/to', ribbon, 'b', 'd'),
    own('mesh.ribbon@1', 'params/via', ribbon, 'auto', 'cv1'),
    own('mesh.ribbon@1', 'params/value', ribbon, 1, 2),
    own('mesh.ribbon@1', 'params/scale', ribbon, 0.1, 0.2),
    own('mesh.ribbon@1', 'params/profile', ribbon, 'flat', 'round'),
    own('mesh.ribbon@1', 'params/dash', ribbon, 'none', { length: 0.2, speed: 1 }),
  );

  const world = scene({ it: item('fixture.world@1', {
    step_hz: 60, span: 2, gravity: -9.81, floor: 0, restitution: 0.5,
    bodies: { b1: { radius: 0.2, pos: [0, 1, 0], vel: [0, 0, 0], density: 1 } },
    buoyancy: { level: 0.5, density: 1 },
    inputs: [{ step: 10, kind: 'poke', target: 'b1', data: { push: [1, 0, 0] } }],
    paint: { fill: { role: 'accent' } },
  }) });
  add(
    own('fixture.world@1', 'params/step_hz', world, 60, 120),
    own('fixture.world@1', 'params/span', world, 2, 3),
    own('fixture.world@1', 'params/gravity', world, -9.81, -5),
    own('fixture.world@1', 'params/floor', world, 0, -0.5),
    own('fixture.world@1', 'params/restitution', world, 0.5, 0.8),
    own('fixture.world@1', 'params/bodies', world, { b1: { radius: 0.2, pos: [0, 1, 0], vel: [0, 0, 0], density: 1 } }, { b1: { radius: 0.3, pos: [0, 1, 0], vel: [0, 0, 0], density: 1 } }),
    own('fixture.world@1', 'params/buoyancy', world, { level: 0.5, density: 1 }, { level: 0.8, density: 1 }),
    own('fixture.world@1', 'params/inputs', world, [{ step: 10, kind: 'poke', target: 'b1', data: { push: [1, 0, 0] } }], [{ step: 20, kind: 'poke', target: 'b1', data: { push: [1, 0, 0] } }]),
    own('fixture.world@1', 'params/paint', world, { fill: { role: 'accent' } }, { fill: { role: 'muted' } }),
  );
  return cases;
}
