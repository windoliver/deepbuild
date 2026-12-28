import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { createInterface } from 'node:readline';
import { REPO, SHOW_BIN, showBinary } from '../3262/side.mjs';

export { showBinary };

export const DOCS = [1, 2, 3, 4];
export const BOUND_DOC = 2;
export const ASKED_DOC = 3;
export const READING = 'reading:01JB3000000000000000000001';
export const OTHER_READING = 'reading:01JB3000000000000000000002';
export const ASK = 'ask:01JB3000000000000000000003';
export const LIVE = [0, 1, 2, 3];
export const SIZE_2D = [320, 200];

export const docId = (n) => `01JC32${String(n).padStart(20, '0')}`;
export const sessionId = (i) => {
  const h = createHash('sha256').update(`canvas-4214:session-${i}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
export const sessionOf = (n) => n % 4;

const rect = (id, name, box, order, role = 'muted') => ({ id, kind: 'rect@1', name, order, params: { box, paint: { fill: { role } } } });
const label = (id, name, text, pos, order) => ({ id, kind: 'text@1', name, order, params: { text, font: 'body', size: 13, box: { w: 160, h: 20 } }, at: { pos: [pos[0], pos[1], 0] } });

export function sixItemDocument(n, w) {
  const doc = {
    format: 1, profile: 'board', title: 'Release readiness', description: n === ASKED_DOC ? `Release readiness, drawn for ${ASK}.` : 'Release readiness, drawn by a scripted session through deep_show.', size: SIZE_2D,
    items: Object.fromEntries([
      rect('back', 'Backdrop', [0, 0, 320, 200], 'a0', 'ground'),
      rect('bar-build', 'Build bar', [16, 60, w, 16], 'a1'),
      rect('bar-tests', 'Tests bar', [16, 90, 180, 16], 'a2'),
      rect('bar-docs', 'Docs bar', [16, 120, 120, 16], 'a3'),
      label('title', 'Title', 'Release readiness', [16, 20], 'a4'),
      label('caption', 'Caption', 'Ready for review', [16, 160], 'a5'),
    ].map((i) => [i.id, i])),
  };
  if (n === BOUND_DOC) {
    doc.items.caption.params.text = '';
    doc.bound_values = { v: { target: 'items/caption/params/text', source: READING } };
  }
  return doc;
}

export const readingAt = (value, asOf) => ({ session: null, value, as_of: asOf });

export function startingRecord() {
  return { [READING]: readingAt(12, 1000), [OTHER_READING]: readingAt(1, 1000), [ASK]: { session: sessionId(0), state: 'needs_you' } };
}

export function worldOf({ live = LIVE, record = startingRecord(), more = {} } = {}) {
  return {
    sessions: Object.fromEntries(live.map((i) => [sessionId(i), { thread: sessionId(i), name: `Scripted session ${i}`, process: { pid: 0, start: 0 } }])),
    record,
    panels: { main: { rect: [0, 0, 800, 600] } },
    docs: Object.fromEntries(DOCS.map((n) => [docId(n), { panel: 'main' }])),
    packs: [],
    ...more,
  };
}

export const showCall = (n, w) => ({ call: { call: 'deep_show', session: sessionId(sessionOf(n)), doc: docId(n), t: '0s', size: SIZE_2D, include: ['issues', 'pixels'], document: sixItemDocument(n, w) } });
export const revisionsRead = (n) => ({ call: { call: 'revisions', doc: docId(n) } });

export const machineLoad = () => Number(loadavg()[0].toFixed(1));
export const coreCount = () => cpus().length;

const blocked = (text) => Error(`BLOCKED: ${text}`);
const stopChild = (child) => { try { if (child.exitCode === null && child.signalCode === null && child.pid) process.kill(child.pid, 'SIGKILL'); } catch { } };

export function openCore() {
  const evidence = mkdtempSync('/tmp/dh4214-');
  const child = spawn(SHOW_BIN, ['canvas'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { said = (said + d).slice(-2000); });
  child.stdin.on('error', () => undefined);
  const waiting = [];
  createInterface({ input: child.stdout }).on('line', (line) => {
    let value;
    try { value = JSON.parse(line); } catch { value = { ok: false, code: 'bad_output', line: line.slice(0, 300) }; }
    waiting.shift()?.(value);
  });
  const ended = new Promise((done) => { child.once('exit', done); child.once('error', done); });
  void ended.then(() => { for (const wake of waiting.splice(0)) wake({ ok: false, code: 'canvas_core_exited', said: said.trim() }); });
  const lines = [];
  return {
    pid: child.pid,
    lines,
    send(line, what) {
      const body = line.world ? { world: { ...line.world, evidence } } : line;
      return new Promise((done) => {
        if (child.exitCode !== null || child.signalCode !== null) return done({ answer: { ok: false, code: 'canvas_core_exited', said: said.trim() }, ms: 0 });
        const t0 = performance.now();
        waiting.push((answer) => {
          const sent = { what, world: Boolean(line.world), doc: line.call?.doc ?? null, answer, ms: performance.now() - t0 };
          lines.push(sent);
          done(sent);
        });
        child.stdin.write(`${JSON.stringify(body)}\n`);
      });
    },
    async close() { stopChild(child); await ended; rmSync(evidence, { recursive: true, force: true }); },
  };
}

export async function sendOk(core, line, what) {
  const sent = await core.send(line, what);
  if (sent.answer?.ok !== true) throw blocked(`the canvas core refused ${what}: ${JSON.stringify(sent.answer).slice(0, 600)}`);
  return sent;
}

export async function showMany(core, count, { onShow } = {}) {
  let width = 100;
  for (let k = 0; k < count; k += 1) {
    const n = DOCS[k % DOCS.length];
    width = 100 + ((width - 99) % 140);
    const sent = await sendOk(core, showCall(n, width), `show ${k + 1} of ${count} (doc ${n})`);
    if (sent.answer.reply?.outcome !== 'presented') throw blocked(`show ${k + 1} (doc ${n}) was not presented: ${JSON.stringify(sent.answer).slice(0, 600)}`);
    await onShow?.(k + 1, n, sent);
  }
}

export function footprintBytes(pid) {
  let text;
  try { text = execFileSync('footprint', ['-f', 'bytes', '--noCategories', '-p', String(pid)], { encoding: 'utf8' }); } catch (error) { throw blocked(`footprint could not read the canvas core (pid ${pid}): ${error.message}`); }
  const m = /Footprint:\s*(\d+)\s*B/.exec(text);
  if (!m) throw blocked(`footprint gave no total for the canvas core (pid ${pid}): ${text.slice(0, 300)}`);
  return Number(m[1]);
}

export function residentBytes(pid) {
  try { return Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' }).trim()) * 1024; } catch { return null; }
}

export async function idleSessionStartsAndEnds(core, idle, what) {
  await sendOk(core, { world: worldOf({ live: [...LIVE, idle] }) }, `the world with an idle session started ${what}`);
  await sendOk(core, revisionsRead(1), `the read after the idle session started ${what}`);
  await sendOk(core, { world: worldOf() }, `the world with the idle session ended ${what}`);
  return sendOk(core, revisionsRead(1), `the first read after the idle session ended ${what}`);
}
