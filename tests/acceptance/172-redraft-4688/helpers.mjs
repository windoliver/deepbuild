import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brotliCompressSync, constants, deflateSync, gunzipSync } from 'node:zlib';

const os = createRequire(import.meta.url)('node:os');
const realLoadavg = os.loadavg.bind(os);
export const CORES = os.cpus().length;
export const PLANTED_LOAD = CORES * 4 + 8;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
const TARGET = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');

export const bench = await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href);

export const TEST_MS = 3_600_000;
export const FIRST_FRAME_LIMIT_MS = 3000;
export const FRAME_LIMIT_MS = 1000 / 60;
export const PLAYER_LIMIT_BYTES = 12_000_000;
export const RUNS = 5;

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const blocked = (why) => new Error(`BLOCKED: ${why}; this is not a pass`);


const cargoEnv = () => ({ ...process.env, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0' });
const bins = mkdtempSync(join(tmpdir(), 'deep-172-4688-bins-'));
process.on('exit', () => rmSync(bins, { recursive: true, force: true }));
const built = new Map();

function build(bin, features) {
  const key = `${bin}:${features ?? ''}`;
  if (built.has(key)) return built.get(key);
  const args = ['build', '--locked', '--bin', bin, ...(features ? ['--no-default-features', '--features', features] : [])];
  // deadline: a cold build of deep-show and its web player sets on a loaded machine takes many minutes; past 50 minutes it is a hang
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: cargoEnv(), timeout: 3_000_000, killSignal: 'SIGKILL' });
  if (r.error || r.status !== 0) {
    const said = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000);
    throw blocked(`cargo ${args.join(' ')} didn't build (${r.error?.message ?? `exit ${r.status}`}): ${said}`);
  }
  const to = join(bins, `${bin}-${features ?? 'default'}`);
  copyFileSync(join(TARGET, 'debug', bin), to);
  built.set(key, to);
  return to;
}
export const showBin = () => build('deep-show', 'full');
const logicBin = () => build('deep-logic', null);

const FLICKS = 705_600_000;
const STEP = FLICKS / 60;
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #172 acceptance tests at test time.' };
const order = (k) => `a${String(k).padStart(4, '0')}`;

export function putEvidence(evidence, bytes) {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

export function solidPng(w, h, rgb) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgb, y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const uleb = (n) => { const o = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
function sleb(n) {
  const o = [];
  for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
}
const i32 = (n) => [0x41, ...sleb(n)];
const LOAD_I32 = [0x28, 0x02, 0x00];
const LOAD_F64 = [0x2b, 0x03, 0x00];
const STORE_F64 = [0x39, 0x03, 0x00];
const WRITES_AT = 4096;

function logicModule(step) {
  const name = (s) => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
  const section = (id, body) => [id, ...uleb(body.length), ...body];
  const vec = (items) => [...uleb(items.length), ...items.flat()];
  const body = (code) => { const b = [0x00, ...code, 0x0b]; return [...uleb(b.length), ...b]; };
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...i32(0), 0x0b], [0x7f, 0x00, ...i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body([]), body(step)])),
  ]);
  return { bytes, sha: sha256(bytes) };
}

