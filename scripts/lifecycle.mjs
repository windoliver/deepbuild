// The lifecycle tables checked (#570; design: Lifecycles). Test code over the tables in
// packages/contracts/schemas/<object>.machine@<n>.json; it needs no outside tool.
//
//   node scripts/lifecycle.mjs world [--tables <dir>]
//     Walks every reachable state of a small world: two sessions, two asks, one lease, two devices, one hub
//     restart, one clock step back and one deadline, and one object of every other table. Each object must reach
//     a final state from every state it reaches; two events delivered in either order, or one delivered from both
//     devices, must end in the same state or in a conflict its table names; and a crash at each reachable state,
//     replayed from the log, must recover the state the object was in. A move on a kind no schema in this
//     checkout publishes can't be logged, so it lives only in memory.
//   node scripts/lifecycle.mjs replay [<log.jsonl> ...]
//     Reads recorded logs back against the tables: every recorded move of an ask, an ask-task, a lease, a claim,
//     an open item and a session binding must be one its table allows. With no files, it reads each session of the
//     fixture corpus (adapters/corpus, the adapter's events stored beside each payload) and each seeded run of the
//     hub's simulation harness (scripts/lifecycle-sim.mjs).
//
// One line per finding: PASS, or FAIL/BLOCKED naming the table; it exits 1 when it printed anything but PASS.
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = realpathSync(new URL('../', import.meta.url).pathname);
const SCHEMAS = join(root, 'packages/contracts/schemas');
const MACHINE = /^([a-z_]+)\.machine@\d+\.json$/;
const folders = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []);

/** Every table in `dir`, each version with its object's name, in file-name order. */
const readVersions = (dir = SCHEMAS) => readdirSync(dir).filter((f) => MACHINE.test(f)).sort().map((file) => [MACHINE.exec(file)[1], JSON.parse(readFileSync(join(dir, file), 'utf8'))]);
/** The kinds this checkout's log can hold: every published event schema. */
const published = new Set(readdirSync(SCHEMAS).filter((f) => f.endsWith('.json') && !MACHINE.test(f)).map((f) => f.replace(/@\d+\.json$/, '')));

let failed = false;
const say = (state, command, text) => {
  if (state !== 'PASS') failed = true;
  console.log(`${state} lifecycle ${command}: ${text}`);
};

// ---- The small world ---------------------------------------------------------------------------------------

const WRITERS = ['core', 'app', 'cli', 'hook', 'mcp', 'ext'];
const AGENTS = new Set(['hook', 'mcp']);
const WRITER_GUARDS = new Set(['core', 'not_agent', 'trusted_path']);

/** What each guard reads in the world: the clock, and the state of the session an object belongs to. */
const WORLD_GUARDS = {
  core: (env) => env.writer === 'core',
  not_agent: (env) => !AGENTS.has(env.writer),
  trusted_path: (env) => env.writer === 'app' || env.writer === 'cli',
  newer_attempt: () => true,
  past_deadline: (env) => env.clock === 'past',
  proven_ended: (env, tables) => env.session !== null && tables.get('session_binding')?.final.includes(env.session),
  own_session: (env, tables) => env.session !== null && tables.get('session_binding')?.final.includes(env.session),
  no_other_holder: () => true,
};
const LINKED = new Set(['proven_ended', 'own_session']);

/** The world's objects: two sessions, two asks, a lease S1 holds and no other holder does, an attempt S2 runs, one of every other table. */
function objectsOf(tables) {
  const names = { session_binding: ['S1', 'S2'], ask: ['A1', 'A2'], lease: ['L1'], attempt: ['At1'] };
  const sessionOf = { L1: 'S1', At1: 'S2' };
  return [...tables.keys()].flatMap((object) => (names[object] ?? [`${object.slice(0, 2).toUpperCase()}1`]).map((name) => {
    const linked = tables.get(object).moves.some((m) => LINKED.has(m.guard));
    return { object, name, session: linked ? sessionOf[name] ?? 'S1' : null };
  }));
}

