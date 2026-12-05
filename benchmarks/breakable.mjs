import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const STEP_RATE = 120;

function glb(positions, triangles) {
  const pos = Buffer.alloc(positions.length * 12);
  positions.forEach((p, i) => p.forEach((x, k) => pos.writeFloatLE(x, i * 12 + k * 4)));
  const idx = Buffer.alloc(triangles.length * 12);
  triangles.forEach((t, i) => t.forEach((v, k) => idx.writeUInt32LE(v, i * 12 + k * 4)));
  const bound = (pick) => [0, 1, 2].map((k) => pick(...positions.map((p) => Math.fround(p[k]))));
  const doc = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length, type: 'VEC3', min: bound(Math.min), max: bound(Math.max) },
      { bufferView: 1, componentType: 5125, count: triangles.length * 3, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length }],
    buffers: [{ byteLength: pos.length + idx.length }],
  };
  const text = Buffer.from(JSON.stringify(doc), 'utf8');
  const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat([pos, idx]);
  const chunk = (body, kind) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(body.length, 0);
    h.writeUInt32LE(kind, 4);
    return Buffer.concat([h, body]);
  };
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  return Buffer.concat([header, chunk(json, 0x4e4f534a), chunk(bin, 0x004e4942)]);
}

function box(w, h, d) {
  const positions = [];
  for (const z of [-d / 2, d / 2]) for (const [x, y] of [[0, 0], [w, 0], [w, h], [0, h]]) positions.push([x, y, z]);
  const triangles = [[4, 5, 6], [4, 6, 7], [2, 1, 0], [3, 2, 0]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    triangles.push([i, j, 4 + j], [i, 4 + j, 4 + i]);
  }
  return glb(positions, triangles);
}

