import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { openOffline } from '../../../../tests/acceptance/49/browser.ts';

const [, , scenesPath, outDir] = process.argv;
const S = JSON.parse(readFileSync(scenesPath, 'utf8'));
mkdirSync(outDir, { recursive: true });

const INK = '#1f2328', MUTED = '#59636e', SOLID = '#8c959f', CELL = '#dde3e8', PASS = '#1a7f37', FAIL = '#cf222e', ROUTE = '#0969da', PLANT = '#bc4c00', BEFORE = '#8250df';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const f3 = (x) => Number(x).toFixed(3);
const pt = (p) => `(${p.map(f3).join(', ')})`;
const AMBER = '#9a6700';
const verdict = (v) => `<b style="color:${v === 'PASS' ? PASS : v === 'FAIL' ? FAIL : AMBER}">${esc(v)}</b>`;

function top(box, px) {
  const [x0, x1, z0, z1] = box;
  return { X: (x) => ((x - x0) * px).toFixed(1), Y: (z) => ((z - z0) * px).toFixed(1), w: (x1 - x0) * px, h: (z1 - z0) * px, px, box };
}
const inBox = (v, p, pad = 0) => p[0] >= v.box[0] - pad && p[0] <= v.box[1] + pad && p[2] >= v.box[2] - pad && p[2] <= v.box[3] + pad;
function cells(v, g) {
  const s = g.cell * v.px;
  return g.nodes.filter((p) => inBox(v, p, g.cell)).map((p) => {
    const shade = Math.max(0, 222 - Math.round(p[1] * 70));
    return `<rect x="${(+v.X(p[0]) - s / 2).toFixed(1)}" y="${(+v.Y(p[2]) - s / 2).toFixed(1)}" width="${s.toFixed(2)}" height="${s.toFixed(2)}" fill="rgb(${shade},${shade + 8},${shade + 14})"/>`;
  }).join('');
}
function solids(v, ss, below = 0.35) {
  return Object.entries(ss).map(([id, s]) => {
    const t = s.pos[1] + s.half[1];
    if (id === 'floor' || t <= below) return '';
    const x = +v.X(s.pos[0] - s.half[0]), y = +v.Y(s.pos[2] - s.half[2]), w = 2 * s.half[0] * v.px, h = 2 * s.half[2] * v.px;
    const label = w > 40 && h > 16 ? `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 + 4).toFixed(1)}" font-size="10" text-anchor="middle" fill="white">${esc(id)} ${t.toFixed(1)} m</text>` : '';
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${SOLID}" fill-opacity="0.75"><title>${id}</title></rect>${label}`;
  }).join('');
}
const line = (v, w, colour, width = 1.6, opacity = 0.85) => `<polyline points="${w.map((p) => `${v.X(p[0])},${v.Y(p[2])}`).join(' ')}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="round" opacity="${opacity}"/>`;
const dots = (v, w, colour, r = 2.2) => w.map((p) => `<circle cx="${v.X(p[0])}" cy="${v.Y(p[2])}" r="${r}" fill="${colour}"/>`).join('');
const crossMark = (v, c) => `<circle cx="${v.X(c.point[0])}" cy="${v.Y(c.point[2])}" r="7" fill="none" stroke="${FAIL}" stroke-width="2.5"/><line x1="${+v.X(c.point[0]) - 5}" y1="${+v.Y(c.point[2]) - 5}" x2="${+v.X(c.point[0]) + 5}" y2="${+v.Y(c.point[2]) + 5}" stroke="${FAIL}" stroke-width="2"/>`;
function metres(v, step = 1) {
  const out = [];
  for (let m = Math.ceil(v.box[0]); m <= v.box[1]; m += step) out.push(`<text x="${v.X(m)}" y="${v.h + 13}" font-size="10" fill="${MUTED}" text-anchor="middle">${m}</text>`);
  for (let m = Math.ceil(v.box[2]); m <= v.box[3]; m += step) out.push(`<text x="${v.w + 4}" y="${(+v.Y(m) + 3).toFixed(1)}" font-size="10" fill="${MUTED}">${m}</text>`);
  return out.join('');
}
function figure(v, inner, caption) {
  return `<figure>${caption ? `<figcaption>${caption}</figcaption>` : ''}<svg width="${v.w + 38}" height="${v.h + 26}" viewBox="0 0 ${v.w + 38} ${v.h + 26}"><g transform="translate(8,6)"><rect width="${v.w}" height="${v.h}" fill="#f6f8fa"/>${inner}${metres(v, v.w / (v.box[1] - v.box[0]) < 60 ? 2 : 1)}</g></svg></figure>`;
}
function panel(id, title, body, notes, src) {
  return `<section id="${id}"><h2>${esc(title)}</h2>${body}<div class="notes">${notes.map((n) => `<p>${n}</p>`).join('')}</div><p class="src">${src ?? 'Drawn from deep-logic bakes of logic items that call nav.lib@1 through the shipped nav.astar@1.0.0 (or a planted library), and from deep-physics nav.reach replies to them. Top views: x right, z down, metres; cells are the nav graph\'s nodes, darker where higher. Not an app screen: no app surface draws a nav graph.'}</p></section>`;
}
const sections = [];
const crossingsOf = (r) => r.crossings ?? [];
const wayOf = (r, c) => r.ways[Number(String(c.array).split('_').pop())];

