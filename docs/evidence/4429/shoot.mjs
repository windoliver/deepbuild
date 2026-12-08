import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const [beforeBin, afterBin, work] = process.argv.slice(2);
const SIZE = [640, 400];
const FPS = 30;
const SUN_TURN_S = 2;
const BOX_MOVE_S = 3;
const SECONDS = 4;
const CHAIN_FRAMES = 30;
const SOLIDS = 10_000;
const SIDE = 100;
const WRITER = 'agent:sess-alpha';
const FRAME_COLOR = { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } } };
const CORE_DEPTH = { type: 'depth', from: { texture: { target: { op: 'core', output: 'depth' } } } };
const CHAIN = JSON.parse(readFileSync(join(HERE, '../../../tests/acceptance/4429/chain.json'), 'utf8'));
const OPERATORS = CHAIN.passes.map((p) => p.id);

const LOOK = {
  id: 'look-4429-evidence', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #4429 evidence look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', teal: '#1aa3c8' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', accent: 'teal' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

const key = (t, value, interp) => ({ t: `${t}s`, value, interp });
const hash = (k) => ((Math.imul(k + 1, 2654435761) >>> 0) % 1000) / 1000;

function block(k) {
  const col = k % SIDE, row = Math.floor(k / SIDE);
  const tall = hash(k * 7 + 3) > 0.97;
  const h = tall ? 1.2 + 2.4 * hash(k) : 0.1 + 0.2 * hash(k);
  const w = [0.28 + 0.06 * (k % 3), h, 0.28 + 0.05 * (k % 4)];
  return { kind: 'mark.box@1', params: { size: w, paint: { fill: { role: tall ? 'accent' : 'stone' } } }, at: { pos: [col * 0.8 - 40, h / 2, row * 0.8 - 40], rot: [0, (k * 37) % 90, 0] } };
}

function passItem(k, fuse) {
  const p = CHAIN.passes[k];
  return {
    kind: 'gpu.pass@1', name: `Operator ${p.id}`,
    params: {
      origin: 'composed', about: `The #4429 evidence chain's ${p.id}.`,
      inputs: p.depth ? { src: FRAME_COLOR, depth: CORE_DEPTH } : { src: FRAME_COLOR },
      steps: { ...CHAIN.frame, ...p.steps }, outputs: { color: 'out', blend: p.blend },
      chain: 'effects', order: `a${k}`, resolution: 'full', cost: { ns_per_px: 0.1 }, fallback: 'look', ...(fuse === 'none' ? { fuse } : {}),
    },
  };
}

function cityDoc(id, chain) {
  const items = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0, 0], orbit: { azimuth: 0, elevation: 30, distance: 30 }, fov: 45, near: 0.5, far: 400 } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 0.96, 0.9], shadow: true, angle: 0.53 }, at: { rot: [-26, -40, 0] } },
    ground: { kind: 'mark.box@1', params: { size: [84, 0.1, 84], paint: { fill: { role: 'muted' } } }, at: { pos: [-0.4, -0.05, -0.4] } },
    tower: { kind: 'mark.box@1', params: { size: [1.6, 6, 1.6], paint: { fill: { role: 'accent' } } }, at: { pos: [2, 3, 2] } },
  };
  for (let k = 0; k < SOLIDS - 2; k++) items[`b${String(k).padStart(5, '0')}`] = block(k);
  if (chain) OPERATORS.forEach((op, k) => { items[op] = passItem(k, chain); });
  const withIds = {};
  Object.entries(items).forEach(([id, item], n) => { withIds[id] = { id, name: id, order: `a${String(n).padStart(5, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: the #4429 evidence city, 10,000 painted solids under the key light.`,
    size: SIZE, camera: 'cam', seed: 4429, transport: { span: `${SECONDS}s` },
    requires: { modules: chain ? { scene3d: '^1', effects: '^1' } : { scene3d: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: WRITER, title: 'main', order: 'a0' } }, items: withIds,
    channels: {
      orbit: { target: 'items/cam/params/orbit/azimuth', type: 'f32', keys: { k0: key(0, 0, 'linear'), k1: key(SECONDS, 60, 'linear') } },
      ...(chain ? {} : {
        sun_turn: { target: 'items/sun/at/rot/1', type: 'f32', keys: { k0: key(0, -40, 'hold'), k1: key(SUN_TURN_S, -75, 'hold') } },
        box_move: { target: 'items/tower/at/pos/0', type: 'f32', keys: { k0: key(0, 2, 'hold'), k1: key(BOX_MOVE_S, -3, 'hold') } },
      }),
    },
  };
}

function run(bin, out, calls) {
  mkdirSync(out, { recursive: true });
  const r = spawnSync(bin, ['run'], { input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw Error(`${bin} run exited ${r.status}: ${(r.stderr ?? '').slice(-2000)}`);
  const answer = JSON.parse(r.stdout.trim().split('\n')[0]);
  if (!answer.ok) throw Error(`${bin} run refused: ${JSON.stringify(answer).slice(0, 2000)}`);
  answer.replies.forEach((reply, i) => { if (reply.code) throw Error(`call ${i} refused: ${JSON.stringify(reply).slice(0, 2000)}`); });
  return answer.replies;
}

function rgba(file) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 28 });
  if (r.status !== 0) throw Error(`ffmpeg can't read ${file}: ${r.stderr}`);
  return r.stdout;
}

