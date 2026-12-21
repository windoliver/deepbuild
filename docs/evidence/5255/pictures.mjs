import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = process.cwd();
const [changeDir, baseDir, outDir] = process.argv.slice(2).map((p) => resolve(p));
const bins = { base: baseDir, change: changeDir };
const dir = mkdtempSync(join(tmpdir(), 'deep-5255-pictures-'));
mkdirSync(outDir, { recursive: true });
const tilde = (text) => text.split(homedir()).join('~').split(dir).join('<tmp>');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const tagged = (path) => {
  const bytes = readFileSync(path);
  const at = bytes.indexOf('colr');
  const colr = at < 0 ? 'none' : `${bytes.toString('latin1', at + 4, at + 8)} primaries ${bytes.readUInt16BE(at + 8)} transfer ${bytes.readUInt16BE(at + 10)} matrix ${bytes.readUInt16BE(at + 12)}`;
  const stream = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=color_transfer,color_primaries', '-of', 'csv=p=0', path], { encoding: 'utf8' }).trim();
  return { colr, stream };
};
const ff = (args, input) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { input, maxBuffer: 1 << 30 });

const [W, H, COUNT] = [512, 256, 3];
const SIZE = [320, 240];
const nitsAt = (y) => 1000 * (1 - y / (H - 1));
const pqSignal = (nits) => {
  const y = Math.pow(Math.min(1, Math.max(0, nits / 10000)), 2610 / 16384);
  return Math.pow((3424 / 4096 + (2413 / 4096) * 32 * y) / (1 + (2392 / 4096) * 32 * y), (2523 / 4096) * 128);
};

const pqRamp = () => {
  const plane = Buffer.alloc(W * H * 2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) plane.writeUInt16LE(Math.round(64 + 876 * pqSignal(nitsAt(y))), 2 * (y * W + x));
  const chroma = Buffer.alloc((W / 2) * (H / 2) * 2);
  for (let i = 0; i < chroma.length; i += 2) chroma.writeUInt16LE(512, i);
  const frame = Buffer.concat([plane, chroma, chroma]);
  const path = join(dir, 'pq-ramp.mp4');
  ff(['-f', 'rawvideo', '-pix_fmt', 'yuv420p10le', '-s', `${W}x${H}`, '-r', '30', '-i', '-',
    '-vf', 'setparams=color_primaries=bt2020:color_trc=smpte2084:colorspace=bt2020nc:range=tv',
    '-c:v', 'libx265', '-x265-params', 'lossless=1:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc:range=limited',
    '-pix_fmt', 'yuv420p10le', '-color_primaries', 'bt2020', '-color_trc', 'smpte2084', '-colorspace', 'bt2020nc', '-color_range', 'tv',
    '-tag:v', 'hvc1', '-movflags', '+write_colr', path], Buffer.concat(Array.from({ length: COUNT }, () => frame)));
  return path;
};

const srgbRamp = () => {
  const plane = Buffer.alloc(W * H);
  for (let y = 0; y < H; y++) plane.fill(Math.round(16 + 219 * (1 - y / (H - 1))), y * W, (y + 1) * W);
  const frame = Buffer.concat([plane, Buffer.alloc((W * H) / 2, 128)]);
  const path = join(dir, 'bt709-ramp.mp4');
  ff(['-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${W}x${H}`, '-r', '30', '-i', '-',
    '-vf', 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv', '-c:v', 'libx264', '-qp', '0', '-bf', '0',
    '-pix_fmt', 'yuv420p', '-movflags', '+write_colr', path], Buffer.concat(Array.from({ length: COUNT }, () => frame)));
  return path;
};