for (const key of ['rooms', 'blocks']) {
  const L = S[key];
  const v = top([0, 12, 0, 12], 40);
  const draw = (r, colour) => `${cells(v, L.graph)}${solids(v, L.solids)}${r.ways.map((w) => line(v, w, colour)).join('')}${r.ways.map((w) => dots(v, w.slice(1, -1), colour, 1.8)).join('')}${crossingsOf(r).map((c) => crossMark(v, c)).join('')}`;
  const cap = (who, r) => `${who}: ${r.ways.length} routes, nav.reach ${verdict(r.verdict)}, ${crossingsOf(r).length} crossing${crossingsOf(r).length === 1 ? '' : 's'}`;
  const figs = [figure(v, draw(L.after, ROUTE), cap('nav.astar@1.0.0 (this PR)', L.after))];
  if (L.plant) figs.push(figure(v, draw(L.plant, PLANT), cap('planted nav_funnel_skips_corner', L.plant)));
  else figs.push(figure(v, draw(L.before, BEFORE), cap('nav.astar at 94c7613ed3, before the corner fix', L.before)));
  const named = (r) => crossingsOf(r).slice(0, 3).map((c) => `<code>${esc(c.array)}</code> step ${c.step} segment ${c.segment} at ${pt(c.point)}`).join('; ');
  sections.push(panel(`ac2-${key}`, `AC1 + AC2 · ${L.name}: path and funnel for 50 seeded pairs, swept by nav.reach with the 0.3 m capsule`,
    `<div class="row">${figs.join('')}</div>`,
    [`Each line is one pair's funnelled waypoints as the logic item wrote them to <code>pairs.way_i</code>; dots are the waypoints between start and goal. Red rings mark where nav.reach's sweep hit a solid.`,
      L.plant ? `The planted library's crossings name the array, step and segment: ${named(L.plant)}.` : `The library before the fix crossed: ${named(L.before)}.`,
      `Busiest step's fuel: ${L.after.fuel.toLocaleString('en')} of the item's 10,000,000.`]));
}

