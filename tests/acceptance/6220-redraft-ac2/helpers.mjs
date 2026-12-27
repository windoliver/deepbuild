import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = realpathSync(resolve(HERE, '..', '..', '..'));
const CHECKOUT_TARGET = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
const WORK = join(realpathSync(tmpdir()), 'deep-6220-redraft-ac2');
const SCRATCH_TREE = join(WORK, 'tree');
const SCRATCH_TARGET = join(WORK, 'target');

export const TEST_MS = 3 * 3_600_000;
export const TWIN = 'element-frames-one-flick-early';
export const SPAN_SECONDS = 2;
export const LAST_STEP = 120;
export const ONE_FLICK_EARLY_STEP = 119;

const ITEM = 'ticker';
const STEPS_A_SECOND = 60;
const PIECE_ID = '01JB6220D00000000000000001';
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #6220 acceptance tests at test time.' };
const SESSION = { id: 'sess-6220', thread: 'thread-6220', name: 'Test agent: the last step in the web player', process: { pid: 4100, start: 1000 } };
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3000 }, { pid: 4100, ppid: 3001, start: 1000 }];
const YOU_PEER = { pid: 3002, start: 3000 };
const WRITES_AT = 4096;

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const blocked = (why) => new Error(`BLOCKED: ${why}; this is not a pass`);
const withoutGit = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

function git(cwd, args, input) {
  const r = spawnSync('git', args, { cwd, env: withoutGit(), input, encoding: 'utf8', maxBuffer: 2 ** 30 });
  if (r.error || r.status !== 0) throw blocked(`git ${args.slice(0, 4).join(' ')} in ${cwd} failed (${r.error?.message ?? `exit ${r.status}`}): ${(r.stderr ?? '').slice(-1500)}`);
  return r.stdout;
}

function leased(cwd, command, env) {
  const r = spawnSync('sh', [join(REPO, 'scripts', 'lease'), ...command], { cwd, env, encoding: 'utf8', maxBuffer: 2 ** 30 });
  const said = `${r.stdout ?? ''}\n${r.stderr ?? ''}`;
  if (/^(?:INCONCLUSIVE no grant|BLOCKED throttle)\b/m.test(said)) throw new Error(`INCONCLUSIVE: the throttle gave ${command.join(' ')} no grant: ${said.slice(-1500)}; this is not a pass`);
  if (r.error || r.status !== 0) throw blocked(`${command.join(' ')} in ${cwd} failed (${r.error?.message ?? `exit ${r.status}`}): ${said.split('\n').filter((line) => !/Blocking waiting|Compiling|Finished|Download/.test(line)).join('\n').slice(-4000)}`);
}

function showBuiltIn(tree, target) {
  leased(tree, ['cargo', 'build', '--locked', '--bin', 'deep-show'], { ...withoutGit(), CARGO_TARGET_DIR: target });
  return { bin: join(target, 'debug', 'deep-show'), tree };
}

export const checkoutShow = () => showBuiltIn(REPO, CHECKOUT_TARGET);

function scratchCopyOfTheCheckout() {
  rmSync(SCRATCH_TREE, { recursive: true, force: true });
  mkdirSync(SCRATCH_TREE, { recursive: true });
  git(SCRATCH_TREE, ['init', '-q']);
  const objects = join(resolve(REPO, git(REPO, ['rev-parse', '--git-common-dir']).trim()), 'objects');
  writeFileSync(join(SCRATCH_TREE, '.git', 'objects', 'info', 'alternates'), `${objects}\n`);
  const listed = git(REPO, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  git(REPO, ['--git-dir', join(SCRATCH_TREE, '.git'), '--work-tree', REPO, 'update-index', '--add', '--remove', '-z', '--stdin'], listed);
  git(SCRATCH_TREE, ['checkout-index', '-a', '-f']);
}

function layWrongLines(twin) {
  const edits = JSON.parse(readFileSync(join(HERE, 'twins', twin, 'lines.json'), 'utf8'));
  const laid = [];
  for (const [path, list] of Object.entries(edits)) {
    const lines = readFileSync(join(SCRATCH_TREE, path), 'utf8').split('\n');
    for (const { find, wrong } of list) {
      const places = [...lines.keys()].filter((at) => find.every((line, index) => lines[at + index] === line));
      if (places.length !== 1) throw blocked(`the planted wrong program ${twin} does not apply: the lines of its edit of ${path} match at ${places.length} places in the checkout's file, not one; write its lines.json again by a blind redraft`);
      lines.splice(places[0], find.length, ...wrong);
      laid.push({ path, wrong });
    }
    writeFileSync(join(SCRATCH_TREE, path), lines.join('\n'));
  }
  return laid;
}

export function plantedShow() {
  scratchCopyOfTheCheckout();
  const laid = layWrongLines(TWIN);
  return { ...showBuiltIn(SCRATCH_TREE, SCRATCH_TARGET), laid };
}

export function workFolder(name) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), `deep-6220-redraft-ac2-${name}-`));
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}

