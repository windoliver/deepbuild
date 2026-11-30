import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { openAsks } from '@deepbuild/asks';
import { openExtensionHost, openTrust, packageDigest } from '@deepbuild/extension-host';
import { openRecord } from '@deepbuild/record';
import { openSupervisor } from '@deepbuild/supervisor';

const root = process.cwd();
const [binDir, outDir] = process.argv.slice(2).map((p) => resolve(p));
const FFMPEG = process.env.DEEP_FFMPEG ?? 'ffmpeg';
const [W, H, FPS, RATE, FLICKS] = [640, 360, 30, 48_000, 705_600_000];
const FRAME = FLICKS / FPS;
const FRAME_SAMPLES = RATE / FPS;
const LINES = [
  { id: 'l1', text: 'good evening and welcome to the last show this week' },
  { id: 'l2', text: 'our first story takes us down by the old harbor' },
  { id: 'l3', text: 'boats came home early as rain moved over the bay' },
  { id: 'l4', text: 'that is all from us so thank you and goodnight' },
];
const [SLOT, PAUSE, LEAD, TAKE_LEAD, FIRST] = [16, 24, 24, 3, 24];
const LINE_FRAMES = 10 * SLOT;
const FRAMES = FIRST + LINES.length * LINE_FRAMES + (LINES.length - 1) * PAUSE + LEAD;
const AWAY = { first: 300, last: 359 };
const LATE = 3;
const OFFSETS = [0, -1, 1];
const TOOL = 'mouth-pixels@1.0.0';
const MOUTH = { x: 320, top: 195, bottom: 249, closedRows: 5, dark: 110, cheek: [262, 192], skin: 150 };
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Drawn and spoken for the #511 evidence.' };

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const dir = mkdtempSync(join(tmpdir(), 'deep-511-evidence-'));
const store = join(dir, 'store');
mkdirSync(outDir, { recursive: true });
const put = (bytes) => {
  const sha = sha256(bytes);
  mkdirSync(join(store, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(store, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
};

function spokenWord(word) {
  const out = join(dir, `say-${word}.wav`);
  execFileSync('say', ['-v', 'Samantha', '-r', '240', '-o', out, '--data-format=LEF32@48000', word]);
  const b = readFileSync(out);
  const at = b.indexOf(Buffer.from('data')) + 8;
  const x = new Float32Array(b.buffer.slice(b.byteOffset + at, b.byteOffset + at + Math.floor((b.length - at) / 4) * 4));
  let [a, z] = [0, x.length - 1];
  while (a < x.length && Math.abs(x[a]) < 0.01) a++;
  while (z > a && Math.abs(x[z]) < 0.01) z--;
  if (z - a + 1 > (SLOT - 3) * FRAME_SAMPLES) throw Error(`BLOCKED: "${word}" is spoken in ${((z - a + 1) / FRAME_SAMPLES).toFixed(1)} frames, past its slot of ${SLOT}`);
  return x.slice(a, z + 1);
}
function wavOf(samples) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'ascii'); h.writeUInt32LE(36 + samples.length * 4, 4); h.write('WAVEfmt ', 8, 'ascii');
  h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 4, 28);
  h.writeUInt16LE(4, 32); h.writeUInt16LE(32, 34); h.write('data', 36, 'ascii'); h.writeUInt32LE(samples.length * 4, 40);
  return Buffer.concat([h, Buffer.from(samples.buffer, samples.byteOffset, samples.length * 4)]);
}

