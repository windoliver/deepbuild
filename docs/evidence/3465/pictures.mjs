import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = process.cwd();
const [changeDir, baseDir, outDir] = process.argv.slice(2).map((p) => resolve(p));
const H = await import(join(root, 'tests/acceptance/3465/helpers.ts'));
const { asset, documentOf, videoItem } = await import(join(root, 'tests/acceptance/499/video/helpers.ts'));
const LOOK = { light: { ground: [250, 250, 248], ink: [28, 28, 30], muted: [120, 120, 128], accent: [40, 90, 200], live: [200, 120, 40] } };
const VIEW = { zoom: 1, theme: 'light' };
const bins = { base: baseDir, change: changeDir };
const dir = mkdtempSync(join(tmpdir(), 'deep-3465-pictures-'));
mkdirSync(outDir, { recursive: true });
const tilde = (text) => text.split(homedir()).join('~').split(dir).join('<tmp>');
const fx = H.fixtures(dir);
const VSYNCS = 20;

const render = (side, sub, line) => {
  const run = spawnSync(join(bins[side], 'deep-canvas-render'), [sub], { cwd: root, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000 });
  const first = (run.stdout ?? '').split('\n').find((l) => l !== '');
  return first ? JSON.parse(first) : { exit: run.status, stderr: (run.stderr ?? '').slice(-600) };
};

const shots = {};
for (const name of ['bt709_10', 'bt709_8', 'hlg10']) {
  if (name === 'hlg10') { const store = join(dir, 'store-hlg10'); const sha = H.putStore(store, readFileSync(fx.hlg10)); const doc = documentOf('3465-hlg10', 'board', [H.W, H.H], [videoItem('rec', sha, [0, 0, H.W, H.H], { rate: [1, 1000] })], { rec: asset(sha) }, {}, { span: '1s' }); const out = join(dir, 'hlg10-base.png'); const a = render('base', 'frames', { doc, look: LOOK, view: VIEW, store, vsyncs: VSYNCS, captures: [{ vsync: VSYNCS - 1, out }] }); shots['hlg10-base'] = a.ok === true ? out : `refused ${JSON.stringify(a)}`; continue; }
  const store = join(dir, `store-${name}`);
  const sha = H.putStore(store, readFileSync(fx[name]));
  const doc = documentOf(`3465-${name}`, 'board', [H.W, H.H], [videoItem('rec', sha, [0, 0, H.W, H.H], { rate: [1, 1000] })], { rec: asset(sha) }, {}, { span: '1s' });
  for (const side of ['base', 'change']) {
    const out = join(dir, `${name}-${side}.png`);
    const a = render(side, 'frames', { doc, look: LOOK, view: VIEW, store, vsyncs: VSYNCS, captures: [{ vsync: VSYNCS - 1, out }] });
    shots[`${name}-${side}`] = a.ok === true ? out : `refused ${JSON.stringify(a)}`;
  }
}

