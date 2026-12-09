import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import * as playwright from 'playwright';
const installed = Object.values(playwright).find((t) => typeof t?.launch === 'function' && typeof t.executablePath === 'function' && existsSync(t.executablePath()));

const [, , input, outDir] = process.argv;
const D = JSON.parse(readFileSync(input, 'utf8'));
mkdirSync(outDir, { recursive: true });
const W = 1280, H = 720, STRIP = 96;
const GREY = '#c4cad1', NODE = '#57606a', NEW = '#1a7f37', MOVED = '#bc4c00', ROUTED = '#0969da', INK = '#1f2328', MUTED = '#59636e';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

const all = D.frames.at(-1).state.nodes;
let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
for (const [, , x, y] of Object.values(all)) { x0 = Math.min(x0, x - 30); x1 = Math.max(x1, x + 30); y0 = Math.min(y0, y - 20); y1 = Math.max(y1, y + 20); }
const k = Math.min((W - 40) / (x1 - x0), (H - 40) / (y1 - y0));
const X = (x) => (20 + (x - x0) * k).toFixed(1), Y = (y) => (20 + (y - y0) * k).toFixed(1);

function graphSvg(state, hi) {
  const edges = Object.entries(state.routes).map(([id, pts]) => {
    const c = hi.routed?.has(id) ? ROUTED : GREY, w = hi.routed?.has(id) ? 2.2 : 0.7;
    return `<polyline points="${pts.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" opacity="${hi.routed?.has(id) ? 1 : 0.7}"/>`;
  });
  const order = (id) => (hi.added?.has(id) ? 2 : hi.moved?.has(id) ? 1 : 0);
  const nodes = Object.entries(state.nodes).sort((a, b) => order(a[0]) - order(b[0])).map(([id, [, , x, y]]) => {
    const c = hi.added?.has(id) ? NEW : hi.moved?.has(id) ? MOVED : NODE;
    const big = c !== NODE;
    return `<rect x="${X(x - 20)}" y="${Y(y - 11)}" width="${(40 * k).toFixed(1)}" height="${(22 * k).toFixed(1)}" rx="2" fill="${c}" ${big ? 'stroke="#fff" stroke-width="1"' : ''}/>` +
      (hi.added?.has(id) ? `<text x="${X(x)}" y="${(+Y(y - 11) - 6).toFixed(1)}" font-size="15" font-weight="700" text-anchor="middle" fill="${NEW}" paint-order="stroke" stroke="#fff" stroke-width="4">${esc(id)}</text>` : '');
  });
  return edges.join('') + nodes.join('');
}

function page(svg, title, lines, legend) {
  return `<html><body style="margin:0;font-family:-apple-system,Helvetica,sans-serif;background:#fff">
<svg width="${W}" height="${H}" style="display:block;background:#f6f8fa">${svg}</svg>
<div style="height:${STRIP}px;box-sizing:border-box;padding:10px 20px;background:#fff;border-top:1px solid #d0d7de;color:${INK}">
<div style="font-size:19px;font-weight:600">${title}</div>
<div style="font-size:15px;color:${MUTED};margin-top:4px">${lines}</div>
<div style="font-size:13px;color:${MUTED};margin-top:4px">${legend}</div></div></body></html>`;
}
const sw = (c, t) => `<span style="display:inline-block;width:11px;height:11px;background:${c};margin:0 5px -1px 0"></span>${t}&nbsp;&nbsp;&nbsp;`;
const NOTE = ' · the rank a node joins re-settles as keep() settles it (on the 10,000-node test graph that is 250 nodes, 2.5%)';
const LEG = sw(NODE, 'kept in place') + sw(NEW, 'added node') + sw(MOVED, 'moved by the edit') + sw(ROUTED, 'rerouted edge') + sw(GREY, 'route kept');

const browser = await installed.launch();
const pg = await browser.newPage({ viewport: { width: W, height: H + STRIP } });
const shots = [];
async function shot(html, name, seconds) { await pg.setContent(html); const f = `${outDir}/${name}.png`; await pg.screenshot({ path: f }); shots.push([f, seconds]); }

const start = D.frames[0];
await shot(page(graphSvg(start.state, {}), `Incremental: ${start.nodes} nodes, ${start.edges} edges laid out and routed once (${start.cold_ms.toFixed(2)} ms)`,
  'Each edit below re-places only the rank it joins and reroutes only the edges it moved. Drawn from deep-canvas-graph::Incremental\'s own memory() and routes().', LEG), 'edit-00', 2.5);