const lineFrame = (line) => FIRST + line * (LINE_FRAMES + PAUSE);
const takes = LINES.map((l) => {
  const samples = new Float32Array((TAKE_LEAD + LINE_FRAMES + 3) * FRAME_SAMPLES);
  const words = l.text.split(' ').map((text, k) => {
    const voice = spokenWord(text);
    const start = (TAKE_LEAD + SLOT * k) * FRAME_SAMPLES + FRAME_SAMPLES / 2;
    samples.set(voice, start);
    return { text, start, end: start + voice.length };
  });
  const wav = wavOf(samples);
  const pcm = Buffer.from(samples.buffer, samples.byteOffset, samples.length * 4);
  const record = { kind: 'bake.words', analyzer: 'charsiu-aligner@1.0.0', weights: [], pcm_sha256: sha256(pcm), frame: FLICKS / 100, words: words.map((w) => ({ text: w.text, start: w.start * (FLICKS / RATE), end: w.end * (FLICKS / RATE), phonemes: [] })) };
  return { id: l.id, text: l.text, words, wav, record: Buffer.from(JSON.stringify(record)) };
});
const spoken = (late = 0) => takes.flatMap((t, line) => t.words.map((w) => {
  const from = (lineFrame(line) - TAKE_LEAD + late) * FRAME;
  const start = from + w.start * (FLICKS / RATE);
  return { word: `${t.id}.word:${w.text}#1`, start, end: from + w.end * (FLICKS / RATE), frame: Math.floor(start / FRAME) };
}));

function truth(away, joined = false) {
  const open = Array.from({ length: FRAMES }, () => 0.02);
  const found = Array.from({ length: FRAMES }, (_, g) => !(away && g >= AWAY.first && g <= AWAY.last));
  spoken().forEach((w, i, all) => {
    const first = w.frame + OFFSETS[i % OFFSETS.length];
    const last = Math.max(first + 3, Math.floor(w.end / FRAME));
    for (let g = first; g <= last; g++) open[g] = Number((0.35 + 0.45 * Math.sin((Math.PI * (g - first + 0.5)) / (last - first + 1))).toFixed(3));
    const next = all[i + 1];
    if (joined && next && next.start - w.end < FLICKS / 4) for (let g = last + 1; g < next.frame + OFFSETS[(i + 1) % OFFSETS.length]; g++) open[g] = 0.3;
  });
  return { open: open.map((o, g) => (found[g] ? o : 0)), found };
}

const paint = (buf, w, x, y, c) => { if (x >= 0 && y >= 0 && x < w && (y * w + x) * 3 < buf.length) buf.set(c, (y * w + x) * 3); };
function ellipse(buf, w, cx, cy, rx, ry, c) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    const half = rx * Math.sqrt(Math.max(0, 1 - ((y - cy) / ry) ** 2));
    for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) paint(buf, w, x, y, c);
  }
}
function box(buf, w, x0, y0, bw, bh, c) {
  for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + bw; x++) paint(buf, w, x, y, c);
}
const [WALL, COAT, SKIN, HAIR, INK, WHITE, LIPS, INSIDE] = [[205, 214, 224], [168, 186, 210], [232, 190, 160], [70, 48, 36], [30, 30, 35], [250, 250, 250], [150, 60, 60], [80, 18, 24]];
function presenter(front) {
  const b = Buffer.alloc(W * H * 3);
  box(b, W, 0, 0, W, H, WALL);
  ellipse(b, W, 320, 420, 215, 140, COAT);
  box(b, W, 292, 236, 56, 60, SKIN);
  ellipse(b, W, 320, 165, 88, 108, front ? SKIN : HAIR);
  ellipse(b, W, 320, 88, 94, 58, HAIR);
  if (!front) return b;
  for (const x of [284, 356]) {
    ellipse(b, W, x, 150, 15, 9, WHITE);
    ellipse(b, W, x, 150, 6, 7, INK);
    box(b, W, x - 16, 130, 32, 4, HAIR);
  }
  ellipse(b, W, 320, 186, 6, 9, [205, 160, 132]);
  return b;
}
function clip(table, name) {
  const [face, back] = [presenter(true), presenter(false)];
  const out = join(dir, `${name}.mp4`);
  const enc = spawnSync(FFMPEG, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-', '-f', 'lavfi', '-i', `anullsrc=r=${RATE}:cl=mono`,
    '-frames:v', String(FRAMES), '-c:v', 'libx264', '-preset', 'veryfast', '-bf', '0', '-g', String(FPS), '-pix_fmt', 'yuv420p', '-c:a', 'flac', '-sample_fmt', 's16', '-strict', 'experimental', '-t', String(FRAMES / FPS), out], {
    input: Buffer.concat(table.open.map((o, g) => {
      if (!table.found[g]) return back;
      const f = Buffer.from(face);
      const ry = 2 + o * 26;
      ellipse(f, W, MOUTH.x, 222, 30, ry, o > 0.1 ? INSIDE : LIPS);
      return f;
    })), maxBuffer: 1 << 30,
  });
  if (enc.status !== 0) throw Error(`BLOCKED: ffmpeg wrote no ${name} clip: ${enc.stderr}`);
  return readFileSync(out);
}

