import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fingerprint, idleMark, idleSince, references } from './benchmark.mjs';
import { acquire, release } from './throttle.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const TARGET = process.env.CARGO_TARGET_DIR ?? join(ROOT, 'target');
const FORMAT = 'pacing.report@1';
const SHIPPED = ['scroll-list', 'open-session', 'follow-live-turn', 'follow-live-turn-busy', 'needs-you', 'session', 'project'];
const UNSHIPPED = { 'open-folded-turn': 'the app has no folded turn to open until #1588 ships one' };
const PIECES = [['core view', 'core_view'], ['figure', 'figure'], ['showpiece', 'showpiece']];
const FLOOR_MODELS = ['MacBookAir10,1', 'MacBookPro17,1', 'iMac21,1', 'iMac21,2'];
const FLOOR_MAC = 'an M1 Mac with 8 GB and its built-in display';
const CLAIMS = ['PASS', 'INCONCLUSIVE', 'BLOCKED', 'INVALID', 'FAIL'];
const LATE_REFRESHES = 1.5;
const SETTLED_GAP_MS = 500;
const WINDOW = [80, 80, 960, 640];
const PROJECTS = ['atlas', 'beacon', 'cinder', 'delta', 'ember', 'fjord'];
const PER_PROJECT = 15;
const QUIET = 'aspen-yard';
const GRANT_WAIT_MIN = 10;
const AGENT = 'claude-code';

const worst = (claims) => claims.reduce((a, b) => (CLAIMS.indexOf(b) > CLAIMS.indexOf(a) ? b : a), 'PASS');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const hostNs = () => Number(process.hrtime.bigint());
const round = (n, places = 2) => (Number.isFinite(n) ? Number(n.toFixed(places)) : n);
const readJson = (path) => (existsSync(resolve(ROOT, path)) ? JSON.parse(readFileSync(resolve(ROOT, path), 'utf8')) : null);
const gb = (bytes) => `${round(bytes / 2 ** 30, 0)} GB`;

class Stop extends Error {
  constructor(claim, why) {
    super(why);
    this.claim = claim;
  }
}

function options(argv) {
  const o = { mode: 'reference', journeys: null, runs: null, plants: [], budgets: 'benchmarks/pacing.json', idleFloor: 1, floorReport: 'benchmarks/pacing-floor.json', demos: 'benchmarks/demos.json', out: null, app: null };
  const rest = [...argv];
  if (rest[0] && !rest[0].startsWith('--')) o.mode = rest.shift();
  if (!['reference', 'trace', 'floor', 'bar'].includes(o.mode)) throw Error(`no mode ${o.mode}; the modes are reference, trace, floor and bar`);
  const flags = {
    '--journeys': (v) => (o.journeys = v.split(',').filter(Boolean)),
    '--runs': (v) => (o.runs = Number(v)),
    '--plant': (v) => o.plants.push(v),
    '--budgets': (v) => (o.budgets = v),
    '--idle-floor': (v) => (o.idleFloor = Number(v)),
    '--floor-report': (v) => (o.floorReport = v),
    '--demos': (v) => (o.demos = v),
    '--out': (v) => (o.out = v),
    '--app': (v) => (o.app = v),
  };
  while (rest.length) {
    const flag = rest.shift();
    const value = rest.shift();
    if (!flags[flag] || value === undefined) throw Error(`${flag} isn't a flag of the lane, or takes a value`);
    flags[flag](value);
  }
  const unknown = (o.journeys ?? []).filter((j) => !SHIPPED.includes(j) && !UNSHIPPED[j]);
  if (unknown.length) throw Error(`no journey ${unknown.join(', ')}; the journeys are ${[...SHIPPED, ...Object.keys(UNSHIPPED)].join(', ')}`);
  return o;
}

const isFloor = (m) => FLOOR_MODELS.includes(m?.model) && m?.chip === 'Apple M1' && m?.memory_bytes === 8 * 2 ** 30;

function machineOf(plants) {
  const f = fingerprint();
  const machine = { model: f.model, chip: f.chip, memory_bytes: f.memoryBytes, build: f.macosBuild, power: f.power, low_power: f.lowPowerMode, thermal: f.thermalState };
  return {
    ...machine,
    reference: references.some((r) => r.model === f.model && r.chip === f.chip && r.memoryBytes === f.memoryBytes),
    floor: isFloor(machine) || plants.includes('floor-takes-reference'),
  };
}

const named = (m) => `${m.model} (${m.chip}, ${gb(m.memory_bytes)})`;

function conditions(m) {
  if (m.power !== 'ac') return `it ran on ${m.power ?? 'unknown'} power, not mains`;
  if (m.low_power !== false) return 'Low Power Mode was on or unread';
  if (m.thermal !== 'nominal') return `the thermal state was ${m.thermal ?? 'unread'}`;
  return null;
}