function layoutOf(reads, writes) {
  const probe = logicModule([]);
  const call = { call: 'check', piece: { seed: 172, controls: Object.fromEntries(reads.map((c) => [c, { kind: 'slider' }])), items: { probe: { kind: 'logic@1', params: { program: probe.sha, reads, writes } } }, assets: { [probe.sha]: probe.bytes.toString('base64') } } };
  // deadline: one check call to deep-logic answers in well under a second; ten minutes is a hang
  const r = spawnSync(logicBin(), [], { cwd: REPO, input: `${JSON.stringify(call)}\n`, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  if (r.error || r.status !== 0) throw blocked(`deep-logic's check, the layout probe for the lab's program, didn't run (${r.error?.message ?? `exit ${r.status}`}): ${(r.stderr ?? '').slice(-1500)}`);
  const reply = JSON.parse(r.stdout.split('\n').find(Boolean) ?? 'null');
  const entries = reply?.items?.probe?.layout?.entries;
  if (reply?.ok !== true || !Array.isArray(entries)) throw blocked(`deep-logic's check gave no layout for the lab's program: ${JSON.stringify(reply).slice(0, 1500)}`);
  const at = (region, n) => {
    const e = entries.find((x) => x.region === region && x.name === n);
    if (!e) throw blocked(`deep-logic's layout has no ${region} entry ${n}: ${JSON.stringify(entries)}`);
    return e.offset;
  };
  return { read: (c) => at('reads', c), write: (w) => WRITES_AT + at('writes', w) };
}

function scorerProgram() {
  const l = layoutOf(['kick'], { score: { type: 'f64' } });
  const w = l.write('score');
  return logicModule([...i32(w), ...i32(w), ...LOAD_F64, ...i32(l.read('kick')), ...LOAD_I32, 0xb8, 0xa0, ...STORE_F64]);
}

export const LAB = { id: '01JB172R4688000000000000L1', size: [1920, 1080], steps: 600, kicks: [30, 150, 270, 390, 510] };

export function labDoc(evidence) {
  const program = scorerProgram();
  putEvidence(evidence, program.bytes);
  const world = {
    kind: 'physics.world@1', dimensions: 3, step_rate: 60, substeps: 4, gravity: [0, -9.81, 0], seed: 172, mode: 'dynamic',
    capacity: { bodies: 8, shapes: 8, joints: 0, contacts: 64, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' }, checkpoint: { every: 60 },
    contact_materials: { turf: { friction: 0.6, restitution: 0 }, rubber: { friction: 0.6, restitution: 0.3, density: 1000 } },
    shapes: { floor: { kind: 'box', half: [20, 0.1, 10] }, ball: { kind: 'sphere', radius: 0.11 }, goal: { kind: 'box', half: [0.2, 0.6, 1.2] } },
    bodies: {
      floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'turf' }], pose: { pos: [0, -0.1, 0] } },
      goal: { kind: 'static', shapes: [{ shape: 'goal', contact_material: 'turf' }], pose: { pos: [8, 0.6, 0] } },
      ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'rubber' }], pose: { pos: [0, 0.11, 0] }, mass: 0.43, sleep: false },
    },
    inputs: { kick: { kind: 'launch', targets: ['ball'], on: { control: 'kick', each: 'entry' }, data: { linear: [6, 2, 0] } } },
    outputs: { ball: { from: 'ball', read: 'pose', to: 'items/ball/at' } },
  };
  const items = [
    ['cam', { kind: 'camera@1', params: { projection: 'perspective', position: [4, 3, 12], target: [4, 0.5, 0], fov: 40, near: 0.1, far: 200 } }],
    ['floor', { kind: 'mark.box@1', params: { size: [40, 0.2, 20] }, at: { pos: [0, -0.1, 0] } }],
    ['goal', { kind: 'mark.box@1', params: { size: [0.4, 1.2, 2.4] }, at: { pos: [8, 0.6, 0] } }],
    ['ball', { kind: 'mark.sphere@1', params: { size: [0.22, 0.22, 0.22] }, at: { pos: [0, 0.11, 0] } }],
    ['score_bar', { kind: 'mark.box@1', role: 'part', params: { size: [0.4, 0.4, 0.4] }, at: { pos: [-4, 3, 0] } }],
    ['scorer', { kind: 'logic@1', params: { program: program.sha, step_rate: 60, reads: ['kick'], writes: { score: { type: 'f64' } } } }],
  ];
  return {
    format: 1, id: LAB.id, profile: 'scene', title: 'A kick lab that keeps score', description: 'A ball kicked at a goal, a logic item that counts the kicks and a bar that shows the score.',
    size: LAB.size, camera: 'cam', seed: 172, transport: { span: '10s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', physics: '^1', logic: '^1', input: '^1' } },
    controls: { kick: { kind: 'press', class: 'document', label: 'Kick', role: 'button', keys: { k: 1 } } },
    worlds: { field: world },
    drivers: { score: { target: 'items/score_bar/at/pos/0', expr: '-4 + 0.5 * s', vars: { s: 'scorer.score' } } },
    channels: { pan: { target: 'items/cam/params/position/0', type: 'f32', keys: { k0: { t: '0s', value: 2, interp: 'linear' }, k1: { t: '10s', value: 6, interp: 'linear' } } } },
    assets: { scorer_program: { sha256: program.sha, license: LICENSE } },
    items: Object.fromEntries(items.map(([id, item], k) => [id, { id, name: id, order: order(k), ...item }])),
  };
}
export const labTrack = () => LAB.kicks.map((k, seq) => ({ t: k * STEP, seq, control: 'kick', value: 1, writer: 'you', player: 1 }));

