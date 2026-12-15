import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { openOffline } from '../../../../tests/acceptance/49/browser.ts';

const [, , scenesPath, outDir] = process.argv;
const S = JSON.parse(readFileSync(scenesPath, 'utf8'));
const ran = dirname(scenesPath);
const only = (process.env.PAGES ?? '').split(',').filter(Boolean);
const wanted = (id) => !only.length || only.includes(id);
mkdirSync(outDir, { recursive: true });

const INK = '#1f2328', MUTED = '#59636e', GRID = '#eaeef2', PASS = '#1a7f37', FAIL = '#cf222e', BLUE = '#0969da', PLANT = '#bc4c00', PURPLE = '#8250df', SOLID = '#8c959f', AMBER = '#9a6700';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const verdict = (v) => `<b style="color:${v === 'PASS' ? PASS : v === 'FAIL' ? FAIL : AMBER}">${esc(v)}</b>`;
const pf = (ok) => verdict(ok ? 'PASS' : 'FAIL');
const n = (x) => Number(x).toLocaleString('en');
const f3 = (x) => Number(x).toFixed(3);
const sections = [];
function panel(id, title, body, notes, src) {
  if (!wanted(id)) return;
  sections.push(`<section id="${id}"><h2>${esc(title)}</h2>${body}<div class="notes">${notes.map((x) => `<p>${x}</p>`).join('')}</div><p class="src">${src}</p></section>`);
}
const SRC_BAKE = 'Drawn from deep-logic bakes of the blind suite\'s own drivers (tests/acceptance/1805) linking the behave pack\'s libraries by name, or a planted library. Not an app screen: no app surface draws these arrays.';
const SRC_SHOW = 'Drawn from deep-show run\'s logic call over the blind suite\'s scenes (physics.cast@1 answered between steps), with the behave pack\'s libraries or a planted one. Not an app screen.';

function bands(rows, opts) {
  const W = opts.w ?? 1040, L = opts.left ?? 230, R = 16, rowH = opts.rowH ?? 26, gap = opts.gap ?? 26, top = 26;
  const [x0, x1] = opts.x;
  const X = (x) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
  const H = top + rows.length * (rowH + gap) + 40;
  let svg = '';
  const ticks = opts.ticks ?? [];
  for (const t of ticks) svg += `<line x1="${X(t)}" x2="${X(t)}" y1="${top - 4}" y2="${H - 36}" stroke="${GRID}"/><text x="${X(t)}" y="${H - 22}" font-size="11" fill="${MUTED}" text-anchor="middle">${t}</text>`;
  rows.forEach((r, i) => {
    const y = top + i * (rowH + gap);
    svg += `<text x="${L - 8}" y="${y + rowH / 2 + 4}" font-size="12" fill="${INK}" text-anchor="end">${esc(r.label)}</text><rect x="${L}" y="${y}" width="${W - L - R}" height="${rowH}" fill="#f6f8fa"/>`;
    for (const s of r.spans) svg += `<rect x="${X(s.from).toFixed(2)}" y="${y + (s.inset ?? 0)}" width="${Math.max(0.8, X(s.to) - X(s.from)).toFixed(2)}" height="${rowH - 2 * (s.inset ?? 0)}" fill="${s.colour}"${s.opacity ? ` fill-opacity="${s.opacity}"` : ''}/>`;
    for (const d of r.dots ?? []) svg += `<circle cx="${X(d.x)}" cy="${y + rowH / 2}" r="${d.r ?? 5}" fill="${d.colour}"/>${d.label ? `<text x="${X(d.x) + 7}" y="${y - 2}" font-size="11" fill="${d.colour}">${esc(d.label)}</text>` : ''}`;
    for (const m of r.marks ?? []) svg += `<line x1="${X(m.x)}" x2="${X(m.x)}" y1="${y - 3}" y2="${y + rowH + 3}" stroke="${m.colour}" stroke-width="2"/><text x="${X(m.x) + (m.right ? -4 : 4)}" y="${y + rowH + 13}" font-size="11" fill="${m.colour}" text-anchor="${m.right ? 'end' : 'start'}">${esc(m.label)}</text>`;
  });
  for (const m of opts.vlines ?? []) svg += `<line x1="${X(m.x)}" x2="${X(m.x)}" y1="${top - 14}" y2="${H - 36}" stroke="${m.colour}" stroke-dasharray="5 4"/><text x="${X(m.x) + 4}" y="${top - 8}" font-size="11" fill="${m.colour}">${esc(m.label)}</text>`;
  svg += `<text x="${(L + W - R) / 2}" y="${H - 4}" font-size="11" fill="${MUTED}" text-anchor="middle">${esc(opts.xl ?? '')}</text>`;
  return `<figure>${opts.caption ? `<figcaption>${opts.caption}</figcaption>` : ''}<svg width="${W}" height="${H}">${svg}</svg>${opts.legend ? `<div class="legend">${opts.legend.map(([c, t]) => `<span><i style="background:${c}"></i>${esc(t)}</span>`).join('')}</div>` : ''}</figure>`;
}
function runsOf(values, keyOf) {
  const out = [];
  values.forEach((v, k) => { const key = keyOf(v); const last = out.at(-1); if (last && last.key === key) last.to = k + 1; else out.push({ key, from: k, to: k + 1 }); });
  return out;
}
function chart(w, h, xr, yr, series, opts = {}) {
  const L = 52, X = (x) => L + ((x - xr[0]) / (xr[1] - xr[0])) * (w - L - 12), Y = (y) => h - 26 - ((y - yr[0]) / (yr[1] - yr[0])) * (h - 40);
  const ticks = (r, k) => { const raw = (r[1] - r[0]) / k, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw); const o = []; for (let t = Math.ceil(r[0] / step) * step; t <= r[1] + 1e-9; t += step) o.push(Number(t.toPrecision(12))); return o; };
  let svg = (opts.shade ?? []).map((s) => `<rect x="${X(s.from)}" y="12" width="${X(s.to) - X(s.from)}" height="${h - 38}" fill="${s.colour}" fill-opacity="${s.opacity ?? 0.15}"/>`).join('');
  svg += ticks(yr, opts.yt ?? 4).map((y) => `<line x1="${L}" x2="${w - 12}" y1="${Y(y)}" y2="${Y(y)}" stroke="${GRID}"/><text x="${L - 6}" y="${Y(y) + 4}" font-size="11" fill="${MUTED}" text-anchor="end">${opts.fy ? opts.fy(y) : +y.toFixed(2)}</text>`).join('');
  svg += ticks(xr, opts.xt ?? 6).map((x) => `<text x="${X(x)}" y="${h - 10}" font-size="11" fill="${MUTED}" text-anchor="middle">${+x.toFixed(2)}</text>`).join('');
  for (const s of series) {
    if (s.bars) svg += s.pts.map(([x, y]) => `<rect x="${X(x) - (s.bw ?? 4) / 2}" y="${Y(y)}" width="${s.bw ?? 4}" height="${Y(yr[0]) - Y(y)}" fill="${s.colour}"/>`).join('');
    else if (s.dots) svg += s.pts.map(([x, y]) => `<circle cx="${X(x)}" cy="${Y(y)}" r="${s.r ?? 2.5}" fill="${s.colour}"/>`).join('');
    else svg += `<polyline points="${s.pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')}" fill="none" stroke="${s.colour}" stroke-width="${s.width ?? 2}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/>`;
  }
  for (const m of opts.marks ?? []) {
    if (m.y !== undefined) svg += `<line x1="${L}" x2="${w - 12}" y1="${Y(m.y)}" y2="${Y(m.y)}" stroke="${m.colour}" stroke-dasharray="5 4"/><text x="${w - 14}" y="${Y(m.y) - 4}" font-size="11" fill="${m.colour}" text-anchor="end">${esc(m.label)}</text>`;
    else { const right = m.right ?? X(m.x) > w - 160; svg += `<line x1="${X(m.x)}" x2="${X(m.x)}" y1="12" y2="${h - 26}" stroke="${m.colour}" stroke-dasharray="5 4"/><text x="${X(m.x) + (right ? -4 : 4)}" y="${m.at ?? 24}" font-size="11" fill="${m.colour}" text-anchor="${right ? 'end' : 'start'}">${esc(m.label)}</text>`; }
  }
  svg += `<text x="${L + 4}" y="10" font-size="11" fill="${MUTED}">${esc(opts.yl ?? '')}${opts.xl ? ` against ${esc(opts.xl)}` : ''}</text>`;
  const key = series.filter((s) => s.name).map((s) => `<span><i style="background:${s.colour}"></i>${esc(s.name)}</span>`).join('');
  return `<figure>${opts.caption ? `<figcaption>${opts.caption}</figcaption>` : ''}<svg width="${w}" height="${h}">${svg}</svg><div class="legend">${key}${(opts.extraKey ?? []).map(([c, t]) => `<span><i style="background:${c}"></i>${esc(t)}</span>`).join('')}</div></figure>`;
}
function top(box, px) {
  const [x0, x1, z0, z1] = box;
  return { X: (x) => ((x - x0) * px), Y: (z) => ((z - z0) * px), w: (x1 - x0) * px, h: (z1 - z0) * px, px, box };
}
function view(v, inner, caption, axes = true) {
  let ax = '';
  if (axes) {
    for (let m = Math.ceil(v.box[0]); m <= v.box[1]; m += 2) ax += `<text x="${v.X(m)}" y="${v.h + 14}" font-size="10" fill="${MUTED}" text-anchor="middle">${m}</text>`;
    for (let m = Math.ceil(v.box[2]); m <= v.box[3]; m += 2) ax += `<text x="${v.w + 4}" y="${v.Y(m) + 3}" font-size="10" fill="${MUTED}">${m}</text>`;
  }
  return `<figure>${caption ? `<figcaption>${caption}</figcaption>` : ''}<svg width="${v.w + 48}" height="${v.h + 34}"><g transform="translate(14,12)"><clipPath id="c${v.w}x${v.h}"><rect width="${v.w}" height="${v.h}"/></clipPath><rect width="${v.w}" height="${v.h}" fill="#f6f8fa"/><g clip-path="url(#c${v.w}x${v.h})">${inner}</g>${ax}</g></svg></figure>`;
}
const yawOf = (q) => 2 * Math.atan2(q[2], q[3]);
function footprint(v, b, colour = SOLID, label = true) {
  const t = yawOf(b.rot);
  const hx = Math.abs(b.half[0] * Math.cos(t)) + Math.abs(b.half[1] * Math.sin(t));
  const top_ = b.pos[1] + b.half[1];
  if (b.id === 'floor') return '';
  const x = v.X(b.pos[0] - hx), y = v.Y(b.pos[2] - b.half[2]), w = 2 * hx * v.px, h = 2 * b.half[2] * v.px;
  return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${colour}" fill-opacity="${Math.min(0.85, 0.3 + top_ * 0.25)}"/>${label && w > 40 && h > 14 ? `<text x="${x + w / 2}" y="${y + h / 2 + 4}" font-size="9" fill="white" text-anchor="middle">${esc(b.id)}</text>` : ''}`;
}