const tool = 'ffmpeg';
const ff = (args) => execFileSync(tool, ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 28 });
const reference = join(dir, 'ffmpeg-frame0.png');
ff(['-i', fx.bt709_10, '-frames:v', '1', '-vf', 'scale=in_range=tv:in_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=rgb24', reference]);
const rgb = (png) => ff(['-i', png, '-vf', `crop=${H.W}:${H.H}:0:0,format=rgb24`, '-f', 'rawvideo', '-']);
const offs = {};
for (const side of ['base', 'change']) {
  if (typeof shots[`bt709_10-${side}`] !== 'string' || shots[`bt709_10-${side}`].startsWith('refused')) continue;
  const [a, b] = [rgb(shots[`bt709_10-${side}`]), rgb(reference)];
  let worst = 0; let over2 = 0;
  for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); worst = Math.max(worst, d); if (d > 2) over2 += 1; }
  offs[side] = { worst, channel_values_off_by_more_than_2: over2, of: a.length };
}
const reference8 = join(dir, 'ffmpeg-frame0-8.png');
ff(['-i', fx.bt709_8, '-frames:v', '1', '-vf', 'scale=in_range=tv:in_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=rgb24', reference8]);
const spread = (x, y) => { const [a, b] = [rgb(x), rgb(y)]; let worst = 0; let over2 = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); worst = Math.max(worst, d); if (d > 2) over2 += 1; } return { worst, channel_values_off_by_more_than_2: over2, of: a.length }; };
offs.eight_bit_control_change_vs_ffmpeg = spread(shots['bt709_8-change'], reference8);
offs.ten_bit_base_vs_change = spread(shots['bt709_10-base'], shots['bt709_10-change']);
const diff = join(dir, 'diff.png');
ff(['-i', shots['bt709_10-base'], '-i', shots['bt709_10-change'], '-filter_complex', `[0]crop=${H.W}:${H.H}:0:0,format=rgb24[a];[1]crop=${H.W}:${H.H}:0:0,format=rgb24[b];[a][b]blend=all_mode=difference,lutrgb=r='min(255,val*16)':g='min(255,val*16)':b='min(255,val*16)'`, diff]);

const strip = (out, texts, width) => {
  const items = texts.map((t, i) => ({ id: `l${i}`, kind: 'text@1', layer: 'main', name: `l${i}`, order: `a${i}`, params: { text: t, font: 'body', size: 12, paint: { fill: { role: 'ink' } } }, at: { pos: [8 + i * (H.W + 8), 8, 0] } }));
  const a = render('change', 'render', { out, look: LOOK, view: VIEW, doc: { format: 1, id: `3465-labels-${texts.length}`, profile: 'figure', title: 'Labels', description: 'The labels, outside the panels.', size: [width, 30], layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } }, items: Object.fromEntries(items.map((x) => [x.id, x])) } });
  if (a.ok !== true) throw Error(`labels refused: ${JSON.stringify(a).slice(0, 400)}`);
  return out;
};
const sheetOf = (srcs, texts, out) => {
  const width = srcs.length * H.W + (srcs.length - 1) * 8;
  const top = strip(join(dir, `strip-${srcs.length}-${texts[0].length}.png`), texts, width);
  const chains = srcs.map((_, i) => `[${i}]crop=${H.W}:${H.H}:0:0,format=rgb24${i < srcs.length - 1 ? `,pad=${H.W + 8}:${H.H}:0:0:white` : ''}[p${i}]`).join(';');
  ff([...srcs.flatMap((x) => ['-i', x]), '-i', top, '-filter_complex', `${chains};${srcs.map((_, i) => `[p${i}]`).join('')}hstack=inputs=${srcs.length}[row];[${srcs.length}]format=rgb24,scale=${width}:-1[top];[top][row]vstack,pad=iw+16:ih+16:8:8:white`, out]);
  return out;
};
const sheet = sheetOf([shots['bt709_10-base'], shots['bt709_10-change'], reference, diff], ['Merge base: live view, 10-bit BT.709', 'This change: the same request', 'FFmpeg decode of frame 0', 'Base minus change, x16'], join(outDir, 'live-10bit-base-change-ffmpeg.png'));
const eight = sheetOf([shots['bt709_8-base'], shots['bt709_8-change']], ['Merge base: live view, 8-bit BT.709', 'This change: the same request'], join(outDir, 'live-8bit-base-change.png'));
const same8 = H.sha256(rgb(shots['bt709_8-base'])) === H.sha256(rgb(shots['bt709_8-change']));

