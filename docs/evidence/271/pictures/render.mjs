import { readFileSync, writeFileSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import { chromium } from 'playwright';

const [, , scenesPath, outDir] = process.argv;
const S = JSON.parse(readFileSync(scenesPath, 'utf8'));
mkdirSync(outDir, { recursive: true });

const INK = '#1f2328', MUTED = '#59636e', SOLID = '#8c959f', NODE = '#57606a', PASS = '#1a7f37', FAIL = '#cf222e';
const KIND = { walk: '#afb8c1', jump: '#1a7f37', drop: '#bc4c00', wall: '#8250df', gap: '#0969da' };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const fmt = (v) => JSON.stringify(v, (k, x) => (typeof x === 'number' ? Number(x.toFixed(3)) : x));
const ROW = 4.125;
const eq = (a, b) => Math.abs(a - b) < 1e-3;

function side(box, px) {
  const [x0, x1, y0, y1] = box;
  return { side: true, X: (x) => ((x - x0) * px).toFixed(1), Y: (y) => ((y1 - y) * px).toFixed(1), w: (x1 - x0) * px, h: (y1 - y0) * px, px, box };
}
function top(box, px) {
  const [x0, x1, z0, z1] = box;
  return { X: (x) => ((x - x0) * px).toFixed(1), Y: (z) => ((z - z0) * px).toFixed(1), w: (x1 - x0) * px, h: (z1 - z0) * px, px, box };
}
const defs = `<defs>${Object.entries(KIND).map(([k, c]) => `<marker id="m-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="${c}"/></marker>`).join('')}<marker id="m-fail" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11" orient="auto"><path d="M0,0L10,5L0,10z" fill="${FAIL}"/></marker></defs>`;

function solidsSide(v, solids, z, named = {}) {
  return Object.entries(solids).map(([id, s]) => {
    if (z < s.pos[2] - s.half[2] || z > s.pos[2] + s.half[2]) return '';
    const fill = named[id] ?? SOLID;
    const label = id === 'floor' || id.startsWith('floor_') || id === 'pit_bottom' || 2 * s.half[1] * v.px < 24 ? '' : `<text x="${v.X(s.pos[0])}" y="${(+v.Y(s.pos[1] + s.half[1]) + 16).toFixed(1)}" font-size="12" text-anchor="middle" fill="white" font-weight="600">${esc(id)}</text>`;
    return `<rect x="${v.X(s.pos[0] - s.half[0])}" y="${v.Y(s.pos[1] + s.half[1])}" width="${(2 * s.half[0] * v.px).toFixed(1)}" height="${(2 * s.half[1] * v.px).toFixed(1)}" fill="${fill}"><title>${id}</title></rect>${label}`;
  }).join('');
}
function solidsTop(v, solids, outline = {}) {
  return Object.entries(solids).map(([id, s]) => {
    if (id === 'floor') return '';
    const o = outline[id];
    return `<rect x="${v.X(s.pos[0] - s.half[0])}" y="${v.Y(s.pos[2] - s.half[2])}" width="${(2 * s.half[0] * v.px).toFixed(1)}" height="${(2 * s.half[2] * v.px).toFixed(1)}" fill="${o ? 'none' : SOLID}" fill-opacity="0.55" ${o ? `stroke="${o}" stroke-width="2" stroke-dasharray="6 4"` : ''}><title>${id}</title></rect>`;
  }).join('');
}
const inRow = (g, i, z) => eq(g.nodes[i][2], z);
function rowNodes(v, g, z) {
  return g.nodes.map((p, i) => (eq(p[2], z) ? `<circle cx="${v.X(p[0])}" cy="${v.Y(p[1])}" r="2.6" fill="${NODE}"/>` : '')).join('');
}
function arc(v, a, b, kind, opts = {}) {
  const [ax, ay, bx, by] = [+v.X(a[0]), +v.Y(a[1]), +v.X(b[0]), +v.Y(b[1])];
  const lift = opts.lift ?? (kind === 'walk' ? 0 : kind === 'gap' ? 70 : 26);
  const mx = (ax + bx) / 2, my = Math.min(ay, by) - lift;
  const colour = opts.colour ?? KIND[kind];
  const marker = kind === 'walk' ? '' : opts.colour === FAIL ? 'm-fail' : `m-${kind}`;
  return `<path d="M${ax},${ay}Q${mx},${my} ${bx},${by}" fill="none" stroke="${colour}" stroke-width="${opts.width ?? 2}" ${opts.dash ? `stroke-dasharray="${opts.dash}"` : ''} ${marker ? `marker-end="url(#${marker})"` : ''} opacity="${opts.opacity ?? 1}"/>`;
}
function rowLinks(v, g, z, kinds) {
  return g.links.filter(([a, b, k]) => kinds.includes(k) && inRow(g, a, z) && inRow(g, b, z)).map(([a, b, k]) => arc(v, g.nodes[a], g.nodes[b], k)).join('');
}
function metresX(v) { const out = []; const [x0, x1] = v.box; for (let m = Math.ceil(x0); m <= x1; m += 1) out.push(`<text x="${v.X(m)}" y="${v.h + 14}" font-size="10" fill="${MUTED}" text-anchor="${m <= x0 ? 'start' : m >= x1 ? 'end' : 'middle'}">${m} m</text>`); return out.join(''); }
function metresY(v) { const out = []; const [, , y0, y1] = v.box; for (let m = Math.ceil(y0); m <= y1; m += 1) out.push(`<line x1="34" x2="${v.w}" y1="${v.Y(m)}" y2="${v.Y(m)}" stroke="#eaeef2"/>`); return out.join(''); }
function labelsY(v) { const out = []; const [, , y0, y1] = v.box; for (let m = Math.ceil(y0); m <= y1; m += 1) out.push(`<text x="4" y="${(+v.Y(m) - 3).toFixed(1)}" font-size="10" fill="${MUTED}" paint-order="stroke" stroke="#f6f8fa" stroke-width="3">${m} m</text>`); return out.join(''); }
const legend = (kinds) => `<div class="legend">${kinds.map((k) => `<span><i style="background:${KIND[k]}"></i>${k}</span>`).join('')}<span><i style="background:${NODE};border-radius:50%"></i>node (cell centre at its floor)</span></div>`;
const verdict = (r) => `<b style="color:${r.verdict === 'PASS' ? PASS : FAIL}">${esc(r.verdict)}</b>`;
function figure(v, inner, caption) { return `<figure>${caption ? `<figcaption>${caption}</figcaption>` : ''}<svg width="${v.w}" height="${v.h + 20}" viewBox="0 0 ${v.w} ${v.h + 20}">${defs}<rect width="${v.w}" height="${v.h}" fill="#f6f8fa"/>${inner}${v.side ? labelsY(v) : ''}</svg></figure>`; }
function panel(id, title, body, notes, src) {
  return `<section id="${id}"><h2>${esc(title)}</h2>${body}<div class="notes">${notes.map((n) => `<p>${n}</p>`).join('')}</div><p class="src">${src ?? "Drawn from the navigate job's graph bytes and deep-physics nav.reach replies for the blind suite's scenes. Side views cut the level at one row of cells; x right, height up. No app surface draws a nav graph."}</p></section>`;
}
const footprint = (s) => ({ x: [s.pos[0] - s.half[0], s.pos[0] + s.half[0]], z: [s.pos[2] - s.half[2], s.pos[2] + s.half[2]], top: s.pos[1] + s.half[1] });
const onTop = (p, f) => p[0] > f.x[0] && p[0] < f.x[1] && p[2] > f.z[0] && p[2] < f.z[1] && Math.abs(p[1] - f.top) < 0.13;
const sections = [];

{
  const { solids, graph: g, asks } = S.blocks;
  const v = side([0, 15, -0.4, 4.4], 64);
  const counts = ['block_1', 'block_15', 'block_4'].map((id) => {
    const f = footprint(solids[id]);
    const up = g.links.filter(([a, b, k]) => k === 'jump' && onTop(g.nodes[b], f)).length;
    const down = g.links.filter(([a, b, k]) => k === 'drop' && onTop(g.nodes[a], f)).length;
    return `${id} (${f.top.toFixed(1)} m): <b style="color:${KIND.jump}">${up} jump up</b>, <b style="color:${KIND.drop}">${down} drop down</b>`;
  });
  const key = new Set(g.links.map(([a, b, k]) => `${a}>${b}>${k}`));
  const both = g.links.filter(([a, b, k]) => k !== 'walk' && key.has(`${b}>${a}>${k}`)).length;
  sections.push(panel('ac01-blocks', 'AC1 · three blocks (1.0, 1.5, 4.0 m): jumps up and drops down the 1.0 m, only drops off the 1.5 m, nothing at the 4.0 m',
    `${figure(v, `${metresY(v)}${solidsSide(v, solids, ROW)}${rowLinks(v, g, ROW, ['walk', 'jump', 'drop'])}${rowNodes(v, g, ROW)}${metresX(v)}`)}${legend(['walk', 'jump', 'drop'])}`,
    [`nav.graph@${g.version}, ${g.nodes.length.toLocaleString()} nodes, ${g.links.length.toLocaleString()} links, sha ${g.sha.slice(0, 12)}…  The side view is the row of cells at z = ${ROW} m; every link drawn starts and ends in that row (links to other rows, in the 8 grid directions, are counted below but not drawn).`,
      `Across all rows: ${counts.join('; ')}.`, `Non-walk links that also run the other way with the same kind: <b>${both}</b>.`]));
  const asksHtml = asks.map((a) => `<li>${esc(a.name)}: ${verdict(a.reply)}${a.reply.failures.length ? ` — ${esc(fmt(a.reply.failures[0]))}` : ''}</li>`).join('');
  const routes = asks.filter((a) => a.route).map((a, i) => a.route.slice(1).map((p, j) => arc(v, a.route[j], p, p[3], { colour: i ? '#0969da' : INK, width: 3.5, lift: p[3] === 'walk' ? 0 : 26 })).join('')).join('');
  const ends = asks.filter((a) => a.route).map((a) => `<circle cx="${v.X(a.from[0])}" cy="${v.Y(a.from[1])}" r="7" fill="${INK}" stroke="white" stroke-width="2"/><circle cx="${v.X(a.to[0])}" cy="${v.Y(a.to[1])}" r="7" fill="${PASS}" stroke="white" stroke-width="2"/>`).join('');
  sections.push(panel('ac05-reach', 'AC5 · nav.reach follows each link one way: up the 1.0 m block by its jump, down the 1.5 m block by its drop, and never back up',
    `${figure(v, `${metresY(v)}${solidsSide(v, solids, ROW)}${rowLinks(v, g, ROW, ['walk'])}${rowNodes(v, g, ROW)}${routes}${ends}${metresX(v)}`)}`,
    [`Black: a route nav.reach's default kinds allow from the floor (0.875, 0, ${ROW}) to the 1.0 m block's top; blue: from the 1.5 m block's top down to its foot. Routes found by breadth-first search over the graph's links; black dots are starts, green dots goals.`, `<ul>${asksHtml}</ul>`]));
}
{
  const { solids, graph: g } = S.slab;
  const slab = footprint(solids.slab);
  const ledge = footprint(solids.ledge);
  const drops = g.links.filter(([a, b, k]) => k === 'drop' && onTop(g.nodes[a], ledge));
  const under = drops.filter(([, b]) => { const p = g.nodes[b]; return p[0] > slab.x[0] && p[0] < slab.x[1] && p[2] > slab.z[0] && p[2] < slab.z[1] && p[1] < 0.13; });
  const landings = new Set(drops.map(([, b]) => b));
  const vt = top([0, 10, 0, 8], 60);
  const cells = g.nodes.map((p, i) => `<rect x="${(+vt.X(p[0]) - g.cell * 30 + 1).toFixed(1)}" y="${(+vt.Y(p[2]) - g.cell * 30 + 1).toFixed(1)}" width="${(g.cell * 60 - 2).toFixed(1)}" height="${(g.cell * 60 - 2).toFixed(1)}" fill="${landings.has(i) ? KIND.drop : p[1] > 1.9 ? '#d0d7de' : p[1] > 1.5 ? '#b6e3ff' : '#eaeef2'}"/>`).join('');
  const walksSlab = g.links.filter(([a, b, k]) => k === 'walk' && ((onTop(g.nodes[a], ledge) && onTop(g.nodes[b], slab)) || (onTop(g.nodes[b], ledge) && onTop(g.nodes[a], slab)))).length;
  const v1 = side([0, 10, -0.4, 2.6], 60), v2 = side([0, 10, -0.4, 2.6], 60);
  const zU = 2.125, zO = 6.125;
  sections.push(panel('ac02-slab', 'AC2 · a 2 m ledge with a slab overhanging the lower floor: no drop lands under the slab, drops reach the floor along the open half, and the slab top joins the ledge by walking',
    `${figure(vt, `${cells}${solidsTop(vt, { slab: solids.slab }, { slab: INK })}<text x="${vt.X(5)}" y="${vt.Y(2)}" text-anchor="middle" font-size="12" fill="${INK}">slab overhead</text><text x="${vt.X(2)}" y="${vt.Y(4)}" text-anchor="middle" font-size="12" fill="${INK}">ledge top 2.0 m</text>`, `Top view. <span style="color:${KIND.drop}">■</span> lower-floor cells a drop link from the ledge lands on; dashed outline = the slab's footprint.`)}
     ${figure(v1, `${metresY(v1)}${solidsSide(v1, solids, zU)}${rowLinks(v1, g, zU, ['walk', 'drop'])}${rowNodes(v1, g, zU)}${metresX(v1)}`, `Side view under the slab, z = ${zU} m`)}
     ${figure(v2, `${metresY(v2)}${solidsSide(v2, solids, zO)}${rowLinks(v2, g, zO, ['walk', 'drop'])}${rowNodes(v2, g, zO)}${metresX(v2)}`, `Side view along the open half, z = ${zO} m`)}${legend(['walk', 'drop'])}`,
    [`nav.graph@${g.version}, ${g.nodes.length.toLocaleString()} nodes, sha ${g.sha.slice(0, 12)}…  Drop links off the ledge: <b>${drops.length}</b>; landing under the slab: <b>${under.length}</b>. Walk links between the ledge top and the slab top (0.2 m lower): <b>${walksSlab}</b>.`]));
}
{
  const { solids, graph: g } = S.wall;
  const v = side([0, 20, -0.4, 6.6], 48);
  const per = Object.keys(solids).filter((id) => id !== 'floor').map((id) => {
    const f = footprint(solids[id]);
    const ws = g.links.filter(([a, b, k]) => k === 'wall' && onTop(g.nodes[b], f));
    const faces = [...new Set(ws.map(([, , , face]) => ['+x', '−x', '+y', '−y', '+z', '−z'][face]))];
    return `${id}: <b>${ws.length}</b> wall link${ws.length === 1 ? '' : 's'}${faces.length ? ` (face ${faces.join(', ')})` : ''}`;
  });
  sections.push(panel('ac03-wall', 'AC3 · wall links up the +x face of the named 3 m box; none on the named 6 m box (above wall.rise) or the unnamed 3 m box',
    `${figure(v, `${metresY(v)}${solidsSide(v, solids, ROW, { box_3: '#6e7781' })}${rowLinks(v, g, ROW, ['walk', 'drop', 'wall'])}${rowNodes(v, g, ROW)}${metresX(v)}`)}${legend(['walk', 'drop', 'wall'])}`,
    [`nav.graph@${g.version}, ${g.nodes.length.toLocaleString()} nodes, sha ${g.sha.slice(0, 12)}…  wall.on [box_6, box_3], wall.rise [1.3, 5.5]. Row z = ${ROW} m.`, `Across all rows: ${per.join('; ')}. The drops off box_3's top are ordinary drop links (3 m ≤ drop.fall 3.4 m).`]));
}
{
  const { solids, graph: g } = S.wall, o = S.overlay;
  const v = side([0, 8, -0.4, 3.8], 60);
  const [a, b] = g.links[o.wall];
  const route = o.route;
  const pairs = o.reply.pairs;
  const at = (step) => pairs.find((p) => p.step === step);
  const pic = (step) => {
    const open = at(step)?.reachable === true;
    const path = route.slice(1).map((p, j) => arc(v, route[j], p, p[3], { colour: p[3] === 'wall' && !open ? FAIL : INK, dash: p[3] === 'wall' && !open ? '6 5' : '', width: 3.5 })).join('');
    return figure(v, `${metresY(v)}${solidsSide(v, { floor: solids.floor, box_3: solids.box_3 }, ROW)}${rowNodes(v, g, ROW)}${path}<circle cx="${v.X(o.start[0])}" cy="${v.Y(o.start[1])}" r="7" fill="${INK}" stroke="white" stroke-width="2"/><circle cx="${v.X(o.goal[0])}" cy="${v.Y(o.goal[1])}" r="8" fill="${open ? PASS : FAIL}" stroke="white" stroke-width="2"/>${metresX(v)}`,
      `step ${step}: team.open[${o.wall}] = ${open ? 1 : 0} → goal ${open ? `<b style="color:${PASS}">reachable</b>` : `<b style="color:${FAIL}">unreachable</b>`}`);
  };
  sections.push(panel('ac06-overlay', 'AC6 · the wall link opens only where the brief\'s link_overlay says: closed at step 300, open at 301',
    `<div class="row">${pic(300)}${pic(301)}</div>`,
    [`A logic item <code>team</code> writes <code>open</code>, one i32 a link; it sets the wall link (link ${o.wall}, node ${a} → ${b}) to 1 from step 301. nav.reach with kinds [walk, jump, drop, wall], link_overlay team.open and at at its default: verdict ${verdict(o.reply)}.`, `pairs ${esc(fmt(pairs))}`, `failures ${esc(fmt(o.reply.failures))}`]));
}
{
  const { solids, none, one, from, to } = S.pit;
  const z = 3.125;
  const v = side([0, 15.5, -4.4, 2.2], 50);
  const across = (g) => g.links.filter(([a, b]) => Math.abs(g.nodes[a][1]) < 0.13 && Math.abs(g.nodes[b][1]) < 0.13 && Math.sign(g.nodes[a][0] - 7.75) !== Math.sign(g.nodes[b][0] - 7.75));
  const draw = (g, r) => {
    const xs = across(g).filter(([a, b]) => inRow(g, a, z) && inRow(g, b, z));
    return figure(v, `${metresY(v)}${solidsSide(v, solids, z)}${xs.map(([a, b, k]) => arc(v, g.nodes[a], g.nodes[b], k, { opacity: 0.8 })).join('')}${rowNodes(v, g, z)}<circle cx="${v.X(from[0])}" cy="${v.Y(from[1])}" r="7" fill="${INK}" stroke="white" stroke-width="2"/><circle cx="${v.X(to[0])}" cy="${v.Y(to[1])}" r="8" fill="${r.verdict === 'PASS' ? PASS : FAIL}" stroke="white" stroke-width="2"/>${metresX(v)}`,
      `air_jumps ${g === none.graph ? 0 : 1}: nav.graph@${g.version}, ${across(g).length} links across the pit (${[...new Set(across(g).map(([, , k, , p]) => `${k} presses ${p}`))].join(', ') || 'none'}); nav.reach ${verdict(r)}`);
  };
  sections.push(panel('ac10-gap', 'AC10 · a 3.5 m pit, arc 3 m/s and 1 m: no link without an air jump; one-way gap links each way with presses 2 with one',
    `<div class="col">${draw(none.graph, none.reply)}${draw(one.graph, one.reply)}</div>${legend(['gap'])}`,
    [`Row z = ${z} m. Reach with air_jumps 0 is 2.71 m against the 3.5 + 0.76 = 4.26 m needed; with air_jumps 1 it is 4.62 m. Drawn arcs stand for links, not the body's flight path. Black dot: start on floor_a; the goal on floor_b is green where nav.reach passes and red where it fails.`,
      `sha air_jumps 0 ${none.graph.sha.slice(0, 12)}…, air_jumps 1 ${one.graph.sha.slice(0, 12)}…  Failure with 0: ${esc(fmt(none.reply.failures[0] ?? {}))}`]));
}

