import { readFileSync } from 'node:fs';
import { BOND_COLOR, elementOf } from './elements.mjs';

export const scaleOf = (params) => params?.scale ?? 0.1;

const FOV = 45;
const SIZE = [1280, 720];
const STICK_RADIUS = 0.1;

const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
const canonical = (v) => JSON.stringify(sorted(v));

const lower = (element) => element.toLowerCase();

export function lookOf(elements) {
  const clean = JSON.parse(readFileSync(new URL('./clean.json', import.meta.url), 'utf8'));
  const cpk = elements.map((e) => [`cpk_${lower(e)}`, elementOf(e).cpk]);
  return Buffer.from(canonical({
    ...clean,
    id: 'molecule',
    description: 'The clean look with one role per element of an imported molecule in its CPK colour, and a bond role for the sticks between them.',
    palette: { ...clean.palette, ...Object.fromEntries(cpk), bond: BOND_COLOR },
    roles: { ...clean.roles, ...Object.fromEntries(cpk.map(([role]) => [role, role])), bond: 'bond' },
  }), 'utf8');
}

function stickTurn([dx, dy, dz]) {
  const length = Math.hypot(dx, dy, dz);
  if (length === 0) return [0, 0, 0, 1];
  const [x, y, z] = [dx / length, dy / length, dz / length];
  if (x === 0 && z === 0 && y < 0) return [1, 0, 0, 0];
  const w = y >= 0 ? 1 + y : (x * x + z * z) / (1 - y);
  const norm = Math.hypot(z, x, w);
  return [z / norm, 0, -x / norm, w / norm];
}

function cameraOf(pos, reach) {
  const low = [0, 1, 2].map((i) => pos.reduce((m, p) => Math.min(m, p[i]), Infinity));
  const high = [0, 1, 2].map((i) => pos.reduce((m, p) => Math.max(m, p[i]), -Infinity));
  const target = pos.length ? low.map((l, i) => (l + high[i]) / 2) : [0, 0, 0];
  const radius = (pos.length ? Math.hypot(...high.map((h, i) => h - low[i])) / 2 : 0) + reach;
  const half = Math.atan(Math.tan((FOV / 2) * (Math.PI / 180)) * (SIZE[1] / SIZE[0]));
  const distance = radius / Math.sin(half);
  return { projection: 'perspective', target, orbit: { azimuth: 30, elevation: 20, distance }, fov: FOV, near: distance - radius, far: distance + radius };
}

export function fragmentOf(atoms, bonds, scale, look) {
  const elements = [...new Set(atoms.map((a) => a.element))];
  const items = {};
  const add = (item) => {
    items[item.id] = { name: item.id, layer: 'main', order: `a${String(Object.keys(items).length).padStart(4, '0')}`, ...item };
  };
  const ballRadius = (e) => 0.5 * elementOf(e).radius * scale;
  for (const e of elements) {
    add({ id: `mat_${lower(e)}`, kind: 'material@1', params: { base_color: { role: `cpk_${lower(e)}` } } });
    add({ id: `ball_${lower(e)}`, kind: 'ball@1', params: { radius: ballRadius(e) }, material: `mat_${lower(e)}`, visible: false });
  }
  add({ id: 'mat_bond', kind: 'material@1', params: { base_color: { role: 'bond' } } });
  add({ id: 'stick', kind: 'lathe@1', params: { outline: [[STICK_RADIUS * scale, 0, false], [STICK_RADIUS * scale, 1, false]], axis: 'y', caps: 'flat' }, material: 'mat_bond', visible: false });
  const pos = atoms.map((a) => [a.x * scale, a.y * scale, a.z * scale]);
  const protoOf = new Map(elements.map((e, n) => [e, n]));
  add({
    id: 'atoms', kind: 'instance@1',
    params: { of: elements.map((e) => `ball_${lower(e)}`), proto: atoms.map((a) => protoOf.get(a.element)), ids: [...atoms.keys()], pos },
  });
  if (bonds.length) {
    const along = bonds.map(({ a, b }) => [atoms[b].x - atoms[a].x, atoms[b].y - atoms[a].y, atoms[b].z - atoms[a].z]);
    add({
      id: 'bonds', kind: 'instance@1',
      params: {
        of: ['stick'], proto: bonds.map(() => 0), ids: [...bonds.keys()], pos: bonds.map(({ a }) => pos[a]),
        rot: along.map(stickTurn), scale: along.map((d) => [1, Math.hypot(...d) * scale, 1]),
      },
    });
  }
  add({ id: 'camera', kind: 'camera@1', params: cameraOf(pos, elements.reduce((m, e) => Math.max(m, ballRadius(e)), 0)) });
  add({ id: 'sky', kind: 'sky@1', params: { top: [0.75, 0.82, 0.92, 1], low: [0.92, 0.92, 0.9, 1], ambient_top: [0.5, 0.5, 0.55], ambient_low: [0.35, 0.33, 0.3] } });
  add({ id: 'sun', kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-55, -40, 0] } });
  return Buffer.from(canonical({
    format: 1, id: 'molecule', profile: 'scene', title: 'Molecule', requires: { modules: { scene3d: '^1' } },
    description: `A molecule imported ball-and-stick: ${atoms.length} atoms, ${bonds.length} bonds.`,
    size: SIZE, layers: { main: { order: 'a0', title: 'Molecule import', writer: 'import' } },
    items, camera: 'camera', look: { asset: 'molecule@1', theme: 'light' },
    assets: { molecule: { license: 'Apache-2.0', sha256: look } },
  }), 'utf8');
}