function build(args) {
  const r = spawnSync(join(ROOT, 'scripts/lease'), ['cargo', 'build', '--locked', ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status !== 0) throw new Stop('BLOCKED', `cargo build ${args.join(' ')} failed (exit ${r.status})`);
}

function probeIn(dir) {
  const bin = join(dir, 'pacing-probe');
  const made = spawnSync('swiftc', ['-O', '-o', bin, join(ROOT, 'scripts/pacing-probe.swift')], { encoding: 'utf8' });
  if (made.status !== 0) throw new Stop('BLOCKED', `swiftc couldn't build the lane's probe: ${made.stderr.slice(0, 600)}`);
  return (...args) => {
    const r = spawnSync(bin, args.map(String), { encoding: 'utf8', timeout: 60_000 });
    if (r.status === 3) throw new Stop('BLOCKED', r.stderr.trim());
    if (r.status !== 0) throw Error(`pacing-probe ${args.join(' ')}: ${r.stderr}`);
    return JSON.parse(r.stdout.trim().split('\n').at(-1));
  };
}

function cleanEnv(home, extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('DEEP_') && !k.startsWith('XDG_') && k !== 'NODE_OPTIONS') env[k] = v;
  Object.assign(env, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache') });
  for (const [k, v] of Object.entries(extra)) if (v !== undefined) env[k] = v;
  return env;
}

const owned = new Set();
function stop(child, signal = 'SIGTERM') {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  const gone = new Promise((resolve) => child.once('exit', resolve));
  try {
    process.kill(child.pid, signal);
  } catch {
    return Promise.resolve();
  }
  const killed = setTimeout(() => {
    try { process.kill(child.pid, 'SIGKILL'); } catch { owned.delete(child); }
  }, 5000);
  return gone.finally(() => { clearTimeout(killed); owned.delete(child); });
}
function start(command, args, opts) {
  const child = spawn(command, args, opts);
  owned.add(child);
  child.on('exit', () => owned.delete(child));
  return child;
}
process.on('exit', () => { for (const child of owned) try { process.kill(child.pid, 'SIGKILL'); } catch { owned.delete(child); } });

async function seedWorld(dir) {
  const home = join(dir, 'home');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const { openRecord, ulid } = await import(pathToFileURL(join(ROOT, 'packages/record/dist/index.js')).href);
  const { openAsks, askSources } = await import(pathToFileURL(join(ROOT, 'packages/asks/dist/index.js')).href);
  const sessions = [];
  const projects = [...PROJECTS, QUIET];
  for (const project of projects) {
    const folder = join(dir, 'work', project);
    mkdirSync(folder, { recursive: true });
    execFileSync('git', ['init', '-q'], { cwd: folder, env: { PATH: process.env.PATH, HOME: folder, GIT_CONFIG_NOSYSTEM: '1' } });
    const count = project === QUIET ? 2 : PER_PROJECT;
    for (let i = 0; i < count; i++) {
      const id = randomUUID();
      const transcript = join(home, '.claude/projects', folder.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
      mkdirSync(join(transcript, '..'), { recursive: true });
      writeFileSync(transcript, `${JSON.stringify({ type: 'user', sessionId: id, cwd: folder, message: { role: 'user', content: 'start' } })}\n`);
      sessions.push({ id, project, folder, transcript, title: `${project} part ${i + 1}: keep the ${['cart', 'index', 'queue', 'ledger', 'cache'][i % 5]} in step`, quiet: project === QUIET });
    }
  }
  let now = Date.now() - (sessions.length + 2) * 60_000;
  const record = await openRecord({ path: join(root, 'ledger.db'), now: () => now });
  const asks = await openAsks({ record, now: () => now, deliver: () => undefined });
  const example = askSources().find((row) => row.kind === 'choice' && !/^(asks|request)\./.test(row.source));
  const handles = [];
  try {
    for (const [i, s] of sessions.entries()) {
      now = s.quiet ? Date.now() - 3 * 86_400_000 + i * 60_000 : Date.now() - (sessions.length - i + 1) * 60_000;
      const who = { actor: 'you', scope: 'you', session: s.id, project: s.project };
      await record.append({ writer: 'hook', ...who, agent: AGENT }, { v: 1, id: ulid(now), kind: 'session.start', ts: now, data: { agent: AGENT, worktree: s.folder, branch: 'main', thread: s.id } });
      now += 1;
      await record.append({ writer: 'app', ...who }, { v: 1, id: ulid(now), kind: 'task.created', ts: now, data: { task_ref: `task:${ulid(now)}`, thread: s.id, owner: 'you', title: s.title } });
      if (i < 3) {
        now += 1;
        const question = `Keep the ${s.project} ${['cart', 'index', 'queue'][i]} on SQLite or plain files?`;
        const data = {
          kind: 'choice', question, deadline: now + 2 * 86_400_000, fallback: 'you', default: 'sqlite', provisional: false, owner: 'you', recommended: 'sqlite',
          options: [{ id: 'sqlite', label: 'SQLite', decision: 'none' }, { id: 'files', label: 'Plain files', decision: 'none' }],
          key: createHash('sha256').update(`choice:${question}`).digest('hex'), pinned_to: { kind: 'evidence', ref: createHash('sha256').update(question).digest('hex') },
          ...(example?.fixture?.ask?.may_answer ? { may_answer: example.fixture.ask.may_answer } : {}),
        };
        handles.push(await asks.raise({ writer: 'core', ...who }, example.source, data));
      }
    }
  } finally {
    await record.close();
  }
  const version = JSON.parse(readFileSync(join(ROOT, 'packages/cli/package.json'), 'utf8')).version;
  writeFileSync(join(root, 'setup-finished.json'), JSON.stringify({ version }));
  return { home, sessions, asks: handles, live: sessions[handles.length] };
}

async function startHub(home) {
  const hub = start(process.execPath, [join(ROOT, 'packages/cli/dist/main.js'), 'hub', 'run'], { cwd: ROOT, env: cleanEnv(home), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let out = '';
  let err = '';
  hub.stderr.setEncoding('utf8').on('data', (d) => (err += d));
  const ready = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 60_000);
    hub.stdout.setEncoding('utf8').on('data', (d) => {
      out += d;
      if (out.includes('\n')) {
        clearTimeout(timer);
        resolve(/"ready":\s*true/.test(out.split('\n')[0]));
      }
    });
    hub.once('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!ready) throw new Stop('BLOCKED', `the hub didn't start: ${err.slice(0, 600)}`);
  return hub;
}

function hookEvent(ctx, s, event, extra = {}) {
  const payload = { session_id: s.id, transcript_path: s.transcript, cwd: s.folder, hook_event_name: event, permission_mode: 'default', ...extra };
  const child = start(join(TARGET, 'debug', 'deep-hook'), [AGENT, event], { env: cleanEnv(ctx.world.home), stdio: ['pipe', 'ignore', 'ignore'] });
  child.stdin.on('error', () => undefined).end(JSON.stringify(payload));
  return new Promise((resolve) => child.once('exit', resolve));
}

function frameLines(path, offset = 0) {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
    try {
      const f = JSON.parse(line);
      return [{ ...f, armed_ns: f.armed_ns + offset, presented_ns: (f.presented_ns > 0 ? f.presented_ns : f.handled_ns) + offset, metal_timed: f.presented_ns > 0 }];
    } catch {
      return [];
    }
  });
}

async function quietFrames(path, quietMs, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let count = -1;
  let since = Date.now();
  while (Date.now() < deadline) {
    const now = frameLines(path).length;
    if (now !== count) { count = now; since = Date.now(); }
    if (count > 0 && Date.now() - since >= quietMs) return true;
    await sleep(50);
  }
  return false;
}

async function launch(ctx, extraEnv = {}) {
  const frames = join(ctx.dir, `frames-${++ctx.launches}.jsonl`);
  const appPlant = ctx.plants.find((p) => p === 'row-draw-stall' || p === 'compiles-on-first-use');
  const env = cleanEnv(ctx.world.home, { DEEP_APP_FRAMES: frames, DEEP_HUB_PLANT: appPlant, ...extraEnv });
  const spawned = hostNs();
  const app = start(ctx.app, [], { env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let err = '';
  app.stderr.setEncoding('utf8').on('data', (d) => (err += d));
  app.stdout.resume();
  const deadline = Date.now() + 60_000;
  let list = null;
  while (!list && Date.now() < deadline && app.exitCode === null) {
    await sleep(250);
    try { list = ctx.probe('find', app.pid, 'list'); } catch { list = null; }
  }
  if (!list) {
    await stop(app);
    if (ctx.probe('access').locked) throw new Stop('BLOCKED', 'the screen locked during the run, so the app\'s window can\'t be driven or shown');
    throw new Stop('BLOCKED', `the app's window never showed its list within 60 s: ${err.slice(-600)}`);
  }
  ctx.probe('place', app.pid, ...WINDOW);
  ctx.probe('front', app.pid);
  await quietFrames(frames, 1000, 20_000);
  return { app, frames, spawned, stderr: () => err };
}

const center = (frame) => [frame[0] + frame[2] / 2, frame[1] + frame[3] / 2];
function at(ctx, pid, id) {
  const found = ctx.probe('find', pid, id);
  if (!found) throw new Stop('BLOCKED', `the app shows no ${id} to drive`);
  return center(found.frame);
}
const press = (ctx, pid, id) => {
  if (!ctx.probe('press', pid, id).pressed) throw new Stop('BLOCKED', `the app's ${id} took no press`);
};
const hover = async (ctx, pid, id) => {
  ctx.probe('hover', pid, ...at(ctx, pid, id));
  await sleep(250);
};
const sessionRow = (s) => `session:${s.id}`;
const scroll = (ctx, pid, dy) => {
  ctx.probe('front', pid);
  ctx.probe('scroll', pid, ...at(ctx, pid, 'list'), dy, 120, 4);
};

async function follow(ctx, s, ms) {
  const until = Date.now() + ms;
  let n = 0;
  while (Date.now() < until) {
    const call = `call_${++n}`;
    const tool = { tool_name: 'Bash', tool_input: { command: `npm test -- part ${n}` }, tool_use_id: call };
    void hookEvent(ctx, s, n % 2 ? 'PreToolUse' : 'PostToolUse', n % 2 ? tool : { ...tool, tool_response: { stdout: 'ok', stderr: '', interrupted: false } });
    await sleep(200);
  }
}

function journeySteps(name, ctx) {
  const w = ctx.world;
  const other = w.sessions[w.asks.length + 1];
  const liveTurn = [
    ['open page', async (pid) => press(ctx, pid, sessionRow(w.live))],
    ['follow', async () => follow(ctx, w.live, 5000)],
  ];
  const hold = ['hold', async () => sleep(3000)];
  const steps = {
    'scroll-list': [
      ['scroll down', async (pid) => scroll(ctx, pid, 2400)],
      ['scroll up', async (pid) => scroll(ctx, pid, -2400)],
    ],
    'open-session': [['press row', async (pid) => press(ctx, pid, sessionRow(other))]],
    'follow-live-turn': liveTurn,
    'follow-live-turn-busy': liveTurn,
    'needs-you': [['open', async (pid) => press(ctx, pid, w.asks[0])], ['hover row', async (pid) => hover(ctx, pid, w.asks[1])], hold],
    session: [['open', async (pid) => press(ctx, pid, sessionRow(other))], ['hover row', async (pid) => hover(ctx, pid, sessionRow(w.live))], hold],
    project: [['open', async (pid) => press(ctx, pid, `quiet:${QUIET}`)], ['hover row', async (pid) => hover(ctx, pid, sessionRow(other))], hold],
  };
  return steps[name];
}

const PLAYTEST_DOC = '01JB96D0000000000000001609';
function movingBoard(title, cls, moving) {
  const items = {};
  const channels = {};
  for (let i = 0; i < moving; i++) {
    const id = `m${String(i).padStart(4, '0')}`;
    items[id] = { id, kind: 'rect@1', name: `Moving ${i}`, order: `b${String(i).padStart(4, '0')}`, params: { box: [0, 0, 3, 2], paint: { fill: { role: ['muted', 'ink', 'ground'][i % 3] } } }, at: { pos: [0, (i % 50) * 4, 0] } };
    channels[`slide-${id}`] = { target: `items/${id}/at/pos/0`, type: 'f32', keys: { k0: { t: '0s', value: (i % 7) * 4, interp: 'linear' }, k1: { t: '60s', value: 300 - (i % 7) * 4, interp: 'linear' } } };
  }
  return { format: 1, profile: 'board', seed: 1609, title, description: `${title}, the pacing lane's background playtest batch.`, size: [320, 200], items, budget: { class: cls }, transport: { span: '60s' }, channels };
}

function backgroundWork(ctx, planted) {
  const background = (cmd) => ['/usr/sbin/taskpolicy', ['-b', ...cmd]];
  const node = (...args) => [process.execPath, ...args.map((a) => join(ROOT, a))];
  const recompute = node('benchmarks/readings.mjs');
  const work = [
    { name: 'readings recompute', priority: planted ? 'live' : 'background', copies: planted ? cpus().length : 1, command: planted ? [recompute[0], [recompute[1], 'recompute']] : background([...recompute, 'recompute']) },
    { name: 'wiki read job', priority: 'background', copies: 1, command: background([...node('benchmarks/wiki.mjs'), 'decide']) },
    { name: 'playtest batch', priority: 'background', copies: 1, command: background([join(TARGET, 'debug', 'deep-show'), 'run']), input: JSON.stringify({
      evidence: join(ctx.dir, 'evidence'), sessions: { 'sess-pacing': { thread: 'thread-pacing', name: 'Claude Code: pacing', process: { pid: 4100, start: 1000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }], panels: { p1: { rect: [0, 0, 800, 600] } }, docs: { [PLAYTEST_DOC]: { panel: 'p1' } },
      background: [{ job: 'playtest', replicas: 4, document: movingBoard('Playtest piece', 'export', 600) }],
      calls: [{ call: 'deep_show', session: 'sess-pacing', doc: PLAYTEST_DOC, document: movingBoard('Batch view', 'work_product', 20), include: ['issues'] }, { call: 'frames', doc: PLAYTEST_DOC, count: 1_000_000, from: '0s' }],
    }) },
  ];
  mkdirSync(join(ctx.dir, 'evidence'), { recursive: true });
  let running = true;
  const children = new Set();
  const loops = work.flatMap((w) => Array.from({ length: w.copies }, async () => {
    while (running) {
      const [command, args] = w.command;
      const child = start(command, args, { cwd: ROOT, env: process.env, stdio: [w.input ? 'pipe' : 'ignore', 'ignore', 'ignore'] });
      children.add(child);
      if (w.input) child.stdin.on('error', () => undefined).end(`${w.input}\n`);
      await new Promise((resolve) => child.once('exit', resolve));
      children.delete(child);
    }
  }));
  const began = hostNs();
  return {
    began,
    async end(origin) {
      running = false;
      const ended = hostNs();
      await Promise.all([...children].map((c) => stop(c)));
      await Promise.all(loops);
      return work.map((w) => ({ name: w.name, priority: w.priority, started_ms: round((began - origin) / 1e6), ended_ms: round((ended - origin) / 1e6) }));
    },
  };
}

function settledAt(lines) {
  for (let i = 0; i + 1 < lines.length; i++) if ((lines[i + 1].armed_ns - lines[i].presented_ns) / 1e6 >= SETTLED_GAP_MS) return i;
  return -1;
}

function measure(lines, marks, end) {
  const origin = marks[0].at;
  const stepOf = (f) => marks.filter((m) => m.at <= f.armed_ns).at(-1)?.name;
  const timed = lines.map((f, i) => ({ ...f, ms: (f.presented_ns - Math.max(f.armed_ns, lines[i - 1]?.presented_ns ?? f.armed_ns)) / 1e6 }));
  const frames = timed.filter((f) => f.armed_ns >= origin && f.armed_ns <= end);
  let motion = 0;
  for (const m of marks) {
    const mine = frames.filter((f) => stepOf(f) === m.name);
    if (mine.length) motion += (Math.max(...mine.map((f) => f.presented_ns)) - Math.min(...mine.map((f) => f.armed_ns))) / 1e9;
  }
  const late = frames.filter((f) => f.ms * 1e6 > LATE_REFRESHES * f.refresh_ns)
    .map((f) => ({ step: stepOf(f), frame: f.frame, at_ms: round((f.presented_ns - origin) / 1e6), ms: round(f.ms) }));
  const longest = frames.reduce((most, f) => Math.max(most, f.ms), 0);
  const motion_s = round(motion, 3);
  return { late, frames: frames.length, motion_s, late_per_s: round(motion_s > 0 ? late.length / motion_s : 0), longest_ms: round(longest), refresh_ms: frames.length ? round(frames[0].refresh_ns / 1e6) : null };
}

function pipelinesAfterSettled(lines, marks) {
  const settled = settledAt(lines);
  if (settled < 0) return [];
  const stepOf = (f) => marks.filter((m) => m.at <= f.armed_ns).at(-1)?.name ?? 'launch';
  return lines.slice(settled + 1).flatMap((f) => (f.pipelines ?? []).map((pipeline) => ({ pipeline, frame: f.frame, step: stepOf(f) })));
}

async function runOnce(ctx, name, extraEnv = {}) {
  const launched = await launch(ctx, extraEnv);
  const { app, frames } = launched;
  const marks = [];
  let busy = null;
  let work = [];
  try {
    if (name === 'follow-live-turn-busy') {
      busy = backgroundWork(ctx, ctx.plants.includes('recompute-at-live-priority'));
      await sleep(1500);
    }
    const mark = idleMark();
    for (const [step, act] of journeySteps(name, ctx)) {
      marks.push({ name: step, at: hostNs() });
      await act(app.pid);
    }
    await quietFrames(frames, SETTLED_GAP_MS, 3000);
    const end = hostNs();
    const idle = idleSince(mark);
    if (busy) work = await busy.end(marks[0].at);
    busy = null;
    const lines = frameLines(frames, ctx.probe('clock').offset_ns);
    const measured = measure(lines, marks, end);
    if (work.length) for (const l of measured.late) l.during = work.filter((w) => w.started_ms <= l.at_ms && l.at_ms <= w.ended_ms).map((w) => w.name);
    return { ...measured, idle_cores: idle === null ? null : round(idle / 1000), pipelines: pipelinesAfterSettled(lines, marks), work, first_settled_ms: settledFrom(lines, launched.spawned), peak_gpu_bytes: lines.reduce((m, f) => Math.max(m, f.gpu_bytes ?? 0), 0) || null, stderr: launched.stderr() };
  } finally {
    if (busy) await busy.end(marks[0]?.at ?? hostNs());
    await stop(app);
  }
}

function settledFrom(lines, spawned) {
  const i = settledAt(lines);
  return i < 0 ? null : round((lines[i].presented_ns - spawned) / 1e6);
}

function verdict(name, budget, runs, ctx, granted, warm = []) {
  const pipelines = [...warm, ...runs.flatMap((r) => r.pipelines)];
  if (pipelines.length) {
    const p = pipelines[0];
    return { claim: 'FAIL', why: `${name}: frame ${p.frame} (${p.step}) created the pipeline "${p.pipeline}" after the first settled frame${pipelines.length > 1 ? `, and ${pipelines.length - 1} more` : ''}` };
  }
  if (!budget) return { claim: 'FAIL', why: `${name} has no pacing budget in ${ctx.o.budgets}` };
  const loaded = runs.filter((r) => r.idle_cores === null || r.idle_cores < ctx.o.idleFloor);
  const empty = runs.flatMap((r, i) => (r.frames ? [] : [i + 1]));
  const unmet = [
    empty.length ? `${empty.length > 1 ? 'runs' : 'run'} ${empty.join(', ')} presented no frame during the journey's steps` : null,
    granted ? null : `no grant: no timed grant came within ${GRANT_WAIT_MIN} minutes`,
    ctx.mode === 'reference' && !ctx.machine.reference ? `${named(ctx.machine)} isn't a reference Mac` : null,
    conditions(ctx.machine),
    loaded.length ? `under load: ${Math.min(...loaded.map((r) => r.idle_cores ?? 0))} idle cores of ${ctx.load.cores} in a run, below the lease's floor of ${ctx.o.idleFloor}; 1-minute load average ${ctx.load.load_1m}` : null,
  ].filter(Boolean);
  if (unmet.length) return { claim: 'INCONCLUSIVE', why: `${name}: ${unmet.join('; ')}, so its frame times count neither way` };
  const lates = runs.flatMap((r) => r.late);
  const steps = Object.entries(Object.groupBy(lates, (l) => l.step)).map(([step, ls]) => `${ls.length} in "${step}"`).join(', ');
  const said = `${lates.length} late frames over ${runs.length} runs${steps ? ` (${steps})` : ''}, up to ${Math.max(...runs.map((r) => r.late_per_s))} a second against ${budget.late_per_s}, longest ${Math.max(...runs.map((r) => r.longest_ms))} ms against ${budget.longest_ms} ms`;
  if (runs.every((r) => r.late_per_s <= budget.late_per_s && r.longest_ms <= budget.longest_ms)) return { claim: 'PASS', why: `${name}: ${said}` };
  const over = (key) => {
    const values = runs.map((r) => r[key]);
    const margin = Math.max(0.05, (Math.max(...values) - Math.min(...values)) / Math.max(budget[key], 1e-9));
    return values.every((v) => v > budget[key] * (1 + margin));
  };
  if (over('late_per_s') || over('longest_ms')) return { claim: 'FAIL', why: `${name}: ${said}` };
  return { claim: 'INCONCLUSIVE', why: `${name}: the runs straddle the budget: ${said}` };
}

async function journey(ctx, name, budget, granted) {
  if (UNSHIPPED[name]) return { name, claim: 'BLOCKED', why: `${name}: ${UNSHIPPED[name]}`, budget: null, runs: [], late_per_s: null, longest_ms: null, late: [], pipelines: [], work: [] };
  if (!budget) return { name, ...verdict(name, null, [], ctx, granted), budget: null, runs: [], late_per_s: null, longest_ms: null, late: [], pipelines: [], work: [] };
  const count = ctx.o.runs ?? budget.runs ?? 5;
  const judged = [];
  let warm = null;
  try {
    for (let r = 0; r <= count; r++) {
      process.stdout.write(`${name}: ${r ? `run ${r} of ${count}` : 'warm-up'}\n`);
      const run = await runOnce(ctx, name);
      if (r) judged.push(run);
      else warm = run;
    }
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    return { name, claim: error.claim, why: `${name}: ${error.message}`, budget: { late_per_s: budget.late_per_s, longest_ms: budget.longest_ms }, runs: [], late_per_s: null, longest_ms: null, late: [], pipelines: [], work: [] };
  }
  const late = judged.flatMap((r) => r.late);
  const v = verdict(name, budget, judged, ctx, granted, warm.pipelines);
  const during = late.filter((l) => l.during?.length);
  const why = v.claim === 'FAIL' && during.length
    ? `${v.why}; frames ${during.slice(0, 12).map((l) => l.frame).join(', ')} were late while ${(judged[0]?.work ?? []).filter((w) => during.some((l) => l.during.includes(w.name))).map((w) => `${w.name} (${w.priority} priority)`).join(', ')} ran`
    : v.why;
  return {
    name, claim: v.claim, why, budget: { late_per_s: budget.late_per_s, longest_ms: budget.longest_ms },
    runs: judged.map((r) => ({ late: r.late.length, motion_s: r.motion_s, late_per_s: r.late_per_s, longest_ms: r.longest_ms, frames: r.frames, idle_cores: r.idle_cores, first_settled_ms: r.first_settled_ms, peak_gpu_bytes: r.peak_gpu_bytes })),
    late_per_s: judged.length ? Math.max(...judged.map((r) => r.late_per_s)) : null,
    longest_ms: judged.length ? Math.max(...judged.map((r) => r.longest_ms)) : null,
    late, pipelines: [...warm.pipelines, ...judged.flatMap((r) => r.pipelines)], work: judged[0]?.work ?? [],
    refresh_ms: judged.find((r) => r.refresh_ms)?.refresh_ms ?? null,
  };
}

async function piece(ctx, [name, fixture], budget, granted) {
  if (ctx.plants.includes('ladder-pinned-top')) return { name, claim: 'BLOCKED', why: `${name}: the live view draws at no rung yet, so a ladder pinned at the top changes no frame it presents`, rung: null, reason: null, late_per_s: null, longest_ms: null, first_settled_ms: null, peak_gpu_bytes: null };
  const document = JSON.parse(readFileSync(join(ROOT, 'benchmarks/canvas', `${fixture}.json`), 'utf8'));
  delete document.id;
  delete document.layers;
  for (const item of Object.values(document.items ?? {})) delete item.layer;
  const [w, h] = document.size;
  const evidence = mkdtempSync(join(ctx.dir, 'piece-'));
  const scenario = {
    evidence, sessions: { s1: { thread: 'thread-a', name: 'agent-a', process: { pid: 4100, start: 1000 } } }, processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }],
    panels: { main: { rect: [0, 0, w, h] } }, docs: { piece: { panel: 'main' } }, window: [w, h + 40], clock: { refresh_hz: 60, lead: 0, check: 0 },
    calls: [{ call: 'deep_show', session: 's1', doc: 'piece', document, at: 0 }],
    live: { watch_from: 'first_frame', watch_ms: 5000, after: [{ after_ms: 4900, call: { call: 'presented', panel: 'main' } }] },
  };
  const mark = idleMark();
  const spawned = hostNs();
  const r = spawnSync(join(TARGET, 'debug', 'deep-show'), ['live'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 120_000 });
  const idle = idleSince(mark);
  const answer = (() => { try { return JSON.parse(r.stdout.trim().split('\n').at(-1)); } catch { return null; } })();
  if (answer?.ok !== true) return { name, claim: 'BLOCKED', why: `${name}: deep-show live answered ${JSON.stringify(answer ?? r.stderr).slice(0, 400)}`, rung: null, reason: null, late_per_s: null, longest_ms: null, first_settled_ms: null, peak_gpu_bytes: null };
  const offset = ctx.probe('clock').offset_ns;
  const frames = answer.live.frames.map((f) => ({ ...f, predicted_ns: f.predicted_ns + offset, presented_ns: f.presented_ns + offset }));
  const late = frames.filter((f) => f.presented_ns - f.predicted_ns > LATE_REFRESHES * f.refresh_ns);
  const seconds = frames.length > 1 ? (frames.at(-1).presented_ns - frames[0].presented_ns) / 1e9 : 0;
  const after = answer.live.after?.[0] ?? {};
  const lines = frames.map((f) => ({ armed_ns: f.predicted_ns, presented_ns: f.presented_ns }));
  const run = {
    late: late.map((f) => ({ step: 'play', frame: f.frame_seq, at_ms: round((f.presented_ns - frames[0].presented_ns) / 1e6), ms: round((f.presented_ns - f.predicted_ns) / 1e6) })),
    late_per_s: round(seconds > 0 ? late.length / seconds : 0), longest_ms: round(frames.reduce((m, f) => Math.max(m, (f.presented_ns - f.predicted_ns) / 1e6), 0)),
    idle_cores: idle === null ? null : round(idle / 1000), pipelines: [],
  };
  const v = verdict(name, budget, [run], ctx, granted);
  const missing = ['rung', 'reason'].filter((k) => !after[k]).concat(answer.live.peak_gpu_bytes ? [] : ['peak GPU memory']);
  const claim = v.claim === 'PASS' && missing.length ? 'INCONCLUSIVE' : v.claim;
  const why = v.claim === 'FAIL' && run.late.length ? `${v.why}; late frames ${run.late.slice(0, 12).map((l) => l.frame).join(', ')} at the rung ${after.rung} (${after.reason})` : claim !== v.claim ? `${name}: no ${missing.join(' or ')} was read` : v.why;
  return { name, claim, why, rung: after.rung ?? null, reason: after.reason ?? null, late_per_s: run.late_per_s, longest_ms: run.longest_ms, late: run.late, first_settled_ms: settledFrom(lines, spawned), peak_gpu_bytes: answer.live.peak_gpu_bytes ?? null };
}

function hudLog(stderr) {
  return stderr.split('\n').flatMap((line) => {
    const m = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d\.\d+).*metal-HUD:\s*([-\d.,\s]+)/.exec(line);
    if (!m) return [];
    const n = m[3].split(',').map(Number).filter(Number.isFinite);
    return n.length > 4 ? [{ at: new Date(`${m[1]}T${m[2]}`).getTime(), intervals: n.slice(3).filter((_, i) => i % 2 === 0) }] : [];
  });
}

async function trace(ctx, name) {
  const launched = await launch(ctx, { MTL_HUD_ENABLED: '1', MTL_HUD_LOG_ENABLED: '1' });
  const clock = { wall: Date.now(), host: hostNs() };
  try {
    for (const [, act] of journeySteps(name, ctx)) await act(launched.app.pid);
    await quietFrames(launched.frames, SETTLED_GAP_MS, 3000);
    await sleep(1500);
  } finally {
    await stop(launched.app);
  }
  const shown = frameLines(launched.frames, ctx.probe('clock').offset_ns).filter((f) => f.metal_timed);
  const hud = hudLog(launched.stderr());
  const refresh = shown[0] ? round(shown[0].refresh_ns / 1e6) : null;
  if (!hud.length) return { claim: 'BLOCKED', why: 'the Metal Performance HUD logged no frame', trace: { tool: 'Metal Performance HUD log', frames_lane: shown.length, frames_os: 0, intervals_lane: [], intervals_os: [], max_diff_ms: null, refresh_ms: refresh } };
  const os = hud.flatMap((h) => h.intervals);
  const framesLane = shown.filter((f) => clock.wall + (f.presented_ns - clock.host) / 1e6 <= hud.at(-1).at).length;
  const pairs = os.flatMap((ms, i) => {
    const [before, frame] = [shown[i - 1], shown[i]];
    return i > 0 && frame && frame.armed_ns < before.presented_ns ? [[round((frame.presented_ns - before.presented_ns) / 1e6, 3), round(ms)]] : [];
  });
  const diffs = pairs.map(([lane, ms]) => Math.abs(lane - ms));
  const max = diffs.length ? Math.max(...diffs) : null;
  const ok = max !== null && refresh !== null && max <= refresh && Math.abs(framesLane - os.length) <= 1;
  return {
    claim: ok ? 'PASS' : 'FAIL',
    why: max === null ? 'no back-to-back frame of the lane lines up with the HUD\'s' : `${name}: ${pairs.length} intervals between back-to-back frames compared, the largest difference ${round(max, 3)} ms against one refresh of ${refresh} ms; ${framesLane} frames shown in the lane's log and ${os.length} in the HUD's by its last line`,
    trace: { tool: 'Metal Performance HUD log', frames_lane: framesLane, frames_os: os.length, intervals_lane: pairs.map(([lane]) => lane), intervals_os: pairs.map(([, ms]) => ms), max_diff_ms: round(max, 3), refresh_ms: refresh },
  };
}

function bar(o) {
  const floor = readJson(o.floorReport);
  const away = floor && !isFloor(floor.machine) ? `the floor report ran on ${floor.machine?.model ?? 'an unnamed Mac'} (${floor.machine?.chip ?? '?'}, ${floor.machine?.memory_bytes ? gb(floor.machine.memory_bytes) : '?'}), which isn't a floor Mac (${FLOOR_MAC})` : null;
  const journeys = SHIPPED.map((name) => {
    if (!floor) return { name, claim: 'INCONCLUSIVE', why: `${name} has no floor result: no floor report at ${o.floorReport}` };
    if (away) return { name, claim: 'FAIL', why: `${name}: ${away}` };
    const j = floor.journeys?.find((x) => x.name === name);
    if (!j) return { name, claim: 'INCONCLUSIVE', why: `${name} has no floor result in ${o.floorReport}` };
    return { name, claim: j.claim, why: j.why };
  });
  const demos = (readJson(o.demos) ?? []).map((d) => {
    const label = `demo ${d.name} (#${d.issue})`;
    if (!d.floor) return { issue: d.issue, name: d.name, claim: 'INCONCLUSIVE', why: `${label} has no floor run` };
    const report = readJson(d.floor);
    if (!report) return { issue: d.issue, name: d.name, claim: 'INCONCLUSIVE', why: `${label} has no floor run at ${d.floor}` };
    if (!isFloor(report.machine)) return { issue: d.issue, name: d.name, claim: 'FAIL', why: `${label}: its floor run ran on ${report.machine?.model}, which isn't a floor Mac (${FLOOR_MAC})` };
    return { issue: d.issue, name: d.name, claim: report.claim, why: `${label}: ${report.why}` };
  });
  return { journeys, demos };
}

async function main() {
  const o = options(process.argv.slice(2));
  const plants = o.plants;
  const machine = machineOf(plants);
  const load = { idle_cores: null, cores: cpus().length, idle_floor: o.idleFloor, load_1m: round(loadavg()[0]) };
  const report = { format: FORMAT, mode: o.mode, claim: 'PASS', why: '', machine, load, refresh_ms: null, journeys: [], asks: [] };
  const finish = () => {
    if (o.mode === 'floor' && machine.floor && !isFloor(machine)) {
      report.claim = 'FAIL';
      report.why = `the floor run ran on ${named(machine)}, which isn't a floor Mac (${FLOOR_MAC}); a reference Mac never stands in for one${report.why ? `; ${report.why}` : ''}`;
    }
    if (o.out) writeFileSync(resolve(ROOT, o.out), `${JSON.stringify(report, null, 2)}\n`);
    process.stdout.write(`${report.claim}: ${report.why}\n${JSON.stringify(report)}\n`);
    process.exitCode = report.claim === 'FAIL' || report.claim === 'INVALID' ? 1 : 0;
  };
  if (o.mode === 'bar') {
    report.bar = bar(o);
    const all = [...report.bar.journeys, ...report.bar.demos];
    report.claim = worst(all.map((x) => x.claim));
    report.why = all.filter((x) => x.claim !== 'PASS').map((x) => x.why).join('; ') || 'every shipped journey and demo holds its floor run';
    for (const x of all) process.stdout.write(`${x.claim} ${x.name}: ${x.why}\n`);
    return finish();
  }
  if (o.mode === 'floor' && !machine.floor) {
    report.claim = 'BLOCKED';
    report.why = `${named(machine)} isn't a floor Mac, and a reference Mac never stands in for one`;
    report.asks = [{ kind: 'unblock', what: `Lease a floor Mac (${FLOOR_MAC}) and run node scripts/pacing.mjs floor --out ${o.floorReport} on it.` }];
    report.pieces = [];
    return finish();
  }
  const budgets = readJson(o.budgets) ?? {};
  const table = o.mode === 'floor' ? budgets.floor ?? {} : budgets.reference ?? {};
  const names = o.journeys ?? (o.mode === 'trace' ? ['scroll-list'] : o.mode === 'floor' ? SHIPPED : [...SHIPPED, ...Object.keys(UNSHIPPED)]);
  const needsRun = o.mode === 'trace' || names.some((n) => !UNSHIPPED[n] && table[n]) || o.mode === 'floor';
  const dir = mkdtempSync(join(tmpdir(), 'deep-pacing-'));
  let hub = null;
  let grant = null;
  try {
    const ctx = { o, mode: o.mode, plants, machine, load, dir, launches: 0, app: o.app ?? join(TARGET, 'debug', 'deep-app') };
    if (needsRun) {
      if (!o.app) build(['-p', 'deep-app', '--bin', 'deep-app', '--features', 'env-plants,frame-log']);
      build(['-p', 'deep-hook']);
      if (o.mode === 'floor' || names.includes('follow-live-turn-busy')) build(['-p', 'deep-show', '--bin', 'deep-show']);
      ctx.probe = probeIn(dir);
      const access = ctx.probe('access');
      if (!access.ax) throw new Stop('BLOCKED', 'the lane needs Accessibility to drive the app\'s window, and this process has none');
      if (access.locked) throw new Stop('BLOCKED', 'the screen is locked, so the app\'s window can\'t be driven or shown');
      grant = acquire('timed', { wait: GRANT_WAIT_MIN });
      if (grant) process.env.DEEP_THROTTLE = grant.token;
      ctx.world = await seedWorld(dir);
      hub = await startHub(ctx.world.home);
    }
    if (o.mode === 'trace') {
      const t = await trace(ctx, names[0]);
      report.trace = t.trace;
      report.refresh_ms = t.trace.refresh_ms;
      report.claim = t.claim;
      report.why = t.why;
      return;
    }
    for (const name of names) {
      const j = await journey(ctx, name, table[name], Boolean(grant));
      if (o.mode === 'floor') Object.assign(j, { rung: null, reason: null, first_settled_ms: j.runs[0]?.first_settled_ms ?? null, peak_gpu_bytes: Math.max(0, ...j.runs.map((r) => r.peak_gpu_bytes ?? 0)) || null });
      report.journeys.push(j);
      report.refresh_ms ??= j.refresh_ms ?? null;
      process.stdout.write(`${j.claim} ${name}: ${j.why}\n`);
    }
    if (o.mode === 'floor') {
      report.pieces = [];
      for (const p of PIECES) {
        const result = await piece(ctx, p, table[p[0]], Boolean(grant));
        report.pieces.push(result);
        process.stdout.write(`${result.claim} ${result.name}: ${result.why}\n`);
      }
    }
    const idle = report.journeys.flatMap((j) => j.runs.map((r) => r.idle_cores)).filter((n) => n !== null);
    load.idle_cores = idle.length ? Math.min(...idle) : null;
    const all = [...report.journeys, ...(report.pieces ?? [])];
    report.claim = worst(all.map((x) => x.claim));
    report.why = all.filter((x) => x.claim === report.claim).map((x) => x.why).join('; ') || 'no journey ran';
  } catch (error) {
    report.claim = error instanceof Stop ? error.claim : 'INVALID';
    report.why = error instanceof Stop ? error.message : `the lane stopped: ${error.stack ?? error}`;
  } finally {
    await stop(hub);
    if (grant) release(grant);
    rmSync(dir, { recursive: true, force: true });
    finish();
  }
}

await main().catch((error) => {
  process.stderr.write(`pacing: ${error.stack ?? error}\n`);
  process.exitCode = 2;
});
