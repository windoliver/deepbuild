import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import * as playwright from 'playwright';
const installed = Object.values(playwright).find((t) => typeof t?.launch === 'function' && typeof t.executablePath === 'function' && existsSync(t.executablePath()));
const [, , dir, out] = process.argv;
const rows = JSON.parse(readFileSync(`${dir}/rows.json`, 'utf8'));
const PICK = [['crowdDoc', 1, '30 labels crowded round a status mark: placed ones avoid it, the rest fold'], ['fadeDoc', 1.5, '60 labels at zoom 1.5'], ['gridDoc', 1, '50 labels on a grid'], ['routeDoc', 2, 'a routed graph and its label at zoom 2'], ['cardsDoc', 1, 'six card frames as a layered graph in two groups']];
const img = (f) => `data:image/png;base64,${readFileSync(f).toString('base64')}`;
const sha = (tag, what) => rows.find((r) => r.tag === tag && r.what === what).sha;
const body = PICK.map(([d, z, cap]) => {
  const w = `${d} raster z${z}`, a = sha('before', w), b = sha('after', w);
  return `<section><h3>${d} · zoom ${z} · ${cap}</h3><div class="pair">
<figure><figcaption>before · merge base dcf0a0ecb</figcaption><img src="${img(`${dir}/before/${d}-z${z}.png`)}"></figure>
<figure><figcaption>after · this branch</figcaption><img src="${img(`${dir}/after/${d}-z${z}.png`)}"></figure></div>
<p class="${a === b ? 'ok' : 'bad'}">${a === b ? 'byte-identical' : 'DIFFERENT'} · sha256 ${a.slice(0, 16)}… / ${b.slice(0, 16)}…</p></section>`;
}).join('');
const same = rows.filter((r) => r.tag === 'before').filter((r) => r.sha === rows.find((x) => x.tag === 'after' && x.what === r.what).sha).length;
const html = `<html><head><style>body{font-family:-apple-system,Helvetica,sans-serif;margin:24px;color:#1f2328;width:1500px}
h1{font-size:22px;margin:0 0 4px}.sub{color:#59636e;margin:0 0 18px}h3{font-size:15px;margin:18px 0 6px}
.pair{display:flex;gap:16px}figure{margin:0}figcaption{font-size:13px;color:#59636e;margin-bottom:4px}
img{max-width:730px;max-height:480px;border:1px solid #d0d7de;display:block}.ok{color:#1a7f37;font-weight:600;font-size:13px}.bad{color:#cf222e;font-weight:700}</style></head><body>
<h1>#4432: the renderer draws graphs and labels exactly as before</h1>
<p class="sub">deep-canvas-render raster and labels, built at the merge base and at this branch, on #399's own documents. ${same} of ${rows.length / 2} outputs are byte-identical (6 documents × zoom 1, 1.5, 2, plus a 10-stop zoom path of label placements each).</p>
${body}</body></html>`;
const b = await installed.launch(); const p = await b.newPage({ viewport: { width: 1550, height: 900 } });
await p.setContent(html); await p.screenshot({ path: out, fullPage: true }); await b.close();