export const PICTURES = { id: '01JB172R4688000000000000P1', size: [1280, 720], big: 2048, thumbs: 64, thumb: 256 };

export function picturesDoc(evidence) {
  const [w, h] = PICTURES.size;
  const sources = [];
  const items = [
    ['cam', { kind: 'camera@1', params: { projection: 'orthographic', target: [w / 2, h / 2, 0], view_width: w } }],
    ['back', { kind: 'rect@1', role: 'decoration', params: { box: [0, 0, w, h], paint: { fill: { role: 'ground' } } } }],
    ['band', { kind: 'rect@1', role: 'decoration', params: { box: [0, (2 * h) / 3, w, h / 3], paint: { fill: { role: 'ink' } } } }],
  ];
  const assets = {};
  const big = putEvidence(evidence, solidPng(PICTURES.big, PICTURES.big, [200, 120, 60]));
  sources.push(big);
  assets.big = { sha256: big, license: LICENSE };
  items.push(['big', { kind: 'image@1', role: 'part', params: { asset: big, box: [32, 32, 512, 512], fit: 'fill', alt: 'A 2,048 px picture' } }]);
  for (let k = 0; k < PICTURES.thumbs; k++) {
    const sha = putEvidence(evidence, solidPng(PICTURES.thumb, PICTURES.thumb, [k * 4, (k * 37) % 256, 255 - k * 3]));
    sources.push(sha);
    assets[`thumb_${k}`] = { sha256: sha, license: LICENSE };
    items.push([`thumb_${k}`, { kind: 'image@1', role: 'part', params: { asset: sha, box: [600 + (k % 8) * 72, 32 + Math.floor(k / 8) * 72, 64, 64], fit: 'fill', alt: `Thumbnail ${k + 1}` } }]);
  }
  const doc = {
    format: 1, id: PICTURES.id, profile: 'figure', title: 'A picture and 64 thumbnails', description: 'One 2,048 px PNG and 64 small PNGs, drawn at once.',
    size: PICTURES.size, camera: 'cam', transport: { span: '2s', frame_rate: [30, 1] }, assets,
    items: Object.fromEntries(items.map(([id, item], k) => [id, { id, name: id, order: order(k), ...item }])),
  };
  return { doc, sources };
}

export function exportWeb(evidence, document, out, track = []) {
  const peer = { pid: 3002, start: 3000 };
  const processes = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3000 }];
  const calls = [{ call: 'deep show', peer, doc: document.id, document }, { call: 'export', doc: document.id, out, video: { codec: 'web' }, track }];
  const sc = { evidence, sessions: {}, processes, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [document.id]: { panel: 'main' } }, calls };
  // deadline: an export of a piece this size takes seconds; twenty minutes is a hang
  const r = spawnSync(showBin(), ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_200_000, killSignal: 'SIGKILL' });
  assert.equal(r.error?.message ?? '', '', `${document.title}: deep-show run ran`);
  assert.equal(r.status, 0, `${document.title}: deep-show run exits 0; stderr: ${(r.stderr ?? '').slice(-1500)}`);
  const answer = JSON.parse(r.stdout.trim());
  assert.equal(answer.ok, true, `${document.title}: deep-show run takes the scenario: ${JSON.stringify(answer).slice(0, 2000)}`);
  assert.equal(answer.replies?.[0]?.outcome, 'presented', `${document.title} is presented: ${JSON.stringify(answer.replies?.[0]).slice(0, 2000)}`);
  const reply = answer.replies?.[1];
  assert.equal(reply?.outcome, 'exported', `${document.title} is exported to the web: ${JSON.stringify(reply).slice(0, 3000)}`);
  return reply.receipt;
}

