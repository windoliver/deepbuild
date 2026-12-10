import { spawn } from 'node:child_process';
import { accessSync, constants, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const CORE_BIN = join(REPO, 'target', 'debug', 'deep-show');
const ANSWER_MS = 10 * 60_000;
const opened = new Set();

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

function coreBinary() {
  try { accessSync(CORE_BIN, constants.X_OK); } catch { throw Error(`BLOCKED: no canvas core is built at ${CORE_BIN}; run scripts/lease cargo build --locked --bin deep-show`); }
  return CORE_BIN;
}

function coreEnv() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(DEEP_|GIT_)/.test(k) && k !== 'NODE_OPTIONS') env[k] = v;
  return env;
}

const worldLine = (world, evidence, planted) => ({ world: { ...world, evidence, ...(planted ? { planted } : {}) } });

export function openCore(planted = process.env.DEEP_3828_PLANTED) {
  const bin = coreBinary();
  const evidence = realpathSync(mkdtempSync('/tmp/dh3828-'));
  const child = spawn(bin, ['canvas'], { cwd: REPO, env: coreEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { said = (said + d).slice(-2000); });
  child.stdin.on('error', () => undefined);
  const waiting = new Map();
  createInterface({ input: child.stdout }).on('line', (text) => {
    let answer;
    try { answer = JSON.parse(text); } catch { answer = { ok: false, code: 'bad_output', text: text.slice(0, 600) }; }
    const key = JSON.stringify(isObject(answer) ? answer.id ?? null : null);
    const wake = waiting.get(key);
    if (wake) { waiting.delete(key); wake(answer); }
  });
  const ended = new Promise((done) => { child.once('exit', done); child.once('error', done); });
  void ended.then(() => { for (const [key, wake] of waiting) { waiting.delete(key); wake({ ok: false, code: 'canvas_core_exited', said: said.trim() }); } });
  let next = 0;
  const written = [];
  const answers = new Map();
  const core = {
    evidence, written, answers,
    send(line) {
      const id = ++next;
      const full = { ...(isObject(line.world) ? worldLine(line.world, evidence, planted) : line), id };
      written.push(full);
      const answer = new Promise((done) => {
        if (child.exitCode !== null || child.signalCode !== null) return done({ ok: false, code: 'canvas_core_exited', said: said.trim() });
        waiting.set(JSON.stringify(id), done);
        child.stdin.write(`${JSON.stringify(full)}\n`);
      });
      let timer;
      // deadline: turns a core that never answers a line into a result that names the line.
      const late = new Promise((_, fail) => { timer = setTimeout(() => fail(Error(`INCONCLUSIVE: the canvas core gave no answer to line ${id} in ${ANSWER_MS / 60_000} minutes`)), ANSWER_MS); });
      return Promise.race([answer, late]).finally(() => clearTimeout(timer)).then((a) => { answers.set(id, a); return a; });
    },
    async close() {
      opened.delete(core);
      if (child.exitCode === null && child.signalCode === null && child.pid) try { process.kill(child.pid, 'SIGKILL'); } catch { }
      await ended;
      rmSync(evidence, { recursive: true, force: true });
    },
  };
  opened.add(core);
  return core;
}

export async function closeEveryCore() {
  await Promise.all([...opened].map((core) => core.close()));
}

export async function oneLineAtATime(lines) {
  const core = openCore(null);
  try {
    for (const line of lines) {
      const { id: _id, ...rest } = line;
      const sent = isObject(rest.world) ? { world: Object.fromEntries(Object.entries(rest.world).filter(([k]) => k !== 'evidence' && k !== 'planted')) } : rest;
      const answer = await core.send(sent);
      if (isObject(rest.world) && answer.ok !== true) throw Error(`BLOCKED: the canvas core refused the world: ${JSON.stringify(answer).slice(0, 600)}`);
    }
    return core.answers;
  } finally {
    await core.close();
  }
}

export const kindOf = (line) => {
  const c = line.call;
  if (!isObject(c)) return 'world';
  if (c.call === 'render_back') return 'render_back';
  if (c.call === 'revisions') return 'revisions';
  if (c.document !== undefined) return c.check === true ? 'check' : 'revision';
  if (c.patch !== undefined) return 'patch';
  return String(c.call);
};

export const nameOf = (line) => `line ${line.id} (${kindOf(line)}${line.call?.doc ? ` of ${line.call.doc}` : ''}${line.call?.session ? ` by ${line.call.session.slice(0, 8)}` : ''})`;

export async function setWorld(core, world) {
  const answer = await core.send({ world });
  if (answer.ok !== true) throw Error(`BLOCKED: the canvas core refused the world line (planted: ${JSON.stringify(core.written.at(-1).world.planted ?? null)}): ${JSON.stringify(answer).slice(0, 600)}`);
}