const camera = { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 0], target: [0, 0.35, -1], fov: 70, near: 0.1, far: 100 } };
const documentOf = (sha) => ({
  format: 1, id: 'pq-sky', profile: 'scene', title: 'A PQ sky video', description: 'A 0 to 1,000 cd/m² ramp behind the scene, top to bottom.',
  size: SIZE, camera: 'cam', transport: { span: '1s', frame_rate: [30, 1] }, requires: { modules: { scene3d: '^1' } },
  layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } },
  items: {
    cam: { id: 'cam', name: 'cam', order: 'a000', layer: 'main', ...camera },
    sky: { id: 'sky', name: 'sky', order: 'a001', layer: 'main', kind: 'sky@1', params: { ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], background: { video: { asset: sha, frames: { start: '0s', in: 0, rate: [1, 1] } } } } },
  },
});
const LOOK = { tone_map: 'none', exposure: -3 };
const PITCH = Math.atan(0.35);
const FOCAL = SIZE[0] / 2 / Math.tan((70 / 2) * (Math.PI / 180));
const expectedAt = (x, y) => {
  const [dx, dy] = [x + 0.5 - SIZE[0] / 2, SIZE[1] / 2 - (y + 0.5)];
  const up = dy * Math.cos(PITCH) + FOCAL * Math.sin(PITCH);
  const latitude = Math.asin(up / Math.hypot(dx, dy, FOCAL)) * (180 / Math.PI);
  return (1000 * (latitude + 90)) / 180 / 203;
};

const draw = (side, name, path) => {
  const bytes = readFileSync(path);
  const sha = sha256(bytes);
  const out = join(dir, `${name}-${side}`);
  mkdirSync(out, { recursive: true });
  const doc = join(out, 'doc.json');
  writeFileSync(doc, JSON.stringify(documentOf(sha)));
  const call = { call: 'view3d', doc, look: LOOK, fps: 30, size: SIZE, frames: 1, capture: [0], targets: ['final', 'linear'], assets: { [sha]: path }, licenses: { [sha]: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #5255 pictures script.' } } };
  const run = spawnSync(join(bins[side], 'deep-gpu'), ['run'], { cwd: root, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 900_000 });
  const line = (run.stdout ?? '').split('\n').find((l) => l !== '');
  const answer = line ? JSON.parse(line) : { exit: run.status, stderr: tilde((run.stderr ?? '').slice(-800)) };
  const frame = answer?.replies?.[0]?.frames?.[0];
  if (!frame?.final) return { refused: tilde(JSON.stringify(answer).slice(0, 1500)) };
  const linear = readFileSync(join(out, `${frame.linear}.f32`));
  const at = (x, y) => [0, 1, 2].map((c) => linear.readFloatLE(16 * (y * SIZE[0] + x) + 4 * c));
  const png = join(out, `${frame.final}.png`);
  return { png, final_sha256: sha256(readFileSync(png)), linear_at: { top: at(160, 12), centre: at(160, 120), bottom: at(160, 228) } };
};

const pq = pqRamp();
if (!tagged(pq).colr.includes('transfer 16')) throw new Error(`the PQ fixture's colr box is not PQ: ${JSON.stringify(tagged(pq))}`);
const sdr = srgbRamp();
const shots = {};
for (const side of ['base', 'change']) {
  shots[`pq-${side}`] = draw(side, 'pq', pq);
  shots[`bt709-${side}`] = draw(side, 'bt709', sdr);
}

const stack = (a, b, out) => { ff(['-i', a, '-i', b, '-filter_complex', 'hstack=inputs=2', out]); return out; };
const media = [];
if (shots['pq-base'].png && shots['pq-change'].png) media.push(stack(shots['pq-base'].png, shots['pq-change'].png, join(outDir, 'pq-sky-base-change.png')));
if (shots['bt709-base'].png && shots['bt709-change'].png) media.push(stack(shots['bt709-base'].png, shots['bt709-change'].png, join(outDir, 'bt709-sky-base-change.png')));

const reading = {
  load: loadavg(),
  look: LOOK,
  fixture: { size: [W, H], pq: 'HEVC Main10 lossless, BT.2020 PQ limited range, 0 to 1,000 cd/m² top to bottom', bt709: 'H.264 8-bit BT.709 limited range, luma 16 to 235 top to bottom' },
  tagged: { pq: tagged(pq), bt709: tagged(sdr) },
  expected_linear_at: { top: expectedAt(160, 12), centre: expectedAt(160, 120), bottom: expectedAt(160, 228) },
  shots: Object.fromEntries(Object.entries(shots).map(([k, v]) => [k, { ...v, png: undefined }])),
  bt709_equal: shots['bt709-base'].final_sha256 !== undefined && shots['bt709-base'].final_sha256 === shots['bt709-change'].final_sha256,
  media: media.map((m) => m.split('/').pop()),
};
writeFileSync(join(outDir, 'pictures.json'), `${JSON.stringify(reading, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(reading)}\n`);