function putEvidence(evidence, bytes) {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

const uleb = (n) => { const o = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
function sleb(n) {
  const o = [];
  for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
}
const i32 = (n) => [0x41, ...sleb(n)];
const LOAD_I32 = [0x28, 0x02, 0x00];
const ADD_I32 = [0x6a];
const STORE_I32 = [0x36, 0x02, 0x00];

function logicProgram(step) {
  const name = (s) => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
  const section = (id, body) => [id, ...uleb(body.length), ...body];
  const vec = (items) => [...uleb(items.length), ...items.flat()];
  const body = (code) => { const b = [0x00, ...code, 0x0b]; return [...uleb(b.length), ...b]; };
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...i32(0), 0x0b], [0x7f, 0x00, ...i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body([]), body(step)])),
  ]);
}
const programWithAnEmptyStep = () => logicProgram([]);
const programAddingOneToCountEachStep = (countAt) => logicProgram([...i32(countAt), ...i32(countAt), ...LOAD_I32, ...i32(1), ...ADD_I32, ...STORE_I32]);

function pieceDocument(program) {
  const rect = (id, box, fill, order, role) => ({ id, kind: 'rect@1', name: id, order, role, params: { box, paint: { fill: { role: fill } } }, at: { pos: [0, 0, 0] } });
  const items = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } },
    rect('back', [0, 0, 320, 180], 'ground', 'a0001', 'decoration'),
    rect('hero', [0, 100, 12, 12], 'accent', 'a0002', 'part'),
    { id: ITEM, kind: 'logic@1', name: 'The ticker', order: 'a0003', params: { program, step_rate: STEPS_A_SECOND, reads: ['move'], writes: { count: { type: 'i32' } } } },
  ];
  return {
    format: 1, id: PIECE_ID, profile: 'film', title: 'A ticker to its last step', description: 'A piece of two seconds whose logic counts its steps, 60 a second, the last one at exactly its span.',
    size: [320, 180], camera: 'cam', seed: 6220, transport: { span: `${SPAN_SECONDS}s`, frame_rate: [60, 1] }, requires: { modules: { logic: '^1' } },
    items: Object.fromEntries(items.map((item) => [item.id, item])),
    controls: { move: { kind: 'slider', class: 'document', label: 'Move', role: 'slider', range: [0, 7], default: 0, increment: 1 } },
    drivers: { walk: { target: 'items/hero/at/pos/0', expr: '10 + 7 * t', vars: { t: 'time' } } },
    assets: { rules: { sha256: program, license: LICENSE } },
  };
}

function runShow(show, evidence, calls, what) {
  const scenario = {
    evidence, sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: { ...SESSION.process } } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [PIECE_ID]: { panel: 'main' } }, calls,
  };
  const r = spawnSync(show.bin, ['run'], { cwd: show.tree, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2 ** 30, timeout: 1_200_000, killSignal: 'SIGKILL' });
  assert.equal(r.error?.message ?? '', '', `${what}: deep-show run ran`);
  assert.equal(r.status, 0, `${what}: deep-show run exits 0; stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-1500)}`);
  const answer = JSON.parse(r.stdout.trim());
  assert.equal(answer.ok, true, `${what}: deep-show run takes the scenario: ${JSON.stringify(answer).slice(0, 2000)}`);
  assert.equal(answer.replies?.[0]?.outcome, 'presented', `${what}: the piece is presented: ${JSON.stringify(answer.replies?.[0]).slice(0, 2000)}`);
  return answer.replies;
}

function countOffsetInTheWriteRegion(show, evidence) {
  const document = pieceDocument(putEvidence(evidence, programWithAnEmptyStep()));
  const replies = runShow(show, evidence, [
    { call: 'deep_show', session: SESSION.id, doc: PIECE_ID, document, include: ['issues'] },
    { call: 'deep_query', session: SESSION.id, doc: PIECE_ID, what: 'logic', items: [ITEM], steps: [] },
  ], 'the layout probe');
  const entry = (replies[1]?.logic?.[ITEM]?.region_map?.entries ?? []).find((e) => e.region === 'writes' && e.name === 'count');
  assert.ok(Number.isInteger(entry?.offset), `deep_query's logic read gives the region map's writes entry count with its offset: ${JSON.stringify(replies[1]).slice(0, 2000)}`);
  return entry.offset;
}

