// #4290's pictures: each fixture converted by the merge base's urdf tool and by this branch's, every body's shapes
// drawn by deep-gpu's view3d at the poses deep-physics bakes from the document with gravity off and no input.
//   node shots.mjs <repo> <base tool dir> <out dir>
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, baseDir, out] = process.argv.slice(2);
const bin = (name) => join(repo, 'target', 'debug', name);
const lines = (file, args, calls) => {
  const r = spawnSync(file, args, { input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw Error(`${file} exited ${r.status}: ${r.stderr.slice(-2000)}`);
  return r.stdout.trim().split('\n').map((l) => JSON.parse(l));
};
const euler = ([x, y, z, w]) => {
  const deg = (r) => (r * 180) / Math.PI;
  return [deg(Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y))), deg(Math.asin(Math.max(-1, Math.min(1, 2 * (w * y - z * x))))), deg(Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)))];
};
const rotate = ([x, y, z, w], [vx, vy, vz]) => {
  const [tx, ty, tz] = [2 * (y * vz - z * vy), 2 * (z * vx - x * vz), 2 * (x * vy - y * vx)];
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
};
const plus = (a, b) => a.map((v, i) => v + b[i]);

const LOOK = {
  id: 'look-4290-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'Evidence look for #4290.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' }, themes: { light: {}, dark: {} },
  fonts: { body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false } },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

function bake(world, steps) {
  const copy = structuredClone(world);
  copy.gravity = [0, 0, 0];
  const [r] = lines(bin('deep-physics'), [], [{ call: 'bake', world: copy, steps }]);
  if (!r.ok) throw Error(JSON.stringify(r).slice(0, 800));
  return r.bodies;
}

function scene(id, world, poses, view) {
  const items = {};
  let n = 0;
  const add = (key, item) => { items[key] = { id: key, name: key, order: `a${String(n++).padStart(4, '0')}`, layer: 'main', ...item }; };
  add('cam', { kind: 'camera@1', params: { projection: 'perspective', position: view.from, target: view.at, fov: view.fov, near: 0.02, far: 50 } });
  add('sky', { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.6, 0.7, 0.85, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.15, 0.15, 0.15] } });
  add('sun', { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-60, 30, 0] } });
  for (const ref of view.zero ?? []) add(`zero-${ref.id}`, { kind: 'mark.box@1', params: { size: ref.size, paint: { fill: { role: 'stone' } } }, at: { pos: ref.pos } });
  poses.forEach(({ role, at }, k) => {
    for (const [bodyId, body] of Object.entries(world.bodies)) {
      const p = at[bodyId];
      body.shapes.forEach((use, i) => {
        const s = world.shapes[use.shape];
        if (s.kind !== 'box') return;
        const centre = plus(p.pos, rotate(p.rot, use.offset?.pos ?? [0, 0, 0]));
        add(`${bodyId}-${i}-${k}`, { kind: 'mark.box@1', params: { size: s.half.map((h) => 2 * h), paint: { fill: { role } } }, at: { pos: centre, rot: euler(p.rot) } });
      });
    }
  });
  return { format: 1, id, profile: 'scene', title: id, description: 'A converted robot as baked.', size: [640, 400], camera: 'cam', transport: { span: '1s' },
    requires: { modules: { scene3d: '^1' } }, layers: { main: { writer: 'agent:shots-4290', title: 'main', order: 'a0' } }, items };
}

const fixtures = join(repo, 'tests/acceptance/4290/fixtures');
const tools = {
  before: await import(pathToFileURL(join(baseDir, 'urdf.mjs')).href),
  after: await import(pathToFileURL(join(repo, 'packages/jobs/import/urdf/urdf.mjs')).href),
};
const top = { from: [0.4, 1.9, 0.9], at: [0.4, 0, 0.05], fov: 32 };
const CASES = [
  { file: 'hinge.urdf', view: top },
  { file: 'chain.urdf', view: { from: [0.65, 2.6, 1.3], at: [0.6, 0, 0.1], fov: 34 } },
  { file: 'slide.urdf', view: { from: [0.35, 1.6, 0.8], at: [0.35, 0, 0.02], fov: 30 } },
];
const STEPS = 240;
mkdirSync(join(out, 'frames'), { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'shots-4290-'));
const rows = [];
try {
  const docs = [];
  for (const c of CASES) {
    for (const [side, tool] of Object.entries(tools)) {
      const r = tool.importUrdf({ from: 'urdf' }, readFileSync(join(fixtures, c.file)));
      if (r.refused) throw Error(`${side} ${c.file}: ${r.refused}`);
      const world = Object.values(JSON.parse(String(r.document)).worlds)[0];
      const states = bake(world, STEPS);
      const at = (k) => Object.fromEntries(Object.entries(states).map(([b, s]) => [b, s[Math.min(k, s.length - 1)]]));
      const name = `${c.file.replace('.urdf', '')}-${side}`;
      const path = join(tmp, `${name}.json`);
      writeFileSync(path, JSON.stringify(scene(name, world, [{ role: 'muted', at: at(0) }, { role: 'sand', at: at(STEPS) }], c.view)));
      docs.push({ name, path, report: JSON.parse(String(r.report)) });
      for (let k = 0; k <= STEPS; k += 4) {
        const fpath = join(tmp, `${name}-f${k}.json`);
        writeFileSync(fpath, JSON.stringify(scene(`${name}-f${k}`, world, [{ role: 'sand', at: at(k) }], c.view)));
        docs.push({ name: `frames/${name}-${String(k).padStart(3, '0')}`, path: fpath, report: {} });
      }
    }
  }
  const [answer] = lines(bin('deep-gpu'), ['run'], [{ out: tmp, calls: docs.map((d) => ({ call: 'view3d', look: LOOK, doc: d.path, size: [640, 400], fps: 60, from: 0, frames: 1, capture: [0], targets: ['final'] })) }]);
  if (!answer.ok) throw Error(JSON.stringify(answer).slice(0, 1500));
  docs.forEach((d, i) => {
    const hash = answer.replies[i].frames[0].final;
    copyFileSync(join(tmp, `${hash}.png`), join(out, `${d.name}.png`));
    if (!d.name.startsWith('frames/')) rows.push({ file: `${d.name}.png`, placed: d.report.placed ?? null });
  });
  console.log(JSON.stringify(rows, null, 1));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
