import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const BIN = process.env.DEEP_SHOW ?? join(REPO, 'target', 'debug', 'deep-show');
const FIXTURE = JSON.parse(readFileSync(join(REPO, 'tests', 'acceptance', '502', 'fixtures', 'film.json'), 'utf8'));
const RATE = 48_000;
const SAMPLE = 705_600_000 / RATE;
const work = mkdtempSync(join(tmpdir(), 'deep-510-shoot-'));
const evidence = join(work, 'evidence');
const sha = (b) => createHash('sha256').update(b).digest('hex');
const put = (bytes) => { const h = sha(bytes); mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true }); writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes); return h; };
const pcm = (x) => Buffer.from(x.buffer, x.byteOffset, x.byteLength);
function wav(x) {
  const b = Buffer.alloc(44);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + 4 * x.length, 4); b.write('WAVEfmt ', 8, 'ascii'); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(3, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32);
  b.writeUInt16LE(32, 34); b.write('data', 36, 'ascii'); b.writeUInt32LE(4 * x.length, 40);
  return Buffer.concat([b, pcm(x)]);
}
function word(text) {
  const out = join(work, 'word.wav');
  execFileSync('say', ['-v', 'Samantha', '-o', out, '--file-format=WAVE', `--data-format=LEF32@${RATE}`, text], { stdio: 'pipe' });
  const bytes = readFileSync(out);
  let at = 12;
  while (bytes.toString('ascii', at, at + 4) !== 'data') at += 8 + bytes.readUInt32LE(at + 4) + (bytes.readUInt32LE(at + 4) % 2);
  const n = Math.floor(bytes.readUInt32LE(at + 4) / 4);
  const x = Float32Array.from({ length: n }, (_, i) => bytes.readFloatLE(at + 8 + 4 * i));
  const floor = 10 ** (-50 / 20);
  let a = 0; while (a < n && Math.abs(x[a]) <= floor) a++;
  let b = n; while (b > a && Math.abs(x[b - 1]) <= floor) b--;
  return x.slice(a, b);
}
const document = structuredClone(FIXTURE.document);
for (const [asset, spec] of Object.entries(FIXTURE.recordings)) {
  const x = new Float32Array(spec.samples);
  for (const w of spec.words) {
    const c = word(w.text);
    const n = Math.min(c.length, w.end - w.start);
    for (let i = 0; i < n; i++) x[w.start + i] = spec.gain * c[i];
    if (c.length > n) for (let i = 0; i < Math.min(240, n); i++) x[w.start + n - 1 - i] *= i / Math.min(240, n);
  }
  const record = { kind: 'bake.words', analyzer: 'charsiu-aligner@1.0.0', weights: [], pcm_sha256: sha(pcm(x)), frame: 7_056_000,
    words: spec.words.map((w) => ({ text: w.text.toLowerCase(), start: w.start * SAMPLE, end: w.end * SAMPLE, phonemes: [] })) };
  document.assets[asset].sha256 = put(wav(x));
  document.assets[asset].attached = [put(Buffer.from(JSON.stringify(record)))];
}
const bed = new Float32Array(FIXTURE.music.seconds * RATE);
const notes = [220, 261.63, 329.63, 110];
for (let i = 0; i < bed.length; i++) bed[i] = notes.reduce((v, f) => v + Math.sin((2 * Math.PI * f * i) / RATE), 0);
const rms = Math.sqrt(bed.reduce((s, v) => s + v * v, 0) / bed.length);
for (let i = 0; i < bed.length; i++) bed[i] *= 10 ** (FIXTURE.music.rms_dbfs / 20) / rms;
const music = put(wav(bed));
document.assets[FIXTURE.music.asset].sha256 = music;
document.strips.music.src = music;

const sourced = (value) => ({ value, page: `A broadcaster's delivery sheet, in the line that gives ${value}`, read: '2026-11-29' });
const NARROW = { max_chars: 20, max_lines: 2, max_cps: 25, min_dur: 5 / 6, max_dur: 7, gap_frames: 2 };
const pack = join(work, 'delivery-1.0.0');
mkdirSync(pack, { recursive: true });
writeFileSync(join(pack, 'pack.json'), JSON.stringify({
  name: 'delivery', version: '1.0.0', license: 'MIT', description: 'A broadcaster\'s delivery rows: a loudness row and a narrow caption row, each value with its source.',
  requires: { core: '>=0.0.0', modules: { media: '>=0.0.0' } },
  entries: {
    'profile.loudness@1': [{ name: 'delivery.broadcast_us', targets: { integrated: { target: -24, tolerance: 2 }, true_peak: { max: -2 } }, sources: ['integrated', 'true_peak'].map(sourced) }],
    'profile.caption@1': [{ name: 'delivery.narrow', locales: ['en'], targets: NARROW, sources: Object.keys(NARROW).map(sourced) }],
  },
}, null, 2));

