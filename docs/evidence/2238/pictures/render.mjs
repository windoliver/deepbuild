import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

const [, , scenesPath, outDir] = process.argv;
const S = JSON.parse(readFileSync(scenesPath, 'utf8'));
mkdirSync(outDir, { recursive: true });

const INK = '#1f2328', MUTED = '#59636e', PASS = '#1a7f37', FAIL = '#cf222e', BLUE = '#0969da', VIOLET = '#8250df', AMBER = '#bf8700', TILE = '#afb8c1', TILE2 = '#d0d7de', GRID = '#eaeef2', HOT = '#ffd8b5';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const STRIP = 200, W = 1500, RATE = 120, HALF = 0.25;
const font = 'font-family="Helvetica"';
const text = (x, y, s, fill = INK, size = 16, anchor = 'start', weight = 'normal') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}" ${font}>${esc(s)}</text>`;
const sec = (k) => (k / RATE).toFixed(3);
const SIDE = {
  base: ['merge base 154fa80ff2 (before)', FAIL, ''],
  shipped: ['this branch (after)', PASS, ''],
  seam_separate_colliders: ['planted seam_separate_colliders', AMBER, '7 5'],
  seam_compound_box_parts: ['planted seam_compound_box_parts', VIOLET, '3 4'],
  seam_edges_untreated: ['planted seam_edges_untreated', AMBER, '7 5'],
  seam_up_normal_everywhere: ['planted seam_up_normal_everywhere', AMBER, '7 5'],
  seam_lint_one_body: ['planted seam_lint_one_body', AMBER, '7 5'],
  seam_contacts_name_first_part: ['planted seam_contacts_name_first_part', AMBER, '7 5'],
};