function fractured(root, store, mesh, sites) {
  const input = JSON.stringify({ params: { method: 'voronoi', sites, seed: 132 }, inputs: { mesh: mesh.toString('base64') } });
  const run = spawnSync(process.execPath, [join(root, 'packages', 'jobs', 'asset-tools', 'mesh', 'run-fracture.mjs')], { cwd: root, input, encoding: 'utf8', maxBuffer: 1 << 29 });
  if (run.status !== 0) throw Error(`the fracture job exited ${run.status}: ${run.stderr.slice(-1500)}`);
  let id = '';
  let bonds = 0;
  for (const [name, text] of Object.entries(JSON.parse(run.stdout).outputs)) {
    const bytes = Buffer.from(text, 'base64');
    const sha = createHash('sha256').update(bytes).digest('hex');
    mkdirSync(join(store, sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(store, sha.slice(0, 2), sha.slice(2)), bytes);
    if (name === 'fracture') {
      id = sha;
      bonds = JSON.parse(bytes.toString('utf8')).bonds.length;
    }
  }
  return { id, bonds };
}

const world = (parts) => ({
  kind: 'physics.world@1', step_rate: STEP_RATE, substeps: 4, seed: 132, gravity: [0, -9.81, 0],
  capacity: { bodies: 1024, shapes: 1024, joints: 32, contacts: 8192, particles: 0 },
  backend: { name: 'rapier3d', version: '=0.36.1' },
  contact_materials: {
    ground: { friction: 0.8, restitution: 0 }, steel: { friction: 0.5, restitution: 0, density: 7800 },
    stone: { friction: 0.7, restitution: 0, density: 2000, strength: 500e3 },
    lintel: { friction: 0.7, restitution: 0, density: 2000, strength: { tension: 110e3, compression: 10e6, shear: 10e6 } },
    rubber: { friction: 0.8, restitution: 0, density: 1000 },
  },
  checkpoint: { every: 60 },
  ...parts,
  shapes: { plane: { kind: 'plane', normal: [0, 1, 0] }, ...parts.shapes },
  bodies: { ground: { kind: 'static', shapes: [{ shape: 'plane', contact_material: 'ground' }] }, ...parts.bodies },
});

function walls(root, store) {
  const sites = Array.from({ length: 300 }, (_, k) => {
    const [r, c] = [Math.floor(k / 20), k % 20];
    return [0.2 * (c + (r % 2 ? 0.75 : 0.25)), 0.2 * (r + 0.5), 0];
  });
  const { id: pieces, bonds } = fractured(root, store, box(4, 3, 0.2), sites);
  const wall = (extra) => ({ pieces, at: { pos: [-2, 0, 0] }, contact_material: 'stone', strength: { from: 'contact_material' }, max_active: 300, ...extra });
  const piece = (i) => `piece_${String(i).padStart(4, '0')}`;
  const shot = (x) => ({ kind: 'dynamic', shapes: [{ shape: 'shot', contact_material: 'steel' }], pose: { pos: [x, 0.6, 8] }, mass: 100, gravity_scale: 0, ccd: true, velocity: { linear: [0, 0, -40] } });
  const shotWall = (load) => world({
    shapes: { shot: { kind: 'sphere', radius: 0.08 } },
    bodies: { shot_a: shot(-0.15), shot_b: shot(0.05) },
    breakables: { wall: { ...wall({ at: { pos: [-2, 0.5, 0] }, contact_material: 'lintel', anchored: [piece(0), piece(19), piece(20), piece(39)], load }), ...(load === 'stress' ? { stress: { iterations: 12 } } : {}) } },
  });
  return {
    bonds,
    wrecked: world({
      shapes: { wrecker: { kind: 'sphere', radius: 0.6 } },
      bodies: { ball: { kind: 'dynamic', shapes: [{ shape: 'wrecker', contact_material: 'steel' }], pose: { pos: [0, 1.2, 1.5] }, mass: 2000, velocity: { linear: [0, 0, -6] } } },
      breakables: { wall: wall({}) },
    }),
    contact: shotWall('contact'),
    stress: shotWall('stress'),
  };
}

function dummy() {
  const parts = [
    ['pelvis', null, [0.15, 0.08, 0.1], [0, 1.4, 0]], ['belly', 'pelvis', [0.14, 0.08, 0.09], [0, 1.57, 0]],
    ['chest', 'belly', [0.17, 0.12, 0.1], [0, 1.78, 0]], ['neck', 'chest', [0.04, 0.04, 0.04], [0, 1.945, 0]],
    ['head', 'neck', [0.08, 0.1, 0.09], [0, 2.09, 0]],
  ];
  for (const s of [1, -1]) {
    const side = s > 0 ? 'left' : 'right';
    parts.push(
      [`${side}_upper_arm`, 'chest', [0.13, 0.04, 0.04], [s * 0.32, 1.84, 0]], [`${side}_forearm`, `${side}_upper_arm`, [0.12, 0.035, 0.035], [s * 0.585, 1.84, 0]],
      [`${side}_thigh`, 'pelvis', [0.06, 0.2, 0.06], [s * 0.09, 1.11, 0]], [`${side}_shin`, `${side}_thigh`, [0.05, 0.2, 0.05], [s * 0.09, 0.7, 0]],
      [`${side}_foot`, `${side}_shin`, [0.05, 0.03, 0.11], [s * 0.09, 0.465, 0.05]],
    );
  }
  const at = Object.fromEntries(parts.map(([id, , , c]) => [id, c]));
  const half = Object.fromEntries(parts.map(([id, , h]) => [id, h]));
  const joint = (id, parent) => {
    const [c, p] = [at[id], at[parent]];
    const mid = [0, 1, 2].map((k) => (c[k] + p[k]) / 2);
    const axis = Math.abs(c[0] - p[0]) > Math.abs(c[1] - p[1]) ? [1, 0, 0] : [0, 1, 0];
    return { kind: 'ball', a: parent, b: id, frame_a: { anchor: mid.map((x, k) => x - p[k]), axis }, frame_b: { anchor: mid.map((x, k) => x - c[k]), axis }, swing: [40, 40], twist: [-20, 20] };
  };
  return world({
    shapes: Object.fromEntries(parts.map(([id]) => [id, { kind: 'box', half: half[id] }])),
    bodies: Object.fromEntries(parts.map(([id]) => [id, { kind: 'dynamic', shapes: [{ shape: id, contact_material: 'rubber' }], pose: { pos: at[id] }, velocity: { linear: [0.8, 0, 0.4] } }])),
    joints: Object.fromEntries(parts.filter(([, parent]) => parent).map(([id, parent]) => [id, joint(id, parent)])),
  });
}

export function breakable(root, store, { physics, timed, stepP95 }) {
  const w = walls(root, store);
  const at = (doc) => ({ world: doc, evidence: store });
  const kept = (doc) => {
    const [reply] = physics([{ call: 'bake', ...at(doc), steps: 480, every: 480, checkpoints: true }]).replies;
    if (!reply.ok) throw Error(`the bake refused: ${JSON.stringify(reply).slice(0, 1500)}`);
    const sizes = reply.checkpoints.map((c) => ({ step: c.step, bytes: Buffer.from(c.state, 'base64').length }));
    return { sizes, active: reply.breakables.wall.active };
  };
  const grown = () => {
    const k = kept(w.contact);
    const intact = k.sizes.find((c) => c.step === 0).bytes;
    return Math.max(0, ...k.sizes.filter((c) => k.active[c.step] > 0).map((c) => (c.bytes - intact) / k.active[c.step]));
  };
  const bonds = () => {
    const [contact, stress] = [kept(w.contact), kept(w.stress)];
    return (stress.sizes[0].bytes - contact.sizes[0].bytes) / w.bonds;
  };
  return {
    wall_step_ms: timed(() => stepP95(at(w.wrecked))),
    stress_step_ms: timed(() => stepP95(at(w.stress))),
    checkpoint_bytes_per_piece: timed(grown),
    stress_bytes_per_bond: timed(bonds),
    dummy_step_ms: timed(() => stepP95({ world: dummy() })),
  };
}