const WEIGHTS = Buffer.from(JSON.stringify(MOUTH));
function measured(asset) {
  if (!asset.length) return { open: [], found: [] };
  const file = join(dir, `measure-${sha256(asset).slice(0, 12)}.mp4`);
  writeFileSync(file, asset);
  const gray = execFileSync(FFMPEG, ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 30 });
  const [open, found] = [[], []];
  for (let at = 0; at + W * H <= gray.length; at += W * H) {
    const luma = (x, y) => gray[at + y * W + x];
    const face = luma(...MOUTH.cheek) > MOUTH.skin;
    let rows = 0;
    for (let y = MOUTH.top; y <= MOUTH.bottom; y++) if (luma(MOUTH.x, y) < MOUTH.dark) rows++;
    found.push(face);
    open.push(face ? Number(Math.min(1, Math.max(0, (rows - MOUTH.closedRows) / (MOUTH.bottom - MOUTH.top + 1 - MOUTH.closedRows))).toFixed(3)) : 0);
  }
  return { open, found };
}
const server = createServer((request, answer) => {
  const reply = (code, value) => { answer.writeHead(code, { 'content-type': 'application/json' }); answer.end(JSON.stringify(value)); };
  if (request.method === 'GET') return reply(request.url === '/report' ? 200 : 404, { weights: [{ name: 'mouth-box.json', sha256: sha256(WEIGHTS) }], capabilities: ['cpu'] });
  const chunks = [];
  request.on('data', (c) => chunks.push(c)).on('end', () => {
    const asset = Buffer.from(JSON.parse(Buffer.concat(chunks).toString('utf8')).inputs.asset, 'base64');
    const track = { kind: 'face.track', model: TOOL, weights: sha256(WEIGHTS), asset_sha256: sha256(asset), rate: [FPS, 1], ...measured(asset) };
    reply(200, { outputs: { track: Buffer.from(JSON.stringify(track)).toString('base64') } });
  });
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const HOST = `127.0.0.1:${server.address().port}`;

const DOC = Object.fromEntries(['untracked', 'in_sync', 'run_together', 'late', 'away'].map((name, i) => [name, `01JE511D${String(i + 1).padStart(18, '0')}`]));
const ALPHA = { id: 'sess-alpha', thread: 'thread-alpha', name: 'An agent: the presenter film', process: { pid: 4100, start: 1_000 } };
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3000, start: 1_000 }];
function film(clipSha, attached, late = 0) {
  return {
    format: 1, id: 'presenter', profile: 'film', title: 'A presenter reads four lines', description: 'A drawn presenter whose mouth opens with each of 40 spoken words, for the #511 evidence.',
    size: [W, H], locale: 'en', camera: 'cam', transport: { span: `${FRAMES}f`, frame_rate: [FPS, 1], sample_rate: RATE },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [W / 2, H / 2, 0], view_width: W } },
      presenter: { id: 'presenter', kind: 'image@1', name: 'The presenter', order: 'a1', params: { asset: clipSha, box: [0, 0, W, H], fit: 'fill', alt: 'A presenter speaking to the camera', frames: { start: '0s', in: 0, rate: [1, 1] } } },
    },
    assets: { clip: { sha256: clipSha, license: LICENSE, attached }, ...Object.fromEntries(takes.map((t) => [`voice_${t.id}`, { sha256: t.sha, license: LICENSE, attached: [t.words_sha] }])) },
    strips: { presenter_sound: { track: 1, src: clipSha, start: '0s', in: 0, out: FRAMES * FRAME, rate: 1 } },
    script: {
      narrator: { name: 'The presenter', license: LICENSE, synthetic: true },
      lines: Object.fromEntries(takes.map((t, line) => [t.id, { t: `${lineFrame(line) - TAKE_LEAD + late}f`, text: t.text, recording: { asset: `voice_${t.id}` } }])),
      captions: { profile: 'netflix-en-adult' },
    },
  };
}