export function exportedPiece(show, dir) {
  const evidence = join(dir, 'evidence');
  mkdirSync(evidence, { recursive: true });
  const program = programAddingOneToCountEachStep(WRITES_AT + countOffsetInTheWriteRegion(show, evidence));
  const document = pieceDocument(putEvidence(evidence, program));
  const bundle = join(dir, 'bundle');
  const replies = runShow(show, evidence, [
    { call: 'deep show', peer: YOU_PEER, doc: PIECE_ID, document, include: ['issues'] },
    { call: 'logic', doc: PIECE_ID, steps: LAST_STEP, track: [] },
    { call: 'export', doc: PIECE_ID, out: bundle, video: { codec: 'web' }, track: [] },
  ], 'the piece replayed by the app and exported to the web');
  const logic = replies[1];
  assert.equal(logic?.code, undefined, `the app's logic call answers, not refuses: ${JSON.stringify(logic).slice(0, 2000)}`);
  const hashes = (logic?.steps ?? []).map((row) => row?.hash?.[ITEM]);
  assert.equal(hashes.length, LAST_STEP, `the app's logic call replays the piece's ${LAST_STEP} steps`);
  const app = { last: hashes[LAST_STEP - 1], oneFlickEarly: hashes[ONE_FLICK_EARLY_STEP - 1] };
  assert.ok(typeof app.last === 'string' && app.last !== '' && typeof app.oneFlickEarly === 'string' && app.oneFlickEarly !== '', `the app names ${ITEM}'s step hash for steps ${ONE_FLICK_EARLY_STEP} and ${LAST_STEP}: ${JSON.stringify(app)}`);
  assert.notEqual(app.last, app.oneFlickEarly, `the fixture: the app's step hashes for steps ${ONE_FLICK_EARLY_STEP} and ${LAST_STEP} differ, so a player one step short names another hash`);
  assert.equal(replies[2]?.outcome, 'exported', `the piece is exported to the web: ${JSON.stringify(replies[2]).slice(0, 3000)}`);
  assert.ok(existsSync(join(bundle, 'index.html')), 'the bundle has its index page');
  return { bundle, app };
}

export function elementScriptOf(bundle) {
  const index = readFileSync(join(bundle, 'index.html'), 'utf8');
  const named = [...index.matchAll(/<script type="module" src="\.\/([^"]+)"/g)].map(([, path]) => path);
  assert.equal(named.length, 1, `the bundle's index page names one module script, the player's element: ${JSON.stringify(named)}`);
  return readFileSync(join(bundle, named[0]), 'utf8');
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

async function serve(root) {
  const child = spawn(process.execPath, ['-e', SERVER, root], { stdio: ['ignore', 'pipe', 'inherit'] });
  const port = await new Promise((done, fail) => {
    // deadline: a node:http listener starts in well under a second; a minute means it never will
    const timer = setTimeout(() => fail(blocked('the bundle\'s server didn\'t listen within 60 s')), 60_000);
    child.stdout.once('data', (d) => { clearTimeout(timer); done(Number(String(d).trim())); });
    child.once('error', (e) => { clearTimeout(timer); fail(blocked(`the bundle's server didn't start: ${e.message}`)); });
  });
  return { origin: `http://127.0.0.1:${port}`, stop: () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); } };
}