function page(h, body, caption) {
  const lines = caption.map((t, i) => text(24, h + 34 + i * 26, t, i ? MUTED : INK, 18)).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h + STRIP}" viewBox="0 0 ${W} ${h + STRIP}"><rect width="${W}" height="${h + STRIP}" fill="#fff"/>${body}<rect y="${h}" width="${W}" height="${STRIP}" fill="#f6f8fa"/><line x1="0" x2="${W}" y1="${h}" y2="${h}" stroke="#d0d7de"/>${lines}</svg>`;
}
function toPng(svgPath, side) {
  execFileSync('qlmanage', ['-t', '-s', String(side), '-o', outDir, svgPath], { stdio: 'ignore' });
}
function png(name, svg, h) {
  const svgPath = `${outDir}/${name}.svg`;
  writeFileSync(svgPath, svg.replace(/width="1500" height="(\d+)" viewBox="0 0 1500 (\d+)"/, (_, a) => `width="${Math.max(W, +a)}" height="${Math.max(W, +a)}" viewBox="0 0 ${Math.max(W, +a)} ${Math.max(W, +a)}"`));
  toPng(svgPath, 2 * Math.max(W, h + STRIP));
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
const fell = (q) => q[1] < -0.3;
const legend = (x, y, items) => items.map(([col, s, dash], i) => `<line x1="${x}" x2="${x + 26}" y1="${y + i * 24 - 5}" y2="${y + i * 24 - 5}" stroke="${col}" stroke-width="4" ${dash ? `stroke-dasharray="${dash}"` : ''}/>${text(x + 34, y + i * 24, s, INK, 14)}`).join('');

function floorShapes(v, floor, from, to, raised = {}) {
  if (floor === 'tiles') {
    let s = '';
    for (let i = Math.max(0, Math.floor(from) + 1); i < Math.min(40, Math.ceil(to) + 1); i += 1) {
      const up = raised[i] ?? 0;
      s += v.rect(i - 1, -0.2 + up, i, up, i % 2 ? TILE : TILE2, `stroke="#fff" stroke-width="1.5"`);
    }
    return s;
  }
  const fill = floor === 'slab' ? TILE : '#c8d1da';
  let s = v.rect(Math.max(-1, from), floor === 'slab' ? -0.2 : -0.06, Math.min(39, to), 0, fill);
  if (floor !== 'slab') for (let i = Math.max(-1, Math.ceil(from)); i <= Math.min(39, to); i += 1) s += `<line x1="${v.X(i)}" x2="${v.X(i)}" y1="${v.Y(0)}" y2="${v.Y(-0.06)}" stroke="#fff" stroke-width="1.5"/>`;
  return s;
}

function firstOff(st, ref) {
  return st.findIndex((q, k) => Math.abs(q[2] - 5) > 0.005 || Math.abs(q[1] - ref[k][1]) > 0.0005);
}

function slidePage(name, floor, title, criterion) {
  const all = S.slides[floor], ref = S.slides.slab.shipped;
  const sides = Object.keys(all);
  const n = ref.length - 1, T = n / RATE;
  const lane = 92;
  const strip = sides.map((side, i) => {
    const st = all[side], v = view(-1, 21, -0.3, 0.6, 30, 82 + i * lane, W - 60, lane - 30);
    const end = st[n], k = firstOff(st, ref), down = st.findIndex(fell);
    const ghost = (q, op) => v.rect(q[0] - HALF, q[1] - HALF, q[0] + HALF, q[1] + HALF, SIDE[side][1], `fill-opacity="${op}"`);
    const marks = [0, 120, 240, 360].map((j) => ghost(st[j], 0.25)).join('');
    const note = k >= 0 ? `first off at step ${k} (x ${st[k][0].toFixed(2)} m); at 4 s x ${end[0].toFixed(2)} m${down >= 0 ? `, fallen through the floor since step ${down} (y ${end[1].toFixed(1)} m at 4 s)` : ''}` : `never off; at 4 s x ${end[0].toFixed(3)} m`;
    return v.wrap(floorShapes(v, floor, -1, 21) + marks + ghost(end, 0.95)) + text(40, 74 + i * lane, `${SIDE[side][0]}: ${note}`, SIDE[side][1], 14, 'start', 'bold');
  }).join('');
  const top = 80 + sides.length * lane;
  const span = Math.max(...sides.map((s) => all[s][n][0]));
  const a = chart(0, T, -1, 21, 70, top + 30, 420, 300, [0, 1, 2, 3, 4], [0, 5, 10, 15, 20], 'time, s', 'x of the box, m');
  const b = chart(0, T, -2, 7, 560, top + 30, 420, 300, [0, 1, 2, 3, 4], [-2, 0, 2, 4, 5, 6], 'time, s', 'speed along x, m/s (5 ± 0.1% passes)');
  const c = chart(0, T, -40, 40, 1050, top + 30, 420, 300, [0, 1, 2, 3, 4], [-40, -20, 0, 20, 40], 'time, s', 'height − one-box height, mm (clipped at ±40)');
  const ln = (ch, f) => sides.map((s) => ch.line(all[s].map((q, k) => [k / RATE, f(q, k)]), SIDE[s][1], s === 'shipped' ? 3.5 : 2.2, SIDE[s][2])).join('');
  const charts = a.grid + b.grid + c.grid
    + `<rect x="${b.X(0)}" y="${b.Y(5.005)}" width="${b.X(T) - b.X(0)}" height="${Math.max(2, b.Y(4.995) - b.Y(5.005))}" fill="${PASS}" fill-opacity="0.25"/>`
    + ln(a, (q) => q[0]) + ln(b, (q) => q[2]) + ln(c, (q, k) => (q[1] - ref[k][1]) * 1000)
    + `<rect x="${b.X(1.55)}" y="${b.Y(4.55)}" width="${b.X(3.95) - b.X(1.55)}" height="${24 * sides.length + 8}" fill="#fff" fill-opacity="0.9"/>`
    + legend(b.X(1.65), b.Y(4.55) + 20, sides.map((s) => [SIDE[s][1], SIDE[s][0], SIDE[s][2]]));
  const h = top + 400;
  const sh = all.shipped, worstV = Math.max(...sh.slice(1).map((q) => Math.abs(q[2] - 5))), worstY = Math.max(...sh.map((q, k) => Math.abs(q[1] - ref[k][1])));
  const base = all.base, kb = firstOff(base, ref);
  png(name, page(h, text(24, 36, title, INK, 19, 'start', 'bold') + strip + charts, [
    `${criterion}: after, the box holds 5 m/s within ${(worstV * 1000).toFixed(4)} mm/s and its height within ${(worstY * 1000).toFixed(4)} mm of the one-box run at all ${n + 1} states, and moves ${(sh[n][0] - sh[0][0]).toFixed(4)} m in 4 s (20 ± 0.005).`,
    `before (merge base), it first catches at step ${kb} (${(base[kb][2]).toFixed(2)} m/s, ${((base[kb][1] - ref[kb][1]) * 1000).toFixed(1)} mm high) and is at x ${base[n][0].toFixed(2)} m after 4 s. ${sides.filter((s) => s.startsWith('seam_')).map((s) => `${s}: off at step ${firstOff(all[s], ref)}`).join('; ')}.`,
    ...(sides.includes('seam_separate_colliders') || sides.includes('seam_edges_untreated') ? ['The planted build that undoes the fix retraces the merge base step for step, so its line lies on the red one.'] : []),
    'Side view, 1:1 in x and y; faint boxes at 0, 1, 2, 3 s, solid at 4 s. Drawn from deep-physics release bakes of the blind suite\'s own worlds (tests/acceptance/2238).',
  ]), h);
  return span;
}

function raised() {
  const R = S.raised, sides = ['base', 'shipped', 'seam_up_normal_everywhere'], n = R.shipped.box.length - 1;
  const lane = 150;
  const strip = sides.map((side, i) => {
    const st = R[side].box, v = view(-1, 13.5, -0.35, 0.95, 30, 60 + i * lane, 900, lane - 20);
    const far = st.reduce((m, q, k) => (q[0] > st[m][0] ? k : m), 0);
    const shown = st[far][0] > 13.5 ? st.reduce((m, q, k) => (q[1] > st[m][1] ? k : m), 0) : far;
    const hit = R[side].hits.find((h) => (h.a === 'floor' && h.aUse === 11) || (h.b === 'floor' && h.bUse === 11));
    const box = (q, op) => v.rect(q[0] - HALF, q[1] - HALF, q[0] + HALF, q[1] + HALF, SIDE[side][1], `fill-opacity="${op}"`);
    const path = `<polyline points="${st.map((q) => `${v.X(q[0]).toFixed(1)},${v.Y(q[1]).toFixed(1)}`).join(' ')}" fill="none" stroke="${SIDE[side][1]}" stroke-width="1.5" stroke-dasharray="4 4"/>`;
    const line978 = `<line x1="${v.X(9.78)}" x2="${v.X(9.78)}" y1="${v.Y(0.9)}" y2="${v.Y(0)}" stroke="${INK}" stroke-dasharray="3 3"/>`;
    const label = `${SIDE[side][0]}: farthest centre x ${st[far][0].toFixed(3)} m at step ${far}; hit on floor/11: ${hit ? `step ${hit.step} (${sec(hit.step)} s)` : 'none'}`;
    const away = shown !== far ? text(v.X(-0.9), v.Y(0.8), `box drawn at its highest (step ${shown}); it rides on to x ${st[far][0].toFixed(1)} m by 4 s →`, SIDE[side][1], 13) : '';
    return v.wrap(floorShapes(v, 'tiles', -1, 13.5, { 11: 0.3 }) + text(v.X(10.5), v.Y(-0.29), 'tile 11 (+0.30 m)', INK, 13, 'middle') + line978 + path + box(st[shown], 0.9) + away)
      + text(950, 60 + i * lane + 30, SIDE[side][0], SIDE[side][1], 15, 'start', 'bold') + text(950, 60 + i * lane + 54, label.split(': ').slice(1).join(': ').split('; ')[0], INK, 14) + text(950, 60 + i * lane + 76, `hit on floor/11: ${hit ? `step ${hit.step} (${sec(hit.step)} s)` : 'none'}`, hit ? INK : FAIL, 14);
  }).join('');
  const h = 80 + sides.length * lane - 26;
  const sh = R.shipped.box, hit = R.shipped.hits.find((x) => x.bUse === 11 || x.aUse === 11);
  const far = Math.max(...sh.map((q) => q[0])), pk = R.seam_up_normal_everywhere.box.findIndex((q) => q[0] > 9.78);
  png('ac3-raised-tile', page(h, text(24, 36, 'AC3: a step is not a seam: tile 11 raised 0.30 m still stops the box (side view, dotted line at x = 9.78 m)', INK, 19, 'start', 'bold') + strip, [
    `after: the hit naming floor/11 is written at step ${hit.step} (${sec(hit.step)} s; 1.95 s is step 234, within one step), and the centre's farthest x is ${far.toFixed(4)} m (≤ 9.75 + 0.03).`,
    `planted seam_up_normal_everywhere rides over the tile: the centre passes 9.78 m at step ${pk}.`,
    `before (merge base), the box catches on the flat tiles and stops near x ${Math.max(...R.base.box.map((q) => q[0])).toFixed(2)} m, never reaching tile 11.`,
    'Drawn from deep-physics release bakes of the blind suite\'s ac3 world; the dashed line is the box centre\'s path.',
  ]), h + 26);
}

function lint() {
  const L = S.lint, rowsOf = ['shipped', 'seam_lint_one_body', 'base'];
  const worlds = [['two', 'two static bodies, tops at y = 0'], ['one', 'the same boxes as two uses of one body'], ['stepped', 'two bodies, tops 5 cm apart']];
  const cw = 470, rh = 210;
  let body = worlds.map(([, t], j) => text(30 + j * cw + 10, 70, t, INK, 15, 'start', 'bold')).join('');
  rowsOf.forEach((side, i) => {
    body += text(30, 104 + i * rh, SIDE[side][0], SIDE[side][1], 15, 'start', 'bold');
    worlds.forEach(([w], j) => {
      const left = 30 + j * cw, top = 116 + i * rh;
      const v = view(-0.3, 2.3, -0.8, 0.8, left + 10, top + 6, 220, 140);
      const seams = (L[side][w].issues ?? []).filter((x) => x.code === 'physics.seam');
      const tone = w === 'two' ? ['#b6e3ff', '#ffd8b5'] : w === 'one' ? ['#b6e3ff', '#b6e3ff'] : ['#b6e3ff', '#d8b9ff'];
      body += `<rect x="${left}" y="${top}" width="${cw - 20}" height="${rh - 40}" fill="none" stroke="#d0d7de"/>`
        + v.rect(0, -0.5, 1, 0.5, tone[0], 'stroke="#57606a"') + v.rect(1, -0.5, 2, 0.5, tone[1], 'stroke="#57606a"')
        + text(v.X(0.5), v.Y(0.62), w === 'one' ? 'pair/0' : 'left/0', MUTED, 12, 'middle') + text(v.X(1.5), v.Y(0.62), w === 'one' ? 'pair/1' : w === 'stepped' ? 'right/0 (+5 cm)' : 'right/0', MUTED, 12, 'middle');
      for (const s of seams) {
        const [p, q] = s.edge;
        body += `<line x1="${v.X(p[0])}" y1="${v.Y(-p[2])}" x2="${v.X(q[0])}" y2="${v.Y(-q[2])}" stroke="${FAIL}" stroke-width="5"/>`;
      }
      const say = seams.length
        ? seams.map((s) => [`physics.seam (${s.severity})`, `uses ${s.uses.map((u) => `${u.body}/${u.index}`).join(' + ')}`, `edge (${s.edge[0].join(', ')}) → (${s.edge[1].join(', ')})`]).flat()
        : ['no physics.seam issue', `check ok: ${L[side][w].ok}`];
      const want = w === 'two' ? 1 : 0, good = seams.length === want;
      say.forEach((t, k) => { body += text(left + 245, top + 30 + k * 22, t, k === 0 ? (good ? PASS : FAIL) : INK, 13); });
      body += text(left + 245, top + 30 + say.length * 22 + 6, good ? `as the criterion wants (${want})` : `the criterion wants ${want}`, good ? PASS : FAIL, 13, 'start', 'bold');
    });
  });
  const s = L.shipped.two.issues.find((x) => x.code === 'physics.seam');
  const h = 110 + rowsOf.length * rh;
  png('ac4-seam-lint', page(h, text(24, 36, 'AC4: physics.seam at check, three worlds (top view, x right, z up; the red line is the edge the issue names)', INK, 19, 'start', 'bold') + body, [
    `after: two bodies raise one physics.seam naming ${s.uses.map((u) => `${u.body}/${u.index}`).join(' and ')} and the edge (${s.edge[0].join(', ')}) → (${s.edge[1].join(', ')}); one body and the 5 cm step raise none.`,
    `its fix: "${s.fix}"`,
    'planted seam_lint_one_body compares only uses of one body and stays silent on the first world; the merge base has no such lint.',
    'Drawn from deep-physics check replies to the blind suite\'s three ac4 worlds.',
  ]), h);
}

function names() {
  const N = S.names, sides = ['shipped', 'seam_contacts_name_first_part', 'base'];
  const lane = 190;
  let body = '';
  sides.forEach((side, i) => {
    const D = N[side], v = view(12.5, 19.5, -0.3, 1.6, 30, 60 + i * lane, 640, lane - 20);
    const row = D.rows.find((r) => r.a === 'ball' || r.b === 'ball');
    const use = row ? (row.a === 'floor' ? row.aUse : row.bUse) : null;
    const at = row ? D.ball[row.step] : D.ball.at(-1);
    let tiles = '';
    for (let t = 14; t <= 20; t += 1) tiles += v.rect(t - 1, -0.2, t, 0, t === 16 ? '#8ddb8c' : t % 2 ? TILE : TILE2, 'stroke="#fff" stroke-width="1.5"') + text(v.X(t - 0.5), v.Y(-0.2) + 16, `use ${t}`, t === 16 ? PASS : MUTED, 12, 'middle');
    const ball = `<circle cx="${v.X(at[0])}" cy="${v.Y(at[1])}" r="${0.25 * v.k}" fill="${SIDE[side][1]}" fill-opacity="0.85"/>`;
    const ray = `<line x1="${v.X(15.5)}" x2="${v.X(15.5)}" y1="${v.Y(0.5)}" y2="${v.Y(0)}" stroke="${INK}" stroke-width="2" stroke-dasharray="4 3"/><circle cx="${v.X(15.5)}" cy="${v.Y(0)}" r="4" fill="${INK}"/>`;
    const uses = Array.isArray(D.ray.uses) ? `uses ${D.ray.uses.map((u) => `${u.body}/${u.index}`).join(', ')}` : 'no uses field';
    const lines = [
      [SIDE[side][0], SIDE[side][1], 'bold'],
      [row ? `contact_begin at step ${row.step}: ${row.a}${row.aUse === null ? '' : `/${row.aUse}`} + ${row.b}${row.bUse === null ? '' : `/${row.bUse}`}` : 'no contact_begin', use === 16 ? PASS : FAIL, 'normal'],
      [`ray down at x 15.5: ids ${JSON.stringify(D.ray.ids ?? null)}, ${uses}`, Array.isArray(D.ray.uses) && D.ray.uses[0]?.index === 16 ? PASS : FAIL, 'normal'],
    ];
    body += tiles + ray + ball + lines.map(([t, c, wgt], k) => text(700, 60 + i * lane + 40 + k * 26, t, c, k ? 14 : 15, 'start', wgt)).join('');
  });
  const h = 70 + sides.length * lane;
  const sh = N.shipped, row = sh.rows.find((r) => r.a === 'ball' || r.b === 'ball');
  png('ac5-names', page(h, text(24, 36, 'AC5: a ball dropped on the 17th tile (shape use 16, green; tiles labelled by use) and a ray straight down at its centre', INK, 19, 'start', 'bold') + body, [
    `after: the floor is one compound, and the contact_begin at step ${row.step} names floor/16; the ray's result names ${sh.ray.uses.map((u) => `${u.body}/${u.index}`).join(', ')} nearest first.`,
    'planted seam_contacts_name_first_part names floor/0 for the same contact. The merge base names floor/16 (separate colliders) but its ray result has no uses.',
    'Drawn from deep-physics release bakes and physics.query replies of tests/acceptance/2238/ac5-names.test.ts\'s world; the ball is shown at its contact_begin step.',
  ]), h);
}

function hashes() {
  const H = S.hashes;
  const same = H.firstDiffering < 0 && H.count === H.baseCount;
  const body = text(24, 36, 'AC6: a world of one-use static bodies (ground, post, ramp, four single tiles) and three dynamic bodies, 240 steps', INK, 19, 'start', 'bold')
    + text(40, 90, `step hashes: ${H.count} on this branch, ${H.baseCount} at the merge base; first difference: ${H.firstDiffering < 0 ? 'none' : `step ${H.firstDiffering}`}`, same ? PASS : FAIL, 18, 'start', 'bold')
    + text(40, 130, 'built state', MUTED, 15) + text(200, 130, `this branch ${H.first[0]}`, INK, 15) + text(560, 130, `merge base ${H.first[1]}`, INK, 15)
    + text(40, 160, 'step 240', MUTED, 15) + text(200, 160, `this branch ${H.last[0]}`, INK, 15) + text(560, 160, `merge base ${H.last[1]}`, INK, 15);
  png('ac6-hashes', page(190, body, [
    same ? 'after: byte-identical to the merge base 154fa80ff2 at every step, so a world with nothing to join steps as before.' : 'the hashes differ from the merge base.',
    'Drawn from deep-physics release bakes of tests/acceptance/2238/ac6-merge-base-hashes.test.ts\'s world on both binaries.',
  ]), 190);
}

function video() {
  const frames = `${outDir}/frames`;
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  const lanes = [
    ['tiles', 'base', '40 box tiles, merge base (before)'], ['tiles', 'shipped', '40 box tiles, this branch (after)'],
    ['mesh', 'base', '160-triangle mesh, merge base'], ['mesh', 'shipped', '160-triangle mesh, this branch'],
    ['heightfield', 'base', '41 × 3 height field, merge base'], ['heightfield', 'shipped', '41 × 3 height field, this branch'],
  ];
  const lane = 92, H = 60 + lanes.length * lane + 130, made = [];
  const n = S.slides.tiles.shipped.length - 1;
  for (let k = 0; k <= n; k += 2) {
    let body = text(24, 36, `A box sliding at 5 m/s over flat floors (side view, 1:1, half speed), t = ${sec(k)} s, step ${k}`, INK, 20, 'start', 'bold');
    lanes.forEach(([floor, side, title], i) => {
      const st = S.slides[floor][side], q = st[k], v = view(-1, 21, -0.4, 0.6, 20, 50 + i * lane, W - 40, lane - 8);
      const down = fell(q) ? ` — fallen through the floor, y ${q[1].toFixed(2)} m` : '';
      body += v.wrap(floorShapes(v, floor, -1, 21) + v.rect(q[0] - HALF, q[1] - HALF, q[0] + HALF, q[1] + HALF, SIDE[side][1], 'fill-opacity="0.9"'))
        + text(30, 50 + i * lane + 18, `${title}: x ${q[0].toFixed(2)} m, ${q[2].toFixed(2)} m/s${down}`, SIDE[side][1], 15, 'start', 'bold');
    });
    const R = S.raised, top = 60 + lanes.length * lane;
    [['shipped', 'raised tile, this branch'], ['seam_up_normal_everywhere', 'raised tile, planted up normal']].forEach(([side, title], i) => {
      const q = R[side].box[k], v = view(5, 15, -0.4, 0.9, 20 + i * 740, top + 24, 720, 104);
      body += v.wrap(floorShapes(v, 'tiles', 5, 15, { 11: 0.3 }) + v.rect(q[0] - HALF, q[1] - HALF, q[0] + HALF, q[1] + HALF, SIDE[side][1], 'fill-opacity="0.9"'))
        + text(30 + i * 740, top + 18, `${title}: x ${q[0].toFixed(2)} m`, SIDE[side][1], 15, 'start', 'bold');
    });
    const name = `f${String(made.length).padStart(4, '0')}`;
    writeFileSync(`${frames}/${name}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}"><rect width="${W}" height="${W}" fill="#fff"/>${body}</svg>`);
    made.push(name);
  }
  for (let i = 0; i < made.length; i += 60) execFileSync('qlmanage', ['-t', '-s', String(W), '-o', frames, ...made.slice(i, i + 60).map((f) => `${frames}/${f}.svg`)], { stdio: 'ignore' });
  for (const f of made) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${frames}/${f}.svg.png`, '-vf', `crop=${W}:${H}:0:0,pad=${W}:${H + (H % 2)}:0:0:white`, `${frames}/${f}.png`]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', `${frames}/f%04d.png`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '26', '-f', 'mp4', `${outDir}/seams.mp4.part`]);
  renameSync(`${outDir}/seams.mp4.part`, `${outDir}/seams.mp4`);
  rmSync(frames, { recursive: true, force: true });
}

slidePage('ac1-tiles', 'tiles', 'AC1: a box slides at 5 m/s over 40 box tiles on one static body (each lane: one run, side view)', 'AC1');
slidePage('ac2-mesh', 'mesh', 'AC2: the same box over a flat mesh of 160 triangles', 'AC2 mesh');
slidePage('ac2-heightfield', 'heightfield', 'AC2: the same box over a flat 41 × 3 height field', 'AC2 height field');
raised();
lint();
names();
hashes();
video();
console.log('ac1-tiles ac2-mesh ac2-heightfield ac3-raised-tile ac4-seam-lint ac5-names ac6-hashes seams.mp4');
