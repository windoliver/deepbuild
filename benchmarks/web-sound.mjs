import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const DOC = '01JB294B000000000000000001';
const [RATE, SECONDS] = [48_000, 6];
const DECODED_16_BIT = RATE * SECONDS * 2 * 2;
const show = join(root, 'target', 'debug', 'deep-show');
const ffmpeg = [...(process.env.PATH ?? '').split(':'), '/opt/homebrew/bin', '/usr/local/bin'].map((dir) => join(dir, 'ffmpeg')).find((path) => existsSync(path));

function program() {
  const out = Buffer.alloc(RATE * SECONDS * 8);
  let state = 294;
  const noise = () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 31 - 1;
  };
  for (let i = 0; i < RATE * SECONDS; i++) {
    const t = i / RATE;
    out.writeFloatLE(0.3 * Math.sin(2 * Math.PI * 440 * t) + 0.1 * Math.sin(2 * Math.PI * (200 + 300 * t) * t) + 0.03 * noise(), 8 * i);
    out.writeFloatLE(0.25 * Math.sin(2 * Math.PI * 660 * t) + 0.08 * Math.sin(2 * Math.PI * 3150 * t) + 0.03 * noise(), 8 * i + 4);
  }
  return out;
}

function measured() {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-web-sound-bench-'));
  try {
    const [pcm, opus] = [join(evidence, 'program.f32'), join(evidence, 'fixture.opus')];
    writeFileSync(pcm, program());
    const encoded = spawnSync(ffmpeg, ['-hide_banner', '-v', 'error', '-nostdin', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', pcm, '-c:a', 'libopus', '-b:a', '128k', '-vbr', 'off', '-f', 'ogg', opus], { encoding: 'utf8' });
    if (encoded.status !== 0) return null;
    const bytes = readFileSync(opus);
    const sha = createHash('sha256').update(bytes).digest('hex');
    mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
    const document = {
      format: 1, id: DOC, profile: 'film', title: 'Web sound bench', description: 'One Opus strip under a plate, exported to the web.', size: [320, 180], camera: 'cam',
      items: Object.fromEntries([
        { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } },
        { id: 'back', kind: 'rect@1', name: 'Back', role: 'decoration', order: 'a0001', params: { box: [0, 0, 320, 180], paint: { fill: { role: 'ground' } } } },
      ].map((i) => [i.id, i])),
      transport: { span: `${SECONDS}s`, frame_rate: [30, 1], sample_rate: RATE },
      strips: { song: { track: 1, src: { asset: sha }, start: 0, in: 0, out: SECONDS * 705_600_000 } },
      assets: { song: { sha256: sha, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by benchmarks/web-sound.mjs.' } } },
    };
    const peer = { pid: 3002, start: 3_000 };
    const processes = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
    const calls = [{ call: 'deep show', peer, doc: DOC, document }, { call: 'export', doc: DOC, out: join(evidence, 'web'), video: { codec: 'web' } }];
    const sc = { evidence, sessions: {}, processes, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, calls };
    const run = spawnSync(show, ['run'], { input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    if (run.status !== 0) throw Error(`deep-show run exited ${run.status}: ${run.stderr}`);
    const reply = JSON.parse(run.stdout.trim()).replies?.[1];
    if (reply?.outcome !== 'exported') throw Error(`the bundle wasn't exported: ${JSON.stringify(reply).slice(0, 2000)}`);
    const audio = reply.receipt.audio;
    return { opus_bundle_bytes: audio.bytes, opus_held_bytes: audio.decoded_bytes, opus_per_mille_of_16_bit: Math.ceil((1000 * audio.bytes) / DECODED_16_BIT) };
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

const unmeasured = { opus_bundle_bytes: null, opus_held_bytes: null, opus_per_mille_of_16_bit: null };
console.log(JSON.stringify({ task: 'web-sound', opus_16_bit_bytes: DECODED_16_BIT, ...(existsSync(show) && ffmpeg ? measured() ?? unmeasured : unmeasured) }));