const DOC = '01JB510S000000000000000001';
const out = (name) => join(work, name, 'film.mp4');
const AV = { video: { codec: 'h264' }, audio: { codec: 'aac' } };
const shipped = { call: 'export', doc: DOC, out: out('shipped'), ...AV, loudness_profile: 'r128', captions: { mode: 'open', files: ['srt'] } };
const rows = { call: 'export', doc: DOC, out: out('rows'), ...AV, loudness_profile: 'delivery.broadcast_us', captions: { profile: 'delivery.narrow', mode: 'open', files: ['srt'] } };
const heard = { call: 'media_heard', expected: 'It is a secret', heard: '[whispers] It is a secret', tags: ['whispers'] };
const pinned = process.env.DEEP_SHOW ? document : { ...document, packs: ['demo/delivery@1.0.0'] };
const scenario = {
  evidence, sessions: {}, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } },
  processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3000 }],
  ...(process.env.DEEP_SHOW ? {} : { packs: [{ id: 'demo/delivery', dir: pack }] }),
  calls: [{ call: 'deep show', peer: { pid: 3002, start: 3000 }, doc: DOC, document: pinned, include: ['issues'] }, shipped, ...(process.env.DEEP_SHOW ? [] : [rows, heard, { call: 'registries' }])],
};
const r = spawnSync(BIN, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
if (r.error) throw r.error;
if (r.status !== 0) throw Error(`deep-show run exited ${r.status}: ${r.stdout.slice(0, 1500)} ${r.stderr.slice(-1500)}`);
const [shown, plain, held, tagged, listed] = JSON.parse(r.stdout.trim().split('\n')[0]).replies;
if (shown.outcome !== 'presented') throw Error(`the film isn't presented: ${JSON.stringify(shown).slice(0, 1500)}`);
if (plain.outcome !== 'exported') throw Error(`the shipped export: ${JSON.stringify(plain).slice(0, 1500)}`);
const frames = sha(Buffer.from(plain.receipt.frame_hashes.join('\n')));
console.log(`shipped rows: ${plain.receipt.frames} frames, their hashes together ${frames}; the PCM's ${sha(Buffer.from(plain.receipt.pcm_hashes.join('\n')))}`);
if (process.env.DEEP_SHOW) process.exit(0);
if (held.outcome !== 'exported') throw Error(`the pack rows' export: ${JSON.stringify(held).slice(0, 1500)}`);

const ffmpeg = (args) => { const f = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args]); if (f.status !== 0) throw Error(`ffmpeg ${args.join(' ')}: ${f.stderr}`); };
const frame = (from, k, to) => ffmpeg(['-i', from, '-vf', `select=eq(n\\,${k})`, '-frames:v', '1', join(HERE, to)]);
frame(out('shipped'), 60, 'shipped-row-frame-60.png');
frame(out('rows'), 60, 'pack-row-frame-60.png');
frame(out('rows'), 100, 'pack-row-frame-100.png');
ffmpeg(['-i', out('rows'), '-plays', '0', '-f', 'apng', join(HERE, 'pack-row-captions.apng')]);
if (process.env.KEEP) for (const name of ['shipped', 'rows']) writeFileSync(join(process.env.KEEP, `${name}.mp4`), readFileSync(out(name)));

const line = (name, e) => console.log(`${name}: loudness ${e.loudness_profile} ${e.integrated.toFixed(2)} LUFS, ${e.true_peak.toFixed(2)} dBTP, gain ${e.gain.toFixed(2)} dB; captions ${e.captions.profile}, ${e.captions.cues.length} cues`);
line('shipped rows', plain.receipt);
line('pack rows', held.receipt);
console.log(`frames the two exports share: ${plain.receipt.frame_hashes.filter((h, k) => h === held.receipt.frame_hashes[k]).length} of ${plain.receipt.frames}`);
console.log(`media_heard with tags: match ${tagged.match}, expected ${JSON.stringify(tagged.expected)}, heard ${JSON.stringify(tagged.heard)}`);
for (const name of ['profile.loudness@1', 'profile.caption@1']) {
  const found = listed.registries.find((x) => x.name === name);
  console.log(`${name}: ${found.entries.map((e) => `${e.name} (${e.origin})`).join(', ')}`);
}
for (const name of ['shipped', 'rows']) console.log(`--- ${name}/film.srt\n${readFileSync(join(work, name, 'film.srt'), 'utf8')}`);
for (const f of ['shipped-row-frame-60.png', 'pack-row-frame-60.png', 'pack-row-frame-100.png', 'pack-row-captions.apng']) console.log(`${sha(readFileSync(join(HERE, f)))}  ${f}`);