const leafColour = (leaf, chase, patrol) => (leaf === chase ? FAIL : leaf === patrol[0] ? BLUE : leaf === patrol[1] ? '#54aeff' : '#d0d7de');

if (S.ac1) {
  const A = S.ac1;
  const switches = (leaves) => { const on = leaves.indexOf(A.chase); const off = leaves.findIndex((l, k) => k > on && l !== A.chase); return { on, off }; };
  const row = (label, leaves, rate) => {
    const sw = switches(leaves);
    return { label, spans: runsOf(leaves, (l) => l).map((r) => ({ from: r.from / rate, to: r.to / rate, colour: leafColour(r.key, A.chase, A.patrol) })), marks: [{ x: sw.on / rate, label: `chase from step ${sw.on}`, colour: INK }, ...(sw.off > 0 ? [{ x: sw.off / rate, label: `patrol from step ${sw.off}`, colour: INK }] : [])] };
  };
  const rows = [row('behave.tree, 60 Hz', A.tree60, 60), row('behave.tree, 120 Hz', A.tree120, 120), row('bt_guards_on_leaf_end, 60 Hz', A.plant60, 60), row('bt_guards_on_leaf_end, 120 Hz', A.plant120, 120)];
  const s60 = switches(A.tree60), s120 = switches(A.tree120), p60 = switches(A.plant60), p120 = switches(A.plant120);
  const first = (m) => (m.length ? esc(m[0]) : 'none');
  panel('ac1-guard', 'AC1 · the guard tree: which leaf each step ran, at 60 and 120 Hz, with seen raised at 1.0 s and cleared at 4.0 s',
    bands(rows, { x: [0, 6], ticks: [0, 1, 1.5, 2, 3, 4, 4.5, 5, 6], xl: 'seconds', rowH: 28, vlines: [{ x: A.seenOn, label: 'seen raised (1.0 s)', colour: PURPLE }, { x: A.seenOff, label: 'seen cleared (4.0 s)', colour: PURPLE }],
      legend: [[FAIL, `chase (node ${A.chase})`], [BLUE, `patrol leg A (node ${A.patrol[0]})`], ['#54aeff', `patrol leg B (node ${A.patrol[1]})`]] }),
    [`behave.tree ${pf(!A.misses.tree60.length && !A.misses.tree120.length)}: at 60 Hz chase runs steps ${s60.on}–${s60.off - 1} and patrol resumes at ${s60.off}; at 120 Hz chase runs ${s120.on}–${s120.off - 1} and patrol resumes at ${s120.off}. Every step ticks the branch the seen flag picks (0 misses at each rate). Seen rises mid-leg.`,
      `The suite's driver answers both patrol legs on one shared ${A.arrive} s clock, so leg B succeeds the step it is entered and shows as a one-step sliver (the thin light bars): that is the driver, not the library.`,
      `Planted <code>bt_guards_on_leaf_end</code> ${pf(!A.misses.plant60.length)}: it tests the guard only when the running patrol leg ends, so it keeps patrolling after seen rises and switches late, at step ${p60.on} (60 Hz) and ${p120.on} (120 Hz). ${A.misses.plant60.length} steps at 60 Hz miss; the first: <code>${first(A.misses.plant60)}</code>. At 4.0 s it reads ${A.plant60[at(4, 60)] === A.chase ? 'chase' : 'patrol'} at step ${at(4, 60)}.`],
    SRC_BAKE);
}
function at(sec, rate) { return Math.round(sec * rate); }

