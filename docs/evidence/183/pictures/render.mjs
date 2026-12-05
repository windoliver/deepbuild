import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const [, , scenesPath, outDir] = process.argv;
const S = JSON.parse(readFileSync(scenesPath, 'utf8'));
mkdirSync(outDir, { recursive: true });

const INK = '#1f2328', MUTED = '#59636e', SOLID = '#3d444d', PASS = '#1a7f37', FAIL = '#cf222e', PATH = ['#0969da', '#8250df', '#bf8700'];
const ramp = (t) => { const l = 92 - 42 * Math.max(0, Math.min(1, t)); return `hsl(205 45% ${l}%)`; };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const fmt = (v) => JSON.stringify(v, (k, x) => (typeof x === 'number' ? Number(x.toFixed(3)) : x));
const same = (a, b) => Array.isArray(a) && a.every((v, i) => Math.abs(v - b[i]) < 1e-3);

function view(box, px) {
  const [x0, x1, z0, z1] = box;
  const X = (x) => ((x - x0) * px).toFixed(1), Z = (z) => ((z - z0) * px).toFixed(1);
  return { X, Z, w: (x1 - x0) * px, h: (z1 - z0) * px, px };
}
function solidsSvg(v, solids, colour = SOLID, opacity = 0.85) {
  return Object.entries(solids).map(([id, s]) => {
    if (id === 'floor') return '';
    const hx = s.rot ? s.half[0] * Math.cos((s.rot[2] * Math.PI) / 180) : s.half[0];
    return `<rect x="${v.X(s.pos[0] - hx)}" y="${v.Z(s.pos[2] - s.half[2])}" width="${(2 * hx * v.px).toFixed(1)}" height="${(2 * s.half[2] * v.px).toFixed(1)}" fill="${colour}" fill-opacity="${opacity}"><title>${id}</title></rect>`;
  }).join('');
}
function cellsSvg(v, graph, colourOf, lo = 0, hi = 1) {
  const c = graph.cell * v.px;
  return graph.centres.map(([x, y, z], i) => `<rect x="${(+v.X(x) - c / 2).toFixed(1)}" y="${(+v.Z(z) - c / 2).toFixed(1)}" width="${c.toFixed(2)}" height="${c.toFixed(2)}" fill="${colourOf ? colourOf(i, y) : ramp((y - lo) / (hi - lo || 1))}"/>`).join('');
}
const dot = (v, p, r, fill, label = '', stroke = 'white') => `<circle cx="${v.X(p[0])}" cy="${v.Z(p[2])}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>${label ? `<text x="${+v.X(p[0]) + (+v.X(p[0]) > v.w - 170 ? -(r + 3) : r + 3)}" text-anchor="${+v.X(p[0]) > v.w - 170 ? 'end' : 'start'}" y="${+v.Z(p[2]) + 4}" font-size="13" font-weight="600" fill="${INK}" paint-order="stroke" stroke="white" stroke-width="3">${esc(label)}</text>` : ''}`;
const line = (v, pts, colour, dash = '', width = 3) => `<polyline points="${pts.map((p) => `${v.X(p[0])},${v.Z(p[2])}`).join(' ')}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="round" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
const cross = (v, p, colour) => { const x = +v.X(p[0]), z = +v.Z(p[2]); return `<path d="M${x - 8},${z - 8}L${x + 8},${z + 8}M${x - 8},${z + 8}L${x + 8},${z - 8}" stroke="${colour}" stroke-width="4"/><circle cx="${x}" cy="${z}" r="12" fill="none" stroke="${colour}" stroke-width="2"/>`; };
const metres = (v, box) => { const out = []; for (let m = Math.ceil(box[0]); m <= box[1]; m += 2) out.push(`<text x="${v.X(m)}" y="${v.h + 14}" font-size="10" fill="${MUTED}" text-anchor="${m <= box[0] ? 'start' : m >= box[1] ? 'end' : 'middle'}">${m} m</text>`); return out.join(''); };

function goalMarks(v, reply, step) {
  const pairs = (reply.result?.pairs ?? []).filter((p) => step === undefined || p.step === step);
  return S.goals.map((g, i) => {
    const pair = pairs.find((p) => same(p.goal, g));
    const ok = pair ? pair.reachable === true : undefined;
    return dot(v, g, 9, ok === undefined ? MUTED : ok ? PASS : FAIL, `goal ${i + 1} ${ok === undefined ? '' : ok ? 'reachable' : 'unreachable'}`);
  }).join('');
}
function panel(id, title, svg, v, notes) {
  return `<section id="${id}"><h2>${esc(title)}</h2><svg width="${v.w}" height="${v.h + 20}" viewBox="0 0 ${v.w} ${v.h + 20}">${svg}</svg><div class="notes">${notes.map((n) => `<p>${n}</p>`).join('')}</div><p class="src">Drawn from the navigate job's nav.graph@1 bytes and the deep-physics nav.reach reply for this scene (top view, x right, z down). Not an app screen: no app surface draws a nav graph.</p></section>`;
}
const verdict = (r) => `<b style="color:${r.verdict === 'PASS' ? PASS : FAIL}">${esc(r.verdict)}</b>`;
const sections = [];
const LV = [0, 12, 0, 12];

