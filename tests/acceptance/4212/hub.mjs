import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { accessSync, constants, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const supplied = process.env.DEEP_BIN_DIR;
export const SHOW_BIN = join(supplied === undefined ? join(REPO, 'target', 'debug') : resolve(supplied), 'deep-show');
const ANSWER_MS = 5 * 60_000;

export const AC = {
  1: '#4212.97459b5f',
  2: '#4212.d6a0e794',
  3: '#4212.910639a9',
  4: '#4212.d9b2816a',
};

export function requireCore() {
  try { accessSync(SHOW_BIN, constants.X_OK); } catch { throw Error(`BLOCKED: ${SHOW_BIN} is missing; build it with cargo build --bin deep-show`); }
}

export const sessionId = (label) => {
  const h = createHash('sha256').update(`4212:${label}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
export const docId = (n) => `01JC4212${String(n).padStart(18, '0')}`;

export const SIZE = [320, 200];
export const SIX = [['back', [0, 0, 320, 200]], ['bar-build', [16, 60, 240, 16]], ['bar-tests', [16, 90, 180, 16]], ['bar-docs', [16, 120, 120, 16]], ['mark-a', [260, 20, 40, 20]], ['mark-b', [260, 160, 40, 20]]];
const rect = (id, box, order) => ({ id, kind: 'rect@1', name: id, order, params: { box, paint: { fill: { role: 'muted' } } } });
export function board(items) {
  return {
    format: 1, profile: 'board', title: 'A shared board', description: 'A #4212 acceptance board, drawn by more than one session.', size: SIZE,
    items: Object.fromEntries(items.map(([id, box], i) => [id, rect(id, box, `a${i}`)])),
  };
}

function openCore() {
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
  const stop = () => { if (child.exitCode === null && child.signalCode === null && child.pid) process.kill(child.pid, 'SIGKILL'); };
  return {
    send(line) {
      return new Promise((done, fail) => {
        if (child.exitCode !== null || child.signalCode !== null) return done({ ok: false, code: 'canvas_core_exited', said: said.trim() });
        const timer = setTimeout(() => { stop(); fail(Error(`INCONCLUSIVE: the canvas core gave no answer within ${ANSWER_MS / 1000} s`)); }, ANSWER_MS);
        waiting.push((v) => { clearTimeout(timer); done(v); });
        child.stdin.write(`${JSON.stringify({ ...line, id: randomUUID() })}\n`);
      });
    },
    async close() { stop(); await ended; },
  };
}

function recordedRows(events, doc) {
  let out = [];
  for (const d of events.filter((e) => e.doc === doc)) {
    const last = out.at(-1);
    if (last?.rev === d.rev && last.hash === d.hash) continue;
    if (last && d.rev <= last.rev) out = [];
    out.push({ rev: d.rev, writer: `${d.writer}:${d.thread ?? d.writer}`, patch: d.patch, hash: d.hash });
  }
  return out;
}

export class Hub {
  constructor(evidence) {
    this.evidence = evidence ?? mkdtempSync('/tmp/dh4212-');
    this.ownsEvidence = evidence === undefined;
    this.live = new Map();
    this.docs = [];
    this.record = [];
    this.core = undefined;
    this.opened = new Map();
    this.world = '';
  }

  start(label) {
    const id = sessionId(label);
    this.live.set(id, { thread: id, name: `Session ${label}` });
    return id;
  }
  end(id) { this.live.delete(id); }

  restart() {
    void this.core?.close();
    this.core = undefined;
  }

  startedAtEnd() {
    const other = new Hub(this.evidence);
    other.live = new Map(this.live);
    other.docs = [...this.docs];
    other.record = [...this.record];
    return other;
  }

  async call(call) {
    if (!this.core) { this.core = openCore(); this.opened.clear(); this.world = ''; }
    for (const doc of this.docs) if (!this.opened.has(doc)) this.opened.set(doc, recordedRows(this.record, doc));
    const sessions = Object.fromEntries([...this.live].map(([id, s]) => [id, { ...s, process: { pid: 0, start: 0 } }]));
    const docs = Object.fromEntries(this.docs.map((doc) => {
      const recorded = this.opened.get(doc) ?? [];
      return [doc, recorded.length ? { panel: 'main', recorded } : { panel: 'main' }];
    }));
    const world = { evidence: this.evidence, sessions, panels: { main: { rect: [0, 0, 800, 600] } }, docs, record: {} };
    const text = JSON.stringify(world);
    if (text !== this.world) {
      const set = await this.core.send({ world });
      if (set.ok !== true) throw Error(`BLOCKED: the canvas core refused the hub's world: ${JSON.stringify(set).slice(0, 600)}`);
      this.world = text;
    }
    const answer = await this.core.send({ call });
    if (answer.ok !== true || typeof answer.reply !== 'object' || answer.reply === null) throw Error(`BLOCKED: the canvas core gave no reply to ${call.call}: ${JSON.stringify(answer).slice(0, 600)}`);
    return answer;
  }

  async show(session, doc, document) {
    if (!this.docs.includes(doc)) this.docs.push(doc);
    const { reply, presented } = await this.call({ call: 'deep_show', session, doc, t: '0s', size: SIZE, include: ['issues'], document });
    if (presented && typeof presented === 'object') {
      const writer = presented.writer;
      this.record.push({ doc, rev: Number(presented.rev), patch: typeof presented.patch === 'string' ? presented.patch : null, writer: writer.kind, thread: writer.kind === 'agent' ? writer.id : null, hash: String(presented.hash) });
    }
    return { reply, presented };
  }

  async revisions(doc) { return (await this.call({ call: 'revisions', doc })).reply; }
  async renderBack(session, doc, rev) { return (await this.call({ call: 'render_back', doc, t: 0, rev, size: SIZE, session })).reply; }
  async query(session, doc) { return (await this.call({ call: 'deep_query', session, doc })).reply; }

  patched(doc) { return this.record.filter((e) => e.doc === doc); }

  async close() {
    await this.core?.close();
    this.core = undefined;
    if (this.ownsEvidence) rmSync(this.evidence, { recursive: true, force: true });
  }
}