function moved(a, b) {
  let worst = 0, over1 = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    worst = Math.max(worst, d);
    if (d > 1) over1++;
  }
  return { worst, over1 };
}

const view = (doc, frames) => ({ call: 'view3d', look: LOOK, doc, size: SIZE, fps: FPS, from: 0, frames, capture: 'every', targets: ['final'], timings: true });
const shadowMs = (frame) => frame.passes_ms?.['scene3d.shadow'];
const passWord = (n) => (n === 1 ? '1 pass' : `${n} passes`);
const opPasses = (frame) => Object.keys(frame.passes_ms ?? {}).filter((n) => n.startsWith('op.'));

mkdirSync(work, { recursive: true });
const docs = {
  orbit: join(work, 'orbit.json'), fused: join(work, 'chain-fused.json'), unfused: join(work, 'chain-unfused.json'),
};
writeFileSync(docs.orbit, JSON.stringify(cityDoc('city-4429-orbit', null)));
writeFileSync(docs.fused, JSON.stringify(cityDoc('city-4429-chain', 'pixel_wise')));
writeFileSync(docs.unfused, JSON.stringify(cityDoc('city-4429-chain-unfused', 'none')));
const calls = [view(docs.orbit, SECONDS * FPS), view(docs.fused, CHAIN_FRAMES), view(docs.unfused, CHAIN_FRAMES)];
const builds = { before: run(beforeBin, join(work, 'before'), calls), after: run(afterBin, join(work, 'after'), calls) };

const png = (build, frame) => join(work, build, `${frame.final}.png`);
const orbit = { before: builds.before[0].frames, after: builds.after[0].frames };
const orbitRows = orbit.after.map((f, n) => {
  const b = orbit.before[n];
  return { frame: n, t: n / FPS, before_shadow_ms: shadowMs(b) ?? null, after_shadow_ms: shadowMs(f) ?? null, ...moved(rgba(png('before', b)), rgba(png('after', f))) };
});
const chain = (build, i) => builds[build][i].frames;
const chainRows = chain('after', 1).map((f, n) => ({
  frame: n,
  before_passes: opPasses(chain('before', 1)[n]), after_passes: opPasses(f), after_unfused_passes: opPasses(chain('after', 2)[n]),
  fused_vs_unfused: moved(rgba(png('after', f)), rgba(png('after', chain('after', 2)[n]))),
  before_vs_after: moved(rgba(png('before', chain('before', 1)[n])), rgba(png('after', f))),
}));
const readings = {
  size: SIZE, fps: FPS, solids: SOLIDS, sun_turn_frame: SUN_TURN_S * FPS, box_move_frame: BOX_MOVE_S * FPS,
  orbit: {
    before_shadow_frames: orbitRows.filter((r) => r.before_shadow_ms !== null).map((r) => r.frame),
    after_shadow_frames: orbitRows.filter((r) => r.after_shadow_ms !== null).map((r) => r.frame),
    worst_pixel_move: Math.max(...orbitRows.map((r) => r.worst)), frames_with_pixels_over_1: orbitRows.filter((r) => r.over1 > 0).length,
    rows: orbitRows,
  },
  chain: {
    before_passes: chainRows[0].before_passes, after_passes: chainRows[0].after_passes, after_unfused_passes: chainRows[0].after_unfused_passes,
    worst_fused_vs_unfused: Math.max(...chainRows.map((r) => r.fused_vs_unfused.worst)), worst_before_vs_after: Math.max(...chainRows.map((r) => r.before_vs_after.worst)),
    rows: chainRows,
  },
};
writeFileSync(join(work, 'readings.json'), JSON.stringify(readings, null, 2));