function showRun(bin, calls) {
  const scenario = { evidence: store, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: Object.fromEntries(Object.values(DOC).map((d) => [d, { panel: 'main' }])), calls };
  const run = spawnSync(join(bin, 'deep-show'), ['run'], { cwd: root, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 1_800_000 });
  const answer = JSON.parse(run.stdout || '{}');
  if (run.status !== 0 || answer.ok !== true) throw Error(`deep-show run exit ${run.status}: ${String(run.error ?? '')} ${String(run.stdout).slice(0, 600)} ${String(run.stderr).slice(-600)}`);
  return answer.replies;
}
const present = (doc, document) => ({ call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc, document, include: ['issues'] });

async function canvasCore(bin) {
  const child = spawn(join(bin, 'deep-show'), ['canvas'], { cwd: root, stdio: ['pipe', 'pipe', 'ignore'] });
  const waiting = [];
  createInterface({ input: child.stdout }).on('line', (line) => waiting.shift()?.(JSON.parse(line)));
  const send = (line) => new Promise((done) => { waiting.push(done); child.stdin.write(`${JSON.stringify(line)}\n`); });
  const world = { evidence: store, sessions: { [ALPHA.id]: { thread: ALPHA.thread, name: ALPHA.name, process: ALPHA.process } }, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, packs: [], docs: Object.fromEntries(Object.values(DOC).map((d) => [d, { panel: 'main' }])) };
  const set = await send({ world });
  if (set.ok !== true) throw Error(`the canvas core refused the world: ${JSON.stringify(set).slice(0, 400)}`);
  return { call: async (call) => { const a = await send({ call }); return a.ok === true && a.reply ? a.reply : a; }, close: () => process.kill(child.pid, 'SIGTERM') };
}

const GLYPHS = {
  'A': '01110100011000111111100011000110001', 'B': '11110100011000111110100011000111110', 'C': '01110100011000010000100001000101110', 'D': '11110100011000110001100011000111110',
  'E': '11111100001000011110100001000011111', 'F': '11111100001000011110100001000010000', 'G': '01110100011000010111100011000101110', 'H': '10001100011000111111100011000110001',
  'I': '01110001000010000100001000010001110', 'J': '00111000100001000010000101001001100', 'K': '10001100101010011000101001001010001', 'L': '10000100001000010000100001000011111',
  'M': '10001110111010110101100011000110001', 'N': '10001110011010110011100011000110001', 'O': '01110100011000110001100011000101110', 'P': '11110100011000111110100001000010000',
  'Q': '01110100011000110001101011001001101', 'R': '11110100011000111110101001001010001', 'S': '01111100001000001110000010000111110', 'T': '11111001000010000100001000010000100',
  'U': '10001100011000110001100011000101110', 'V': '10001100011000110001100010101000100', 'W': '10001100011000110101101011101110001', 'X': '10001100010101000100010101000110001',
  'Y': '10001100010101000100001000010000100', 'Z': '11111000010001000100010001000011111', '0': '01110100011001110101110011000101110', '1': '00100011000010000100001000010001110',
  '2': '01110100010000100010001000100011111', '3': '11110000010000101110000010000111110', '4': '00010001100101010010111110001000010', '5': '11111100001111000001000011000101110',
  '6': '00110010001000011110100011000101110', '7': '11111000010001000100010000100001000', '8': '01110100011000101110100011000101110', '9': '01110100011000101111000010001001100',
  '.': '00000000000000000000000000110001100', '-': '00000000000000011111000000000000000', ':': '00000011000110000000011000110000000', '_': '00000000000000000000000000000011111',
};
function text(buf, w, x, y, words, c, scale = 2) {
  [...words.toUpperCase()].forEach((ch, i) => {
    const bits = GLYPHS[ch] ?? '';
    for (let n = 0; n < bits.length; n++) if (bits[n] === '1') box(buf, w, x + i * 6 * scale + (n % 5) * scale, y + Math.floor(n / 5) * scale, scale, scale, c);
  });
}