const rowFor = (table, state, event, env, tables) => table.moves.find((m) => m.from === state && m.event === event && (m.guard === undefined || WORLD_GUARDS[m.guard](env, tables)));
/** Delivers one event to a state: the first row from it whose guard holds moves it; with none, it stays. */
const deliver = (table, state, event, env, tables) => rowFor(table, state, event, env, tables)?.to ?? state;
const enabled = (table, state, env, tables) => WRITERS.flatMap((writer) =>
  [...new Set(table.moves.filter((m) => m.from === state && (m.guard === undefined || WORLD_GUARDS[m.guard]({ ...env, writer }, tables))).map((m) => m.event))]
    .map((event) => ({ event, env: { ...env, writer } })));

/**
 * One object's world: its state with the clock (before or past its deadline, stepped back at most once), whether
 * the hub restarted, and the state of the session it belongs to. Each node keeps the path that reached it, and
 * that path's log: the moves on published kinds, with what their guards read then.
 */
function walk(table, item, tables) {
  const session = item.session ? tables.get('session_binding') : null;
  const key = (n) => `${n.state}|${n.clock}|${n.back}|${n.restarted}|${n.session}|${n.logged}`;
  const start = { state: table.initial, clock: 'before', back: false, restarted: false, session: session ? session.initial : null, logged: table.initial, path: [], log: [] };
  const nodes = new Map([[key(start), start]]);
  const edges = new Map();
  const queue = [start];
  const replay = (log) => log.reduce((s, { event, env }) => deliver(table, s, event, env, tables), table.initial);
  while (queue.length) {
    const n = queue.shift();
    const env = { clock: n.clock, session: n.session };
    const next = [];
    for (const { event, env: by } of enabled(table, n.state, env, tables)) {
      const to = deliver(table, n.state, event, by, tables);
      const logs = published.has(event);
      next.push({ ...n, state: to, logged: logs ? deliver(table, n.logged, event, by, tables) : n.logged, path: [...n.path, event], log: logs ? [...n.log, { event, env: by }] : n.log });
    }
    if (n.clock === 'before') next.push({ ...n, clock: 'past', path: [...n.path, 'the deadline passes'] });
    if (n.clock === 'past' && !n.back) next.push({ ...n, clock: 'before', back: true, path: [...n.path, 'the clock steps back'] });
    if (!n.restarted) next.push({ ...n, restarted: true, state: replay(n.log), path: [...n.path, 'the hub restarts'] });
    if (session) for (const { event, env: by } of enabled(session, n.session, {}, tables)) next.push({ ...n, session: deliver(session, n.session, event, by, tables), path: [...n.path, `${item.session} ${event}`] });
    const out = [];
    for (const m of next) {
      const k = key(m);
      if (!nodes.has(k)) {
        nodes.set(k, m);
        queue.push(m);
      }
      out.push(k);
    }
    edges.set(key(n), out);
  }
  return { nodes, edges, replay };
}