export function bundleOf(out) {
  const index = readFileSync(join(out, 'index.html'), 'utf8');
  const data = index.match(/<script type="application\/json" id="deep-bundle">([\s\S]*?)<\/script>/);
  const map = index.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(data && map, 'the bundle\'s index page holds its manifest and its import map');
  return { manifest: JSON.parse(data[1]), imports: JSON.parse(map[1]).imports ?? {} };
}

const brotli11 = (b) => brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } }).length;

export function playerSize(out) {
  const { manifest, imports } = bundleOf(out);
  const wasmSha = manifest.player?.wasm;
  const stored = (manifest.files ?? []).find((f) => (f.inflated?.sha256 ?? f.sha256) === wasmSha);
  assert.ok(stored, `the bundle lists its player ${wasmSha} among its files`);
  const kept = readFileSync(join(out, stored.path));
  const wasm = stored.inflated ? gunzipSync(kept) : kept;
  assert.equal(sha256(wasm), wasmSha, `the player ${stored.path} is the WebAssembly the manifest names`);
  const gluePath = String(imports['deep-player-glue'] ?? '').replace(/^\.\//, '');
  assert.ok(gluePath && existsSync(join(out, gluePath)), `the bundle holds the player's page glue the import map names (${gluePath})`);
  const glue = readFileSync(join(out, gluePath));
  const wasmBrotli = brotli11(wasm);
  const glueBrotli = brotli11(glue);
  return { wasm: { path: stored.path, bytes: wasm.length, brotli: wasmBrotli }, glue: { path: gluePath, bytes: glue.length, brotli: glueBrotli }, total: wasmBrotli + glueBrotli };
}

const SERVER = `
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[1]);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.txt': 'text/plain' };
const s = http.createServer((q, r) => {
  let rel = decodeURIComponent((q.url || '/').split('?')[0].split('#')[0]).replace(/^\\/+/, '');
  if (rel === '') rel = 'index.html';
  const file = path.resolve(root, rel);
  let body = null;
  if (file.startsWith(root + path.sep)) { try { body = fs.readFileSync(file); } catch {} }
  if (!body) { r.statusCode = 404; r.end(); return; }
  let type = types[path.extname(file)] || 'application/octet-stream';
  if (body.length >= 4 && body[0] === 0 && body[1] === 0x61 && body[2] === 0x73 && body[3] === 0x6d) type = 'application/wasm';
  r.setHeader('content-type', type);
  r.setHeader('cache-control', 'no-store');
  r.end(body);
});
s.listen(0, '127.0.0.1', () => console.log(s.address().port));`;

export async function serve(root) {
  const child = spawn(process.execPath, ['-e', SERVER, root], { stdio: ['ignore', 'pipe', 'inherit'] });
  const port = await new Promise((done, fail) => {
    // deadline: a node:http listener starts in well under a second; a minute means it never will
    const timer = setTimeout(() => fail(blocked('the bundle\'s server didn\'t listen within 60 s')), 60_000);
    child.stdout.once('data', (d) => { clearTimeout(timer); done(Number(String(d).trim())); });
    child.once('error', (e) => { clearTimeout(timer); fail(blocked(`the bundle's server didn't start: ${e.message}`)); });
  });
  return {
    origin: `http://127.0.0.1:${port}`,
    stop: () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); },
  };
}

