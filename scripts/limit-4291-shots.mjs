import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const out = process.argv[2] ?? join(root, 'docs', 'evidence', '4291');
const frames = process.argv[3];
const bin = (name) => join(process.env.CARGO_TARGET_DIR ?? join(root, 'target'), 'debug', name);
const RAD = Math.PI / 180;

function lines(file, args, calls) {
  const r = spawnSync(file, args, { input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw Error(`${file} ${args.join(' ')} exited ${r.status}: ${r.stderr.slice(-2000)}`);
  return r.stdout.trim().split('\n').map((l) => JSON.parse(l));
}
const physics = (calls) => lines(bin('deep-physics'), [], calls);

const quatAboutZ = (deg) => [0, 0, Math.sin((deg * RAD) / 2), Math.cos((deg * RAD) / 2)];
const angleOf = ([, , z, w]) => (2 * Math.atan2(z, w)) / RAD;
const world = (parts) => ({
  kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, 0, 0], seed: 4291, mode: 'dynamic',
  capacity: { bodies: 16, shapes: 16, joints: 16, contacts: 64, particles: 0 },
  contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } }, ...parts,
});
const bar = (deg, start = [0, 0, 0]) => ({
  kind: 'dynamic', shapes: [{ shape: 'bar', contact_material: 'm' }], mass: 1, sleep: false,
  pose: { pos: [start[0] + 0.5 * Math.cos(deg * RAD), start[1] + 0.5 * Math.sin(deg * RAD), start[2]], rot: quatAboutZ(deg) },
});
const toWorld = (body) => ({ kind: 'hinge', a: 'world', b: body, frame_a: { anchor: [0, 0, 0], axis: [0, 0, 1] }, frame_b: { anchor: [-0.5, 0, 0], axis: [0, 0, 1] } });
const SHAPES = { bar: { kind: 'box', half: [0.5, 0.05, 0.05] } };
const hingedBar = () => world({ shapes: SHAPES, bodies: { bar: bar(0) }, joints: { pin: { ...toWorld('bar'), limits: { min: 10, max: 60 } } } });
const chain = () => world({
  shapes: SHAPES,
  bodies: { upper: bar(0), lower: bar(20, [1, 0, 0]) },
  joints: {
    shoulder: { ...toWorld('upper'), limits: { min: 10, max: 60 }, articulated: true },
    elbow: { kind: 'hinge', a: 'upper', b: 'lower', frame_a: { anchor: [0.5, 0, 0], axis: [0, 0, 1] }, frame_b: { anchor: [-0.5, 0, 0], axis: [0, 0, 1] }, limits: { min: -45, max: 45 }, articulated: true },
  },
});

const patched = (w, ops) => {
  const copy = structuredClone(w);
  for (const op of ops) {
    const keys = op.path.replace(/^\//, '').split('/');
    let at = copy;
    for (const k of keys.slice(0, -1)) at = at[k];
    at[keys.at(-1)] = op.value;
  }
  return copy;
};
const auditOf = (w) => {
  const [a] = physics([{ call: 'audit', world: w, steps: 240 }]);
  if (!a.ok) throw Error(JSON.stringify(a).slice(0, 800));
  return a;
};
const bakeOf = (w, steps) => {
  const [b] = physics([{ call: 'bake', world: w, steps }]);
  if (!b.ok) throw Error(JSON.stringify(b).slice(0, 800));
  return b;
};

function euler([x, y, z, w]) {
  const deg = (r) => (r * 180) / Math.PI;
  return [deg(Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y))), deg(Math.asin(Math.max(-1, Math.min(1, 2 * (w * y - z * x))))),
    deg(Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)))];
}
const rotate = ([x, y, z, w], [px, py, pz]) => {
  const t = [2 * (y * pz - z * py), 2 * (z * px - x * pz), 2 * (x * py - y * px)];
  return [px + w * t[0] + (y * t[2] - z * t[1]), py + w * t[1] + (z * t[0] - x * t[2]), pz + w * t[2] + (x * t[1] - y * t[0])];
};
const add3 = (a, b) => a.map((v, i) => v + b[i]);