const css = `body{margin:0;font:14px/1.45 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:${INK};background:white}section{display:block;padding:18px 22px;width:fit-content}h2{font-size:16px;margin:0 0 10px;max-width:980px}.notes p,.notes li{margin:6px 0;max-width:980px;font-size:13px;word-break:break-word}.src{color:${MUTED};font-size:11px;max-width:980px}figure{margin:0 0 8px}figcaption{font-size:13px;margin-bottom:4px}.row{display:flex;gap:16px}.legend{display:flex;gap:14px;font-size:12px;color:${MUTED};margin:2px 0 6px}.legend i{display:inline-block;width:14px;height:4px;margin-right:5px;vertical-align:middle}.legend i[style*="50%"]{width:7px;height:7px}code{font-size:12px}`;
writeFileSync(`${outDir}/scenes.html`, `<!doctype html><meta charset="utf-8"><style>${css}</style>${sections.join('')}`);

function animation() {
  const b = S.blocks, p = S.pit;
  const segs = [];
  const add = (route, scene, cap) => route.slice(1).forEach((q, j) => segs.push({ scene, cap, a: route[j], b: q, kind: q[3] }));
  add(b.asks[0].route, 'blocks', 'floor → top of the 1.0 m block: walk, then a jump link up');
  add(b.asks[2].route, 'blocks', 'top of the 1.5 m block → its foot: a drop link down');
  add(p.one.route, 'pit', 'floor_a → floor_b across the 3.5 m pit: a gap link, presses 2');
  const vb = side([0, 15, -0.4, 4.4], 64), vp = side([0, 15.5, -4.4, 2.2], 62);
  const sceneSvg = (id, v, inner) => `<svg id="${id}" width="${v.w}" height="${v.h + 20}" style="display:none">${defs}<rect width="${v.w}" height="${v.h}" fill="#f6f8fa"/>${inner}${labelsY(v)}<g class="trail"></g><g class="body"></g></svg>`;
  const blocksSvg = sceneSvg('blocks', vb, `${metresY(vb)}${solidsSide(vb, b.solids, ROW)}${rowLinks(vb, b.graph, ROW, ['jump', 'drop'])}${rowNodes(vb, b.graph, ROW)}${metresX(vb)}`);
  const pitSvg = sceneSvg('pit', vp, `${metresY(vp)}${solidsSide(vp, p.solids, 3.125)}${rowNodes(vp, p.one.graph, 3.125)}${metresX(vp)}`);
  const views = { blocks: { box: vb.box, px: vb.px }, pit: { box: vp.box, px: vp.px } };
  return `<!doctype html><meta charset="utf-8"><style>${css}body{padding:18px 22px;width:1000px}#cap{font-size:15px;margin:6px 0;min-height:22px}</style><h2>A body following nav.reach's routes through #271's graphs</h2><div id="cap"></div>${blocksSvg}${pitSvg}<p class="src">Each hop is one link of the baked graph (route by breadth-first search over its links). Walk hops slide; jump, drop and gap hops are drawn as an arc whose height stands for the link kind, not a simulated flight. Not an app screen.</p>
<script>
const S=${JSON.stringify(segs)}, V=${JSON.stringify(views)}, C=${JSON.stringify(KIND)}, R=0.38, H=1.45;
const X=(v,x)=>(x-v.box[0])*v.px, Y=(v,y)=>(v.box[3]-y)*v.px;
const at=(q,u)=>{const lift=q.kind==='walk'?0:q.kind==='gap'?1.6:0.5;return [q.a[0]+(q.b[0]-q.a[0])*u, q.a[1]+(q.b[1]-q.a[1])*u+lift*4*u*(1-u)];};
let hold=0.8,i=0,t=0,last=performance.now(),trail={blocks:[],pit:[]},shown='';
function frame(now){
  const dt=Math.min(0.05,(now-last)/1000); last=now;
  const s=S[i]; if(!s){window.done=true;return;}
  const len=Math.hypot(s.b[0]-s.a[0],s.b[2]-s.a[2]); const dur=s.kind==='walk'?Math.max(0.12,len/1.6):s.kind==='gap'?2.2:1.2;
  if(hold>0){hold-=dt;requestAnimationFrame(frame);return;}
  t+=dt/dur; if(t>=1){trail[s.scene].push(s); i++; t=0; if(S[i]&&S[i].cap!==s.cap)hold=1.2; requestAnimationFrame(frame); return;}
  const v=V[s.scene]; const svg=document.getElementById(s.scene);
  if(shown!==s.scene){document.querySelectorAll('svg[id]').forEach(e=>e.style.display=e.id===s.scene?'block':'none'); shown=s.scene;}
  const [x,y]=at(s,t);
  if(i>0&&S[i-1].cap!==s.cap&&t<dt)trail[s.scene]=[];
  document.getElementById('cap').innerHTML=s.cap+' &nbsp;·&nbsp; hop '+(i+1)+': <b style="color:'+C[s.kind]+'">'+s.kind+'</b>';
  const tr=trail[s.scene].concat([{...s,upto:t}]).map(q=>'<polyline points="'+Array.from({length:21},(_,k)=>at(q,(q.upto??1)*k/20)).map(([px,py])=>X(v,px)+','+Y(v,py)).join(' ')+'" fill="none" stroke="'+(q.kind==='walk'?'#57606a':C[q.kind])+'" stroke-width="3"/>').join('');
  svg.querySelector('.trail').innerHTML=tr;
  svg.querySelector('.body').innerHTML='<rect x="'+(X(v,x)-R*v.px)+'" y="'+(Y(v,y)-H*v.px)+'" width="'+(2*R*v.px)+'" height="'+(H*v.px)+'" rx="'+(R*v.px)+'" fill="'+(s.kind==='walk'?'#1f2328':C[s.kind])+'" fill-opacity="0.8" stroke="white" stroke-width="2"/>';
  requestAnimationFrame(frame);
}
window.done=false; requestAnimationFrame(frame);
</script>`;
}
writeFileSync(`${outDir}/route.html`, animation());

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 });
await page.goto(`file://${outDir}/scenes.html`);
for (const el of await page.$$('section')) { const id = await el.getAttribute('id'); await el.screenshot({ path: `${outDir}/${id}.png` }); console.log(id); }
const ctx = await browser.newContext({ viewport: { width: 1044, height: 560 }, recordVideo: { dir: `${outDir}/video`, size: { width: 1044, height: 560 } } });
const vp = await ctx.newPage();
await vp.goto(`file://${outDir}/route.html`);
await vp.waitForFunction('window.done === true', null, { timeout: 120000, polling: 200 });
await vp.waitForTimeout(800);
await ctx.close();
await browser.close();
const webm = readdirSync(`${outDir}/video`).find((f) => f.endsWith('.webm'));
renameSync(`${outDir}/video/${webm}`, `${outDir}/route.webm`);
console.log('route.webm');