const DOC = '01JB3465D00000000000000001';
const hlgEvidence = join(dir, 'evidence');
const hlgSha = H.putEvidence(hlgEvidence, readFileSync(fx.hlg10));
const hlgDoc = { format: 1, profile: 'film', title: 'Phone recording', description: 'An HLG phone recording.', requires: { modules: { media: '^1' } }, size: [H.W, H.H], transport: { frame_rate: [30, 1], span: '1s' }, assets: { 'hlg.mp4': { sha256: hlgSha, license: 'CC0-1.0' } }, layers: { main: { writer: 'agent:thread-alpha', title: 'Main', order: 'a0' } }, items: {} };
const place = { id: 'hlg.picture', kind: 'image@1', name: 'Recording', order: 'a1', params: { asset: hlgSha, box: [0, 0, H.W, H.H], fit: 'contain', alt: 'The HLG recording', frames: { start: '0s', in: '0s', rate: [1, 1] } } };
const hlgScenario = { evidence: hlgEvidence, sessions: { s: { thread: 'thread-alpha', name: 'Claude Code', process: { pid: 4100, start: 1000 } } }, processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }], panels: { main: { rect: [0, 0, H.W, H.H] } }, docs: { [DOC]: { panel: 'main', document: hlgDoc } }, calls: [{ call: 'deep_show', session: 's', doc: DOC, patch: { patch: '01JB3465P00000000000000001', doc: DOC, base: 0, reason: 'show the HLG recording', ops: [{ op: 'create', item: place }] } }] };
const hub = {};
for (const side of ['base', 'change']) {
  const run = spawnSync(join(bins[side], 'deep-show'), ['run'], { cwd: root, input: `${JSON.stringify(hlgScenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  const reply = JSON.parse(run.stdout.split('\n')[0]).replies[0];
  hub[side] = { outcome: reply.outcome, rev: reply.rev, issues: (reply.issues ?? []).map((i) => ({ code: i.code, ids: i.ids, path: i.path, what: i.what ?? i.message, fix: i.fix, actual: i.actual })) };
}
const wrap = (t) => t.match(/.{1,50}(\s|$)|\S+/g) ?? [t];
const issue = hub.change.issues[0] ?? {};
const lines = [`deep_show: outcome ${hub.change.outcome}, rev ${hub.change.rev}`, `code: ${issue.code}`, `item: ${(issue.ids ?? []).join(', ')}`, 'asset:', `  ${String(issue.actual?.asset).slice(0, 32)}`, `  ${String(issue.actual?.asset).slice(32)}`, `transfer: ${issue.actual?.transfer}`, ...wrap(`fix: ${issue.fix}`)];
const cardItems = lines.map((t, i) => ({ id: `c${i}`, kind: 'text@1', layer: 'main', name: `c${i}`, order: `a${String(i).padStart(2, '0')}`, params: { text: t, font: 'body', size: 12, paint: { fill: { role: 'ink' } } }, at: { pos: [12, 20 + i * 20, 0] } }));
const card = join(dir, 'hlg-change-card.png');
const c = render('change', 'render', { out: card, look: LOOK, view: VIEW, doc: { format: 1, id: '3465-hlg-card', profile: 'figure', title: 'Refusal', description: 'What deep_show answers on this change for the HLG placement.', size: [H.W, H.H], layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } }, items: Object.fromEntries(cardItems.map((x) => [x.id, x])) } });
if (c.ok !== true) throw Error(`card refused: ${JSON.stringify(c).slice(0, 400)}`);
sheetOf([shots['hlg10-base'], card], [`Merge base: ${hub.base.outcome} as rev ${hub.base.rev}, drawn`, 'This change: the same patch'], join(outDir, 'hlg-base-change.png'));
const reading = { at: new Date().toISOString(), load: loadavg(), vsyncs: VSYNCS, captured_at_vsync: VSYNCS - 1, ten_bit_live_view_against_ffmpeg_rgb: offs, eight_bit_live_view_pixels_equal: same8, hlg_patch_in_deep_show: hub, shots: Object.fromEntries(Object.entries(shots).map(([k, v]) => [k, v.startsWith('refused') ? v : H.sha256(readFileSync(v))])) };
writeFileSync(join(outDir, 'pictures.json'), `${tilde(JSON.stringify(reading, null, 2))}\n`);
console.log(tilde(JSON.stringify(reading, null, 1)));