{
  const zooms = [];
  for (const key of ['rooms', 'blocks']) {
    const L = S[key];
    const seen = [];
    for (const c of crossingsOf(L.before)) {
      if (seen.some((p) => Math.hypot(p[0] - c.point[0], p[2] - c.point[2]) < 1.5) || seen.length >= 2) continue;
      seen.push(c.point);
      const v = top([c.point[0] - 1.5, c.point[0] + 1.5, c.point[2] - 1.5, c.point[2] + 1.5], 120);
      const i = Number(String(c.array).split('_').pop());
      const pair = (r, colour) => `${line(v, r.ways[i], colour, 3, 1)}${dots(v, r.ways[i], colour, 4)}${r.ways[i].map((p) => `<circle cx="${v.X(p[0])}" cy="${v.Y(p[2])}" r="${(0.3 * v.px).toFixed(1)}" fill="none" stroke="${colour}" stroke-dasharray="3 3" opacity="0.6"/>`).join('')}`;
      const base = `<clipPath id="z${key}${seen.length}"><rect width="${v.w}" height="${v.h}"/></clipPath><g clip-path="url(#z${key}${seen.length})">${cells(v, L.graph)}${solids(v, L.solids)}`;
      zooms.push(`<div class="row">${figure(v, `${base}${pair(L.before, BEFORE)}${crossMark(v, c)}</g>`, `Before (94c7613ed3): <code>${esc(c.array)}</code> on ${esc(L.name)}, crossing at ${pt(c.point)}`)}${figure(v, `${base}${pair(L.after, ROUTE)}</g>`, `After: the same pair, nav.reach ${verdict(L.after.verdict)}`)}</div>`);
    }
  }
  sections.push(panel('ac2-fix', 'AC2 · the corner fix: the same pairs before and after, close up (3 × 3 m)',
    zooms.join(''),
    ['Dashed circles are the 0.3 m capsule radius around each waypoint. The red ring is the point nav.reach reports the capsule touched; a touch at exactly the radius counts as a hit. Before the fix a portal end where only one rectangle ends was pulled in along the portal only, so the capsule clipped the corner it turned (and rectangles that mixed floors more than half a climb apart let a segment clip a step). After it, that end moves off the corner on the diagonal and rectangles hold floors within half the climb.',
      `nav.reach before: rooms ${verdict(S.rooms.before.verdict)} (${crossingsOf(S.rooms.before).length} crossings), blocks ${verdict(S.blocks.before.verdict)} (${crossingsOf(S.blocks.before).length}); after: both ${verdict(S.rooms.after.verdict)}.`]));
}

{
  const C = S.corridor;
  const v = top([0, 6, 0, 6], 80);
  const mid = C.ways[1];
  const d = Math.hypot(mid[0] - C.corner[0], mid[2] - C.corner[1]);
  sections.push(panel('ac2-corridor', 'AC2 · an L-shaped corridor 2 m wide, capsule radius 0.4 m: one waypoint, 0.4 m off the inner corner',
    figure(v, `${cells(v, C.graph)}<circle cx="${v.X(C.corner[0])}" cy="${v.Y(C.corner[1])}" r="${(0.4 * v.px).toFixed(1)}" fill="none" stroke="${MUTED}" stroke-dasharray="4 3"/>${line(v, C.ways, ROUTE, 3, 1)}${dots(v, C.ways, ROUTE, 5)}<circle cx="${v.X(C.corner[0])}" cy="${v.Y(C.corner[1])}" r="4" fill="${INK}"/>`,
      `${C.ways.length} waypoints: ${C.ways.map(pt).join(' → ')}`),
    [`The middle waypoint lies ${d.toFixed(9)} m from the inner corner (${C.corner.join(', ')}), on the corridor's side; the dashed circle is 0.4 m round the corner.`]));
}