if (S.ac2) {
  const A = S.ac2;
  const row = (label, runs, rate) => ({ label, spans: [], dots: runs.slice(0, 6).map((k) => ({ x: k / rate, colour: INK, label: `step ${k}` })) });
  const rows = [row('behave.tree, 60 Hz', A.tree60, 60), row('behave.tree, 120 Hz', A.tree120, 120), row('bt_counts_frames, 60 Hz', A.plant60, 60), row('bt_counts_frames, 120 Hz', A.plant120, 120)];
  rows[3].dots.forEach((d) => { d.colour = FAIL; });
  panel('ac2-cooldown', 'AC2 · a leaf under a 2.0 s cooldown that always succeeds: the steps it runs, at 60 and 120 Hz',
    bands(rows, { x: [0, 5.5], ticks: [0, 1, 2, 3, 4, 5], xl: 'seconds', rowH: 22, vlines: [{ x: 0, label: '', colour: MUTED }, { x: 2, label: '', colour: MUTED }, { x: 4, label: '', colour: MUTED }] }),
    [`behave.tree: at 60 Hz the leaf runs at steps ${A.tree60.slice(0, 3).join(', ')} (want ${A.want[60].join(', ')}) ${pf(!A.misses.tree60.length)}; at 120 Hz at ${A.tree120.slice(0, 3).join(', ')} (want ${A.want[120].join(', ')}) ${pf(!A.misses.tree120.length)}.`,
      `Planted <code>bt_counts_frames</code> counts 60 steps a second whatever the rate: at 60 Hz it matches (${A.plant60.slice(0, 3).join(', ')}) ${pf(!A.misses.plant60.length)}; at 120 Hz it runs every 1.0 s, at ${A.plant120.slice(0, 5).join(', ')} ${pf(!A.misses.plant120.length)}: <code>${esc(A.misses.plant120[0] ?? '')}</code>.`],
    SRC_BAKE);
}

if (S.ac3) {
  const A = S.ac3;
  const allEq = !A.misses.length && A.restores.every((r) => r.stepsEqual && r.checkpointsEqual && r.steps === A.steps - r.from);
  const cps = A.checkpoints;
  const pick = cps;
  const rows = pick.map((c) => {
    const [step, hash] = c.split(' ');
    const r = A.restores.find((x) => x.from === Number(step));
    return `<tr><td>${step}</td><td><code>${esc(hash)}</code></td><td>${r ? `${n(r.steps)} steps, step hashes ${r.stepsEqual ? 'equal' : '<b style="color:#cf222e">differ</b>'}, later checkpoints ${r.checkpointsEqual ? 'equal' : '<b style="color:#cf222e">differ</b>'}` : '(the end)'}</td></tr>`;
  }).join('');
  const sample = A.sample.filter(Boolean).map((h) => { const [s, x] = h.split(' '); return `<tr><td>${s}</td><td><code>${esc(x)}</code></td></tr>`; }).join('');
  panel('ac3-hashes', `AC3 · ${A.agents} agents on one ${A.nodes}-node tree, ${n(A.steps)} steps: full-state hashes at each checkpoint, and runs restored from every checkpoint`,
    `<div class="row"><div><h3>Checkpoints of the straight run (${cps.length}), and the run restored from each</h3><table><tr><th>step</th><th>full-state hash (deep_hash)</th><th>restored from here and run on</th></tr>${rows}</table></div>
    <div><h3>Step hashes of the straight run</h3><table><tr><th>step</th><th>step hash</th></tr>${sample}</table></div></div>`,
    [`On this machine (${esc(A.host.os)}/${esc(A.host.arch)}), redraft A's herd (a checkpoint every ${A.every} steps under a 256 MiB ring): ${A.restores.length} restores, one from each checkpoint before step ${n(A.steps)}; every one gives the straight run's step hashes for every step it runs and its checkpoints from there on ${pf(allEq)}. behave.tree ticks agents in ID order at every step (first step out of order: ${A.orderStamps ?? 'none'}).`,
      `Planted <code>bt_hash_order</code> (ticks agents in a hash-map's order; first step out of ID order: ${A.plantOrderStamps}): its step hashes first differ at step ${A.planted.first} ${pf(A.planted.first === null)}: ours <code>${esc(A.planted.ours)}</code>, its <code>${esc(A.planted.theirs)}</code>; ${A.planted.checkpointsDiffer} of ${cps.length} checkpoints differ.`,
      'Linux x86_64 (Docker) and headless Chrome were not run for these pictures; redraft A\'s ac3-restores test compares them. The first draft\'s AC3 tests restore every checkpoint under the default 64 MiB ring, which drops step 60, and are retired in known-failures.'],
    'Read from deep-logic bake replies (step hashes, checkpoints and restores) of redraft A\'s herd piece (tests/acceptance/1805-redraft-a). A table, not an app screen.');
}