function world(versions, tables) {
  let states = 0;
  let crashes = 0;
  const tableProblems = new Map();
  const problem = (id, text) => (tableProblems.get(id) ?? tableProblems.set(id, []).get(id)).push(text);
  // Each finding once per table: the second ask of the world finds what the first found.
  const once = new Map();
  const first = (id, key) => { const keys = once.get(id) ?? once.set(id, new Set()).get(id); return !keys.has(key) && keys.add(key); };
  const counts = new Map();
  for (const [object, table] of versions) {
    for (const m of table.moves) if (m.guard !== undefined && !(m.guard in WORLD_GUARDS)) problem(table.id, `BLOCKED|the guard ${m.guard} of ${m.from} --${m.event}--> ${m.to} has no meaning in the world`);
    if (tableProblems.has(table.id)) continue;
    const guarded = new Set(table.moves.filter((m) => WRITER_GUARDS.has(m.guard)).map((m) => m.event));
    const named = (a, b) => (table.conflicts ?? []).some((c) => c.events.includes(a) && c.events.includes(b) && (a !== b || c.events[0] === c.events[1]));
    for (const item of objectsOf(tables).filter((o) => o.object === object)) {
      const { nodes, edges, replay } = walk(table, item, tables);
      states += nodes.size;
      counts.set(table.id, (counts.get(table.id) ?? 0) + nodes.size);
      // Every state reaches a final one: the nodes that reach one, found backwards from those in a final state.
      const into = new Map();
      for (const [k, outs] of edges) for (const o of outs) (into.get(o) ?? into.set(o, []).get(o)).push(k);
      const ends = [...nodes.keys()].filter((k) => table.final.includes(nodes.get(k).state));
      const reaches = new Set(ends);
      for (const queue = [...ends]; queue.length;) for (const k of into.get(queue.shift()) ?? []) if (!reaches.has(k)) { reaches.add(k); queue.push(k); }
      const stuck = [...nodes.values()].find((n) => !reaches.has(`${n.state}|${n.clock}|${n.back}|${n.restarted}|${n.session}|${n.logged}`));
      if (stuck && first(table.id, `stuck ${stuck.state}`)) problem(table.id, `${item.object} ${item.name} stays ${stuck.state} after ${stuck.path.join(' → ') || 'its start'}; no move reaches a final state`);
      for (const n of nodes.values()) {
        // A crash here, replayed from the log alone, recovers the state the object is in.
        crashes++;
        const back = replay(n.log);
        if (back !== n.state && first(table.id, `crash ${n.state}`)) {
          problem(table.id, `${item.object} ${item.name} recovers from the log as ${back}, not ${n.state}, after ${n.path.join(' → ')}`);
        }
        const env = { clock: n.clock, session: n.session };
        const here = enabled(table, n.state, env, tables);
        for (const { event, env: by } of here) {
          if (!AGENTS.has(by.writer) || !guarded.has(event) || !first(table.id, `agent ${n.state} ${event}`)) continue;
          problem(table.id, `a ${by.writer} writer moves ${item.object} ${item.name} from ${n.state} to ${deliver(table, n.state, event, by, tables)} on ${event}, which the table keeps from agents on its other rows`);
        }
        // Two events in either order, or one from both devices, end alike or in a conflict the table names.
        for (const [i, { event: a, env: ea }] of here.entries()) for (const { event: b, env: eb } of here.slice(i)) {
          const ab = deliver(table, deliver(table, n.state, a, ea, tables), b, eb, tables);
          const ba = deliver(table, deliver(table, n.state, b, eb, tables), a, ea, tables);
          const once = deliver(table, n.state, a, ea, tables);
          const pair = [a, b].sort().join(' ');
          if (a === b ? ab === once || named(a, a) : ab === ba || named(a, b)) continue;
          if (!first(table.id, pair)) continue;
          problem(table.id, a === b
            ? `${item.object} ${item.name} in ${n.state}: ${a} from one device ends ${once}, ${a} from both devices ends ${ab}, and no conflict is named`
            : `${item.object} ${item.name} in ${n.state}: ${a} then ${b} ends ${ab}, ${b} then ${a} ends ${ba}, and no conflict is named`);
        }
      }
    }
  }
  console.log(`lifecycle world: ${states} states reached, ${crashes} crashes replayed, over ${versions.length} tables`);
  for (const [, table] of versions) {
    const found = tableProblems.get(table.id) ?? [];
    for (const text of found) {
      const [state, rest] = text.startsWith('BLOCKED|') ? ['BLOCKED', text.slice(8)] : ['FAIL', text];
      say(state, 'world', `${table.id}: ${rest}`);
    }
    if (!found.length) say('PASS', 'world', `${table.id}: ${counts.get(table.id)} states, each reaches a final state; orders agree or are named; every crash recovers`);
  }
}

// ---- Logs read back against the tables ---------------------------------------------------------------------

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const bare = (v) => (typeof v === 'string' ? v.replace(/^[a-z_]+:/, '') : null);
const isAgent = (w) => w === 'hook' || w.startsWith('mcp:');

/** What each guard reads in a log, as the record does: the event's writer, and the events before it. */
const LOG_GUARDS = {
  core: (e) => e.writer === 'core',
  not_agent: (e) => !isAgent(e.writer),
  trusted_path: (e) => e.writer === 'app' || e.writer === 'cli',
  past_deadline: (e) => e.writer === 'core',
  proven_ended: (e, o, seen) => {
    const proof = Array.isArray(e.data?.proof) ? e.data.proof : [];
    return proof.length ? proof.every((id) => seen.has(id)) : e.writer === 'core' || e.writer === o.holder;
  },
  no_other_holder: (e, o) => !o.blocked,
};
const CORE_POOLS = new Set(['cpu.slot', 'mem']);