function chart(w, h, xr, yr, series, opts = {}) {
  const X = (x) => 40 + ((x - xr[0]) / (xr[1] - xr[0])) * (w - 50), Y = (y) => h - 24 - ((y - yr[0]) / (yr[1] - yr[0])) * (h - 34);
  const ticks = (r, n) => { const raw = (r[1] - r[0]) / n, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw); const out = []; for (let t = Math.ceil(r[0] / step) * step; t <= r[1] + 1e-9; t += step) out.push(Number(t.toPrecision(12))); return out; };
  const grid = ticks(yr, 4).map((y) => `<line x1="40" x2="${w - 10}" y1="${Y(y)}" y2="${Y(y)}" stroke="#eaeef2"/><text x="34" y="${Y(y) + 3}" font-size="10" fill="${MUTED}" text-anchor="end">${opts.fy ? opts.fy(y) : +y.toFixed(2)}</text>`).join('')
    + ticks(xr, 5).map((x) => `<text x="${X(x)}" y="${h - 8}" font-size="10" fill="${MUTED}" text-anchor="middle">${+x.toFixed(2)}</text>`).join('');
  const lines = series.map((s) => s.bars ? s.pts.map(([x, y]) => `<rect x="${X(x) - 6}" y="${Y(y)}" width="12" height="${Y(yr[0]) - Y(y)}" fill="${s.colour}"/>`).join('') : `<polyline points="${s.pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')}" fill="none" stroke="${s.colour}" stroke-width="2" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/>`).join('');
  const marks = (opts.marks ?? []).map((m) => m.y !== undefined ? `<line x1="40" x2="${w - 10}" y1="${Y(m.y)}" y2="${Y(m.y)}" stroke="${m.colour}" stroke-dasharray="5 4"/><text x="${w - 12}" y="${Y(m.y) - 4}" font-size="10" fill="${m.colour}" text-anchor="end">${esc(m.label)}</text>` : `<line x1="${X(m.x)}" x2="${X(m.x)}" y1="10" y2="${h - 24}" stroke="${m.colour}" stroke-dasharray="5 4"/><text x="${X(m.x) + (X(m.x) > w - 120 ? -4 : 4)}" y="20" font-size="10" fill="${m.colour}" text-anchor="${X(m.x) > w - 120 ? 'end' : 'start'}">${esc(m.label)}</text>`).join('');
  const key = series.map((s) => `<span><i style="background:${s.colour}"></i>${esc(s.name)}</span>`).join('');
  return `<figure>${opts.caption ? `<figcaption>${opts.caption}</figcaption>` : ''}<svg width="${w}" height="${h}">${grid}${lines}${marks}<text x="${w - 10}" y="${h - 20}" font-size="10" fill="${MUTED}" text-anchor="end">${esc(opts.xl ?? '')}</text><text x="42" y="10" font-size="10" fill="${MUTED}">${esc(opts.yl ?? '')}</text></svg><div class="legend">${key}</div></figure>`;
}

{
  const F = S.follow;
  const sp = (run) => run.map((t) => [t.pos[0], t.speed]);
  const last = F.arrive[F.arrive.length - 1];
  const past = F.never_slows.find((t) => t.pos[0] > F.goal[0]);
  const maxX = Math.max(...F.never_slows.map((t) => t.pos[0]), 10.5);
  sections.push(panel('ac3-arrive', 'AC3 · follow at 4 m/s with arrival 1 m slows inside the last metre, stops at the goal and never passes it',
    chart(900, 300, [0, Math.ceil(maxX * 2) / 2], [0, 4.5], [{ name: 'nav.astar follow', colour: ROUTE, pts: sp(F.arrive) }, { name: 'planted nav_follow_never_slows', colour: PLANT, pts: sp(F.never_slows), dash: '6 4' }],
      { xl: 'x along the route (m)', yl: 'speed (m/s)', marks: [{ x: 9, label: 'arrival 1 m', colour: MUTED }, { x: 10, label: 'goal', colour: INK }, { y: 2, label: '2 m/s', colour: MUTED }] }),
    [`At 0.5 m from the goal the probe reads velocity ${pt(F.half)}, speed ${Math.hypot(...F.half).toFixed(9)} m/s. The unit ends at ${pt(last.pos)}, ${Math.abs(10 - last.pos[0]).toExponential(2)} m from the goal, and no step has x past 10.`,
      past ? `The planted follow passes the goal at step ${past.step} (x = ${f3(past.pos[0])}).` : 'The planted follow never passed the goal in this run.']));
}