export const CHROME = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_ARGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain',
  '--password-store=basic', '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
  '--disable-gpu-vsync', '--disable-frame-rate-limit', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows', '--window-size=1920,1080',
];
const READY_HOOK = `(() => {
  const say = (m) => { try { globalThis.__deep4688Say(m); } catch {} };
  addEventListener('ready', () => { if (window.__deep4688Ready === undefined) window.__deep4688Ready = performance.now(); say('ready'); }, true);
  addEventListener('DOMContentLoaded', () => say('page ' + location.href));
  new MutationObserver(() => { if (document.querySelector('[data-deep-notice]')) say('notice'); }).observe(document, { childList: true, subtree: true });
})();`;
const OURS = /\/index\.html(#.*)?$/;

export async function openChrome() {
  if (!existsSync(CHROME)) throw blocked(`no Google Chrome at ${CHROME} (set CHROME_BIN); the budgets are measured in Chrome`);
  const profile = mkdtempSync(join(tmpdir(), 'deep-172-4688-chrome-'));
  const proc = spawn(CHROME, [...CHROME_ARGS, `--user-data-dir=${profile}`, 'about:blank'], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
  const kill = () => {
    try { process.kill(-proc.pid, 'SIGKILL'); } catch {}
    rmSync(profile, { recursive: true, force: true });
  };
  const url = await new Promise((done, fail) => {
    let said = '';
    const stop = (why) => { clearTimeout(timer); kill(); fail(blocked(why)); };
    // deadline: Chrome says where its DevTools listen within seconds of starting; a minute without it means it won't
    const timer = setTimeout(() => stop(`Chrome at ${CHROME} opened no DevTools port within 60 s`), 60_000);
    proc.stderr.on('data', (d) => {
      said += String(d);
      const m = said.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); proc.stderr.resume(); done(m[1]); }
    });
    proc.once('exit', (code) => stop(`Chrome at ${CHROME} ended (${code}) before it opened a DevTools port: ${said.slice(-1500)}`));
    proc.once('error', (e) => stop(`Chrome at ${CHROME} didn't start: ${e.message}`));
  });
  const ws = new WebSocket(url);
  await new Promise((done, fail) => {
    // deadline: a DevTools socket on loopback opens at once; thirty seconds without it is a browser that won't answer
    const timer = setTimeout(() => { kill(); fail(blocked('no DevTools connection to Chrome within 30 s')); }, 30_000);
    ws.addEventListener('open', () => { clearTimeout(timer); done(); });
    ws.addEventListener('error', () => { clearTimeout(timer); kill(); fail(blocked('no DevTools connection to Chrome')); });
  });
  let n = 0;
  const pending = new Map();
  const listeners = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(String(ev.data));
    if (m.id === undefined) {
      for (const l of listeners) if (l.method === m.method && l.sessionId === m.sessionId) l.on(m.params ?? {});
      return;
    }
    const p = pending.get(m.id);
    pending.delete(m.id);
    if (p) { if (m.error) p.fail(new Error(`${p.method}: ${m.error.message}`)); else p.done(m.result ?? {}); }
  });
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
    const id = ++n;
    // deadline: a DevTools command, an awaited page script among them, answers within minutes; a 600-step pass at 1080p is at most tens of seconds
    const timer = setTimeout(() => { pending.delete(id); fail(new Error(`${method}: no answer within 300 s`)); }, 300_000);
    pending.set(id, { method, done: (r) => { clearTimeout(timer); done(r); }, fail: (e) => { clearTimeout(timer); fail(e); } });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  return {
    async page(address, [width, height]) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const on = (m, p) => send(m, p, sessionId);
      const heard = [];
      const waiters = [];
      listeners.push({ method: 'Runtime.bindingCalled', sessionId, on: (p) => {
        if (p.name !== '__deep4688Say') return;
        heard.push(String(p.payload));
        for (const w of waiters.splice(0)) w();
      } });
      const settled = () => heard.some((h) => h === 'ready' || h === 'notice' || (h.startsWith('page ') && !OURS.test(h.slice(5))));
      await on('Page.enable');
      await on('Runtime.enable');
      await on('Runtime.addBinding', { name: '__deep4688Say' });
      await on('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await on('Page.addScriptToEvaluateOnNewDocument', { source: READY_HOOK });
      await on('Page.navigate', { url: address });
      return {
        async evaluate(expression) {
          const r = await on('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
          if (r.exceptionDetails) throw new Error(`a script in the page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
          return r.result?.value;
        },
        settled: (ms) => new Promise((done) => {
          if (settled()) { done(true); return; }
          // deadline: a bundle of a few MB on loopback loads in seconds; this long without ready, a notice or the fallback page is a player that never starts
          const timer = setTimeout(() => done(false), ms);
          const check = () => { if (settled()) { clearTimeout(timer); done(true); } else waiters.push(check); };
          waiters.push(check);
        }),
        close: () => send('Target.closeTarget', { targetId }).catch(() => {}),
      };
    },
    close: async () => { await send('Browser.close').catch(() => {}); ws.close(); kill(); },
  };
}

const STATE = `(() => { const p = document.querySelector('deep-player');
  return { ready: !!(p && p.ready), href: location.href, notices: [...document.querySelectorAll('[data-deep-notice]')].map((e) => e.textContent) }; })()`;

export async function untilSettled(page, ms = 120_000) {
  await page.settled(ms);
  return page.evaluate(STATE);
}

export async function ready(page, what) {
  const s = await untilSettled(page);
  if (s.ready) return;
  if (!/\/index\.html(#.*)?$/.test(s.href)) throw blocked(`${what}: the page went to ${s.href} in the player's place, which it does when this Chrome offers no WebGPU adapter with what the bundle needs`);
  assert.fail(`${what}: the player isn't ready within 120 s; its notices: ${JSON.stringify(s.notices)}`);
}

export const PROBE = `(async () => { const p = document.querySelector('deep-player'); const r = await p.probe();
  return { step: r.step, frames: r.frames, first_frame_ms: r.first_frame_ms, decoded: r.decoded, backend: r.backend, stopped: r.stopped, ready_ms: window.__deep4688Ready ?? null }; })()`;

export function timed(work) {
  return async () => {
    const loadStart = os.loadavg()[0];
    const realStart = realLoadavg()[0];
    const mark = bench.idleMark();
    const started = performance.now();
    const out = await work();
    const wallMs = performance.now() - started;
    const idle = bench.idleSince(mark);
    const loadEnd = os.loadavg()[0];
    const realEnd = realLoadavg()[0];
    return { ...out, wallMs, idle, load: { start: loadStart, end: loadEnd }, realLoad: { start: realStart, end: realEnd } };
  };
}

export function show(what, k, run) {
  console.log(`${what}: ${k === 0 ? 'warm-up' : `run ${k}`}: reading ${run.reading.toFixed(3)} ms (${run.wallMs.toFixed(0)} ms wall), idle ${run.idle === null ? 'null' : `${run.idle} thousandths of a core`}, loads given to the judge ${JSON.stringify(run.load)}, the machine's own one-minute load ${run.realLoad.start.toFixed(2)} to ${run.realLoad.end.toFixed(2)} on ${CORES} cores${run.note ? `; ${run.note}` : ''}`);
}

function unfit(machine) {
  const off = [];
  if (!bench.references.some((r) => r.model === machine?.model && r.chip === machine?.chip && r.memoryBytes === machine?.memoryBytes)) off.push(`not a reference Mac (model ${machine?.model}, chip ${machine?.chip}, memory ${machine?.memoryBytes})`);
  if (machine?.power !== 'ac') off.push(`power is ${machine?.power}, not mains`);
  if (machine?.lowPowerMode !== false) off.push(`Low Power Mode is ${machine?.lowPowerMode}`);
  if (machine?.thermalState !== 'nominal') off.push(`thermal state is ${machine?.thermalState}`);
  if (!machine?.macosBuild) off.push('the macOS build is missing');
  return off;
}

export function judge(t, what, limit, runs, machine) {
  const verdict = bench.judgeLimit({ limit, runs: runs.map((r) => r.reading), fingerprint: machine, loads: runs.map((r) => r.load), idle: runs.map((r) => r.idle) });
  console.log(`${what}: judgeLimit on ${JSON.stringify(machine)}: ${JSON.stringify(verdict)}`);
  if (verdict.status === 'BLOCKED') throw blocked(`${what}: ${verdict.reason}`);
  const off = unfit(machine);
  const short = runs.flatMap((r, k) => (r.idle === null || r.idle < 1000 ? [`run ${k + 1} left ${r.idle === null ? 'unread' : `${r.idle} thousandths of a`} core idle`] : []));
  if (off.length || short.length) {
    t.skip(`INCONCLUSIVE: ${what}: a reading, not a budget result: ${[...off, ...short].join('; ')}`);
    return;
  }
  if (verdict.status === 'PASS') return;
  if (verdict.status === 'FAIL') assert.fail(`FAIL: ${what}: ${verdict.reason}; runs ${JSON.stringify(verdict.runs)}`);
  assert.fail(`INCONCLUSIVE read on a fit reference Mac with every run's idle at one core or more: ${what}: ${verdict.reason ?? verdict.status}`);
}

export function scratch(name) {
  const dir = mkdtempSync(join(tmpdir(), `deep-172-4688-${name}-`));
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}