const tables = { face: truth(false), away: truth(true), joined: truth(false, true) };
const clips = { face: clip(tables.face, 'presenter'), away: clip(tables.away, 'presenter-away'), joined: clip(tables.joined, 'presenter-joined') };
const clipSha = { face: put(clips.face), away: put(clips.away), joined: put(clips.joined) };
for (const t of takes) { t.sha = put(t.wav); t.words_sha = put(t.record); }

const home = join(dir, 'deepbuild');
mkdirSync(home, { recursive: true });
const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
const trust = await openTrust({ record, now: Date.now });
const core = await canvasCore(binDir);
const folders = { lipsync: join(root, 'packages/checks/lipsync'), track: join(root, 'packages/jobs/face-track') };
const release = Object.values(folders).map((folder) => { const m = JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')); return { id: m.id, version: m.version, digest: packageDigest(folder) }; });
const host = await openExtensionHost({ record, asks, supervisor, trust, home, release, now: Date.now, canvas: (call) => core.call(call) });
await host.ready();
const toolFolder = join(dir, 'mouth-pixels');
mkdirSync(toolFolder);
writeFileSync(join(toolFolder, 'index.ts'), `export default async function (deep: any): Promise<void> {\n  await deep.registerJobTool('face.track', { tool: '${TOOL}', params: { type: 'object', properties: {}, required: [], additionalProperties: false }, run: { url: 'http://${HOST}/${TOOL}' }, weights: [{ name: 'mouth-box.json', sha256: '${sha256(WEIGHTS)}' }], qualification: { same_bytes: true } });\n}\n`);
writeFileSync(join(toolFolder, 'deepbuild.json'), `${JSON.stringify({ id: 'test/mouth-pixels', version: '1.0.0', digest: 'd1:', job_tools: [{ kind: 'face.track', tool: TOOL, host: HOST }], requires: { preview: ['deep.registerJobTool'] } }, null, 2)}\n`);
const toolManifest = JSON.parse(readFileSync(join(toolFolder, 'deepbuild.json'), 'utf8'));
writeFileSync(join(toolFolder, 'deepbuild.json'), `${JSON.stringify({ ...toolManifest, digest: packageDigest(toolFolder) }, null, 2)}\n`);
const installs = {};
for (const [name, from, grant] of [['track', folders.track, {}], ['lipsync', folders.lipsync, { docs: Object.values(DOC) }], ['tool', toolFolder, {}]]) {
  const installed = await host.install({ from, builtBy: null, grant });
  const conformance = await host.check(installed);
  const load = await host.load(installed);
  installs[name] = { id: installed.id, conformance: conformance.passed, load: `${load.status}${load.place ? ` in the ${load.place}` : ''}`, reasons: conformance.reasons };
  if (!conformance.passed || load.status !== 'loaded') throw Error(`${installed.id} didn't install: ${JSON.stringify(installs[name])} ${JSON.stringify(load)}`);
}

const tracked = {};
for (const name of ['face', 'away', 'joined']) {
  const outputs = await host.runJobTool(TOOL, 'face.track', {}, { asset: clips[name] });
  const bytes = Buffer.from(outputs.track);
  const held = await host.runCheck('face.track_record', { kind: 'face.track_record', runner: TOOL, inputs: [], depth: 'job', oracle: 'code', contract: null, outputs: { track: bytes.toString('base64') }, job: { params: {}, inputs: { asset: clips[name].toString('base64') } } }, { checkout: dir, deadline: 600_000 });
  if (held.outcome !== 'passed') throw Error(`face.track_record refused ${TOOL}'s output: ${JSON.stringify(held.failures)}`);
  const table = JSON.parse(bytes.toString('utf8'));
  const drawn = tables[name];
  const opens = (t) => t.open.flatMap((o, g) => (t.found[g] && o >= 0.15 && (g === 0 || (t.found[g - 1] && t.open[g - 1] < 0.15)) ? [g] : []));
  tracked[name] = {
    sha: put(bytes), table, record_check: held.outcome, frames: table.open.length,
    found_differs: table.found.filter((f, g) => f !== drawn.found[g]).length,
    open_max_difference: Number(Math.max(...table.open.map((o, g) => Math.abs(o - drawn.open[g]))).toFixed(3)),
    openings: opens(table).length, openings_differ: JSON.stringify(opens(table)) === JSON.stringify(opens(drawn)) ? 0 : opens(table).filter((g) => !opens(drawn).includes(g)).length + opens(drawn).filter((g) => !opens(table).includes(g)).length,
  };
}

const films = {
  untracked: film(clipSha.face, []), in_sync: film(clipSha.face, [tracked.face.sha]), run_together: film(clipSha.joined, [tracked.joined.sha]),
  late: film(clipSha.face, [tracked.face.sha], LATE), away: film(clipSha.away, [tracked.away.sha]),
};
const runs = {};
for (const [name, document] of Object.entries(films)) {
  const shown = await core.call({ call: 'deep_show', session: ALPHA.id, doc: DOC[name], document, include: ['issues'] });
  if (shown.outcome !== 'presented') throw Error(`the canvas core didn't present ${name}: ${JSON.stringify(shown).slice(0, 800)}`);
  const input = { doc: `${DOC[name]}@${shown.rev}`, subject: 'presenter', words: LINES.map((l) => l.id), track: { model: TOOL, weights: sha256(WEIGHTS) } };
  const r = await host.runCheck('lipsync.video', { kind: 'lipsync.video', runner: 'deepbuild/lipsync', inputs: [], depth: 'journey', oracle: 'code', contract: null, lipsync: input }, { checkout: dir, deadline: 600_000 });
  runs[name] = { rev: shown.rev, outcome: r.outcome, tests_run: r.testsRun, failures: r.failures.map((f) => f.message), lipsync: { ...r.lipsync, found: undefined }, found: r.lipsync?.found ?? [], evidence: r.evidence.length };
}
const expected = { untracked: 'missing', in_sync: 'passed', run_together: 'passed', late: 'failed', away: 'uncounted' };
for (const [name, outcome] of Object.entries(expected)) if (runs[name].outcome !== outcome) throw Error(`${name} reads ${runs[name].outcome}, not ${outcome}: ${JSON.stringify(runs[name]).slice(0, 1200)}`);

const PATHS = ['items/presenter/plays', 'strips/presenter_sound/plays', 'script/lines/l1/words', `records/${tracked.face.sha}`];
const queried = showRun(binDir, [present(DOC.in_sync, films.in_sync), { call: 'deep_query', plugin: { id: 'deepbuild/lipsync', docs: [DOC.in_sync] }, doc: DOC.in_sync, paths: PATHS }])[1];
const reads = { binary: sha256(readFileSync(join(binDir, 'deep-show'))), answered: PATHS.filter((p) => queried.values?.[p]?.[0] != null), unresolved: (queried.unresolved ?? []).filter((u) => u.code === 'ref_unresolved').map((u) => u.path) };

const exported = {};
for (const name of ['in_sync', 'run_together', 'late', 'away']) {
  const out = join(dir, `${name}.mp4`);
  const reply = showRun(binDir, [present(DOC[name], films[name]), { call: 'export', doc: DOC[name], out, video: { codec: 'h264' }, audio: { codec: 'aac' }, captions: { mode: 'open' } }])[1];
  if (['blocked', 'failed', 'refused'].includes(reply.outcome) || !existsSync(out)) throw Error(`the export of ${name} reads ${JSON.stringify(reply).slice(0, 800)}`);
  exported[name] = out;
}

const [PW, PH, BAND] = [320, 180, 124];
const PANELS = [
  { name: 'in_sync', title: 'IN SYNC', verdict: `PASS  ${runs.in_sync.tests_run} JUDGED`, color: [40, 150, 80], late: 0, table: tracked.face.table },
  { name: 'run_together', title: 'WORDS RUN TOGETHER', verdict: `PASS  ${runs.run_together.tests_run} JUDGED`, color: [40, 150, 80], late: 0, table: tracked.joined.table },
  { name: 'late', title: 'SOUND 3 FRAMES LATE', verdict: `FAIL  LATE  ${runs.late.found.filter((f) => f.code === 'lipsync.late').length} WORDS`, color: [200, 60, 50], late: LATE, table: tracked.face.table },
  { name: 'away', title: 'FACE AWAY 2 S', verdict: 'INCONCLUSIVE  NO_FACE', color: [200, 140, 30], late: 0, table: tracked.away.table },
];
const BW = PW * 4;
const [GROUND, RULE, MUTED, BAR] = [[250, 250, 248], [28, 28, 30], [150, 150, 158], [70, 90, 140]];
function band(frame) {
  const b = Buffer.alloc(BW * BAND * 3);
  box(b, BW, 0, 0, BW, BAND, GROUND);
  PANELS.forEach((p, i) => {
    const x0 = i * PW;
    text(b, BW, x0 + 8, 6, p.title, RULE);
    text(b, BW, x0 + 8, 26, p.verdict, p.color);
    const [mid, top, tall, px] = [x0 + PW / 2, 50, 62, 3];
    const lateWords = new Set(runs[p.name].found.filter((f) => f.code === 'lipsync.late').map((f) => f.word));
    const hidden = new Set(runs[p.name].found.filter((f) => f.code === 'lipsync.no_face').flatMap((f) => f.words));
    for (let g = frame - 50; g <= frame + 50; g++) {
      if (g < 0 || g >= p.table.open.length) continue;
      const x = Math.round(mid + (g - frame) * px);
      if (!p.table.found[g]) box(b, BW, x, top, px, tall, [245, 222, 170]);
      else box(b, BW, x, Math.round(top + tall - 2 - p.table.open[g] * (tall - 6)), px - 1, Math.round(2 + p.table.open[g] * (tall - 6)), BAR);
    }
    for (const w of spoken(p.late)) {
      const x = Math.round(mid + (w.frame - frame) * px);
      if (x > x0 + 4 && x < x0 + PW - 4) box(b, BW, x, top - 4, 2, tall + 8, lateWords.has(w.word) ? [200, 60, 50] : hidden.has(w.word) ? MUTED : [40, 150, 80]);
    }
    box(b, BW, mid, top - 8, 1, tall + 16, RULE);
    box(b, BW, x0 + PW - 1, 0, 1, BAND, [225, 225, 222]);
  });
  return b;
}
const bandFile = join(dir, 'band.rgb');
writeFileSync(bandFile, Buffer.concat(Array.from({ length: FRAMES }, (_, g) => band(g))));
const composed = join(outDir, 'presenter.mp4');
execFileSync(FFMPEG, ['-v', 'error', '-y', ...PANELS.flatMap((p) => ['-i', exported[p.name]]), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${BW}x${BAND}`, '-r', String(FPS), '-i', bandFile,
  '-filter_complex', `[0:v]scale=${PW}:${PH}[a];[1:v]scale=${PW}:${PH}[b];[2:v]scale=${PW}:${PH}[c];[3:v]scale=${PW}:${PH}[d];[a][b][c][d]hstack=4[top];[top][4:v]vstack[v]`, '-map', '[v]', '-map', '0:a', '-frames:v', String(FRAMES),
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', composed]);
const still = AWAY.first + 7;
execFileSync(FFMPEG, ['-v', 'error', '-y', '-ss', String(still / FPS), '-i', composed, '-frames:v', '1', join(outDir, 'sheet.png')]);

core.close();
await host.close().catch(() => undefined);
await supervisor.close().catch(() => undefined);
await record.close().catch(() => undefined);
server.close();
const readings = {
  machine: { load_1m: Number(loadavg()[0].toFixed(1)) }, film: { frames: FRAMES, frame_rate: FPS, words: spoken().length, slot_frames: SLOT, pause_frames: PAUSE },
  installs, tool: { tool: TOOL, weights: sha256(WEIGHTS), host: 'a local process this script starts', tracked: Object.fromEntries(Object.entries(tracked).map(([k, v]) => [k, { ...v, table: undefined }])) },
  deep_query: reads, runs, sheet_frame: still, clip: { sha256: sha256(readFileSync(composed)), bytes: readFileSync(composed).length },
};
writeFileSync(join(outDir, 'readings.json'), `${JSON.stringify(readings, null, 2)}\n`);
rmSync(dir, { recursive: true, force: true });
console.log(JSON.stringify({ runs: Object.fromEntries(Object.entries(runs).map(([k, v]) => [k, `${v.outcome}, ${v.tests_run} judged, ${v.found.length} found`])), tracked: readings.tool.tracked, deep_query: reads, clip: readings.clip }, null, 1));
process.exit(0);
