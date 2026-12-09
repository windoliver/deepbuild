import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as playwright from 'playwright';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WORK = join(tmpdir(), 'deep-1987-evidence');
const OUT = join(HERE, 'pictures');
const { record, failures, refused, frames } = JSON.parse(readFileSync(join(WORK, 'record.json'), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const metres = (v) => v.map((x) => x.toFixed(3)).join(', ');
const img = (path) => `data:image/png;base64,${readFileSync(path).toString('base64')}`;
const TILE = [480, 360];
const COLS = 5;
const BAND = 44;

const STYLE = `body{margin:0;background:#0d1117;color:#c9d1d9;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
.card{display:flex;gap:18px;padding:18px 22px;border-bottom:1px solid #30363d;width:1540px}
.facts{width:520px;flex:none}.facts h2{margin:0 0 8px;font-size:16px;color:#f0f6fc}.row{display:flex;gap:8px}.k{color:#8b949e;width:160px;flex:none}
.pass{color:#3fb950;font-weight:bold}.refused{color:#d29922;font-weight:bold}.shots{display:flex;gap:10px}.shots figure{margin:0}.shots figcaption{color:#8b949e;font-size:12px}
.shots img{width:480px;height:360px;display:block;border:1px solid #30363d}`;

function card(r) {
  const before = refused.find((x) => x.id === r.id);
  const shots = frames.find((x) => x.id === r.id).frames;
  const rows = [
    ['source', esc(`${r.source}  (${r.frame})`)],
    ['canvas, source', before.codes.length ? `<span class="refused">refused</span> ${esc(before.codes.join(', '))}` : 'drawn'],
    ['convert', `${r.tool}  status <span class="pass">${r.status}</span>`],
    ['validator', `${r.validator.errors === 0 ? '<span class="pass">0 errors</span>' : `${r.validator.errors} errors`}, ${r.validator.warnings} warnings`],
    ['bounds (m, +Y up)', `[${metres(r.bounds.min)}] .. [${metres(r.bounds.max)}]`],
    ['vertices', `${r.vertices}`],
    ['materials (linear)', r.materials.length ? esc(r.materials.map((m) => `${m.name ?? '?'} (${m.base.join(', ')})`).join('; ')) : 'none'],
    ['receipt dropped', r.dropped.length ? esc(r.dropped.join('; ')) : 'nothing'],
    ['mesh', `${r.mesh_sha256.slice(0, 16)}…`],
  ].map(([k, v]) => `<div class="row"><span class="k">${k}</span><span>${v}</span></div>`).join('');
  const at = [0, Math.floor(shots.length / 3)];
  return `<section class="card" id="c-${r.id}"><div class="facts"><h2>${esc(r.title)}</h2>${rows}</div><div class="shots">${at.map((n) => `<figure><img src="${img(shots[n])}"><figcaption>frame ${n} of ${shots.length}, deep-gpu view3d of the stored .glb</figcaption></figure>`).join('')}</div></section>`;
}


const failCard = `<section class="card" id="failures"><div class="facts" style="width:1500px"><h2>Missing inputs fail, naming them, and keep nothing</h2>${failures.map((f) => `<div class="row"><span class="k">${esc(f.source)}</span><span><span class="refused">${f.status}</span> mesh ${f.mesh ?? 'none'}: ${esc(f.reason)}</span></div>`).join('')}</div></section>`;
mkdirSync(OUT, { recursive: true });
const page = join(WORK, 'view.html');
writeFileSync(page, `<!doctype html><html><head><meta charset="utf-8"><style>${STYLE}</style></head><body>${record.map(card).join('')}${failCard}</body></html>`);
const labels = join(WORK, 'labels.html');
writeFileSync(labels, `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:transparent;width:${COLS * TILE[0]}px;height:${2 * (TILE[1] + BAND)}px;position:relative;font:600 17px/1.3 ui-sans-serif,-apple-system,Helvetica,Arial,sans-serif;color:#f0f6fc}
div{position:absolute;width:${TILE[0] - 20}px;height:${BAND}px;padding:4px 10px;box-sizing:border-box;background:#0d1117}small{display:block;font:12px ui-monospace,Menlo,monospace;color:#8b949e}</style></head><body>${record.map((r, i) => `<div style="left:${(i % COLS) * TILE[0]}px;top:${Math.floor(i / COLS) * (TILE[1] + BAND)}px">${esc(r.title)}<small>${esc(r.tool)} · ${r.status} · validator ${r.validator.errors} errors</small></div>`).join('')}</body></html>`);

const installed = Object.values(playwright).find((t) => typeof t?.launch === 'function' && typeof t.executablePath === 'function' && existsSync(t.executablePath()));
const browser = await installed.launch();
const context = await browser.newContext({ deviceScaleFactor: 1, viewport: { width: 1580, height: 900 } });
const tab = await context.newPage();
await tab.goto(`file://${page}`);
for (const r of record) await tab.locator(`#c-${r.id}`).screenshot({ path: join(OUT, `${r.id}.png`) });
await tab.locator('#failures').screenshot({ path: join(OUT, 'failures.png') });
await tab.setViewportSize({ width: COLS * TILE[0], height: 2 * (TILE[1] + BAND) });
await tab.goto(`file://${labels}`);
await tab.screenshot({ path: join(WORK, 'labels.png'), omitBackground: true });
await browser.close();

const inputs = [];
for (const r of record) {
  const dir = join(WORK, `seq-${r.id}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
  frames.find((x) => x.id === r.id).frames.forEach((f, n) => copyFileSync(f, join(dir, `${String(n).padStart(4, '0')}.png`)));
  inputs.push('-framerate', '30', '-i', join(dir, '%04d.png'));
}
const pads = record.map((_, i) => `[${i}:v]scale=${TILE[0]}:${TILE[1]},pad=${TILE[0]}:${TILE[1] + BAND}:0:${BAND}:color=0x0d1117[t${i}]`).join(';');
const layout = record.map((_, i) => `${(i % COLS) * TILE[0]}_${Math.floor(i / COLS) * (TILE[1] + BAND)}`).join('|');
const filter = `${pads};${record.map((_, i) => `[t${i}]`).join('')}xstack=inputs=${record.length}:layout=${layout}[grid];[grid][${record.length}:v]overlay=0:0,format=yuv420p[v]`;
const ran = spawnSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-i', join(WORK, 'labels.png'), '-filter_complex', filter, '-map', '[v]', '-c:v', 'libx264', '-crf', '20', '-movflags', '+faststart', join(OUT, 'orbit.mp4')], { encoding: 'utf8' });
if (ran.status !== 0) throw Error(`ffmpeg: ${ran.stderr}`);
const still = spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', '1', '-i', join(OUT, 'orbit.mp4'), '-frames:v', '1', join(OUT, 'all.png')], { encoding: 'utf8' });
if (still.status !== 0) throw Error(`ffmpeg still: ${still.stderr}`);
writeFileSync(join(HERE, 'record.json'), `${JSON.stringify({ record, failures, refused: refused.map(({ id, codes }) => ({ id, codes })) }, null, 2)}\n`);
process.stdout.write(`pictures in ${OUT}\n`);
