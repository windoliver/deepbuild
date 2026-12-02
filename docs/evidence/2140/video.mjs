import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = process.cwd();
const [changeDir, baseDir, outDir] = process.argv.slice(2, 5).map((p) => resolve(p));
const baseName = process.argv[5] ?? 'main';
const bins = { base: baseDir, change: changeDir };
const FLICKS = 705_600_000;
const FPS = 10;
const SECONDS = 3;
const SIZE = [320, 240];
const LOOK = { light: { ground: [250, 250, 248], ink: [28, 28, 30], muted: [120, 120, 128], accent: [40, 90, 200], live: [200, 120, 40] } };
const VIEW = { zoom: 1, theme: 'light' };
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by docs/evidence/2140/video.mjs.' };
const dir = mkdtempSync(join(tmpdir(), 'deep-2140-video-'));
mkdirSync(outDir, { recursive: true });
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const ffmpeg = (args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);

const store = join(dir, 'store');
mkdirSync(store);
const movie = (name, source) => {
  const file = join(dir, `${name}.mp4`);
  ffmpeg(['-f', 'lavfi', '-i', `${source}=size=${SIZE[0]}x${SIZE[1]}:rate=30`, '-t', String(SECONDS), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file]);
  return readFileSync(file);
};
const named = movie('named', 'testsrc');
const namedSha = sha256(named);
writeFileSync(join(store, namedSha), named);
const wrongSha = sha256('a name whose bytes are another movie');
writeFileSync(join(store, wrongSha), movie('other', 'smptebars'));
const outside = join(dir, 'private.mp4');
writeFileSync(outside, named);
const starts = join(dir, 'starts.dylib');
execFileSync('clang', ['-dynamiclib', '-o', starts, join(root, 'tests/acceptance/2140-redraft-ac4/starts.c')]);

const doc = (asset, sha = asset) => ({
  format: 1, id: 'movie-2140', profile: 'board', title: '#2140 movie', description: 'The #2140 clip\'s movie.', size: SIZE,
  layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, transport: { span: `${SECONDS}s` },
  items: { v: { id: 'v', kind: 'image@1', layer: 'main', name: 'Movie v', order: 'bv', params: { asset, box: [0, 0, ...SIZE], fit: 'fill', alt: 'The clip\'s movie', frames: { start: '0s', in: 0, rate: [1, 1] } } } },
  assets: { v: { sha256: sha, license: LICENSE } },
});
const render = (side, lines) => {
  const run = spawnSync(join(bins[side], 'deep-canvas-render'), ['render'], { cwd: root, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 600_000 });
  if (run.status !== 0) throw Error(`${side} render exit ${run.status}: ${(run.stderr ?? '').slice(-600)}`);
  return run.stdout.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l));
};
const workers = (side, asset, sha) => {
  const log = join(dir, `starts-${side}-${sha.slice(0, 8)}-${asset.length}.jsonl`);
  const line = { look: LOOK, steps: [{ doc: doc(asset, sha), t: 0, frames: 2 }], store };
  const run = spawnSync(join(bins[side], 'deep-canvas-render'), ['session'], { cwd: root, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', timeout: 600_000, env: { ...process.env, DYLD_INSERT_LIBRARIES: starts, DEEP_2140_STARTS: log } });
  if (run.status !== 0) throw Error(`${side} session exit ${run.status}: ${(run.stderr ?? '').slice(-600)}`);
  const started = readFileSync(log, 'utf8').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l).argv);
  if (!started.some((a) => a[1] === 'session')) throw Error(`${side}: the start recorder wasn't loaded`);
  return started.filter((a) => a[1] === 'decode-worker-live').length;
};
const text = (id, s, pos, size) => ({ id, kind: 'text@1', layer: 'main', name: id, order: `a${id}`, params: { text: s, font: 'body', size, paint: { fill: { role: 'ink' } } }, at: { pos: [pos[0], pos[1], 0] } });
const card = (out, id, size, items) => ({ out, look: LOOK, view: VIEW, doc: { format: 1, id, profile: 'figure', title: id, description: 'A label of the #2140 clip.', size, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } }, items: Object.fromEntries(items.map((x) => [x.id, x])) } });

