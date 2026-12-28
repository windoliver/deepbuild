import { CLOCK, callName, isKept, timed, whereDiffer } from '../3262/judge.mjs';

export const AC3 = '#3262.693f8038';

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

const sessionsOf = (world) => new Set(Object.keys(isObject(world?.sessions) ? world.sessions : {}));

function endedSessions(before, after) {
  if (before === null) return [];
  const now = sessionsOf(after);
  return [...sessionsOf(before)].filter((s) => !now.has(s));
}

function recordRow(presented) {
  const writer = isObject(presented.writer) ? presented.writer : {};
  const kind = String(writer.kind);
  return { rev: presented.rev, writer: `${kind}:${kind === 'agent' ? String(writer.id) : kind}`, patch: typeof presented.patch === 'string' ? presented.patch : null, hash: presented.hash };
}

function addToRecord(record, answer) {
  const p = isObject(answer) ? answer.presented : null;
  if (!isObject(p) || typeof p.doc !== 'string' || typeof p.hash !== 'string' || typeof p.rev !== 'number') return;
  const rows = record.get(p.doc) ?? [];
  const last = rows.at(-1);
  if (last && last.rev === p.rev && last.hash === p.hash) return;
  record.set(p.doc, [...rows, recordRow(p)]);
}

function holdingEnded(world, ended) {
  return { ...world, sessions: { ...Object.fromEntries(ended), ...(isObject(world.sessions) ? world.sessions : {}) } };
}

export function recordPlan(lines, answers) {
  const scenarios = [];
  const calls = [];
  const restarts = [];
  const afterEnd = [];
  const record = new Map();
  const ended = new Map();
  let world = null, kept = [], open = null, n = 0;
  for (const line of lines) {
    if (isObject(line.world)) {
      const gone = endedSessions(world, line.world);
      if (gone.length) {
        for (const s of gone) ended.set(s, world.sessions[s]);
        restarts.push({ after: n, ended: gone, threads: gone.map((s) => `agent:${String(world.sessions[s]?.thread ?? s)}`), docs: [...record].map(([doc, rows]) => ({ doc, revs: rows.map((r) => r.rev), writers: [...new Set(rows.map((r) => r.writer))] })) });
      }
      for (const s of sessionsOf(line.world)) ended.delete(s);
      world = line.world;
      open = null;
      continue;
    }
    if (!isObject(line.call) || world === null) throw Error(`a line that is neither a world nor a call after one: ${JSON.stringify(line).slice(0, 200)}`);
    n += 1;
    if (typeof line.call.session === 'string' && ended.has(line.call.session)) afterEnd.push(n);
    const call = timed(line.call, n);
    const from = holdingEnded(world, ended);
    const since = restarts.at(-1)?.after ?? 0;
    if (isKept(line.call)) {
      if (!open) { open = { world: from, calls: [...kept] }; scenarios.push(open); }
      open.calls.push(call);
      kept = [...kept, call];
      calls.push({ n, call: line.call, kept: true, scenario: scenarios.indexOf(open), reply: open.calls.length - 1, before: kept.length - 1, since });
    } else {
      scenarios.push({ world: from, calls: [...kept, call] });
      calls.push({ n, call: line.call, kept: false, scenario: scenarios.length - 1, reply: kept.length, before: kept.length, since });
    }
    addToRecord(record, answers[n - 1]);
  }
  return { scenarios: scenarios.map((s) => ({ ...s.world, clock: CLOCK, calls: s.calls })), calls, restarts, afterEnd };
}

export function endsWithNothingRecorded(restarts) {
  return restarts.filter((r) => !r.docs.some((d) => d.writers.some((w) => r.threads.includes(w))));
}

const MEASURED = new Set(['gpu_ms', 'cpu_ms']);

function withoutMeasuredTimes(value) {
  if (Array.isArray(value)) return value.map(withoutMeasuredTimes);
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([k]) => !MEASURED.has(k)).map(([k, v]) => [k, withoutMeasuredTimes(v)]));
}

function reference(c) {
  const kept = `${c.before} kept call${c.before === 1 ? '' : 's'}`;
  return c.since === 0
    ? `a fresh hub that played the ${kept} before it`
    : `a fresh hub whose world still holds the sessions that ended (the last after call ${c.since}) and that played the ${kept} before it`;
}

export function firstDifference(plan, answers, fresh) {
  for (const [i, c] of plan.calls.entries()) {
    const answer = answers[i];
    const name = callName(c.call, c.n);
    if (!isObject(answer) || answer.ok !== true || !isObject(answer.reply)) return { n: c.n, text: `${name}: the side gave no reply (${JSON.stringify(answer ?? null).slice(0, 300)}), where ${reference(c)} gives one` };
    const d = whereDiffer(withoutMeasuredTimes(answer.reply), withoutMeasuredTimes(fresh[i]));
    if (d) return { n: c.n, text: `${name} is the first call whose reply differs from that of ${reference(c)}: ${d}` };
  }
  return null;
}