{
  const F = S.follow;
  const offs = (run, dy) => run.map((t) => [t.step, t.off + dy]);
  const v = top([-0.5, 6.5, -1.5, 5.5], 52);
  const route = [[0, 0, 0], [5, 0, 0], [5, 0, 5]];
  const trail = (run, colour) => `${line(v, run.slice(40, 120).map((t) => t.pos), colour, 2.5, 1)}${dots(v, [run.find((t) => t.step === 45).pos], colour, 5)}`;
  const at45 = (run) => run.find((t) => t.step === 45);
  const table = `<table><tr><th>sideways</th>${F.stray.map((p) => `<th>${p.side} m</th>`).join('')}</tr><tr><td>nav.astar off_route</td>${F.stray.map((p) => `<td>${p.off ? 'true' : 'false'}</td>`).join('')}</tr><tr><td>planted nav_follow_to_next_waypoint</td>${F.stray_plant.map((p) => `<td>${p.off ? 'true' : 'false'}</td>`).join('')}</tr></table>`;
  sections.push(panel('ac6-ac8-follow', 'AC6 – AC8 · off_route at twice the radius, and follow moves on past a waypoint it was pushed beyond',
    `<div class="row">${chart(560, 230, [0, 200], [-0.2, 3.4], [{ name: 'pushed 1.0 m at step 60', colour: FAIL, pts: offs(F.push_1_0.slice(0, 200), 2) }, { name: 'pushed 0.5 m', colour: ROUTE, pts: offs(F.push_0_5.slice(0, 200), 1) }, { name: 'planted never reports, pushed 1.0 m', colour: PLANT, pts: offs(F.never_reports.slice(0, 200), 0), dash: '6 4' }],
      { caption: 'AC6 · off_route per step (each series lifted to its own band: low = false, high = true)', xl: 'step', yl: 'off_route', fy: () => '', marks: [{ x: 60, label: 'push', colour: MUTED }] })}
    ${figure(v, `${line(v, route, SOLID, 6, 0.6)}${trail(F.corner, ROUTE)}${trail(F.corner_plant, PLANT)}<text x="${v.X(5.15)}" y="${v.Y(2)}" font-size="11" fill="${INK}">(5, 2)</text>`, `AC8 · route (0,0)→(5,0)→(5,5); pushed from (3, 0) to (5, 2) at step 45`)}</div>${table}`,
    [`AC6: pushed 1.0 m, off_route reads ${F.push_1_0.find((t) => t.step === 60).off ? 'true' : 'false'} at step 60; pushed 0.5 m it reads true on ${F.push_0_5.filter((t) => t.off).length} steps and ends ${Math.hypot(F.push_0_5.at(-1).pos[0] - 10, F.push_0_5.at(-1).pos[2]).toFixed(4)} m from the goal; the planted follow reads ${F.never_reports.find((t) => t.step === 60).off ? 'true' : 'false'} at step 60.`,
      `AC7: the table gives off_route for a unit 0.5, 0.79 and 0.81 m to the side of the straight route, 5 m short of its next waypoint.`,
      `AC8: at step 45 nav.astar's velocity along +z is ${f3(at45(F.corner).vz)} (on toward (5, 5)); the planted follow that waits for arrival reads ${f3(at45(F.corner_plant).vz)} (back toward (5, 0)); it walks back to within 1 m of the corner before it turns down the route.`]));
}

{
  const B = S.budget;
  const done = B.steps.find((s) => s.done === 1);
  const top = Math.max(...B.steps.map((s) => s.fuel), B.ceiling.app, B.ceiling.web) * 1.1;
  const over = (B.planted.failures ?? []).filter((f) => f.rule === 'ceiling');
  sections.push(panel('ac4-budget', `AC4 · a budget of 500 nodes splits the search on a ${B.nodes.toLocaleString('en')}-node grid across steps, each under the item's fuel ceiling`,
    chart(900, 300, [-0.5, B.steps.length - 0.5], [0, top], [{ name: 'fuel per step, nav.astar path(budget 500)', colour: ROUTE, bars: true, pts: B.steps.map((s) => [s.step, s.fuel]) }],
      { xl: 'step', yl: 'fuel', fy: (y) => `${(y / 1e6).toFixed(1)}M`, marks: [{ y: B.ceiling.app, label: `app ceiling ${B.ceiling.app.toLocaleString('en')}`, colour: FAIL }, ...(B.ceiling.web !== B.ceiling.app ? [{ y: B.ceiling.web, label: `web ceiling ${B.ceiling.web.toLocaleString('en')}`, colour: PLANT }] : []), ...(done ? [{ x: done.step, label: `done at step ${done.step}`, colour: PASS }] : [])] }),
    [`logic.budget reads the busiest step at ${Number(B.worst).toLocaleString('en')} fuel and returns ${verdict(B.verdict)}: no failures; web is blocked until the web player's timed run exists (${esc((B.blocked ?? []).map((b) => b.host).join(', '))}).`,
      `The planted nav_ignores_budget searches the whole grid in one step: logic.budget ${verdict(B.planted.verdict)} with ${over.length} ceiling failure${over.length === 1 ? '' : 's'}: ${over.slice(0, 2).map((f) => `item ${esc(f.item)} step ${f.step} on ${esc(f.host)}, fuel ${Number(f.fuel).toLocaleString('en')} over ${Number(f.ceiling).toLocaleString('en')}`).join('; ')}.`]));
}