/**
 * Replays one log: each event finds the objects it would move, as the record does, and moves them by their
 * tables. An object the core's move.refused names after an event was refused that move by the record, and the
 * event moves it not at all. Returns the moves made, the problems found and every object's state.
 */
function replayLog(events, tables) {
  const refused = new Map();
  for (const r of events) {
    if (r.kind !== 'move.refused' || r.writer !== 'core') continue;
    const key = `${r.data?.event_id} ${r.data?.object}`;  // the object as move.refused@1 names it, cut at 8192
    refused.set(key, Math.max(refused.get(key) ?? 0, r.log_pos ?? Infinity));
  }
  const excused = (e, at) => (refused.get(`${e.id} ${at.slice(0, 8192)}`) ?? 0) > (e.log_pos ?? 0);
  const objects = new Map();
  const seen = new Set();
  const problems = [];
  let moves = 0;
  const born = (id, table, extra = {}) => (objects.has(id) ? objects.get(id) : objects.set(id, { table, state: tables.get(table).initial, ...extra }).get(id));
  const known = (id) => objects.get(id);
  for (const e of events) {
    const d = isObj(e.data) ? e.data : {};
    const targets = [];
    switch (e.kind) {
      case 'ask.created': born(`ask:${e.id}`, 'ask'); break;
      case 'task.created': born(String(d.task_ref), 'ask_task'); break;
      case 'claim.made': born(`claim:${e.id}`, 'claim'); break;
      case 'ask.batched': for (const a of Array.isArray(d.asks) ? d.asks : []) if (known(`ask:${bare(a?.ask)}`)) targets.push(`ask:${bare(a.ask)}`); break;
      case 'decision.applied': if (known(`ask:${bare(d.ask)}`)) targets.push(`ask:${bare(d.ask)}`); break;
      case 'task.closed': case 'task.withdrawn': if (known(e.subject)) targets.push(e.subject); break;
      case 'lease.acquired': case 'lease.released': case 'lease.stale': case 'lease.denied': {
        // Each lease its own object, by the ID its row has: a new lease ID is a new lease; an event naming none, or an
        // older lease of another resource, is about its holder's newest live lease of this resource.
        const r = isObj(d.resource) ? d.resource : {};
        const at = `lease:${r.kind}/${r.key}`;
        const live = (o) => ['held', 'stale'].includes(o.state);
        const same = (o) => o.table === 'lease' && o.host === r.host && o.kind === r.kind && o.key === r.key;
        const leases = [...objects].filter(([, o]) => same(o) && live(o));
        // A denial of a held key is not about the lease that holds it.
        if (e.kind === 'lease.denied' && leases.length) break;
        const fresh = typeof e.subject === 'string' && e.subject.startsWith('lease:') && !objects.has(e.subject);
        const mine = leases.filter(([, o]) => o.holder === d.holder);
        const own = fresh || e.kind === 'lease.denied' ? undefined : mine.find(([id]) => id === e.subject) ?? mine.at(-1);
        const blocked = (e.v ?? 3) >= 3 && typeof d.units !== 'number' && !CORE_POOLS.has(r.kind)
          && leases.some(([, o]) => o.holder !== d.holder && (d.mode === 'shared' ? o.mode === 'exclusive' : true));
        // A refused move leaves the lease that stood.
        const o = own ? own[1] : { table: 'lease', state: tables.get('lease').initial, holder: d.holder, host: r.host, kind: r.kind, key: r.key, mode: d.mode, blocked };
        if (!own && !excused(e, at)) objects.set(fresh ? e.subject : `lease:${e.id}`, o);
        targets.push({ at, o });
        break;
      }
      case 'open_item.opened': case 'open_item.closed': {
        const at = `open_item:${d.task_ref}/${d.text}`;
        if (known(at)) targets.push(at);
        else if (e.kind === 'open_item.opened') born(at, 'open_item');
        break;
      }
      case 'run.started': case 'verdict.made': case 'claim.sent_back': case 'claim.stalled':
        if (bare(d.claim)) { born(`claim:${bare(d.claim)}`, 'claim'); targets.push(`claim:${bare(d.claim)}`); }
        break;
      case 'session.start': case 'session.end': case 'session.gone': {
        const id = e.session ?? d.session;
        if (id) { born(`session:${id}`, 'session_binding'); targets.push(`session:${id}`); }
        break;
      }
      default:
        if (e.subject && known(`ask:${bare(e.subject)}`) && tables.get('ask').moves.some((m) => m.event === e.kind)) targets.push(`ask:${bare(e.subject)}`);
    }
    for (const target of targets) {
      const { at, o } = typeof target === 'string' ? { at: target, o: objects.get(target) } : target;
      const table = tables.get(o.table);
      const row = table.moves.find((m) => m.from === o.state && m.event === e.kind && (m.guard === undefined || LOG_GUARDS[m.guard]?.(e, o, seen)));
      // A refusal the core recorded stands only where the table refuses too: a record that refuses a move its
      // table allows fails as surely as one that lets through a move it doesn't.
      if (excused(e, at)) {
        if (row) problems.push(`event ${e.id} (${e.kind}) was refused moving ${at} from ${o.state}, which ${table.id} allows`);
        continue;
      }
      if (row) {
        o.state = row.to;
        moves++;
      } else if (table.moves.some((m) => m.event === e.kind)) problems.push(`event ${e.id} (${e.kind}) moves ${at} from ${o.state}; ${table.id} allows no such move`);
    }
    // A proof cites only events before the one it proves.
    seen.add(e.id);
  }
  return { moves, problems, objects };
}