const CHROME = process.env.CHROME_BIN ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((path) => existsSync(path)) ?? '/usr/bin/google-chrome';
const CHROME_ARGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain',
  '--password-store=basic', '--disable-background-networking', '--disable-component-update', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows', ...(process.platform === 'linux' ? ['--enable-features=Vulkan'] : []),
];
const SAY = '__deep6220Say';
const READY_HOOK = `(() => {
  const say = (m) => { try { globalThis.${SAY}(m); } catch {} };
  addEventListener('ready', () => say('ready'), true);
  addEventListener('DOMContentLoaded', () => say('page ' + location.href));
})();`;
const OURS = /\/index\.html(#.*)?$/;
const STATE = `(() => { const p = document.querySelector('deep-player');
  return { ready: !!(p && p.ready), href: location.href, notices: [...document.querySelectorAll('[data-deep-notice]')].map((e) => e.textContent) }; })()`;
const PLAYED_TO_ENDED_THEN_SOUGHT_TO_DURATION = `(async () => {
  const p = document.querySelector('deep-player');
  const read = async () => { const r = await p.probe(); return { step: r.step, hash: (r.step_hash || {})[${JSON.stringify(ITEM)}] ?? null, stopped: r.stopped ?? null }; };
  const ended = await new Promise((done) => {
    const bound = setTimeout(() => done(false), 120000);
    p.addEventListener('ended', () => { clearTimeout(bound); done(true); }, { once: true });
    p.currentTime = 0;
    p.play();
  });
  const atEnded = await read();
  p.currentTime = 0;
  p.currentTime = p.duration;
  const atDuration = await read();
  return { ended, duration: p.duration, atEnded, atDuration };
})()`;

async function openChrome() {
  if (!existsSync(CHROME)) throw blocked(`no Google Chrome at ${CHROME} (set CHROME_BIN); the web player is played in headless Chrome with WebGPU`);
  const profile = mkdtempSync(join(tmpdir(), 'deep-6220-redraft-ac2-chrome-'));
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
    // deadline: a DevTools command answers within seconds, and the page bounds its own play of two seconds at 120 s; 300 s is a hang
    const timer = setTimeout(() => { pending.delete(id); fail(new Error(`${method}: no answer within 300 s`)); }, 300_000);
    pending.set(id, { method, done: (r) => { clearTimeout(timer); done(r); }, fail: (e) => { clearTimeout(timer); fail(e); } });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  return {
    async page(address) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const on = (m, p) => send(m, p, sessionId);
      const heard = [];
      const waiters = [];
      listeners.push({ method: 'Runtime.bindingCalled', sessionId, on: (p) => {
        if (p.name !== SAY) return;
        heard.push(String(p.payload));
        for (const w of waiters.splice(0)) w();
      } });
      const settled = () => heard.some((h) => h === 'ready' || (h.startsWith('page ') && !OURS.test(h.slice(5))));
      await on('Page.enable');
      await on('Runtime.enable');
      await on('Runtime.addBinding', { name: SAY });
      await on('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
      await on('Page.addScriptToEvaluateOnNewDocument', { source: READY_HOOK });
      await on('Page.navigate', { url: address });
      return {
        async evaluate(expression, userGesture = false) {
          const r = await on('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture });
          if (r.exceptionDetails) throw new Error(`a script in the page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
          return r.result?.value;
        },
        settled: (ms) => new Promise((done) => {
          if (settled()) { done(true); return; }
          // deadline: a bundle of a few MB on loopback loads in seconds; this long without ready or the fallback page is a player that never starts
          const timer = setTimeout(() => done(false), ms);
          const check = () => { if (settled()) { clearTimeout(timer); done(true); } else waiters.push(check); };
          waiters.push(check);
        }),
      };
    },
    close: async () => { await send('Browser.close').catch(() => {}); ws.close(); kill(); },
  };
}

export async function playedToEndedThenSoughtToDuration(bundle) {
  const server = await serve(bundle);
  const chrome = await openChrome();
  try {
    const page = await chrome.page(`${server.origin}/index.html`);
    await page.settled(120_000);
    const state = await page.evaluate(STATE);
    if (!state.ready && !OURS.test(state.href)) throw blocked(`the page went to ${state.href} in the player's place, which it does when this Chrome offers no WebGPU adapter with what the bundle needs`);
    assert.ok(state.ready, `the player is ready within 120 s; its notices: ${JSON.stringify(state.notices)}`);
    return await page.evaluate(PLAYED_TO_ENDED_THEN_SOUGHT_TO_DURATION, true);
  } finally {
    await chrome.close();
    server.stop();
  }
}

export const AFTER_ENDED = 'after playing to ended';
export const AFTER_SEEK = 'after a seek to duration';
export const namesAnotherStep = (when, step) => `${when}: probe() names step ${step}, not the piece's last step ${LAST_STEP}, which its logic takes at exactly its span of ${SPAN_SECONDS} s`;
export const namesAnotherHash = (when, hash, app) => `${when}: probe() names the step hash ${hash} for the logic item ${ITEM}, not ${app.last}, the app's for step ${LAST_STEP}`;

export function lastStepFailures(reading, app) {
  if (!reading.ended) return ['the player fired no ended within 120 s of play()'];
  const failures = [];
  for (const [when, at] of [[AFTER_ENDED, reading.atEnded], [AFTER_SEEK, reading.atDuration]]) {
    if (at.step !== LAST_STEP) failures.push(namesAnotherStep(when, at.step));
    if (at.hash !== app.last) failures.push(namesAnotherHash(when, at.hash, app));
  }
  return failures;
}
