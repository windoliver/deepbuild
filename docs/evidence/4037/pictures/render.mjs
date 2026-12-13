import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

const [, , scenesPath, outDir] = process.argv;
const S = JSON.parse(readFileSync(scenesPath, 'utf8'));
mkdirSync(outDir, { recursive: true });

const INK = '#1f2328', MUTED = '#59636e', PASS = '#1a7f37', FAIL = '#cf222e', BLUE = '#0969da', AMBER = '#bf8700', VIOLET = '#8250df', TILE = '#c8d1da', GRID = '#eaeef2';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const STRIP = 200, W = 1500, RATE = 120;
const font = 'font-family="Helvetica"';
const text = (x, y, s, fill = INK, size = 16, anchor = 'start', weight = 'normal') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}" ${font}>${esc(s)}</text>`;
const SIDE = {
  branch: ['this branch (after)', PASS, ''],
  main: [`main ${S.bases.main}, with #2238 (before)`, BLUE, '8 5'],
  twin: ['planted active_edges_unclamped', AMBER, '3 4'],
  pre2238: [`${S.bases.pre2238}, before #2238`, FAIL, ''],
};
const SLIDE_NAMES = ['1 m cube, discrete', '1 m cube, CCD', '0.5 m sphere, discrete', '0.5 m sphere, CCD'];
const REST = [0.5, 0.5, 0.25, 0.25];