if (S.ac4) {
  const A = S.ac4;
  const shadeOf = (seen) => runsOf(seen, (x) => x).filter((r) => r.key).map((r) => ({ from: r.from, to: r.to, colour: PASS, opacity: 0.18 }));
  const walk = chart(980, 260, [0, A.walk.d.length], [6, 16], [{ name: 'distance eye to target (m)', colour: INK, pts: A.walk.d.map((d, k) => [k, d]) }],
    { caption: `Walking in at 1 m/s from 14.005 m to 8.005 m and back out: green where behave.sense reads seen`, xl: 'step (60 Hz)', yl: 'm', shade: shadeOf(A.walk.seen),
      marks: [{ y: A.sight.radius, label: `radius ${A.sight.radius} m`, colour: BLUE }, { y: A.sight.lose, label: `lose_radius ${A.sight.lose} m`, colour: PLANT }, { x: A.near, label: `≤ 10 m at step ${A.near}`, colour: BLUE, at: 30 }, { x: A.far, label: `> 12 m at step ${A.far}`, colour: PLANT, at: 30, right: true }] });
  const firstSeen = A.walk.seen.indexOf(true), lastSeen = A.walk.seen.lastIndexOf(true);
  const seenRow = (label, seen) => ({ label, spans: runsOf(seen, (x) => x).filter((r) => r.key).map((r) => ({ from: r.from, to: r.to, colour: PASS })) });
  const pace = bands([seenRow(`behave.sense: ${A.pace.changes} change`, A.pace.seen), { ...seenRow(`sense_lose_is_radius: ${A.plant.changes}`, A.plant.seen), spans: seenRow('', A.plant.seen).spans.map((s) => ({ ...s, colour: FAIL })) }],
    { x: [0, A.pace.d.length], ticks: [0, 120, 240, 360, 480, 600, 720, 840, 960], xl: 'step', rowH: 22, caption: `Pacing ±0.5 m across 10 m for ${A.trips} round trips: the steps seen reads true` });
  const distRow = A.pace.d;
  const paceChart = chart(980, 150, [0, distRow.length], [9.4, 10.6], [{ name: 'distance eye to target (m)', colour: INK, pts: distRow.map((d, k) => [k, d]) }], { marks: [{ y: 10, label: '', colour: BLUE }], extraKey: [[BLUE, 'radius 10 m (dashed)']], xl: 'step', yl: 'm', yt: 3 });
  const v = top([-1, 13, -6, 6], 34);
  const W = A.wall;
  const wall = `<rect x="${v.X(W.pos[0] - W.half[0])}" y="${v.Y(W.pos[2] - W.half[2])}" width="${2 * W.half[0] * v.px}" height="${2 * W.half[2] * v.px}" fill="${INK}"/>`;
  const cone = [45, -45].map((d) => { const t = (d * Math.PI) / 180; return `<line x1="${v.X(0)}" y1="${v.Y(0)}" x2="${v.X(12 * Math.cos(t))}" y2="${v.Y(12 * Math.sin(t))}" stroke="${MUTED}" stroke-dasharray="4 3"/>`; }).join('');
  const rings = [A.sight.radius].map((r) => `<circle cx="${v.X(0)}" cy="${v.Y(0)}" r="${r * v.px}" fill="none" stroke="${BLUE}" stroke-dasharray="3 4" opacity="0.5"/>`).join('');
  const paths = A.layouts.map((l) => l.walk.map((p, k) => `<circle cx="${v.X(p[0]).toFixed(1)}" cy="${v.Y(p[1]).toFixed(1)}" r="1.6" fill="${l.seen[k] ? PASS : '#afb8c1'}"/>`).join('') + `<rect x="${v.X(l.still[0]) - 3}" y="${v.Y(l.still[2]) - 3}" width="6" height="6" fill="${l.stillSeen ? FAIL : PLANT}"/>`).join('');
  const agreeAll = A.layouts.every((l) => l.agree), stillNone = A.layouts.every((l) => l.stillSeen === 0);
  const top_ = view(v, `${rings}${cone}${paths}${wall}<circle cx="${v.X(0)}" cy="${v.Y(0)}" r="5" fill="${INK}"/><text x="${v.X(0) + 6}" y="${v.Y(0) - 6}" font-size="11">eye</text>`, `Top view (x right, z down, m), the eye at the origin facing +x (dashed: the ±45° cone; blue arc: radius 10 m). The 3 m-high wall spans x ${(W.pos[0] - W.half[0]).toFixed(1)}–${(W.pos[0] + W.half[0]).toFixed(1)}, z ±${W.half[2]}. 20 seeded walks across behind it (green: seen; grey: not); green dots past |z| ≈ 3 are where the ray clears the wall's end. Orange squares: the 20 standing targets, never seen.`);
  panel('ac4-sight', 'AC4 · behave.sense with radius 10 m, lose_radius 12 m and half_angle 45°: when the target reads seen',
    `${walk}<div class="row"><div>${pace}${paceChart}</div></div>${top_}`,
    [`Walking: first seen at step ${firstSeen} (the step after it reads ≤ 10 m at step ${A.near}), last seen at step ${lastSeen} and lost at step ${lastSeen + 1} (the step after it reads > 12 m at step ${A.far}) ${pf(firstSeen === A.near + 1 && lastSeen === A.far)}.`,
      `Pacing across 10 m: behave.sense changes seen ${A.pace.changes} time ${pf(A.pace.changes === 1)}; planted <code>sense_lose_is_radius</code> changes ${A.plant.changes} times ${pf(A.plant.changes === 1)} (agent 0).`,
      `Behind the wall: the standing target reads seen at no step in any of the 20 layouts ${pf(stillNone)}; each walking target's seen steps equal a brute-force f64 segment test one step earlier in ${A.layouts.filter((l) => l.agree).length} of 20 layouts ${pf(agreeAll)}. Green dots in the top view are where a walk is visible past the wall's ends.`],
    SRC_SHOW);
}

if (S.ac5) {
  const A = S.ac5;
  const ks = A.age.map((_, i) => A.from + i);
  const ageChart = chart(980, 240, [A.from, A.from + A.age.length], [-10, 200], [{ name: 'sense_memory age (steps; −1 none)', colour: BLUE, pts: A.age.map((a, i) => [ks[i], a]) }],
    { caption: `A target seen at (5, 1, 0) until step 599, then gone: the memory's age, max_age ${A.maxAge}`, xl: 'step', yl: 'age', shade: runsOf(A.seen, (x) => x).filter((r) => r.key).map((r) => ({ from: A.from + r.from, to: A.from + r.to, colour: PASS })),
      marks: [{ x: A.lost, label: 'lost at step 600', colour: INK }, { x: A.lost + A.maxAge, label: `none at step ${A.lost + A.maxAge}`, colour: FAIL, right: true }, { y: 0, label: '', colour: MUTED }], extraKey: [[`${PASS}55`, 'seen']] });
  const kept = A.mem.slice(A.lost - A.from, A.lost - A.from + A.maxAge).every((m) => JSON.stringify(m) === JSON.stringify(A.seenAt));
  const agesOk = A.age.slice(A.lost - A.from, A.lost - A.from + A.maxAge).every((a, i) => a === i);
  const at780 = A.age[A.lost + A.maxAge - A.from];
  const pts = [A.lost - 1, A.lost, A.lost + 1, A.lost + 90, A.lost + A.maxAge - 1, A.lost + A.maxAge, A.lost + A.maxAge + 1];
  const table = `<table><tr><th>step</th>${pts.map((k) => `<th>${k}</th>`).join('')}</tr><tr><td>seen</td>${pts.map((k) => `<td>${A.seen[k - A.from] ? 'true' : 'false'}</td>`).join('')}</tr><tr><td>age</td>${pts.map((k) => `<td>${A.age[k - A.from]}</td>`).join('')}</tr><tr><td>last seen point</td>${pts.map((k) => `<td>${A.age[k - A.from] < 0 ? '—' : `(${A.mem[k - A.from].map((x) => +x.toFixed(3)).join(', ')})`}</td>`).join('')}</tr></table>`;
  const total = A.agents * A.targets;
  const capChart = chart(480, 230, [-1, A.counts.length], [0, 40], [{ name: 'requests asked', colour: BLUE, bars: true, bw: 6, pts: A.counts.map((c, k) => [k, c]) }],
    { caption: `${A.agents} agents × ${A.targets} targets under a cap of ${A.cap}: rays asked per step`, xl: 'step', yl: 'requests', marks: [{ y: A.cap, label: `cap ${A.cap}`, colour: FAIL }] });
  const winChart = chart(480, 230, [0, A.windows.length - 1], [0, 280], [{ name: 'distinct pairs asked in steps k … k+7', colour: PASS, pts: A.windows.map((w, k) => [k, w]) }],
    { caption: `Pairs covered in every 8-step window (of ${total})`, xl: 'window start step', yl: 'pairs', marks: [{ y: total, label: `${total}`, colour: INK }] });
  panel('ac5-memory', 'AC5 · the memory keeps the last seen point until max_age, and the cast cap is shared so every pair is asked within 8 steps',
    `${ageChart}${table}<div class="row">${capChart}${winChart}</div>`,
    [`Memory: seen at 599 and lost at 600; age reads k − 600 for steps 600–779 ${pf(agesOk)} with the point held at (${A.seenAt.join(', ')}) ${pf(kept)}; at step 780 age reads ${at780} (no point) ${pf(at780 === -1)}.`,
      `Cap: the most asked in a step is ${Math.max(...A.counts)} (cap ${A.cap}) ${pf(Math.max(...A.counts) <= A.cap)}; the fewest pairs in any 8-step window is ${Math.min(...A.windows)} of ${total} ${pf(Math.min(...A.windows) === total)}.`,
      'The planted <code>sense_asks_all</code> twin is retired from AC5 on the owner\'s decision and is not drawn.'],
    SRC_SHOW);
}

