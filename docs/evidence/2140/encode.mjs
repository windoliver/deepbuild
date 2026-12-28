import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = process.cwd();
const [changeDir, baseDir, outDir] = process.argv.slice(2, 5).map((p) => resolve(p));
const baseName = process.argv[5] ?? 'main';
const bins = { base: baseDir, change: changeDir };
const [W, H, COUNT, RATE] = [1920, 1080, 300, 30];
const LOOK = { light: { ground: [250, 250, 248], ink: [28, 28, 30], muted: [120, 120, 128], accent: [40, 90, 200], live: [200, 120, 40] } };
const VIEW = { zoom: 1, theme: 'light' };
const dir = mkdtempSync(join(tmpdir(), 'deep-2140-encode-'));
mkdirSync(outDir, { recursive: true });
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const ffmpeg = (args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 26 });

const source = join(dir, 'source.yuv');
ffmpeg(['-f', 'lavfi', '-i', `testsrc2=size=${W}x${H}:rate=${RATE}`, '-frames:v', String(COUNT), '-f', 'rawvideo', '-pix_fmt', 'yuv420p', source]);
const raw = readFileSync(source);
const size = (W * H * 3) / 2;
const frames = Array.from({ length: COUNT }, (_, k) => {
  const p = join(dir, `${String(k).padStart(3, '0')}.yuv`);
  writeFileSync(p, raw.subarray(k * size, (k + 1) * size));
  return p;
});

const runs = {};
for (const side of ['base', 'change']) {
  const out = join(dir, `${side}.mp4`);
  const job = { op: 'encode', frames, pts: frames.map((_, k) => k), timescale: RATE, size: [W, H], out };
  const run = spawnSync('/usr/bin/time', ['-l', join(bins[side], 'deep-show'), 'encode-tool', '--caps', '{}'], { cwd: root, input: `${JSON.stringify(job)}\n`, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 900_000 });
  const reply = JSON.parse(run.stdout.split('\n').find((l) => l !== '') ?? '{}').reply ?? {};
  if (!reply.encoder) throw Error(`${side} encode failed: ${JSON.stringify(reply).slice(0, 400)} ${run.stderr.slice(-400)}`);
  const peak = Number(/(\d+)\s+maximum resident set size/.exec(run.stderr)[1]);
  const probe = execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', out], { encoding: 'utf8' }).trim();
  runs[side] = { peak_mb: Number((peak / 1e6).toFixed(1)), frames: Number(probe), out, encoder: reply.encoder, sha256: reply.sha256 };
}
const psnr = (decoded) => {
  let sum = 0;
  for (let i = 0; i < raw.length; i++) { const d = raw[i] - decoded[i]; sum += d * d; }
  const mse = sum / raw.length;
  return mse === 0 ? 'lossless' : Number((10 * Math.log10((255 * 255) / mse)).toFixed(2));
};
for (const side of ['base', 'change']) {
  const yuv = join(dir, `${side}.yuv`);
  ffmpeg(['-i', runs[side].out, '-f', 'rawvideo', '-pix_fmt', 'yuv420p', yuv]);
  const decoded = readFileSync(yuv);
  if (decoded.length !== raw.length) throw Error(`${side}: decoded ${decoded.length} bytes, the source is ${raw.length}`);
  runs[side].psnr_db = psnr(decoded);
  rmSync(yuv);
}

const text = (id, s, pos, sz) => ({ id, kind: 'text@1', layer: 'main', name: id, order: `a${id}`, params: { text: s, font: 'body', size: sz, paint: { fill: { role: 'ink' } } }, at: { pos: [pos[0], pos[1], 0] } });
const card = (out, id, sz, items) => ({ out, look: LOOK, view: VIEW, doc: { format: 1, id, profile: 'figure', title: id, description: 'A label of the #2140 encode clip.', size: sz, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } }, items: Object.fromEntries(items.map((x) => [x.id, x])) } });
const caption = (side, title) => card(join(dir, `cap-${side}.png`), `cap-${side}`, [640, 64], [
  text('a', title, [10, 8], 15),
  text('b', `encode tool peak memory: ${runs[side].peak_mb} MB (/usr/bin/time -l)`, [10, 30], 12),
  text('c', `${runs[side].frames} of ${COUNT} frames coded; decoded, ${runs[side].psnr_db} dB PSNR to the source frames`, [10, 46], 12),
]);
const labels = [caption('base', `Merge base ${baseName} (main)`), caption('change', 'This change')];
const drawn = spawnSync(join(bins.change, 'deep-canvas-render'), ['render'], { cwd: root, input: `${labels.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8' });
const refused = drawn.stdout.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l)).find((a) => a.ok !== true);
if (drawn.status !== 0 || refused) throw Error(`labels: ${JSON.stringify(refused ?? drawn.stderr).slice(0, 400)}`);

const clip = join(outDir, 'encode-300-frames-1080p.mp4');
const graph = [
  '[0:v]scale=640:360,setsar=1,format=rgb24[a]', '[1:v]scale=640:360,setsar=1,format=rgb24[b]',
  '[2:v]format=rgb24,setsar=1[ca]', '[3:v]format=rgb24,setsar=1[cb]',
  '[ca][a]vstack=inputs=2[l]', '[cb][b]vstack=inputs=2[r]', '[l][r]hstack=inputs=2,format=yuv420p[v]',
].join(';');
ffmpeg(['-i', runs.base.out, '-i', runs.change.out, '-loop', '1', '-framerate', String(RATE), '-i', join(dir, 'cap-base.png'), '-loop', '1', '-framerate', String(RATE), '-i', join(dir, 'cap-change.png'), '-filter_complex', graph, '-map', '[v]', '-frames:v', String(COUNT), '-r', String(RATE), '-c:v', 'libx264', '-crf', '22', '-movflags', '+faststart', clip]);
const at = join(outDir, 'encode-at-5s.png');
ffmpeg(['-ss', '5', '-i', clip, '-frames:v', '1', at]);

const summary = {
  at: new Date().toISOString(), load: loadavg().map((l) => Number(l.toFixed(1))),
  job: { frames: COUNT, size: [W, H], input_mb: Number(((COUNT * size) / 1e6).toFixed(1)) },
  binaries: { base: sha256(readFileSync(join(bins.base, 'deep-show'))), change: sha256(readFileSync(join(bins.change, 'deep-show'))) },
  runs: Object.fromEntries(Object.entries(runs).map(([k, { out, ...v }]) => [k, v])),
  clip: { file: 'encode-300-frames-1080p.mp4', sha256: sha256(readFileSync(clip)), frames: COUNT, fps: RATE },
  still: { file: 'encode-at-5s.png', sha256: sha256(readFileSync(at)) },
};
writeFileSync(join(outDir, 'encode.json'), `${JSON.stringify(summary, null, 1).replaceAll(process.env.HOME, '~')}\n`);
rmSync(dir, { recursive: true, force: true });
console.log(JSON.stringify(summary, null, 1));
