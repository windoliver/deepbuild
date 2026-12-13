import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as playwright from 'playwright';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WORK = join(tmpdir(), 'deep-1989-evidence');
const OUT = join(HERE, 'pictures');
const { record, frames } = JSON.parse(readFileSync(join(WORK, 'record.json'), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const img = (path) => `data:image/png;base64,${readFileSync(path).toString('base64')}`;
const three = (v) => v.map((x) => x.toFixed(3)).join(', ');
const TILE = [480, 360];
const BAND = 44;
const MOVIE = ['terracotta', 'checker', 'glaze', 'planted'];

const STYLE = `body{margin:0;background:#0d1117;color:#c9d1d9;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
.card{display:flex;gap:18px;padding:18px 22px;border-bottom:1px solid #30363d;width:1640px}
.facts{width:560px;flex:none}.facts h2{margin:0 0 4px;font-size:16px;color:#f0f6fc}.facts p{margin:0 0 8px;color:#8b949e}.row{display:flex;gap:8px}.k{color:#8b949e;width:150px;flex:none}
.pass{color:#3fb950;font-weight:bold}.fail{color:#f85149;font-weight:bold}.answer{white-space:pre-wrap;word-break:break-word;color:#ffa198;margin-top:6px;}
.shots{display:flex;gap:10px}.shots figure{margin:0}.shots figcaption{color:#8b949e;font-size:12px;width:360px}
.shots img.r{width:360px;height:270px;display:block;border:1px solid #30363d}.shots img.m{width:150px;height:150px;display:block;border:1px solid #30363d;image-rendering:pixelated}`;

function card(r) {
  const shots = frames.find((x) => x.id === r.id)?.frames ?? [];
  const ok = r.status === 'done';
  const verdict = r.id === 'planted' || !ok ? (ok ? '<span class="fail">done: the check missed it</span>' : `<span class="fail">failed</span>${r.kept === false || !r.mesh_sha256 ? ', no mesh kept' : ''}`) : '<span class="pass">done</span>';
  const rows = [
    ['source', esc(r.source)],
    ['tool', esc(r.tool)],
    ['job', verdict],
    ...(r.validator_errors === undefined ? [] : [
      ['validator', r.validator_errors === 0 ? '<span class="pass">0 errors</span>' : `<span class="fail">${r.validator_errors} errors</span>`],
      ['base color read', `linear (${three(r.base_color)}) from the sRGB map`],
      ['roughness read', r.roughness.toFixed(3)],
      ['extensions', esc(r.extensions.join(', ') || 'none')],
      ...(r.dropped ? [['dropped', esc(r.dropped.map((d) => d.name).join(', ') || 'nothing')]] : []),
      ...(r.license ? [['licence', esc(r.license.name)]] : []),
    ]),
  ].map(([k, v]) => `<div class="row"><span class="k">${k}</span><span>${v}</span></div>`).join('');
  const answer = r.answer ? `<div class="answer">${esc(JSON.parse(`"${r.answer.match(/"reason":"((?:[^"\\]|\\.)*)"/)[1]}"`))}</div>` : '';
  const map = r.base_png ? `<figure><img class="m" src="${img(join(WORK, r.base_png))}"><figcaption style="width:150px">base color map as stored (sRGB)</figcaption></figure>` : '';
  const renders = [0, Math.floor(shots.length / 3)].filter(() => shots.length).map((n) => `<figure><img class="r" src="${img(shots[n])}"><figcaption>frame ${n} of ${shots.length}, deep-gpu view3d of ${r.id === 'planted' ? 'the planted output' : 'the stored .glb'}</figcaption></figure>`).join('');
  return `<section class="card" id="${r.id}"><div class="facts"><h2>${esc(r.id)}</h2><p>${esc(r.title)}</p>${rows}${answer}</div><div class="shots">${map}${renders}</div></section>`;
}

mkdirSync(OUT, { recursive: true });
const page = join(WORK, 'view.html');
writeFileSync(page, `<!doctype html><html><head><meta charset="utf-8"><style>${STYLE}</style></head><body>${record.map(card).join('')}</body></html>`);
const movie = MOVIE.map((id) => record.find((r) => r.id === id));
const labels = join(WORK, 'labels.html');
writeFileSync(labels, `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:transparent;width:${2 * TILE[0]}px;height:${2 * (TILE[1] + BAND)}px;position:relative;font:600 17px/1.3 ui-sans-serif,-apple-system,Helvetica,Arial,sans-serif;color:#f0f6fc}
div{position:absolute;width:${TILE[0] - 20}px;height:${BAND}px;padding:4px 10px;box-sizing:border-box;background:#0d1117}small{display:block;font:12px ui-monospace,Menlo,monospace;color:#8b949e}</style></head><body>${movie.map((r, i) => `<div style="left:${(i % 2) * TILE[0]}px;top:${Math.floor(i / 2) * (TILE[1] + BAND)}px">${esc(r.id)}<small>${esc(r.tool)} · job ${esc(r.status)}${r.id === 'planted' ? ' · refused' : ` · validator ${r.validator_errors} errors`}</small></div>`).join('')}</body></html>`);

const installed = Object.values(playwright).find((t) => typeof t?.launch === 'function' && typeof t.executablePath === 'function' && existsSync(t.executablePath()));
const browser = await installed.launch();
const tab = await (await browser.newContext({ deviceScaleFactor: 1, viewport: { width: 1700, height: 900 } })).newPage();
await tab.goto(`file://${page}`);
for (const r of record) await tab.locator(`#${r.id}`).screenshot({ path: join(OUT, `${r.id}.png`) });
await tab.screenshot({ path: join(OUT, 'cards.png'), fullPage: true });
await tab.setViewportSize({ width: 2 * TILE[0], height: 2 * (TILE[1] + BAND) });
await tab.goto(`file://${labels}`);
await tab.screenshot({ path: join(WORK, 'labels.png'), omitBackground: true });
await browser.close();

const inputs = [];
for (const r of movie) {
  const dir = join(WORK, `seq-${r.id}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
  frames.find((x) => x.id === r.id).frames.forEach((f, n) => copyFileSync(f, join(dir, `${String(n).padStart(4, '0')}.png`)));
  inputs.push('-framerate', '30', '-i', join(dir, '%04d.png'));
}
const pads = movie.map((_, i) => `[${i}:v]scale=${TILE[0]}:${TILE[1]},pad=${TILE[0]}:${TILE[1] + BAND}:0:${BAND}:color=0x0d1117[t${i}]`).join(';');
const layout = movie.map((_, i) => `${(i % 2) * TILE[0]}_${Math.floor(i / 2) * (TILE[1] + BAND)}`).join('|');
const filter = `${pads};${movie.map((_, i) => `[t${i}]`).join('')}xstack=inputs=${movie.length}:layout=${layout}[grid];[grid][${movie.length}:v]overlay=0:0,format=yuv420p[v]`;
const ran = spawnSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-i', join(WORK, 'labels.png'), '-filter_complex', filter, '-map', '[v]', '-c:v', 'libx264', '-crf', '20', '-movflags', '+faststart', join(OUT, 'orbit.mp4')], { encoding: 'utf8' });
if (ran.status !== 0) throw Error(`ffmpeg: ${ran.stderr}`);
const still = spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', '1', '-i', join(OUT, 'orbit.mp4'), '-frames:v', '1', join(OUT, 'all.png')], { encoding: 'utf8' });
if (still.status !== 0) throw Error(`ffmpeg still: ${still.stderr}`);
writeFileSync(join(HERE, 'record.json'), `${JSON.stringify({ record: record.map(({ base_png: _b, ...r }) => r) }, null, 2)}\n`);
process.stdout.write(`pictures in ${OUT}\n`);