function scene(id, poses, view, extra = []) {
  const items = {};
  let order = 0;
  const put = (key, item) => { items[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item }; };
  put('cam', { kind: 'camera@1', params: { projection: 'perspective', position: view.from, target: view.at, fov: view.fov ?? 40, near: 0.05, far: 200 } });
  put('sky', { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.6, 0.7, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } });
  put('sun', { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-30, 20, 0] } });
  for (const deg of [10, 60]) {
    put(`limit${deg}`, { kind: 'mark.box@1', params: { size: [1.3, 0.008, 0.008], paint: { fill: { role: 'ink' } } }, at: { pos: [0.65 * Math.cos(deg * RAD), 0.65 * Math.sin(deg * RAD), -0.06], rot: [0, 0, deg] } });
  }
  put('pin', { kind: 'mark.sphere@1', params: { size: [0.07, 0.07, 0.07], paint: { fill: { role: 'stone' } } }, at: { pos: [0, 0, 0.06] } });
  poses.forEach(({ key, pose, role }) => put(key, { kind: 'mark.box@1', params: { size: [1, 0.1, 0.1], paint: { fill: { role } } }, at: { pos: pose.pos, rot: euler(pose.rot) } }));
  extra.forEach(({ key, pos, role, size = 0.05 }) => put(key, { kind: 'mark.sphere@1', params: { size: [size, size, size], paint: { fill: { role } } }, at: { pos } }));
  return {
    format: 1, id, profile: 'scene', title: id, description: 'A #4291 world as its bake left it.', size: [640, 360], camera: 'cam',
    transport: { span: '1s' }, requires: { modules: { scene3d: '^1' } }, layers: { main: { writer: 'agent:limit-shots', title: 'main', order: 'a0' } }, items,
  };
}