const TICKS = FPS * SECONDS;
const cases = { named: [namedSha, namedSha], wrong: [wrongSha, wrongSha], path: [outside, namedSha] };
const started = {};
const answers = {};
const labels = [];
for (const side of ['base', 'change']) {
  for (const [name, [asset, sha]] of Object.entries(cases)) {
    started[`${side}-${name}`] = workers(side, asset, sha);
    const panel = join(dir, `${side}-${name}`);
    mkdirSync(panel);
    const lines = Array.from({ length: TICKS }, (_, k) => ({ out: join(panel, `${String(k).padStart(3, '0')}.png`), doc: doc(asset, sha), look: LOOK, view: VIEW, t: (k * FLICKS) / FPS, store }));
    const got = render(side, lines);
    answers[`${side}-${name}`] = got.map((a) => (a.ok === true ? 'drawn' : `${a.code} at ${a.path}`));
    const kinds = [...new Set(answers[`${side}-${name}`].map((a) => a.split(' at ')[0]))].join(', ');
    labels.push(card(join(dir, `cap-${side}-${name}.png`), `cap-${side}-${name}`, [SIZE[0], 28], [text('a', `${kinds}; decode workers started: ${started[`${side}-${name}`]}`, [10, 7], 12)]));
    got.forEach((a, k) => {
      if (a.ok !== true) {
        const words = [text('a', 'Refused, nothing drawn:', [16, 90], 16), text('b', a.code, [16, 116], 22), ...String(a.path).split(': ').flatMap((part, i, all) => (i === 0 ? [all.length > 1 ? `${part}:` : part] : [part.slice(0, 32), part.slice(32)])).map((l, i) => text(`p${i}`, l, [16, 150 + 16 * i], 12))];
        labels.push(card(lines[k].out, `refusal-${side}-${name}-${k}`, SIZE, words));
      }
    });
  }
}
const head = (id, s, x) => text(id, s, [x, 6], 14);
labels.push(card(join(dir, 'top.png'), 'top', [640, 28], [head('a', `Merge base ${baseName} (main)`, 12), head('b', 'This change', 332, 14)]));
const side = (name, line1, line2) => card(join(dir, `${name}.png`), name, [200, SIZE[1] + 28], [text('a', line1, [10, 100], 14), text('b', line2, [10, 122], 12)]);
labels.push(side('row-named', 'Named by its hash', 'the bytes are that hash'));
labels.push(side('row-wrong', 'Named by a hash', 'its bytes are another movie'));
labels.push(side('row-path', 'Named by its absolute', 'path, outside the store'));
const drawn = render('change', labels);
const refused = drawn.findIndex((a) => a.ok !== true);
if (refused >= 0) throw Error(`label ${refused} refused: ${JSON.stringify(drawn[refused]).slice(0, 400)}`);

const clip = join(outDir, 'hash-named-and-mismatched.mp4');
const rows = ['named', 'wrong', 'path'];
const panels = rows.flatMap((r) => [`base-${r}`, `change-${r}`]);
const inputs = panels.flatMap((p) => ['-framerate', String(FPS), '-i', join(dir, p, '%03d.png')]);
const stills = ['top', ...rows.map((r) => `row-${r}`), ...panels.map((p) => `cap-${p}`)];
const still = (f) => ['-loop', '1', '-framerate', String(FPS), '-i', join(dir, `${f}.png`)];
const at0 = panels.length;
const graph = [
  ...panels.map((_, i) => `[${i}:v]format=rgb24,setsar=1[p${i}]`),
  ...stills.map((_, j) => `[${at0 + j}:v]format=rgb24,setsar=1${j === 0 ? ',pad=840:28:200:0:color=0xfafaf8' : ''}[s${j}]`),
  ...panels.map((_, i) => `[p${i}][s${1 + rows.length + i}]vstack=inputs=2[c${i}]`),
  ...rows.map((_, r) => `[s${1 + r}][c${2 * r}][c${2 * r + 1}]hstack=inputs=3[r${r}]`),
  `[s0]${rows.map((_, r) => `[r${r}]`).join('')}vstack=inputs=${rows.length + 1},format=yuv420p[v]`,
].join(';');
ffmpeg([...inputs, ...stills.flatMap(still), '-filter_complex', graph, '-map', '[v]', '-frames:v', String(TICKS), '-c:v', 'libx264', '-crf', '20', '-movflags', '+faststart', clip]);
const at = join(outDir, 'at-1.5s.png');
ffmpeg(['-ss', '1.5', '-i', clip, '-frames:v', '1', at]);

const binary = (s) => sha256(readFileSync(join(bins[s], 'deep-canvas-render')));
const summary = {
  at: new Date().toISOString(), load: loadavg().map((l) => Number(l.toFixed(1))),
  binaries: { base: binary('base'), change: binary('change') },
  movies: { named: namedSha, 'named but other bytes': wrongSha, 'named by its path': 'private.mp4, the named movie\'s bytes outside the store' },
  workers: started,
  answers: Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, [...new Set(v)]])),
  clip: { file: 'hash-named-and-mismatched.mp4', sha256: sha256(readFileSync(clip)), frames: TICKS, fps: FPS },
  still: { file: 'at-1.5s.png', sha256: sha256(readFileSync(at)) },
};
writeFileSync(join(outDir, 'clip.json'), `${JSON.stringify(summary, null, 1).replaceAll(process.env.HOME, '~')}\n`);
rmSync(dir, { recursive: true, force: true });
console.log(JSON.stringify(summary, null, 1));