if (S.ac6) {
  const A = S.ac6;
  const v = top([-0.5, 12.5, -0.5, 12.5], 32);
  const cells = A.nodes.map(([cx, cz, floor]) => `<rect x="${v.X(cx * A.cell).toFixed(1)}" y="${v.Y(cz * A.cell).toFixed(1)}" width="${(A.cell * v.px).toFixed(2)}" height="${(A.cell * v.px).toFixed(2)}" fill="${floor > 0.05 ? '#c8d1da' : '#e6ebf0'}"/>`).join('');
  const solids = A.solids.map((b) => footprint(v, b)).join('');
  const WHY = { ok: [PASS, 'passes'], off: ['#afb8c1', 'off the graph'], far: [PURPLE, 'path cost over max_cost'], seen: [PLANT, 'visible from the eye'] };
  const NONE = { 1: 'reachable: no candidate is reachable within max_cost', 2: 'unseen: every reachable candidate is visible', 4: 'away' };
  const said = (x) => (x.index >= 0 ? `candidate ${x.index}` : `none with reason ${x.reason} (${NONE[x.reason].split(':')[0]})`);
  const scene = (s) => {
    const i = s.seed, p = A.players[i], got = A.got[i], plant = A.plant[i], want = A.want[i];
    const cands = s.candidates.map((c) => `<circle cx="${v.X(c.point[0])}" cy="${v.Y(c.point[2])}" r="5" fill="${WHY[c.why][0]}" stroke="white"/>`).join('');
    const pick = (q, colour, r) => `<circle cx="${v.X(q[0])}" cy="${v.Y(q[2])}" r="${r}" fill="none" stroke="${colour}" stroke-width="3"/>`;
    const sight = plant.index >= 0 && plant.index !== want.index ? `<line x1="${v.X(p[0])}" y1="${v.Y(p[2])}" x2="${v.X(plant.point[0])}" y2="${v.Y(plant.point[2])}" stroke="${FAIL}" stroke-width="2" stroke-dasharray="5 3"/>${pick(plant.point, FAIL, 13)}` : '';
    const inner = `${cells}${solids}<circle cx="${v.X(p[0])}" cy="${v.Y(p[2])}" r="${A.ring.radius * v.px}" fill="none" stroke="${MUTED}" stroke-dasharray="3 4"/>${cands}${sight}${got.index >= 0 ? pick(got.point, BLUE, 9) : ''}<circle cx="${v.X(p[0])}" cy="${v.Y(p[2])}" r="6" fill="${INK}"/><rect x="${v.X(A.away[0]) - 5}" y="${v.Y(A.away[2]) - 5}" width="10" height="10" fill="${AMBER}"/>`;
    const same = got.index === want.index && got.reason === want.reason;
    const why = got.index < 0 ? ` ${NONE[got.reason].split(': ')[1].replace(/^./, (c) => c.toUpperCase())}.` : '';
    return view(v, inner, `Seed ${i}: player at (${p.map((x) => +x.toFixed(3)).join(', ')}). behave.pick returned ${said(got)}; the reference ${said(want)} ${pf(same)}. Planted <code>pick_skips_unseen</code> returned ${said(plant)}${plant.index !== want.index ? ' (red), which the player sees' : ', the same'}.${got.index >= 0 ? ` Of the green candidates the chosen one is farthest from the away point.` : why}`);
  };
  const legend = `<div class="legend">${Object.values(WHY).map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}<span><i style="background:${BLUE}"></i>behave.pick's choice</span><span><i style="background:${FAIL}"></i>planted choice</span><span><i style="background:${AMBER}"></i>away point (0.37, 0, 11.2)</span></div>`;
  panel('ac6-pick', 'AC6 · behave.pick on #183\'s 12 × 12 m level: 32 candidates on an 8 m ring, filtered to reachable then unseen; of those left, the one farthest from the away point wins',
    `<div class="row">${A.shown.map(scene).join('')}</div>${legend}`,
    [`At ${A.equal} of ${A.players.length} seeded player positions behave.pick's choice (index and reason) equals the brute-force reference's ${pf(A.equal === A.players.length)}; at ${A.got.filter((g) => g.index < 0).length} of them no candidate passes and both return none with the same reason: ${[1, 2].map((r) => `${A.got.filter((g) => g.index < 0 && g.reason === r).length} with reason ${r} (${NONE[r]})`).join(', ')}. The score is the distance from the away point (${A.away.join(', ')}), larger wins, ties to the lower index. Candidate colours are the reference's filter reasons in its order (on the graph and reachable within ${A.maxCost} m of path, then a ray from the eye ${A.eyeHeight} m up to the point lifted ${A.lift} m hits something).`,
      `Planted <code>pick_skips_unseen</code> differs from the reference at ${A.plantDiffer.length} positions, choosing a point the player sees at ${A.plantVisible.length} (seeds ${A.plantVisible.slice(0, 8).join(', ')}${A.plantVisible.length > 8 ? ', …' : ''}) ${pf(A.plantVisible.length === 0)}.`],
    'The chosen points are read from deep-show run\'s logic call (behave.pick asking physics.cast@1 on the level\'s world); the graph is the navigate tool\'s; the candidates\' reasons are the suite\'s brute-force reference (picks.ts). Top view, x right, z down; cells darker where higher; ring candidates outside the level are off the graph and fall outside the view. Not an app screen.');
}

