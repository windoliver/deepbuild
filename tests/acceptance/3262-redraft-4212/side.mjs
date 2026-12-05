import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { REPO, SHOW_BIN, showBinary } from '../3262/side.mjs';
import { firstDifference, recordPlan } from './judge.mjs';

export { showBinary };

const blocked = (text) => Error(`BLOCKED: ${text}`);
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const ANSWER_MS = 10 * 60_000;
const FILE_MS = 18 * 60_000;
const AT_ONCE = 4;
const started = Date.now();

function within(promise, what, stop) {
  const left = Math.max(1000, Math.min(ANSWER_MS, FILE_MS - (Date.now() - started)));
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => { stop(); reject(Error(`INCONCLUSIVE: no ${what} within ${Math.round(left / 1000)} s`)); }, left); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}
const stopChild = (child) => { try { if (child.exitCode === null && child.signalCode === null && child.pid) process.kill(child.pid, 'SIGKILL'); } catch { } };

function openSide() {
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
  return {
    send(line, what) {
      const answer = new Promise((done) => {
        if (child.exitCode !== null || child.signalCode !== null) return done({ ok: false, code: 'canvas_core_exited', said: said.trim() });
        waiting.push(done);
        child.stdin.write(`${JSON.stringify(line)}\n`);
      });
      return within(answer, `answer of the side to ${what}`, () => stopChild(child));
    },
    async close() { stopChild(child); await ended; },
  };
}

function freshRun(scenario, what, running) {
  const child = spawn(SHOW_BIN, ['run'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  running.add(child);
  child.once('exit', () => running.delete(child));
  let out = '', said = '';
  child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
  child.stderr.setEncoding('utf8').on('data', (d) => { said = (said + d).slice(-1000); });
  child.stdin.on('error', () => undefined);
  const ended = new Promise((done) => { child.once('close', (code, signal) => done(code ?? signal)); child.once('error', (error) => done(error.message)); });
  child.stdin.end(`${JSON.stringify(scenario)}\n`);
  return within(ended, `end of ${what}`, () => stopChild(child)).then((status) => {
    let answer = null;
    try { answer = JSON.parse(out.split('\n').filter(Boolean).at(-1) ?? 'null'); } catch { }
    if (!isObject(answer) || answer.ok !== true || !Array.isArray(answer.replies) || answer.replies.length !== scenario.calls.length) {
      throw blocked(`${what}: deep-show run gave no reply per call (exit ${String(status)}): ${out.slice(0, 600)} ${said.slice(-600)}`);
    }
    return answer.replies;
  });
}

async function freshReplies(scenarios, name, running) {
  const replies = new Array(scenarios.length);
  let next = 0, failed = false;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, scenarios.length) }, async () => {
    for (let i = next++; i < scenarios.length && !failed; i = next++) {
      const what = `fresh hub ${i + 1} of ${scenarios.length} for ${name}`;
      try { replies[i] = await freshRun(scenarios[i], what, running); } catch (error) { failed = true; throw error; }
    }
  }));
  return replies;
}

function proveComparisonCanFail(plan, answers, expected, name) {
  const k = Math.floor(plan.calls.length / 2);
  const changed = answers.map((a, i) => (i === k ? { ...a, reply: { ...a.reply, changed_by_the_test: true } } : a));
  const seen = firstDifference(plan, changed, expected);
  if (seen?.n !== plan.calls[k].n) throw blocked(`${name}: the comparison didn't report the reply to call ${plan.calls[k].n} after this suite changed it (it reported ${JSON.stringify(seen)})`);
}

export async function compareWithRecord(name, feed) {
  const tmp = mkdtempSync('/tmp/dh3262r-');
  const evidence = join(tmp, 'side'), fresh = join(tmp, 'fresh');
  mkdirSync(evidence);
  mkdirSync(fresh);
  const side = openSide();
  const running = new Set();
  try {
    const lines = [], answers = [];
    const send = async (line) => {
      if (isObject(line.world)) {
        const world = { ...line.world, evidence };
        const set = await side.send({ world }, `the world of ${name}`);
        if (set.ok !== true) throw blocked(`${name}: the side refused the world it was sent: ${JSON.stringify(set).slice(0, 600)}`);
        lines.push({ world });
        return set;
      }
      const answer = await side.send(line, `call ${answers.length + 1} of ${name} (${String(line.call?.call)})`);
      lines.push(line);
      answers.push(answer);
      return answer;
    };
    await feed({ evidence, fresh, send });
    await side.close();

    const plan = recordPlan(lines, answers);
    if (!plan.calls.length) throw blocked(`${name}: no call was played, so no reply was compared`);
    if (plan.afterEnd.length) throw blocked(`${name}: call ${plan.afterEnd.join(', ')} came from a session that had ended, which a hub whose world still holds that session can't judge`);
    const scenarios = plan.scenarios.map((s) => ({ ...s, evidence: fresh }));
    const replies = await freshReplies(scenarios, name, running);
    const expected = plan.calls.map((c) => replies[c.scenario][c.reply]);
    const empty = expected.findIndex((r) => !isObject(r));
    if (empty >= 0) throw blocked(`${name}: a fresh hub gave no reply object for call ${plan.calls[empty].n}: ${JSON.stringify(expected[empty] ?? null).slice(0, 300)}`);
    const difference = firstDifference(plan, answers, expected);
    if (!difference) proveComparisonCanFail(plan, answers, expected, name);
    const outcomes = {};
    for (const a of answers) { const o = isObject(a.reply) && typeof a.reply.outcome === 'string' ? a.reply.outcome : 'none'; outcomes[o] = (outcomes[o] ?? 0) + 1; }
    return { calls: plan.calls.length, kept: plan.calls.filter((c) => c.kept).length, scenarios: scenarios.length, outcomes, restarts: plan.restarts, difference };
  } finally {
    await side.close();
    await Promise.all([...running].map((child) => new Promise((done) => { child.once('exit', done); stopChild(child); if (child.exitCode !== null || child.signalCode !== null) done(); })));
    rmSync(tmp, { recursive: true, force: true });
  }
}