let prev = start.state;
const summary = [];
D.frames.slice(1).forEach((f, i) => f);
for (const [i, f] of D.frames.slice(1).entries()) {
  const added = new Set(Object.keys(f.state.nodes).filter((id) => !(id in prev.nodes)));
  const moved = new Set(Object.keys(prev.nodes).filter((id) => { const a = prev.nodes[id], b = f.state.nodes[id]; return a[2] !== b[2] || a[3] !== b[3]; }));
  const routed = new Set(Object.keys(f.state.routes).filter((id) => JSON.stringify(prev.routes[id]) !== JSON.stringify(f.state.routes[id])));
  const n = Object.keys(f.state.nodes).length;
  const line = `${f.what} · visited ${f.visited} of ${n} nodes · moved ${moved.size} untouched (${(100 * moved.size / (n - added.size)).toFixed(1)}%) · rerouted ${routed.size} of ${Object.keys(f.state.routes).length} edges · ${f.ms.toFixed(3)} ms · kept: ${f.kept}`;
  summary.push(line);
  await shot(page(graphSvg(f.state, { added, moved, routed }), `Edit ${i + 1} of ${D.frames.length - 1}`, esc(line), LEG + NOTE), `edit-${String(i + 1).padStart(2, '0')}`, 3);
  prev = f.state;
}

const ZOOM = D.pans[0].zoom, BZ = Math.pow(2, D.pans[0].bucket / 2);
const fr = [-40, -40];
const last = D.frames.at(-1).state;
for (const [i, p] of D.pans.entries()) {
  const [wx, wy, vw, vh] = p.window;
  const s = W / vw;
  const PX = (x) => ((x - wx) * s).toFixed(1), PY = (y) => ((y - wy) * s).toFixed(1);
  const edges = Object.values(last.routes).map((pts) => `<polyline points="${pts.map(([x, y]) => `${PX(x)},${PY(y)}`).join(' ')}" fill="none" stroke="${GREY}" stroke-width="1.4"/>`).join('');
  const nodes = Object.entries(last.nodes).map(([id, [, , x, y]]) => `<rect x="${PX(x - 20)}" y="${PY(y - 11)}" width="${(40 * s).toFixed(1)}" height="${(22 * s).toFixed(1)}" rx="3" fill="${id.startsWith('new') ? NEW : NODE}"/>`).join('');
  const labels = p.labels.filter((l) => l.spot.at).map((l) => {
    const lx = fr[0] + l.spot.at[0] / BZ, ly = fr[1] + l.spot.at[1] / BZ;
    return `<rect x="${PX(lx)}" y="${PY(ly)}" width="${(l.w * s / BZ).toFixed(1)}" height="${(l.h * s / BZ).toFixed(1)}" fill="#fff" stroke="#8c959f" stroke-width="0.8"/><text x="${(+PX(lx) + 3).toFixed(1)}" y="${(+PY(ly) + l.h * s / BZ - 4).toFixed(1)}" font-size="${(11 * s / BZ).toFixed(1)}" font-family="Menlo,monospace" fill="${INK}">${esc(l.id)}</text>`;
  }).join('');
  const folded = p.labels.filter((l) => l.spot.folded).length;
  const chains = p.chains;
  const title = `Pan at a fixed zoom ${ZOOM} (bucket ${p.bucket}): frame ${i + 1} of ${D.pans.length}`;
  const line = `occupancy chains this frame: <b style="color:${chains ? MOVED : NEW}">${chains}</b>${i === 0 ? ' (first visit fills buckets 0 and 1)' : ''} · ${p.labels.length} labels in view, ${folded} folded · ${(p.ns / 1000).toFixed(1)} µs · same as a cold evaluation: <b style="color:${p.same_as_cold ? NEW : '#cf222e'}">${p.same_as_cold ? 'yes' : 'NO'}</b>`;
  await shot(page(edges + nodes + labels, title, line, 'Drawn from deep-canvas-graph::labels::BucketCache::view(); each frame is also evaluated by a fresh cache and compared.'), `pan-${String(i).padStart(3, '0')}`, i === 0 ? 2 : 1 / 12);
}
await browser.close();
writeFileSync(`${outDir}/concat.txt`, shots.map(([f, s]) => `file '${f}'\nduration ${s}`).join('\n') + `\nfile '${shots.at(-1)[0]}'\n`);
writeFileSync(`${outDir}/summary.txt`, summary.join('\n') + '\n');
console.log(summary.join('\n'));