const readLog = (file) => readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)).sort((a, b) => (a.log_pos ?? 0) - (b.log_pos ?? 0));

/** Each recorded session of the fixture corpus: the events its adapter mapped, stored beside each payload. */
function corpusLogs() {
  const corpus = join(root, 'adapters/corpus');
  const logs = [];
  for (const agent of folders(corpus)) for (const version of folders(join(corpus, agent))) for (const session of folders(join(corpus, agent, version))) {
    const file = join(corpus, agent, version, session, 'events.jsonl');
    if (!existsSync(file)) continue;
    const events = readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).flatMap((l, line) =>
      (JSON.parse(l).expect ?? []).map((x, i) => ({ id: `${line + 1}.${i}`, writer: 'hook', ts: 0, ...x, session: x.data?.session ?? null })));
    logs.push({ label: `corpus ${agent}/${version}/${session}`, events });
  }
  return logs;
}

async function replay(files, tables) {
  const logs = files.length ? files.map((f) => ({ label: f, events: readLog(f) })) : corpusLogs();
  if (!files.length) {
    const { simulate, SEEDS } = await import('./lifecycle-sim.mjs');
    for (const seed of SEEDS) {
      const run = await simulate(seed);
      logs.push({ label: `seed ${seed}`, events: run.events, check: run.check });
    }
  }
  for (const log of logs) {
    // A log with nothing in it shows nothing: it never passes.
    if (!log.events.length) { say('INVALID', 'replay', `${log.label}: the log holds no event`); continue; }
    const { moves, problems, objects } = replayLog(log.events, tables);
    // A seeded run also holds the record's own projection to the states the tables reach.
    if (log.check) problems.push(...log.check(objects));
    for (const p of problems) say('FAIL', 'replay', `${log.label}: ${p}`);
    if (!problems.length) say('PASS', 'replay', `${log.label}: ${moves} moves`);
  }
}

// ---- Command line ------------------------------------------------------------------------------------------

if (import.meta.main) {
  const [command, ...rest] = process.argv.slice(2);
  const at = rest.indexOf('--tables');
  const versions = readVersions(at >= 0 ? rest[at + 1] : SCHEMAS);
  const tables = new Map(versions);
  if (command === 'world') world(versions, tables);
  else if (command === 'replay') await replay(rest, tables);
  else {
    console.error(`usage: node ${relative(process.cwd(), process.argv[1])} world [--tables <dir>] | replay [<log.jsonl> ...]`);
    process.exit(2);
  }
  process.exit(failed ? 1 : 0);
}