if (S.ac7) {
  const A = S.ac7;
  const AG = ['#0969da', '#1a7f37', '#bc4c00', '#8250df', '#bf3989', '#1b7c83', '#9a6700', '#57606a'];
  const grid = (rows, label, from) => {
    const cw = 14, ch = 20, L = 120;
    let svg = '';
    for (let s = 0; s < A.slots; s++) {
      svg += `<text x="${L - 6}" y="${s * (ch + 3) + 14}" font-size="11" text-anchor="end">slot ${s}</text>`;
      rows.forEach((row, k) => { const a = row.indexOf(s); svg += `<rect x="${L + k * cw}" y="${s * (ch + 3)}" width="${cw - 1}" height="${ch}" fill="${a < 0 ? '#eaeef2' : AG[a]}"/>${a >= 0 ? `<text x="${L + k * cw + cw / 2 - 0.5}" y="${s * (ch + 3) + 14}" font-size="9" fill="white" text-anchor="middle">${a}</text>` : ''}`; });
    }
    for (let k = 0; k < rows.length; k += 10) svg += `<text x="${L + k * cw}" y="${A.slots * (ch + 3) + 12}" font-size="10" fill="${MUTED}">${from + k}</text>`;
    return `<figure><figcaption>${label}</figcaption><svg width="${L + rows.length * cw + 10}" height="${A.slots * (ch + 3) + 18}">${svg}</svg></figure>`;
  };
  const P = A.plant;
  const firstRow = P.first - P.from;
  const mark = (svg) => svg.replace('</svg>', `<rect x="${120 + firstRow * 14 - 1}" y="0" width="15" height="${A.slots * 23}" fill="none" stroke="${FAIL}" stroke-width="2"/></svg>`);
  const once = `<table><tr><th>read order of the 8 asks</th><th>behave.claim: holder of slot 0, 1, 2</th><th>claim_read_order: holder of slot 0, 1, 2</th></tr>${A.once.map((o) => `<tr><td>${o.order.join(' ')}</td><td>${[0, 1, 2].map((s) => o.held.indexOf(s)).join(', ')}</td><td>${[0, 1, 2].map((s) => o.plant.indexOf(s)).join(', ')}</td></tr>`).join('')}</table>`;
  const fall = `<table><tr><th>step</th>${[498, 499, 500, 501, 502].map((k) => `<th>${k}</th>`).join('')}</tr><tr><td>agent 5 holds</td>${[498, 499, 500, 501, 502].map((k) => `<td>${A.fall[k - A.fallFrom][5]}</td>`).join('')}</tr></table>`;
  const onceOk = A.once.every((o) => JSON.stringify([0, 1, 2].map((s) => o.held.indexOf(s)).sort()) === '[0,1,2]');
  panel('ac7-claim', 'AC7 · behave.claim: 8 agents asking for 3 slots, a holder whose alive flag falls, and holders that must not depend on read order',
    `<div class="row"><div><h3>8 asks for any slot in one step, read in three orders</h3>${once}</div><div><h3>Agent 5 holds slot 2; its alive flag falls at step 500</h3>${fall}</div></div>
    <h3>Seeded asks and releases, one read order against another, steps ${P.from}–${P.from + P.a.length - 1} (cell: the agent holding that slot)</h3>
    ${grid(P.ra, 'behave.claim (holders are the same in both read orders)', P.from)}${mark(grid(P.a, 'planted claim_read_order, read order A', P.from))}${mark(grid(P.b, 'planted claim_read_order, read order B', P.from))}`,
    [`One step of 8 asks: behave.claim gives the slots to agents 0, 1 and 2 in every read order ${pf(onceOk)}. Agent 5 holds slot 2 through step 499 and nothing at 500 and 501 ${pf(A.fall[499 - A.fallFrom][5] === 2 && A.fall[500 - A.fallFrom][5] === -1 && A.fall[501 - A.fallFrom][5] === -1)}.`,
      `Over ${n(A.steps)} seeded steps behave.claim's holders differ between the two read orders at ${A.order.differ} steps, and no slot ever has two holders (${A.order.doubled} steps) ${pf(A.order.differ === 0 && A.order.doubled === 0)}.`,
      `Planted <code>claim_read_order</code> grants a free slot to the first ask it reads: its holders differ between the read orders at ${n(P.differ)} of ${n(A.steps)} steps, first at step ${P.first} (red box) ${pf(P.differ === 0)}.`],
    SRC_BAKE);
}

if (S.ac8) {
  const A = S.ac8;
  const KIND = ['selector', 'sequence', 'parallel', 'guard', 'cooldown', 'wait', 'leaf'];
  const label = (nd) => (nd.kind === 'guard' ? `guard flag ${nd.arg}` : nd.kind === 'leaf' ? `leaf ${nd.arg}${nd.flags & 1 ? ' (needs seen)' : ''}` : nd.kind === 'wait' ? `wait ${nd.seconds} s` : nd.kind === 'cooldown' ? `cooldown ${nd.seconds} s` : nd.kind);
  const tree = (nodes, fails, title) => {
    const depth = new Map([[0, 0]]), parent = new Map();
    nodes.forEach((nd, i) => { for (let c = 0; c < nd.count; c++) { depth.set(nd.first + c, depth.get(i) + 1); parent.set(nd.first + c, i); } });
    const leaves = []; const walk = (i) => { const nd = nodes[i]; if (!nd.count) leaves.push(i); for (let c = 0; c < nd.count; c++) walk(nd.first + c); }; walk(0);
    const xs = new Map(); leaves.forEach((i, k) => xs.set(i, k));
    const place = (i) => { const nd = nodes[i]; if (!nd.count) return xs.get(i); const cs = Array.from({ length: nd.count }, (_, c) => place(nd.first + c)); const x = (Math.min(...cs) + Math.max(...cs)) / 2; xs.set(i, x); return x; };
    place(0);
    const BW = 112, BH = 34, GX = 124, GY = 66;
    const X = (i) => 10 + xs.get(i) * GX, Y = (i) => 10 + depth.get(i) * GY;
    let svg = '';
    for (const [c, p] of parent) svg += `<line x1="${X(p) + BW / 2}" y1="${Y(p) + BH}" x2="${X(c) + BW / 2}" y2="${Y(c)}" stroke="${SOLID}"/>`;
    nodes.forEach((nd, i) => { const bad = fails.includes(i); svg += `<rect x="${X(i)}" y="${Y(i)}" width="${BW}" height="${BH}" rx="5" fill="${bad ? '#ffebe9' : 'white'}" stroke="${bad ? FAIL : INK}" stroke-width="${bad ? 2.5 : 1}"/><text x="${X(i) + BW / 2}" y="${Y(i) + 14}" font-size="11" text-anchor="middle" fill="${MUTED}">node ${i}</text><text x="${X(i) + BW / 2}" y="${Y(i) + 27}" font-size="12" text-anchor="middle" fill="${bad ? FAIL : INK}">${esc(label(nd))}</text>`; });
    const w = 20 + leaves.length * GX, h = 20 + (Math.max(...depth.values()) + 1) * GY;
    return `<figure><figcaption>${title}</figcaption><svg width="${w}" height="${h}">${svg}</svg></figure>`;
  };
  const deadFails = A.dead.rule.fails.map((f) => f.node);
  const v = top([-1, 10, -3, 3], 52);
  const W = A.wall;
  const fire = (walled, r) => view(v, `${walled ? `<rect x="${v.X(W.pos[0] - W.half[0])}" y="${v.Y(W.pos[2] - W.half[2])}" width="${2 * W.half[0] * v.px}" height="${2 * W.half[2] * v.px}" fill="${INK}"/>` : ''}<line x1="${v.X(A.agent[0])}" y1="${v.Y(A.agent[2])}" x2="${v.X(A.target[0])}" y2="${v.Y(A.target[2])}" stroke="${r.verdict === 'FAIL' ? FAIL : PASS}" stroke-width="2.5" stroke-dasharray="6 4"/><circle cx="${v.X(A.agent[0])}" cy="${v.Y(A.agent[2])}" r="7" fill="${BLUE}"/><text x="${v.X(A.agent[0]) + 4}" y="${v.Y(A.agent[2]) - 10}" font-size="11">agent 0</text><circle cx="${v.X(A.target[0])}" cy="${v.Y(A.target[2])}" r="7" fill="${PLANT}"/><text x="${v.X(A.target[0]) - 20}" y="${v.Y(A.target[2]) - 10}" font-size="11">target 0</text>`,
    `${walled ? 'With the 3 m wall' : 'No wall'}: fire leaf (node ${A.fireNode}, needs seen) chosen at target 0 from step ${A.fireAt}: sense.agree ${verdict(r.verdict)}`, false);
  const failText = (fs, keys) => fs.slice(0, 3).map((f) => `{${keys.map((k) => `${k}: ${f[k]}`).join(', ')}}`).join(' ');
  panel('ac8-checks', 'AC8 · behave.reach fails a node no seeded run enters; sense.agree fails a seen-only leaf aimed at a target out of memory',
    `<div class="row">${tree(A.dead.nodes, deadFails, `${A.dead.nodes.length}-node tree, a guard on a flag nothing sets: behave.reach ${verdict(A.dead.rule.verdict)} over ${A.dead.rule.runs} runs`)}${tree(A.live.nodes, [], `${A.live.nodes.length}-node tree without it: behave.reach ${verdict(A.live.rule.verdict)} over ${A.live.rule.runs} runs`)}</div>
    <div class="row">${fire(true, A.walled)}${fire(false, A.open)}</div>`,
    [`behave.reach on the ${A.dead.nodes.length}-node tree: ${verdict(A.dead.rule.verdict)}, fails ${esc(failText(A.dead.rule.fails, ['tree', 'node']))} (red: node ${A.deadNode}, the dead guard, and node ${A.deadChild}, the leaf only it leads to). The ${A.live.nodes.length}-node tree without the guard: ${verdict(A.live.rule.verdict)}, ${A.live.rule.fails.length} fails. These are redraft A's trees; the first draft's reach test is retired in known-failures (its tree without the guard has a leaf behind a 0.5 s wait that a guard on a flag hashed true half the steps preempts, so no right program passes).`,
      `sense.agree with the wall: ${verdict(A.walled.verdict)}, ${A.walled.fails.length} fails, first ${esc(failText(A.walled.fails, ['agent', 'step', 'target', 'node']))}; with no wall: ${verdict(A.open.verdict)}, ${A.open.fails.length} fails.`],
    'Read from deep-logic judge replies (rules behave.reach and sense.agree) on the blind suite\'s fixture pieces; the trees are the fixtures\' own bt.tree@1 nodes. Not an app screen.');
}