{
  const C = S.clamp;
  const long = C.strip.long * C.strip.cell, wide = C.strip.wide * C.strip.cell;
  const v = top([-0.4, wide + 1.4, 4.4, 8.4], 90);
  const move = (m, colour) => `<line x1="${v.X(m.from[0])}" y1="${v.Y(m.from[2])}" x2="${v.X(m.to[0])}" y2="${v.Y(m.to[2])}" stroke="${MUTED}" stroke-dasharray="5 4"/><line x1="${v.X(m.from[0])}" y1="${v.Y(m.from[2])}" x2="${v.X(m.got[0])}" y2="${v.Y(m.got[2])}" stroke="${colour}" stroke-width="3"/><circle cx="${v.X(m.got[0])}" cy="${v.Y(m.got[2])}" r="5" fill="${colour}"/><circle cx="${v.X(m.from[0])}" cy="${v.Y(m.from[2])}" r="3" fill="${INK}"/>`;
  const [outside, inside, across] = C.lib;
  sections.push(panel('ac9-clamp', `AC9 · clamp on a ${wide.toFixed(1)} × ${long} m strip of 0.2 m cells stops a move at the walkable edge`,
    `<div class="row">${figure(v, `${cells(v, C.open)}${move(outside, ROUTE)}${move(inside, ROUTE)}`, 'Open strip: a move 1 m past the long edge, and one that stays inside')}${figure(v, `${cells(v, C.cut)}${move(across, ROUTE)}`, 'Row 30 removed: nav.astar stops at the near edge')}${figure(v, `${cells(v, C.cut)}${move(C.plant[0], PLANT)}`, 'Planted nav_clamp_end_only: lands past the row')}</div>`,
    [`Outside: to ${pt(outside.to)} returns ${pt(outside.got)} (the edge x = ${wide.toFixed(1)}). Inside: to ${pt(inside.to)} returns ${pt(inside.got)}. Across the row: to ${pt(across.to)} returns ${pt(across.got)}, the row's near edge z = ${(C.strip.row * C.strip.cell).toFixed(1)}. Planted: returns ${pt(C.plant[0].got)}.`],
    'Drawn from deep-logic bakes of a logic item calling clamp on the hand-written strip graphs. Dashed: the asked move; solid: the returned point. Not an app screen.'));
}

const css = `body{margin:0;font:14px/1.45 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:${INK};background:white}section{display:block;padding:18px 22px;width:fit-content}h2{font-size:16px;margin:0 0 10px;max-width:1000px}.notes p{margin:6px 0;max-width:1000px;font-size:13px;word-break:break-word}.src{color:${MUTED};font-size:11px;max-width:1000px}figure{margin:0 0 8px}figcaption{font-size:13px;margin-bottom:4px;max-width:560px}.row{display:flex;gap:16px;align-items:flex-start}.legend{display:flex;gap:14px;font-size:12px;color:${MUTED};margin:2px 0 6px}.legend i{display:inline-block;width:14px;height:4px;margin-right:5px;vertical-align:middle}code{font-size:12px}table{border-collapse:collapse;font-size:12px;margin:4px 0}td,th{border:1px solid #d0d7de;padding:3px 8px;text-align:left}`;
writeFileSync(`${outDir}/scenes.html`, `<!doctype html><meta charset="utf-8"><style>${css}</style>${sections.join('')}`);

