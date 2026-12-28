import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const supplied = process.env.DEEP_BIN_DIR;
export const SHOW_BIN = join(supplied === undefined ? join(REPO, 'target', 'debug') : resolve(supplied), 'deep-show');

export const blocked = (text) => Error(`BLOCKED: ${text}`);
export const inconclusive = (text) => Error(`INCONCLUSIVE: ${text}`);

export function showBinary() {
  if (supplied === undefined) {
    const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (run.error || run.status !== 0) throw blocked(`cargo build --locked --bin deep-show failed: ${run.error?.message ?? run.stderr.slice(-3000)}`);
  }
  try { accessSync(SHOW_BIN, constants.X_OK); } catch { throw blocked(`${SHOW_BIN} is missing or not executable`); }
  return SHOW_BIN;
}

export const docId = (n) => `01JC32${String(n).padStart(20, '0')}`;
export const sessionId = (i) => {
  const h = createHash('sha256').update(`canvas-audit:session-${i}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
export const READING = 'reading:01JB3000000000000000000001';
const SIZE = [320, 200];
const rect = (id, name, box, order, role = 'muted') => ({ id, kind: 'rect@1', name, order, params: { box, paint: { fill: { role } } } });
const label = (id, name, text, pos, order) => ({ id, kind: 'text@1', name, order, params: { text, font: 'body', size: 13, box: { w: 160, h: 20 } }, at: { pos: [pos[0], pos[1], 0] } });

export function sixItemFigure(width) {
  return {
    format: 1, profile: 'board', title: 'Release readiness', description: 'Release readiness, drawn by a scripted session through deep_show.', size: SIZE,
    items: Object.fromEntries([
      rect('back', 'Backdrop', [0, 0, 320, 200], 'a0', 'ground'),
      rect('bar-build', 'Build bar', [16, 60, width, 16], 'a1'),
      rect('bar-tests', 'Tests bar', [16, 90, 180, 16], 'a2'),
      rect('bar-docs', 'Docs bar', [16, 120, 120, 16], 'a3'),
      label('title', 'Title', 'Release readiness', [16, 20], 'a4'),
      label('caption', 'Caption', 'Ready for review', [16, 160], 'a5'),
    ].map((item) => [item.id, item])),
  };
}

export function sixItemFigureBindingTheReading(width) {
  const figure = sixItemFigure(width);
  delete figure.items['bar-docs'];
  figure.items.caption.params.text = '';
  figure.bound_values = { v: { target: 'items/caption/params/text', source: READING } };
  return figure;
}

export function worldLine({ live, docs, readingValue, checkKinds, evidence }) {
  return {
    world: {
      sessions: Object.fromEntries(live.map((i) => [sessionId(i), { thread: sessionId(i), name: `Scripted session ${i}`, process: { pid: 0, start: 0 } }])),
      record: { [READING]: { session: null, value: readingValue, as_of: 1000 + readingValue } },
      panels: { main: { rect: [0, 0, 800, 600] } },
      docs: Object.fromEntries(docs.map((n) => [docId(n), { panel: 'main' }])),
      packs: [],
      installed: checkKinds.map((fill) => ({ slot: 'check.kind@1', fill, kit: { verdict: null } })),
      evidence,
    },
  };
}

export const showLine = (session, n, document) => ({ call: { call: 'deep_show', session: sessionId(session), doc: docId(n), t: '0s', size: SIZE, include: ['issues', 'pixels'], document } });
export const revisionsLine = (n) => ({ call: { call: 'revisions', doc: docId(n) } });

const ANSWER_MS = 10 * 60_000;
export const FILE_MS = 18 * 60_000;

export function openSide() {
  const evidence = mkdtempSync(join(tmpdir(), 'dh4214r-'));
  const child = spawn(SHOW_BIN, ['canvas'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { said = (said + d).slice(-2000); });
  child.stdin.on('error', () => undefined);
  const waiting = [];
  createInterface({ input: child.stdout }).on('line', (line) => {
    let value;
    try { value = JSON.parse(line); } catch { value = { ok: false, code: 'bad_output', line: line.slice(0, 600) }; }
    waiting.shift()?.(value);
  });
  const ended = new Promise((done) => { child.once('exit', done); child.once('error', done); });
  void ended.then(() => { for (const wake of waiting.splice(0)) wake({ ok: false, code: 'canvas_core_exited', said: said.trim() }); });
  const stop = () => { try { if (child.exitCode === null && child.signalCode === null && child.pid) process.kill(child.pid, 'SIGKILL'); } catch { return; } };
  const started = Date.now();
  return {
    pid: child.pid,
    evidence,
    send(line, what) {
      const answer = new Promise((done) => { waiting.push(done); child.stdin.write(`${JSON.stringify(line)}\n`); });
      const left = Math.max(1000, Math.min(ANSWER_MS, FILE_MS - (Date.now() - started)));
      let timer;
      const late = new Promise((_, reject) => { timer = setTimeout(() => { stop(); reject(inconclusive(`no answer to ${what} within ${Math.round(left / 1000)} s`)); }, left); });
      return Promise.race([answer, late]).finally(() => clearTimeout(timer));
    },
    async close() { stop(); await ended; rmSync(evidence, { recursive: true, force: true }); },
  };
}

export function footprintOf(pid) {
  let text;
  try { text = execFileSync('footprint', ['-f', 'bytes', '--noCategories', '-p', String(pid)], { encoding: 'utf8' }); } catch (error) { throw blocked(`footprint -p ${pid} gave no reading: ${error.message.split('\n')[0]}`); }
  const now = /phys_footprint:\s*(\d+)\s*B/.exec(text), peak = /phys_footprint_peak:\s*(\d+)\s*B/.exec(text);
  if (!now || !peak) throw blocked(`footprint -p ${pid} named no phys_footprint: ${text.slice(0, 400)}`);
  return { bytes: Number(now[1]), peakBytes: Number(peak[1]) };
}

const sysctl = (key) => { try { return execFileSync('sysctl', ['-n', key], { encoding: 'utf8' }).trim(); } catch { return null; } };
const rssBytes = (pid) => { try { return Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' }).trim()) * 1024; } catch { return null; } };

export function machineAt(pid) {
  const level = Number(sysctl('kern.memorystatus_vm_pressure_level'));
  return {
    load: loadavg().map((x) => Number(x.toFixed(1))),
    pressureLevel: Number.isFinite(level) ? level : null,
    freePercent: Number(sysctl('kern.memorystatus_level')),
    swap: sysctl('vm.swapusage'),
    rssBytes: rssBytes(pid),
  };
}