const css = `body{margin:0;font:14px/1.45 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:${INK};background:white}section{display:block;padding:18px 22px;width:fit-content}h2{font-size:16px;margin:0 0 10px;max-width:1100px}h3{font-size:13px;margin:8px 0 4px;font-weight:600}.notes p{margin:6px 0;max-width:1060px;font-size:13px}.src{color:${MUTED};font-size:11px;max-width:1060px}figure{margin:0 0 8px}figcaption{font-size:13px;margin-bottom:4px;max-width:620px}.row{display:flex;gap:18px;align-items:flex-start}.legend{display:flex;flex-wrap:wrap;gap:14px;font-size:12px;color:${MUTED};margin:2px 0 6px}.legend i{display:inline-block;width:14px;height:8px;margin-right:5px;vertical-align:middle}code{font-size:12px}table{border-collapse:collapse;font-size:12px;margin:4px 0}td,th{border:1px solid #d0d7de;padding:3px 8px;text-align:left}`;

async function shoot(html, prefix) {
  const file = join(outDir, `${prefix}.html`);
  writeFileSync(file, html);
  const page = await openOffline(file);
  await page.page.setViewportSize({ width: 2600, height: 1800 });
  await page.page.addStyleTag({ content: 'body{zoom:2}' });
  for (const el of await page.page.$$('section')) { const id = await el.getAttribute('id'); await page.page.screenshot({ path: join(outDir, `${id}.png`), clip: await el.boundingBox(), fullPage: true, timeout: 120000 }); console.log(`${id}.png`); }
  await page.close();
}