const frames = (rows, label) => rows.map((r, n) => ({ out: join(work, label, `${String(n).padStart(4, '0')}.png`), ...r }));
mkdirSync(join(work, 'film'), { recursive: true });
mkdirSync(join(work, 'chainfilm'), { recursive: true });
const event = (n) => (n === 0 ? 'frame 0: first draw' : n === SUN_TURN_S * FPS ? 'the sun turns 35°' : n === BOX_MOVE_S * FPS ? 'the teal tower moves 5 m' : n > BOX_MOVE_S * FPS ? 'camera orbits; tower moved' : n > SUN_TURN_S * FPS ? 'camera orbits; sun turned' : 'camera orbits; scene still');
const sheet = {
  kind: 'film', size: SIZE,
  frames: frames(orbitRows, 'film').map((r) => ({
    out: r.out, title: `frame ${r.frame} · ${r.t.toFixed(2)} s · ${event(r.frame)}`,
    panels: [
      { img: png('before', orbit.before[r.frame]), head: 'Before (merge base)', note: r.before_shadow_ms === null ? 'key-light shadow pass: not drawn' : `key-light shadow pass: drawn, ${r.before_shadow_ms.toFixed(3)} ms`, hot: r.before_shadow_ms !== null },
      { img: png('after', orbit.after[r.frame]), head: 'After (this PR)', note: r.after_shadow_ms === null ? 'key-light shadow pass: kept, not drawn' : `key-light shadow pass: drawn, ${r.after_shadow_ms.toFixed(3)} ms`, hot: r.after_shadow_ms !== null },
    ],
    foot: `pixels moved before → after: worst ${r.worst}/255, ${r.over1} px over 1/255`,
  })),
};
sheet.frames.push(...frames(chainRows, 'chainfilm').map((r) => ({
  out: r.out, title: `post chain · frame ${r.frame} · grade, film_grain(noise), vignette, bloom_composite(add), depth_ink_outline(depth)`,
  panels: [
    { img: png('before', chain('before', 1)[r.frame]), head: 'Before (merge base)', note: `${passWord(r.before_passes.length)}: ${r.before_passes.join(' | ')}`, hot: r.before_passes.length > 1 },
    { img: png('after', chain('after', 1)[r.frame]), head: 'After (this PR)', note: `${passWord(r.after_passes.length)}: ${r.after_passes.join(' | ')}`, hot: r.after_passes.length > 1 },
  ],
  foot: `after fused vs after unfused (fuse: none): worst ${r.fused_vs_unfused.worst}/255, ${r.fused_vs_unfused.over1} px over 1/255 · before vs after: worst ${r.before_vs_after.worst}/255`,
})));
writeFileSync(join(work, 'sheet.json'), JSON.stringify(sheet));
console.log(JSON.stringify({ orbit: { ...readings.orbit, rows: undefined }, chain: { ...readings.chain, rows: undefined } }, null, 2));
