import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { REPO, SHOW_BIN } from '../3262/side.mjs';
import { BOUND_DOC, DOCS, docId, openCore, OTHER_READING, READING, readingAt, sendOk, showBinary, showCall, startingRecord, worldOf } from '../4214/core.mjs';
import { firstDifference, recordPlan } from '../3262-redraft-4212/judge.mjs';

export { showBinary };

export const AC = { 1: '#4926.9fe5e297', 2: '#4926.2bf76e38' };
export const SHOWS_PER_DOC = 3;
export const UNNAMED = { handle: OTHER_READING, value: readingAt(2, 2000), what: `a new value of ${OTHER_READING}, which no document names` };
export const BOUND = { handle: READING, value: readingAt(13, 2000), what: `a new value of ${READING}, which only ${docId(BOUND_DOC)} binds` };
const IGNORED = new Set(['epoch', 'frame_ms']);

const blocked = (text) => Error(`BLOCKED: ${text}`);
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const AT_ONCE = 4;
const FRESH_MS = 10 * 60_000;

const evalCall = (n) => ({ call: { call: 'eval', doc: docId(n), t: 0 } });

export async function playChanges(changes) {
  const core = openCore();
  const lines = [], answers = [], after = [];
  const send = async (line, what) => {
    const sent = await sendOk(core, line, what);
    lines.push(line);
    if (!line.world) answers.push(sent.answer);
    return sent.answer;
  };
  try {
    let record = startingRecord();
    await send({ world: worldOf({ record }) }, 'the starting world');
    let width = 100;
    for (let round = 0; round < SHOWS_PER_DOC; round += 1) {
      for (const n of DOCS) {
        width += 7;
        const answer = await send(showCall(n, width), `show ${round + 1} of document ${n}`);
        if (answer.reply?.outcome !== 'presented') throw blocked(`show ${round + 1} of document ${n} was not presented: ${JSON.stringify(answer).slice(0, 600)}`);
      }
    }
    for (const change of changes) {
      record = { ...record, [change.handle]: change.value };
      const world = await send({ world: worldOf({ record }) }, `the world with ${change.what}`);
      const evals = [];
      for (const n of DOCS) evals.push({ n, call: answers.length, answer: await evalEvaluated(send, n, `after ${change.what}`) });
      after.push({ change, world, evals });
    }
  } finally {
    await core.close();
  }
  return { lines, answers, after };
}

async function evalEvaluated(send, n, when) {
  const answer = await send(evalCall(n), `the eval of document ${n} ${when}`);
  if (answer.reply?.outcome !== 'evaluated') throw blocked(`the eval of document ${n} ${when} was not evaluated: ${JSON.stringify(answer).slice(0, 600)}`);
  return answer;
}

const stopChild = (child) => { try { if (child.exitCode === null && child.signalCode === null && child.pid) process.kill(child.pid, 'SIGKILL'); } catch { } };

function freshRun(scenario, what) {
  const child = spawn(SHOW_BIN, ['run'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '', said = '', timer;
  child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
  child.stderr.setEncoding('utf8').on('data', (d) => { said = (said + d).slice(-1000); });
  child.stdin.on('error', () => undefined);
  const ended = new Promise((done) => {
    child.once('close', (code, signal) => done(code ?? signal));
    child.once('error', (error) => done(error.message));
    timer = setTimeout(() => { stopChild(child); done('stopped'); }, FRESH_MS);
  });
  child.stdin.end(`${JSON.stringify(scenario)}\n`);
  return ended.then((status) => {
    clearTimeout(timer);
    if (status === 'stopped') throw Error(`INCONCLUSIVE: ${what} gave no replies within ${FRESH_MS / 60_000} minutes`);
    let answer = null;
    try { answer = JSON.parse(out.split('\n').filter(Boolean).at(-1) ?? 'null'); } catch { }
    if (!isObject(answer) || answer.ok !== true || !Array.isArray(answer.replies) || answer.replies.length !== scenario.calls.length) {
      throw blocked(`${what}: deep-show run gave no reply per call (exit ${String(status)}): ${out.slice(0, 600)} ${said.slice(-600)}`);
    }
    return answer.replies;
  });
}

function withoutIgnored(value) {
  if (Array.isArray(value)) return value.map(withoutIgnored);
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([k]) => !IGNORED.has(k)).map(([k, v]) => [k, withoutIgnored(v)]));
}

export async function freshEvalDifferences(run, picked) {
  const plan = recordPlan(run.lines, run.answers);
  const wanted = picked.map((i) => plan.calls[i]);
  const needed = [...new Set(wanted.map((c) => c.scenario))];
  const fresh = mkdtempSync('/tmp/dh4926-');
  const replies = new Map();
  try {
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, needed.length) }, async () => {
      for (let k = next++; k < needed.length; k = next++) {
        const s = needed[k];
        replies.set(s, await freshRun({ ...plan.scenarios[s], evidence: fresh }, `the fresh hub of scenario ${s + 1} of ${plan.scenarios.length}`));
      }
    }));
  } finally {
    rmSync(fresh, { recursive: true, force: true });
  }
  const expected = wanted.map((c) => replies.get(c.scenario)[c.reply]);
  const empty = expected.findIndex((r) => !isObject(r));
  if (empty >= 0) throw blocked(`a fresh hub gave no reply object for call ${wanted[empty].n}: ${JSON.stringify(expected[empty] ?? null).slice(0, 300)}`);
  const sides = picked.map((i) => run.answers[i]);
  const strip = (a) => (isObject(a) && isObject(a.reply) ? { ...a, reply: withoutIgnored(a.reply) } : a);
  const sub = { calls: wanted };
  const difference = firstDifference(sub, sides.map(strip), expected.map(withoutIgnored));
  if (!difference) {
    const k = Math.floor(wanted.length / 2);
    const changed = sides.map((a, i) => (i === k ? { ...a, reply: { ...a.reply, changed_by_the_test: true } } : a));
    const seen = firstDifference(sub, changed.map(strip), expected.map(withoutIgnored));
    if (seen?.n !== wanted[k].n) throw blocked(`the comparison didn't report the eval at call ${wanted[k].n} after this suite changed it (it reported ${JSON.stringify(seen)})`);
  }
  return { compared: wanted.length, scenarios: needed.length, difference };
}

const sameDoc = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

function playedOf(answer) {
  const played = answer?.played;
  if (!Array.isArray(played) || !played.every((d) => d === null || typeof d === 'string')) return null;
  return played;
}

export function keptCallsPlayed(after) {
  const { change, world, evals } = after;
  const next = evals[0];
  const binding = change.handle === READING ? docId(BOUND_DOC) : null;
  const fromWorld = playedOf(world);
  const fromNext = playedOf(next.answer);
  if (fromWorld === null || fromNext === null) throw blocked(`after ${change.what}, ${fromWorld === null ? 'the world line' : 'the next call'} carried no \`played\``);
  if (!sameDoc(fromNext.at(-1), docId(next.n))) throw blocked(`after ${change.what}, the next call's \`played\` ${JSON.stringify(fromNext)} doesn't end with its own call, on ${docId(next.n)}`);
  const kept = [...fromWorld, ...fromNext.slice(0, -1)];
  const others = kept.filter((d) => !sameDoc(d, binding));
  return { what: change.what, world: fromWorld, next: fromNext, nextDoc: docId(next.n), others };
}