const pngsIn = (d) => (existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.png')).sort().map((f) => join(d, f)) : []);
const LEAF = { 3: 'chase', 4: 'patrol to x 4', 5: 'patrol to x 1', '-1': 'none' };
const readout = (a, track) => {
  const keys = track.filter((e) => Math.round(e.t / (705_600_000 / 60)) <= a.k).map((e) => `${e.control} (step ${Math.round(e.t / (705_600_000 / 60))})`);
  return `<table class="ro"><tr><td>step</td><td><b>${a.k}</b> (${(a.k / 60).toFixed(2)} s)</td></tr><tr><td>keys pressed</td><td>${keys.join(', ') || 'none'}</td></tr><tr><td>guard (gx, gz)</td><td>(${a.gx.toFixed(3)}, ${a.gz.toFixed(3)})</td></tr><tr><td>intruder ix</td><td>${a.ix.toFixed(3)}</td></tr><tr><td>seen</td><td>${a.seen ? `<b style="color:${PASS}">1</b>` : '0'}</td></tr><tr><td>memory age</td><td>${a.age}</td></tr><tr><td>heard age</td><td>${a.heard}</td></tr><tr><td>leaf</td><td>${a.leaf} (${LEAF[a.leaf] ?? '?'})</td></tr><tr><td>won</td><td>${a.won ? `<b style="color:${PASS}">1</b>` : '0'}</td></tr></table>`;
};

if (S.app && wanted('app-guard')) {
  const A = S.app;
  const film = pngsIn(join(ran, 'app', 'film'));
  if (film.length < A.arrays.length) throw Error(`app/film holds ${film.length} frames, not ${A.arrays.length}`);
  const stills = A.stills.map((k) => ({ k, png: film[k], a: A.arrays[k] }));
  const what = ['patrolling before Go', 'intruder walking in, unseen', 'just after the noise: heard, chasing toward it', 'seen and chasing', 'caught: won'];
  const cards = stills.map((s, i) => `<div class="card"><img src="data:image/png;base64,${readFileSync(s.png).toString('base64')}" width="640"><div class="cap"><b>${esc(what[i] ?? '')}</b>${readout(s.a, A.bot.track)}</div></div>`).join('');
  const steps = A.arrays.length;
  const goal = A.arrays.findIndex((a) => a.won === 1);
  const timeline = bands([
    { label: 'leaf', spans: runsOf(A.arrays.map((a) => a.leaf), (l) => l).map((r) => ({ from: r.from, to: r.to, colour: r.key === 3 ? FAIL : r.key === 4 ? BLUE : r.key === 5 ? '#54aeff' : '#d0d7de' })) },
    { label: 'seen', spans: runsOf(A.arrays.map((a) => a.seen), (x) => x).filter((r) => r.key).map((r) => ({ from: r.from, to: r.to, colour: PASS })) },
    { label: 'memory (age ≥ 0)', spans: runsOf(A.arrays.map((a) => a.age >= 0), (x) => x).filter((r) => r.key).map((r) => ({ from: r.from, to: r.to, colour: PURPLE })) },
    { label: 'heard (age ≥ 0)', spans: runsOf(A.arrays.map((a) => a.heard >= 0), (x) => x).filter((r) => r.key).map((r) => ({ from: r.from, to: r.to, colour: AMBER })) },
    { label: 'won', spans: runsOf(A.arrays.map((a) => a.won), (x) => x).filter((r) => r.key).map((r) => ({ from: r.from, to: r.to, colour: INK })) },
  ], { x: [0, steps], ticks: [0, 60, 120, 180, 240, 300], xl: 'step (60 Hz)', rowH: 18, left: 140, w: 1300,
    vlines: [...A.bot.track.map((e) => ({ x: Math.round(e.t / (705_600_000 / 60)), label: `${e.control} pressed`, colour: MUTED })), ...A.stills.map((k) => ({ x: k, label: '', colour: SOLID }))],
    legend: [[FAIL, 'leaf 3 chase'], [BLUE, 'leaf 4 patrol to x 4'], ['#54aeff', 'leaf 5 patrol to x 1']] });
  const pos = chart(1300, 220, [0, steps], [0, 10], [{ name: 'guard x (gx)', colour: BLUE, pts: A.arrays.map((a) => [a.k, a.gx]) }, { name: 'guard z (gz)', colour: '#54aeff', pts: A.arrays.map((a) => [a.k, a.gz]), dash: '5 3' }, { name: 'intruder x (ix; its z is 3)', colour: INK, pts: A.arrays.map((a) => [a.k, a.ix]) }],
    { xl: 'step', yl: 'm', marks: [...(goal >= 0 ? [{ x: goal, label: `won at step ${goal}`, colour: PASS }] : [])] });
  sections.push(`<section id="app-guard"><h2>The real app: deep-show's export of the gallery example ${esc(A.name)} ("${esc(A.title)}") on its bot's own track</h2><div class="grid">${cards}</div>${timeline}${pos}<div class="notes"><p>Each picture is a still written by <code>deep-show run</code>'s <code>export</code> (codec png_seq, ${A.big.join(' × ')}, the document's ${A.size.join(' × ')} at 4×) after <code>deep_show</code> presented the gallery document, on the input track its bot (policy <code>${esc(JSON.stringify(A.policy.policy))}</code>) recorded in a corpus run of this example alone: bot ${verdict(A.bot.verdict)}, goal <code>${esc(A.bot.goal)}</code> reached at step ${esc(A.bot.step)}. The readout beside each is the logic item's own arrays at that step, from the app's logic call on the same track. Guard: the blue square (half-transparent, opaque while it sees); intruder: the dark square, on the upper grey strip (its way in); the lower grey strip is the patrol; the box at top right lights when caught. The film's frame k is drawn at time k/60 s, the state after step k.</p></div><p class="src">Pixels: deep-show's own renderer. Readouts and timelines: drawn from the app's logic call arrays.</p></section>`);
}

if (sections.length) await shoot(`<!doctype html><meta charset="utf-8"><style>${css}.grid{display:grid;grid-template-columns:repeat(2,auto);gap:14px}.card{display:flex;gap:10px;align-items:flex-start}.card img{border:1px solid #d0d7de;image-rendering:pixelated}.cap{font-size:12px;width:300px}.ro td{padding:1px 6px}</style>${sections.join('')}`, 'pages');

if (S.app && wanted('guard.mp4')) {
  const A = S.app;
  const film = pngsIn(join(ran, 'app', 'film'));
  if (!film.length) throw Error('no film frames under app/film');
  const html = `<!doctype html><meta charset="utf-8"><style>${css}body{padding:12px 16px}.wrap{display:flex;gap:16px;align-items:flex-start}img{border:1px solid #d0d7de}#ro{font-size:14px;width:330px}#ro td{padding:2px 8px}h2{font-size:15px}</style><h2>deep-show export of ${esc(A.name)} on its bot's track, one frame a step (real frames, left); the logic item's arrays at that step (right, outside the app frame)</h2><div class="wrap"><img id="f" width="1280" height="720"><div id="ro"></div></div><script>const A=${JSON.stringify(A.arrays)};const T=${JSON.stringify(A.bot.track)};const L=${JSON.stringify(LEAF)};
window.show=(i,src)=>new Promise((res,rej)=>{const a=A[Math.min(i,A.length-1)];const k=T.filter(e=>Math.round(e.t/11760000)<=a.k).map(e=>e.control+' (step '+Math.round(e.t/11760000)+')').join(', ')||'none';document.getElementById('ro').innerHTML='<table><tr><td>step</td><td><b>'+a.k+'</b> ('+(a.k/60).toFixed(2)+' s)</td></tr><tr><td>keys pressed</td><td>'+k+'</td></tr><tr><td>guard (gx, gz)</td><td>('+a.gx.toFixed(3)+', '+a.gz.toFixed(3)+')</td></tr><tr><td>intruder ix</td><td>'+a.ix.toFixed(3)+'</td></tr><tr><td>seen</td><td>'+(a.seen?'<b style=color:${PASS}>1</b>':'0')+'</td></tr><tr><td>memory age</td><td>'+a.age+'</td></tr><tr><td>heard age</td><td>'+a.heard+'</td></tr><tr><td>leaf</td><td>'+a.leaf+' ('+(L[a.leaf]||'?')+')</td></tr><tr><td>won</td><td>'+(a.won?'<b style=color:${PASS}>1</b>':'0')+'</td></tr></table>';const img=document.getElementById('f');img.onload=()=>res(1);img.onerror=()=>rej(Error('frame '+i));img.src=src;});</script>`;
  const file = join(outDir, 'film.html');
  writeFileSync(file, html);
  const page = await openOffline(file);
  await page.page.setViewportSize({ width: 1680, height: 800 });
  const frames = mkdtempSync(join(outDir, 'frames-'));
  const order = [...Array.from({ length: film.length }, (_, i) => i), ...Array(60).fill(film.length - 1)];
  for (const [k, i] of order.entries()) {
    await page.page.evaluate(`window.show(${i}, 'data:image/png;base64,${readFileSync(film[i]).toString('base64')}')`);
    await page.page.screenshot({ path: join(frames, `${String(k).padStart(5, '0')}.png`) });
  }
  await page.close();
  const mp4 = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', '60', '-i', join(frames, '%05d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', join(outDir, 'guard.mp4')], { encoding: 'utf8' });
  if (mp4.status !== 0) throw Error(`ffmpeg: ${mp4.stderr}`);
  rmSync(frames, { recursive: true, force: true });
  console.log('guard.mp4');
}