function page(h, body, caption) {
  const lines = caption.map((t, i) => text(24, h + 34 + i * 26, t, i ? MUTED : INK, 18)).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h + STRIP}" viewBox="0 0 ${W} ${h + STRIP}"><rect width="${W}" height="${h + STRIP}" fill="#fff"/>${body}<rect y="${h}" width="${W}" height="${STRIP}" fill="#f6f8fa"/><line x1="0" x2="${W}" y1="${h}" y2="${h}" stroke="#d0d7de"/>${lines}</svg>`;
}
function png(name, svg, h) {
  const svgPath = `${outDir}/${name}.svg`;
  const side = Math.max(W, h + STRIP);
  writeFileSync(svgPath, svg.replace(/width="1500" height="(\d+)" viewBox="0 0 1500 (\d+)"/, `width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"`));
  execFileSync('qlmanage', ['-t', '-s', String(2 * side), '-o', outDir, svgPath], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${svgPath}.png`, '-vf', `crop=${2 * W}:${2 * (h + STRIP)}:0:0`, `${outDir}/${name}.png`]);
  rmSync(`${svgPath}.png`);
  rmSync(svgPath);
}
function chart(x0, x1, y0, y1, left, top, width, height, xs, ys, xLabel, yLabel) {
  const X = (x) => left + ((x - x0) / (x1 - x0)) * width, Y = (y) => top + height - ((Math.max(y0, Math.min(y1, y)) - y0) / (y1 - y0)) * height;
  const grid = ys.map((y) => `<line x1="${left}" x2="${left + width}" y1="${Y(y)}" y2="${Y(y)}" stroke="${GRID}"/>${text(left - 8, Y(y) + 5, y, MUTED, 13, 'end')}`).join('')
    + xs.map((x) => `<line x1="${X(x)}" x2="${X(x)}" y1="${top}" y2="${top + height}" stroke="${GRID}"/>${text(X(x), top + height + 18, x, MUTED, 13, 'middle')}`).join('')
    + `<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="none" stroke="#d0d7de"/>${text(left + width / 2, top + height + 38, xLabel, MUTED, 14, 'middle')}${text(left, top - 10, yLabel, INK, 15)}`;
  const line = (pts, stroke, w = 2.5, dash = '') => `<polyline points="${pts.map(([a, b]) => `${X(a).toFixed(1)},${Y(b).toFixed(1)}`).join(' ')}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
  return { X, Y, grid, line };
}
let clips = 0;
function view(x0, x1, y0, y1, left, top, width, height) {
  const k = Math.min(width / (x1 - x0), height / (y1 - y0));
  const X = (x) => left + (x - x0) * k, Y = (y) => top + height - (y - y0) * k;
  const rect = (ax, ay, bx, by, fill, extra = '') => `<rect x="${X(ax).toFixed(1)}" y="${Y(by).toFixed(1)}" width="${((bx - ax) * k).toFixed(1)}" height="${((by - ay) * k).toFixed(1)}" fill="${fill}" ${extra}/>`;
  const id = `v${(clips += 1)}`;
  const wrap = (body) => `<clipPath id="${id}"><rect x="${left}" y="${Y(y1)}" width="${(x1 - x0) * k}" height="${(y1 - y0) * k}"/></clipPath><g clip-path="url(#${id})">${body}</g>`;
  return { X, Y, k, rect, wrap };
}
const legend = (x, y, items) => items.map(([col, s, dash], i) => `<line x1="${x}" x2="${x + 26}" y1="${y + i * 24 - 5}" y2="${y + i * 24 - 5}" stroke="${col}" stroke-width="4" ${dash ? `stroke-dasharray="${dash}"` : ''}/>${text(x + 34, y + i * 24, s, INK, 14)}`).join('');

const same = (a, b) => a.every((r, i) => r.states.every((q, k) => q.every((x, j) => x === b[i].states[k][j])));
function glide(st) {
  let low = Infinity, rise = 0, riseStep = -1, slow = Infinity, slowStep = -1;
  st.forEach((q, k) => {
    low = Math.min(low, q[1]);
    if (q[1] - low > rise) { rise = q[1] - low; riseStep = k; }
    if (k > 0 && q[2] < slow) { slow = q[2]; slowStep = k; }
  });
  const ok = rise <= 1e-4 && slow >= 10 - 1e-3 && st.at(-1)[0] > 12.5;
  return { rise, riseStep, slow, slowStep, lastX: st.at(-1)[0], ok };
}

function ground(v, kind) {
  let s = v.rect(-20, -0.08, 20, 0, TILE);
  for (let x = -16; x < 20; x += 4) s += `<line x1="${v.X(x)}" x2="${v.X(x)}" y1="${v.Y(0)}" y2="${v.Y(-0.08)}" stroke="#fff" stroke-width="2"/>`;
  return s + text(v.X(-19.8), v.Y(-0.08) + 14, kind === 'mesh' ? 'internal edges every 4 m (white)' : 'height-field cells every 4 m (white)', MUTED, 12);
}
function body(v, q, i, color, op) {
  return i < 2 ? v.rect(q[0] - 0.5, q[1] - 0.5, q[0] + 0.5, q[1] + 0.5, color, `fill-opacity="${op}"`) : `<circle cx="${v.X(q[0])}" cy="${v.Y(q[1])}" r="${0.25 * v.k}" fill="${color}" fill-opacity="${op}"/>`;
}

function slidePage(g, title) {
  const all = S.slides[g], sides = ['branch', 'main', 'twin', 'pre2238'];
  const lane = 96;
  let strip = '';
  sides.forEach((side, i) => {
    const st = all[side][0].states, v = view(-20, 20, -0.12, 2.0, 30, 78 + i * lane, W - 60, lane - 26);
    const r = glide(st);
    const marks = [0, 60, 120, 180, 240, 300].map((j) => body(v, st[j], 0, SIDE[side][1], 0.22)).join('');
    strip += v.wrap(ground(v, g) + marks + body(v, st[360], 0, SIDE[side][1], 0.95))
      + text(40, 72 + i * lane, `${SIDE[side][0]}, 1 m cube, discrete: rises ${(r.rise * 1000).toFixed(r.rise < 1e-3 ? 4 : 1)} mm, slowest ${r.slow.toFixed(4)} m/s, ends at x ${r.lastX.toFixed(2)} m`, SIDE[side][1], 14, 'start', 'bold');
  });
  const top = 80 + sides.length * lane;
  const T = 3;
  const a = chart(0, T, -5, 50, 70, top + 30, 560, 260, [0, 1, 2, 3], [0, 10, 20, 30, 40, 50], 'time, s', 'cube (discrete) height above its rest, mm (clipped at 50)');
  const b = chart(0, T, 0, 11, 730, top + 30, 560, 260, [0, 1, 2, 3], [0, 2, 4, 6, 8, 10], 'time, s', 'cube (discrete) speed along the floor, m/s');
  const lines = sides.map((s) => a.line(all[s][0].states.map((q, k) => [k / RATE, (q[1] - 0.5) * 1000]), SIDE[s][1], s === 'branch' ? 3.5 : 2.2, SIDE[s][2])
    + b.line(all[s][0].states.map((q, k) => [k / RATE, q[2]]), SIDE[s][1], s === 'branch' ? 3.5 : 2.2, SIDE[s][2])).join('');
  const lg = legend(1310, top + 60, sides.map((s) => [SIDE[s][1], s === 'branch' ? 'after' : s === 'main' ? 'main' : s === 'twin' ? 'planted' : 'pre #2238', SIDE[s][2]]));
  const tTop = top + 350;
  let table = text(30, tTop, 'All 16 runs (criterion 1 passes: rise ≤ 0.1 mm, speed ≥ 9.999 m/s, past x 12.5 m)', INK, 16, 'start', 'bold');
  SLIDE_NAMES.forEach((n, j) => { table += text(330 + j * 290, tTop + 30, n, INK, 14, 'start', 'bold'); });
  sides.forEach((side, i) => {
    table += text(30, tTop + 58 + i * 26, SIDE[side][0], SIDE[side][1], 14, 'start', 'bold');
    all[side].forEach((run, j) => {
      const r = glide(run.states);
      table += text(330 + j * 290, tTop + 58 + i * 26, `${r.ok ? 'PASS' : 'FAIL'}  rise ${(r.rise * 1000).toFixed(r.rise < 1e-3 ? 3 : 0)} mm, ≥ ${r.slow.toFixed(3)} m/s`, r.ok ? PASS : FAIL, 14);
    });
  });
  const h = tTop + 58 + sides.length * 26;
  const br = all.branch.map((x) => glide(x.states)), mn = all.main.map((x) => glide(x.states)), tw = all.twin.map((x) => glide(x.states)), pr = all.pre2238.map((x) => glide(x.states));
  const worst = Math.max(...br.map((r) => r.rise));
  png(`ac1-${g}`, page(h, text(24, 36, title, INK, 19, 'start', 'bold') + strip + a.grid + b.grid + lines + lg + table, [
    `after: all four runs pass (largest rise ${(worst * 1000).toFixed(4)} mm, slowest ${Math.min(...br.map((r) => r.slow)).toFixed(4)} m/s).`,
    `main already passes ${mn.filter((r) => r.ok).length}/4 with #2238's edge treatment; its states ${same(all.branch, all.main) ? 'equal this branch\'s to 5 decimals at every step' : 'differ from this branch\'s'}.`,
    `Planted active_edges_unclamped (clamp and #2238's treatment both off): ${tw.filter((r) => r.ok).length}/4 pass, the cube jumps ${(tw[0].rise * 1000).toFixed(1)} mm.`,
    `It ${same(all.twin, all.pre2238) ? 'retraces the pre-#2238 base exactly, so its dotted line lies under the red one' : 'differs from the pre-#2238 base'} (${pr.filter((r) => r.ok).length}/4 pass there).`,
    'Side view, 1:1; faint cubes every 0.5 s, solid at 3 s. Drawn from deep-physics bakes of the blind suite\'s worlds (tests/acceptance/4037/ac1-glide.test.ts).',
    'main and the pre-#2238 base get the same world with the two new edge fields left out, since they reject them.',
  ]), h);
}

function edgePlot(v, edges, color) {
  return edges.map((e) => {
    const c = e.faces > 2 ? VIOLET : e.active ? FAIL : '#8c959f';
    const w = e.active ? 4 : 1.5;
    return `<line x1="${v.X(e.a[0]).toFixed(1)}" y1="${v.Y(-e.a[2]).toFixed(1)}" x2="${v.X(e.b[0]).toFixed(1)}" y2="${v.Y(-e.b[2]).toFixed(1)}" stroke="${color ?? c}" stroke-width="${w}" stroke-linecap="round"/>`;
  }).join('');
}

function flagsPage() {
  const F = S.flags, step = S.stepFlags;
  let b = text(24, 36, 'The active_edges reply, drawn: red = active (kept), grey = inactive (clamped), violet = more than two faces', INK, 19, 'start', 'bold');
  const fv = view(-21, 21, -4, 4, 30, 80, 700, 150);
  b += text(30, 72, `flat 20-triangle floor: ${F.floor.edges.length} edges, ${F.floor.edges.filter((e) => e.active).length} active (the outline), inner ones inactive at 0°`, INK, 15, 'start', 'bold');
  b += edgePlot(fv, F.floor.edges) + text(30, 250, `hash ${F.floor.hash.slice(0, 16)}…`, MUTED, 13);
  const nv = view(-11, 11, -9, 9, 770, 80, 700, 300);
  const seam = F.nonManifold.edges.filter((e) => e.faces > 2);
  b += text(770, 72, `non-manifold floor: ${seam.length} edge with ${seam[0]?.faces} faces, ${seam[0]?.active ? 'active' : 'inactive'}, angle ${seam[0]?.angle_deg}°`, INK, 15, 'start', 'bold');
  b += edgePlot(nv, F.nonManifold.edges) + text(770, 400, 'top view, x right, z up; the third triangle shares the seam (violet) and reaches (3, 0, 0)', MUTED, 13);
  const conv = step.edges.find((e) => Math.abs(e.a[1] - 0.25) < 1e-6 && Math.abs(e.b[1] - 0.25) < 1e-6 && e.a[0] === 0 && e.b[0] === 0);
  const conc = step.edges.find((e) => e.a[1] === 0 && e.b[1] === 0 && e.a[0] === 0 && e.b[0] === 0);
  const sv = view(-3, 3, -0.15, 0.45, 30, 480, 900, 140);
  const M = S.stepMesh;
  const profile = `<polygon points="${[[-10, 0], [0, 0], [0, 0.25], [12, 0.25], [12, -0.5], [-10, -0.5]].map(([x, y]) => `${sv.X(x)},${sv.Y(y)}`).join(' ')}" fill="${TILE}"/>`;
  b += text(30, 450, `step mesh (${M.triangles.length} triangles), side view: the convex edge at the top of the 0.25 m step and the concave edge at its foot`, INK, 15, 'start', 'bold');
  b += sv.wrap(profile) + `<circle cx="${sv.X(0)}" cy="${sv.Y(0.25)}" r="9" fill="${conv?.active ? FAIL : '#8c959f'}"/><circle cx="${sv.X(0)}" cy="${sv.Y(0)}" r="9" fill="${conc?.active ? FAIL : '#8c959f'}"/>`;
  b += text(sv.X(0.6), sv.Y(0.25) - 8, `convex edge: ${conv?.faces} faces, angle ${conv?.angle_deg}°, ${conv?.active ? 'active' : 'inactive'}`, conv?.active ? FAIL : MUTED, 14, 'start', 'bold');
  b += text(sv.X(0.6), sv.Y(0) + 30, `concave edge: ${conc?.faces} faces, angle ${conc?.angle_deg}°, ${conc?.active ? 'active' : 'inactive'}`, conc?.active ? FAIL : MUTED, 14, 'start', 'bold');
  const h = 660;
  png('ac2-flags', page(h, b, [
    `The flat floor's ${F.floor.edges.filter((e) => !e.active).length} inner edges are inactive (0°); its boundary edges have one face and stay active. The step's convex edge stays active at ${conv?.angle_deg}°.`,
    `The non-manifold seam (${seam[0]?.faces} faces) is flagged active, so contacts there are left alone rather than clamped (criterion 2's safe fallback).`,
    'Drawn from this branch\'s active_edges replies to the blind worlds (tests/acceptance/4037 and redraft-ac2-a), threshold 5°.',
  ]), h);
}

function stepPage() {
  const ST = S.step, sides = ['branch', 'main', 'pre2238'], ids = ['ball_discrete', 'ball_ccd', 'cube_discrete', 'cube_ccd'];
  const lane = 170;
  let b = text(24, 36, 'Criterion 2: four bodies slide at 10 m/s into a 0.25 m step (side view, paths of each body\'s centre over 1 s)', INK, 19, 'start', 'bold');
  const colors = { ball_discrete: BLUE, ball_ccd: VIOLET, cube_discrete: AMBER, cube_ccd: PASS };
  sides.forEach((side, i) => {
    const v = view(-3.3, 1.2, -0.1, 1.55, 30, 70 + i * lane, 760, lane - 30);
    const profile = `<polygon points="${[[-10, 0], [0, 0], [0, 0.25], [12, 0.25], [12, -0.5], [-10, -0.5]].map(([x, y]) => `${v.X(x)},${v.Y(y)}`).join(' ')}" fill="${TILE}"/>`;
    let paths = '';
    let notes = '';
    ids.forEach((id, j) => {
      const st = ST[side][id];
      paths += `<polyline points="${st.map((q) => `${v.X(q[0]).toFixed(1)},${v.Y(q[1]).toFixed(1)}`).join(' ')}" fill="none" stroke="${colors[id]}" stroke-width="2.5"/>`;
      const slow = Math.min(...st.map((q) => q[2]));
      const far = Math.max(...st.map((q) => q[0]));
      const depth = Math.max(...st.map((q) => q[4]));
      const into = depth > 0.02;
      notes += text(820, 70 + i * lane + 46 + j * 24, `${id.replace('_', ', ')}: slowest ${Math.abs(slow).toFixed(2)} m/s, farthest x ${far.toFixed(2)} m, ${(depth * 1000).toFixed(1)} mm into the step`, into ? FAIL : colors[id], 14);
    });
    b += v.wrap(profile + paths) + text(820, 70 + i * lane + 18, SIDE[side][0], SIDE[side][1], 15, 'start', 'bold') + notes;
  });
  const h = 80 + sides.length * lane;
  png('ac2-step', page(h, b, [
    'after: both balls stop dead at the step face and both cubes tip up onto the step, none more than 2 cm into it (the redraft\'s limit),',
    'so the clamp leaves the active convex edge alone. main and the pre-#2238 base do the same.',
    'Paths are the bodies\' centres, from x = −3 m; each CCD path lies on its discrete twin (green over amber, violet over blue).',
    'Depth is redraft-ac2-a\'s depthIntoGround. Drawn from deep-physics bakes of that redraft\'s step world.',
  ]), h);
}

function orderPage() {
  const O = S.order;
  let b = text(24, 36, 'Criterion 3: the floor and the same floor shuffled and rotated give one flag hash and one step-hash run on three machines', INK, 19, 'start', 'bold');
  const cols = [30, 200, 400, 720, 1040, 1300];
  ['machine', 'floor', 'flag hash', 'first step hash', 'step hash after 360 steps', 'all 361 same as arm64'].forEach((t, j) => { b += text(cols[j], 80, t, INK, 15, 'start', 'bold'); });
  let r = 0;
  for (const [m, rows] of Object.entries(O.machines)) for (const row of rows) {
    const y = 110 + r * 30;
    b += text(cols[0], y, m, INK, 14) + text(cols[1], y, row.name, INK, 14) + text(cols[2], y, `${row.flags.slice(0, 24)}…`, MUTED, 14, 'start') + text(cols[3], y, `${String(row.first).slice(0, 24)}…`, MUTED, 14) + text(cols[4], y, `${String(row.last).slice(0, 24)}…`, MUTED, 14) + text(cols[5], y, row.sameAsArm64 ? 'yes' : 'NO', row.sameAsArm64 ? PASS : FAIL, 14, 'start', 'bold');
    r += 1;
  }
  const flags = new Set(Object.values(O.machines).flat().map((x) => x.flags));
  const lasts = new Set(Object.values(O.machines).flat().map((x) => x.last));
  b += text(30, 110 + r * 30 + 20, `shuffled triangle order: ${O.triangles.slice(0, 6).map((t) => `[${t.join(',')}]`).join(' ')} …`, MUTED, 14);
  const h = 110 + r * 30 + 50;
  png('ac3-order', page(h, b, [
    `${flags.size === 1 ? 'one flag hash' : `${flags.size} flag hashes`} and ${lasts.size === 1 ? 'one final step hash' : `${lasts.size} final step hashes`} across 6 runs; every step hash equals arm64's.`,
    'arm64 is this Mac; wasm32 runs through scripts/physics-wasm32.mjs; x86_64 is a Linux x86_64 build in a VM on this Mac replaying the same calls (DEEP_4037_X64_LINUX_EXPORT).',
  ]), h);
}

function video() {
  const frames = `${outDir}/frames`;
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  const lanes = [
    ['mesh', 'branch'], ['mesh', 'main'], ['mesh', 'twin'], ['mesh', 'pre2238'],
    ['field', 'branch'], ['field', 'main'], ['field', 'twin'], ['field', 'pre2238'],
  ];
  const lane = 112, H = 60 + lanes.length * lane + 200, made = [];
  for (let k = 0; k <= 360; k += 2) {
    let bd = text(24, 36, `A 1 m cube sliding at 10 m/s over flat floors (side view, 1:1, half speed), t = ${(k / RATE).toFixed(3)} s`, INK, 20, 'start', 'bold');
    lanes.forEach(([g, side], i) => {
      const q = S.slides[g][side][0].states[k], v = view(-20, 20, -0.12, 2.0, 20, 72 + i * lane, W - 40, lane - 30);
      bd += v.wrap(ground(v, g) + body(v, q, 0, SIDE[side][1], 0.9))
        + text(30, 50 + i * lane + 18, `${g === 'mesh' ? '20-triangle mesh' : 'height field'}, ${SIDE[side][0]}: ${((q[1] - 0.5) * 1000).toFixed(1)} mm up, ${q[2].toFixed(2)} m/s`, SIDE[side][1], 15, 'start', 'bold');
    });
    const top = 60 + lanes.length * lane;
    const sv = view(-4, 3, -0.2, 1.4, 20, top + 26, 720, 150);
    const ks = Math.min(k, 120);
    const profile = `<polygon points="${[[-10, 0], [0, 0], [0, 0.25], [12, 0.25], [12, -0.5], [-10, -0.5]].map(([x, y]) => `${sv.X(x)},${sv.Y(y)}`).join(' ')}" fill="${TILE}"/>`;
    const st = S.step.branch;
    bd += sv.wrap(profile + body(sv, st.cube_discrete[ks], 0, AMBER, 0.85) + body(sv, st.ball_discrete[ks], 2, BLUE, 0.85))
      + text(30, top + 18, `this branch: cube and sphere (side by side in depth) into the 0.25 m step (active convex edge)${k > 120 ? ', held at 1 s' : ''}`, PASS, 15, 'start', 'bold');
    const name = `f${String(made.length).padStart(4, '0')}`;
    writeFileSync(`${frames}/${name}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}"><rect width="${W}" height="${W}" fill="#fff"/>${bd}</svg>`);
    made.push(name);
  }
  for (let i = 0; i < made.length; i += 60) execFileSync('qlmanage', ['-t', '-s', String(W), '-o', frames, ...made.slice(i, i + 60).map((f) => `${frames}/${f}.svg`)], { stdio: 'ignore' });
  for (const f of made) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${frames}/${f}.svg.png`, '-vf', `crop=${W}:${H}:0:0,pad=${W}:${H + (H % 2)}:0:0:white`, `${frames}/${f}.png`]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', `${frames}/f%04d.png`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '26', '-f', 'mp4', `${outDir}/active-edges.mp4.part`]);
  renameSync(`${outDir}/active-edges.mp4.part`, `${outDir}/active-edges.mp4`);
  rmSync(frames, { recursive: true, force: true });
}

slidePage('mesh', 'Criterion 1 and 4: a 1 m cube and a 0.5 m sphere slide at 10 m/s over a flat 20-triangle mesh');
slidePage('field', 'Criterion 1: the same slides over a flat height field (edge fields at their defaults)');
flagsPage();
stepPage();
orderPage();
video();
console.log('ac1-mesh ac1-field ac2-flags ac2-step ac3-order active-edges.mp4');
