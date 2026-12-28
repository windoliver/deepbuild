import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const supplied = process.env.DEEP_BIN_DIR;
export const SHOW_BIN = join(supplied === undefined ? join(REPO, 'target', 'debug') : resolve(supplied), 'deep-show');

export const SHOWS = 3200;
export const FIRST_MARK = 50;
export const DOCS = [1, 2, 3, 4];
export const LIMIT_BYTES = 16 * 1024 * 1024;
const ANSWER_MS = 10 * 60_000;
const RUN_MS = 45 * 60_000;
const IDLE_SESSION = 2001;

const blocked = (text) => Error(`BLOCKED: ${text}`);
const inconclusive = (text) => Error(`INCONCLUSIVE: ${text}`);

export const docId = (n) => `01JC32${String(n).padStart(20, '0')}`;
export const sessionId = (i) => {
  const h = createHash('sha256').update(`canvas-audit:session-${i}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const rect = (id, name, box, order, role = 'muted') => ({ id, kind: 'rect@1', name, order, params: { box, paint: { fill: { role } } } });
const label = (id, name, text, pos, order) => ({ id, kind: 'text@1', name, order, params: { text, font: 'body', size: 13, box: { w: 160, h: 20 } }, at: { pos: [pos[0], pos[1], 0] } });
const SIZE_2D = [320, 200];
export const sixItemFigure = (w) => ({
  format: 1, profile: 'board', title: 'Release readiness', description: 'Release readiness, drawn by a scripted session through deep_show.', size: SIZE_2D,
  items: Object.fromEntries([
    rect('back', 'Backdrop', [0, 0, 320, 200], 'a0', 'ground'),
    rect('bar-build', 'Build bar', [16, 60, w, 16], 'a1'),
    rect('bar-tests', 'Tests bar', [16, 90, 180, 16], 'a2'),
    rect('bar-docs', 'Docs bar', [16, 120, 120, 16], 'a3'),
    label('title', 'Title', 'Release readiness', [16, 20], 'a4'),
    label('caption', 'Caption', 'Ready for review', [16, 160], 'a5'),
  ].map((i) => [i.id, i])),
});
export const worldOf = (live) => ({
  sessions: Object.fromEntries(live.map((i) => [sessionId(i), { thread: sessionId(i), name: `Scripted session ${i}`, process: { pid: 0, start: 0 } }])),
  record: {}, panels: { main: { rect: [0, 0, 800, 600] } },
  docs: Object.fromEntries(DOCS.map((n) => [docId(n), { panel: 'main' }])), packs: [],
});
const showCall = (n, w) => ({ call: 'deep_show', session: sessionId(n % 4), doc: docId(n), t: '0s', size: SIZE_2D, include: ['issues', 'pixels'], document: sixItemFigure(w) });
const revisionsCall = () => ({ call: 'revisions', doc: docId(1) });

export function findShowBinary() {
  try { accessSync(SHOW_BIN, constants.X_OK); } catch { throw blocked(`${SHOW_BIN} is missing or not executable: build deep-show (scripts/lease cargo build --locked --bin deep-show) or give its folder as DEEP_BIN_DIR`); }
  return SHOW_BIN;
}

export function readFootprint(pid) {
  let text;
  try {
    text = execFileSync('footprint', ['-f', 'bytes', '--noCategories', '-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    return { error: `footprint -p ${pid} failed: ${String(error.stderr || error.message).trim().split('\n')[0]}` };
  }
  const now = text.match(/^\s*phys_footprint:\s*(\d+)\s*B\s*$/m);
  const peak = text.match(/^\s*phys_footprint_peak:\s*(\d+)\s*B\s*$/m);
  if (!now) return { error: `footprint -p ${pid} printed no phys_footprint line: ${text.trim().split('\n').slice(0, 3).join(' | ')}` };
  return { bytes: Number(now[1]), peak: peak ? Number(peak[1]) : null };
}

const sysctl = (name) => {
  try { return Number(execFileSync('sysctl', ['-n', name], { encoding: 'utf8' }).trim()); } catch { return null; }
};
const residentBytes = (pid) => {
  try { return Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' }).trim()) * 1024; } catch { return null; }
};
export const readMachine = () => ({
  load: loadavg().map((x) => Number(x.toFixed(1))),
  pressure_level: sysctl('kern.memorystatus_vm_pressure_level'),
  free_percent: sysctl('kern.memorystatus_level'),
});

function openCore(bin, evidence) {
  const child = spawn(bin, ['canvas'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { said = (said + d).slice(-2000); });
  child.stdin.on('error', () => undefined);
  const waiting = [];
  createInterface({ input: child.stdout }).on('line', (line) => {
    let answer;
    try { answer = JSON.parse(line); } catch { answer = { unreadable: line.slice(0, 300) }; }
    waiting.shift()?.resolve(answer);
  });
  const ended = new Promise((done) => { child.once('exit', done); child.once('error', done); });
  void ended.then(() => { for (const w of waiting.splice(0)) w.reject(blocked(`deep-show canvas ended before it answered: ${said.trim().slice(-500)}`)); });
  let n = 0;
  return {
    pid: child.pid,
    send(body) {
      const id = `L${++n}`;
      const line = body.world ? { world: { ...body.world, evidence }, id } : { ...body, id };
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(inconclusive(`deep-show canvas gave no answer to line ${n} within ${ANSWER_MS / 60_000} minutes`)), ANSWER_MS);
        waiting.push({ resolve: (a) => { clearTimeout(timer); resolve(a); }, reject: (e) => { clearTimeout(timer); reject(e); } });
        child.stdin.write(`${JSON.stringify(line)}\n`);
      });
    },
    async stop() {
      try { if (child.exitCode === null && child.signalCode === null && child.pid) process.kill(child.pid, 'SIGKILL'); } catch { return; }
      await ended;
    },
  };
}

export async function showThreeThousandTwoHundred({ bin = findShowBinary(), shows = SHOWS, marks = [FIRST_MARK, SHOWS] } = {}) {
  const evidence = mkdtempSync(join(tmpdir(), 'dh4214r3-'));
  const core = openCore(bin, evidence);
  const started = Date.now();
  const lines = [];
  const readings = {};
  const live = [0, 1, 2, 3];
  const send = async (what, body) => {
    if (Date.now() - started > RUN_MS) throw inconclusive(`the run passed ${RUN_MS / 60_000} minutes at line ${lines.length + 1} (${what}), load ${loadavg()[0].toFixed(1)}`);
    const answer = await core.send(body);
    const doc = body.world ? null : body.call.doc;
    lines.push({ line: lines.length + 1, what, doc, played: answer.played, held: answer.held, ok: answer.ok });
    if (answer.ok !== true) throw blocked(`line ${lines.length} (${what}) was answered ${JSON.stringify(answer).slice(0, 400)}`);
    return answer;
  };
  try {
    await send('the world: four sessions, four documents on one panel', { world: worldOf(live) });
    let width = 100;
    for (let shown = 1; shown <= shows; shown++) {
      const n = DOCS[(shown - 1) % DOCS.length];
      width = 100 + ((width + 1) % 140);
      const answer = await send(`show ${shown} (document ${n})`, { call: showCall(n, width) });
      if (answer.reply?.outcome !== 'presented') throw blocked(`show ${shown} of document ${n} was not presented: ${JSON.stringify(answer).slice(0, 400)}`);
      if (!marks.includes(shown)) continue;
      await send(`a read after show ${shown}`, { call: revisionsCall() });
      await send(`an idle session starts after show ${shown}`, { world: worldOf([...live, IDLE_SESSION]) });
      await send(`a read after the idle session started (show ${shown})`, { call: revisionsCall() });
      await send(`the idle session ends after show ${shown}`, { world: worldOf(live) });
      await send(`the first read after the idle session ended (show ${shown})`, { call: revisionsCall() });
      await send(`the read again after the idle session ended (show ${shown})`, { call: revisionsCall() });
      readings[shown] = { after_line: lines.length, footprint: readFootprint(core.pid), resident_bytes: residentBytes(core.pid), machine: readMachine() };
    }
  } finally {
    await core.stop();
    rmSync(evidence, { recursive: true, force: true });
  }
  return { lines, readings, docs: DOCS.length, shows, minutes: Number(((Date.now() - started) / 60_000).toFixed(1)) };
}