{
  const v = view(LV, 50), { graph, reply } = S.level;
  const lo = Math.min(...graph.centres.map((c) => c[1])), hi = Math.max(...graph.centres.map((c) => c[1]));
  sections.push(panel('ac01-level', 'AC1 · the level baked as a grid, nav.reach from the start to each goal', `<rect width="${v.w}" height="${v.h}" fill="#f6f8fa"/>${solidsSvg(v, S.solids)}${cellsSvg(v, graph, null, lo, hi)}${dot(v, S.start, 9, INK, 'start')}${goalMarks(v, reply)}${metres(v, LV)}`, v,
    [`Graph: ${graph.form}, cell ${graph.cell.toFixed(2)} m, ${graph.nodes.toLocaleString()} nodes, ${graph.links.toLocaleString()} links, sha ${graph.sha.slice(0, 12)}…  Cell shade = floor height (${lo.toFixed(2)}–${hi.toFixed(2)} m). Dark boxes = walls, stair, ledge, ramps, table.`, `nav.reach verdict ${verdict(reply)}; pairs ${esc(fmt((reply.result?.pairs ?? []).map((p) => ({ goal: p.goal, reachable: p.reachable }))))}`]));
}
{
  const v = view(LV, 50), { graph, reply } = S.walled;
  const lo = Math.min(...graph.centres.map((c) => c[1])), hi = Math.max(...graph.centres.map((c) => c[1]));
  const f = (reply.failures ?? [])[0] ?? {};
  const near = Number.isInteger(Number(f.nearest)) ? graph.centres[Number(f.nearest)] : null;
  sections.push(panel('ac01-walled', 'AC1 · the corridor through the gate walled off: nav.reach fails, naming start, goal and nearest node', `<rect width="${v.w}" height="${v.h}" fill="#f6f8fa"/>${solidsSvg(v, S.solids)}${cellsSvg(v, graph, null, lo, hi)}${solidsSvg(v, S.plug, FAIL, 1)}${dot(v, S.start, 9, INK, 'start')}${goalMarks(v, reply)}${near ? dot(v, near, 7, '#ffd33d', 'nearest node reached', INK) : ''}${metres(v, LV)}`, v,
    [`The red bar is the plug added at x 8.0–8.2, z 9.5–11. Graph ${graph.nodes.toLocaleString()} nodes, sha ${graph.sha.slice(0, 12)}…`, `nav.reach verdict ${verdict(reply)}; failure ${esc(fmt(f))}`]));
}
{
  const v = view(LV, 50), { graph } = S.level, { clean, cut, segment, reply, cutReply } = S.search;
  const c = (cutReply.result?.crossings ?? [])[0];
  const faint = cellsSvg(v, graph, (i, y) => ramp(0.15 + y / 2));
  sections.push(panel('ac03-paths', 'AC3 · a logic item\'s own search paths pass nav.reach', `<rect width="${v.w}" height="${v.h}" fill="#f6f8fa"/>${solidsSvg(v, S.solids)}${faint}${clean.map((p, i) => line(v, p, PATH[i])).join('')}${dot(v, S.start, 9, INK, 'start')}${goalMarks(v, reply)}${metres(v, LV)}`, v,
    [`Three paths the item's grid search wrote into its arrays guide.to_goal_1…3 (${clean.map((p) => p.length).join(', ')} points).`, `nav.reach verdict ${verdict(reply)}; crossings ${esc(fmt(reply.result?.crossings ?? []))}`]));
  sections.push(panel('ac03-cut', 'AC3 · a planted search that cuts the west wall\'s corner fails, naming array, step, segment and first point off the graph', `<rect width="${v.w}" height="${v.h}" fill="#f6f8fa"/>${solidsSvg(v, S.solids)}${faint}${line(v, cut, FAIL, '8 5')}${line(v, cut.slice(segment, segment + 2), FAIL, '', 5)}${c ? cross(v, c.point, FAIL) : ''}${dot(v, S.start, 9, INK, 'start')}${dot(v, S.goals[0], 9, MUTED, 'goal 1')}${metres(v, LV)}`, v,
    [`Dashed red = cutter.to_goal_1 with the corner near (4.1, 9.0) cut; the solid red stretch is segment ${segment}; the ⊗ is the point nav.reach named.`, `nav.reach verdict ${verdict(cutReply)}; crossing ${esc(fmt(c))}`]));
}
{
  const box = [3.5, 9, 2.5, 8.5], v = view(box, 90), { graph, path, reply } = S.gap;
  const c = (reply.result?.crossings ?? [])[0] ?? {};
  const shifted = Object.fromEntries(Object.entries(S.solids).map(([k, s]) => [k, { ...s, pos: [s.pos[0] - box[0], s.pos[1], s.pos[2] - box[2]] }]));
  const vv = { ...v, X: (x) => ((x - box[0]) * v.px).toFixed(1), Z: (z) => ((z - box[2]) * v.px).toFixed(1) };
  const hit = c.hit && S.solids[c.hit] ? { [c.hit]: S.solids[c.hit] } : {};
  sections.push(panel('ac04-gap', 'AC4 · a graph baked without erosion joins the 0.5 m gap; the capsule\'s sweep along the path hits a wall', `<rect width="${v.w}" height="${v.h}" fill="#f6f8fa"/>${solidsSvg(vv, S.solids)}${cellsSvg(vv, graph, (i, y) => ramp(0.15 + y / 2))}${solidsSvg(vv, hit, FAIL, 1)}${line(vv, path, FAIL, '', 0.6 * v.px).replace('stroke-width', 'stroke-opacity="0.18" stroke-width')}${line(vv, path, FAIL, '', 3)}${c.point ? cross(vv, c.point, FAIL) : ''}${dot(vv, path[0], 8, INK, 'south')}${dot(vv, path[1], 8, INK, 'north')}`, v,
    [`Planted bake skip_erosion: ${graph.nodes.toLocaleString()} nodes; the gap between gap_west and gap_east is 0.5 m wide and the capsule is 0.6 m across. Without erosion the graph also keeps nodes on the 0.2 m wall tops and the table (blue over the walls, darker is higher). The wide pale band is the capsule's 0.6 m sweep; the wall in red is the one nav.reach named as hit, and the ⊗ is the point it named.`, `nav.reach verdict ${verdict(reply)}; crossing ${esc(fmt(c))}`]));
  void shifted;
}
{
  const v = view(LV, 50), { graph } = S.level, { gate, reply } = S.overlay;
  const gs = new Set(gate);
  const fails = reply.failures ?? [];
  for (const step of [599, 600]) {
    const blocked = step >= 600;
    const f = fails.filter((x) => x.step === step);
    const near = f[0] && Number.isInteger(Number(f[0].nearest)) ? graph.centres[Number(f[0].nearest)] : null;
    sections.push(panel(`ac08-step${step}`, `AC8 · overlay rules.blocked at step ${step}: ${blocked ? 'the gate\'s nodes blocked' : 'nothing blocked yet'}`, `<rect width="${v.w}" height="${v.h}" fill="#f6f8fa"/>${solidsSvg(v, S.solids)}${cellsSvg(v, graph, (i, y) => (gs.has(i) ? (blocked ? FAIL : '#ffd33d') : ramp(0.15 + y / 2)))}${dot(v, S.start, 9, INK, 'start')}${goalMarks(v, reply, step)}${near ? dot(v, near, 7, '#ffd33d', 'nearest node reached', INK) : ''}${metres(v, LV)}`, v,
      [`The logic item writes 1 into rules.blocked for the ${gate.length} gate nodes from step 600 (${blocked ? 'red: blocked' : 'yellow: still open'}). The graph's bytes never change.`, `nav.reach verdict for the asked steps ${verdict(reply)}; at step ${step}: ${f.length ? `failure ${esc(fmt(f[0]))}` : 'every goal reachable'}`]));
  }
}
if (S.classes) {
  const box = [-64, 64, -64, 64], px = 3;
  const { graphs, asks, replies, routes } = S.classes;
  const all = Object.values(graphs).flatMap((g) => g.centres.map((c) => c[1]));
  const lo = Math.min(...all), hi = Math.max(...all);
  const shade = (y) => (y < 0 ? `hsl(210 70% ${Math.max(30, 75 + 12 * y)}%)` : `hsl(${100 - 8 * y} 35% ${80 - 4 * y}%)`);
  const tiles = Object.entries(graphs).map(([name, g]) => {
    const v = view(box, px);
    const mine = asks.map((a, i) => [a, replies[i], routes[i]]).filter(([a]) => a[0] === name);
    const svg = `<rect width="${v.w}" height="${v.h}" fill="#eef1f4"/>${cellsSvg(v, g, (i, y) => shade(y))}${mine.map(([a, r, rt]) => `${rt ? line(v, rt, r.verdict === 'PASS' ? INK : FAIL, '', 2) : ''}${dot(v, a[1], 5, INK)}${dot(v, a[2], 5, r.verdict === 'PASS' ? PASS : FAIL)}`).join('')}`;
    return `<figure><figcaption><b>${name}</b> · ${g.nodes.toLocaleString()} nodes · ${mine.map(([, r]) => verdict(r)).join(' ')}</figcaption><svg width="${v.w}" height="${v.h}">${svg}</svg></figure>`;
  }).join('');
  sections.push(`<section id="ac13-classes"><h2>AC13 · four move classes on the 128 × 128 m plate, one graph each, nav.reach per class</h2><div class="grid">${tiles}</div><div class="notes"><p>Green-brown = land (darker is higher; the 40° ridge runs north–south at x = 30 with a 20° pass at z = 40); blue = the lake (deeper is darker). Each black line is a route through that class's own graph (found by the acceptance suite's breadth-first search over the graph's links) from the start (black dot) to the goal (green dot = nav.reach PASS). White = no node for that class.</p><p>land crosses the ridge only through the pass and keeps out of water deeper than 0.5 m; all_terrain crosses the 40° ridge; hover crosses the lake; ship keeps to water at least 2 m deep. Floor range ${lo.toFixed(1)}–${hi.toFixed(1)} m.</p></div><p class="src">Drawn from the navigate job's per-class nav.graph@1 bytes and the deep-physics nav.reach replies (top view, x right, z down). Not an app screen.</p></section>`);
}

const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;font:14px/1.45 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:${INK};background:white}section{display:inline-block;padding:18px 22px;max-width:${12 * 50 + 260}px;vertical-align:top}h2{font-size:16px;margin:0 0 10px;max-width:620px}.notes p{margin:6px 0;max-width:620px;font-size:13px;word-break:break-word}.src{color:${MUTED};font-size:11px;max-width:620px}.grid{display:grid;grid-template-columns:repeat(2,auto);gap:10px}figure{margin:0}figcaption{font-size:13px;margin-bottom:4px}</style>${sections.join('')}`;
writeFileSync(`${outDir}/scenes.html`, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
await page.goto(`file://${outDir}/scenes.html`);
for (const el of await page.$$('section')) { const id = await el.getAttribute('id'); await el.screenshot({ path: `${outDir}/${id}.png` }); console.log(id); }
await browser.close();