function animation() {
  const L = S.rooms, W = S.walk;
  const v = top([0, 12, 0, 12], 44);
  const svg = `<svg width="${v.w + 26}" height="${v.h + 18}"><rect width="${v.w}" height="${v.h}" fill="#f6f8fa"/>${cells(v, L.graph)}${solids(v, L.solids)}${line(v, W.route, ROUTE, 2, 0.6)}${dots(v, W.route, ROUTE, 3.5)}${metres(v)}<g id="trail"></g><g id="unit"></g></svg>`;
  return `<!doctype html><meta charset="utf-8"><style>${css}body{padding:14px 22px}#cap{font:13px ui-monospace,Menlo,monospace;margin:6px 0;min-height:20px}</style><h2>A unit following pair ${W.pair}'s funnelled route through #183's level with nav.lib@1's follow, one bake step a frame, 60 frames a second</h2><div class="row">${svg}<div><div id="cap"></div><p class="src" style="max-width:420px">Blue: the waypoints funnel wrote. Black: the unit's position each step, read from the bake (speed 4 m/s, arrival 1 m; the ring is the graph's 0.3 m radius). It starts at the first waypoint and turns for the next one inside arrival of each, so at a turn its path runs inside the waypoints. Route ${W.length.toFixed(2)} m, ${W.run.length} steps. Not an app screen.</p></div></div>
<script>
const R=${JSON.stringify(W.run.map((t) => [t.pos[0], t.pos[2], t.speed, t.off, t.next]))}, px=${v.px}, rad=0.3;
window.show=(i)=>{
  const [x,z,s,off,next]=R[i];
  document.getElementById('trail').innerHTML='<polyline points="'+R.slice(0,i+1).map(r=>(r[0]*px).toFixed(1)+','+(r[1]*px).toFixed(1)).join(' ')+'" fill="none" stroke="#1f2328" stroke-width="2"/>';
  document.getElementById('unit').innerHTML='<circle cx="'+x*px+'" cy="'+z*px+'" r="'+rad*px+'" fill="#1f2328" fill-opacity="0.25" stroke="#1f2328" stroke-width="2"/><circle cx="'+x*px+'" cy="'+z*px+'" r="3" fill="#1f2328"/>';
  document.getElementById('cap').innerHTML='step '+i+'<br>pos ('+x.toFixed(2)+', '+z.toFixed(2)+')<br>speed '+s.toFixed(3)+' m/s<br>next waypoint '+next+'<br>off_route '+(off?'<b style=color:${FAIL}>true</b>':'false');
};
window.steps=R.length; window.show(0);
</script>`;
}
writeFileSync(`${outDir}/walk.html`, animation());

const shot = await openOffline(`${outDir}/scenes.html`);
await shot.page.setViewportSize({ width: 2600, height: 1800 });
await shot.page.addStyleTag({ content: 'body{zoom:2}' });
for (const el of await shot.page.$$('section')) { const id = await el.getAttribute('id'); const clip = await el.boundingBox(); await shot.page.screenshot({ path: `${outDir}/${id}.png`, clip, fullPage: true, timeout: 120000 }); console.log(id); }
await shot.close();
const walk = await openOffline(`${outDir}/walk.html`);
await walk.page.setViewportSize({ width: 2080, height: 1280 });
await walk.page.addStyleTag({ content: 'body{zoom:2}' });
const frames = mkdtempSync(`${outDir}/frames-`);
const steps = await walk.page.evaluate('window.steps');
const order = [...Array(36).fill(0), ...Array.from({ length: steps }, (_, i) => i), ...Array(90).fill(steps - 1)];
for (const [n, i] of order.entries()) {
  await walk.page.evaluate(`window.show(${i})`);
  await walk.page.screenshot({ path: `${frames}/${String(n).padStart(5, '0')}.png` });
}
await walk.close();
const mp4 = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', '60', '-i', `${frames}/%05d.png`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', `${outDir}/walk.mp4`], { encoding: 'utf8' });
if (mp4.status !== 0) throw Error(`ffmpeg: ${mp4.stderr}`);
console.log('walk.mp4');