const LOOK = {
  id: 'look-4291-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4291 evidence look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3', red: '#bf232b' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand', alarm: 'red' }, themes: { light: {}, dark: {} },
  fonts: { body: { family: 'Inter', file: 'InterVariable.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false } },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

const BAR_VIEW = { from: [0.45, 0.35, 2.4], at: [0.45, 0.35, 0] };
const CHAIN_VIEW = { from: [0.9, 0.55, 3.6], at: [0.9, 0.55, 0] };
const same = (p, q) => [...p.pos, ...p.rot].every((v, i) => Math.abs(v - [...q.pos, ...q.rot][i]) < 1e-6);
const strobe = (series, steps) => steps.map((k, n) => ({ key: `bar-${k}`, pose: series[k], role: n === steps.length - 1 ? 'sand' : 'muted' }))
  .filter((shot, n, all) => n === all.length - 1 || !same(shot.pose, all.at(-1).pose));

const barWorld = hingedBar();
const barAudit = auditOf(barWorld);
const fix = barAudit.failures.find((f) => f.rule === 'limit').fix;
const barFixed = patched(barWorld, fix);
const fixedAudit = auditOf(barFixed);
const before = bakeOf(barWorld, 240).bodies.bar;
const after = bakeOf(barFixed, 240).bodies.bar;
const seriesBefore = before;
const seriesAfter = after;

const chainWorld = chain();
const chainAudit = auditOf(chainWorld);
const chainFix = chainAudit.failures.find((f) => f.rule === 'limit').fix;
const chainFixed = patched(chainWorld, chainFix);
const upperOnly = patched(chainWorld, chainFix.filter((op) => op.path.includes('upper')));
const anchors = (w) => {
  const u = w.bodies.upper.pose;
  const l = w.bodies.lower.pose;
  return [add3(u.pos, rotate(u.rot, [0.5, 0, 0])), add3(l.pos, rotate(l.rot, [-0.5, 0, 0]))];
};
const chainScene = (id, w) => {
  const [ua, la] = anchors(w);
  return scene(id, [{ key: 'upper', pose: w.bodies.upper.pose, role: 'sand' }, { key: 'lower', pose: w.bodies.lower.pose, role: 'sand' }], CHAIN_VIEW,
    [{ key: 'upper-end', pos: add3(ua, [0, 0, 0.07]), role: 'alarm', size: 0.05 }, { key: 'lower-start', pos: add3(la, [0, 0, 0.07]), role: 'ink', size: 0.05 }]);
};

const tmp = mkdtempSync(join(tmpdir(), 'limit-4291-shots-'));
mkdirSync(out, { recursive: true });
try {
  const shots = [
    { name: 'bar-before', doc: scene('bar-before', strobe(seriesBefore, [0, 240]), BAR_VIEW) },
    { name: 'bar-after', doc: scene('bar-after', strobe(seriesAfter, [0, 240]), BAR_VIEW) },
    { name: 'chain-patched', doc: chainScene('chain-patched', chainFixed) },
    { name: 'chain-upper-only', doc: chainScene('chain-upper-only', upperOnly) },
  ];
  const video = frames ? Array.from({ length: 49 }, (_, k) => [
    { name: `v-before-${String(k).padStart(3, '0')}`, doc: scene(`v-before-${k}`, [{ key: 'bar', pose: seriesBefore[k], role: 'sand' }], BAR_VIEW) },
    { name: `v-after-${String(k).padStart(3, '0')}`, doc: scene(`v-after-${k}`, [{ key: 'bar', pose: seriesAfter[k], role: 'sand' }], BAR_VIEW) },
  ]).flat() : [];
  const all = [...shots, ...video].map((s, n) => {
    const path = join(tmp, `${n}.json`);
    writeFileSync(path, JSON.stringify(s.doc));
    return { ...s, path };
  });
  const [answer] = lines(bin('deep-gpu'), ['run'], [{ out: tmp, calls: all.map((d) => ({ call: 'view3d', look: LOOK, doc: d.path, size: [640, 360], fps: 60, from: 0, frames: 1, capture: [0], targets: ['final'] })) }]);
  if (!answer.ok) throw Error(`deep-gpu run: ${JSON.stringify(answer).slice(0, 1500)}`);
  const rows = all.map((d, i) => {
    const hash = answer.replies[i].frames?.[0]?.final;
    if (typeof hash !== 'string') throw Error(`${d.name}: ${JSON.stringify(answer.replies[i]).slice(0, 800)}`);
    const into = d.name.startsWith('v-') ? frames : out;
    if (d.name.startsWith('v-')) mkdirSync(frames, { recursive: true });
    copyFileSync(join(tmp, `${hash}.png`), join(into, `${d.name}.png`));
    return { file: `${d.name}.png`, sha256: hash };
  }).filter((r) => !r.file.startsWith('v-'));
  const angle = (s) => angleOf(s.rot);
  const [ua, la] = anchors(upperOnly);
  const [pa, pl] = anchors(chainFixed);
  const facts = {
    bar_audit: { verdict: barAudit.verdict, failures: barAudit.failures.map((f) => ({ rule: f.rule, id: f.id, step: f.step, measured: f.measured, limit: f.limit, what: f.what, fix: f.fix })) },
    bar_patched_audit: { verdict: fixedAudit.verdict, failures: fixedAudit.failures },
    bar_angle_by_step: { before: [0, 1, 2, 3, 4, 7, 8, 240].map((k) => [k, +angle(seriesBefore[k]).toFixed(4)]), after: [0, 1, 2, 3, 4, 7, 8, 240].map((k) => [k, +angle(seriesAfter[k]).toFixed(4)]) },
    chain_fix: chainFix,
    elbow_gap_mm: { patched: +(1000 * Math.hypot(...pa.map((v, i) => v - pl[i]))).toFixed(3), upper_only: +(1000 * Math.hypot(...ua.map((v, i) => v - la[i]))).toFixed(3) },
    pictures: rows,
  };
  writeFileSync(join(out, 'facts.json'), `${JSON.stringify(facts, null, 1)}\n`);
  console.log(JSON.stringify(facts.bar_angle_by_step), JSON.stringify(facts.elbow_gap_mm));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
