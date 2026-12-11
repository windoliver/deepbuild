import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, watch, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const HARNESS = join(REPO, 'docs/spikes/3222/harness.mjs');
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
export const HOLD_MS = 1500;
export const HOLD_DOCS = Array.from({ length: 6 }, (_, k) => `01JC32${String(901 + k).padStart(20, '0')}`);
const READY_MS = 300_000;
const HOLDING_MS = 180_000;
const RUN_MS = 600_000;
const STOP_MS = 30_000;

export function missing() {
  const needed = [
    [HARNESS, 'the spike harness'],
    [CLI, 'the built CLI (npm run build --workspaces)'],
    [join(REPO, 'packages/hub/dist/canvas.js'), 'the built hub (npm run build --workspaces)'],
    [join(REPO, 'tests/acceptance/806/fixtures/agent.mjs'), "the agent stand-in the harness drives"],
  ];
  const out = needed.filter(([path]) => !existsSync(path)).map(([path, what]) => `${what} at ${relative(REPO, path)}`);
  if (!['release', 'debug'].some((p) => existsSync(join(REPO, 'target', p, 'deep-show')))) out.push('the canvas core at target/debug/deep-show or target/release/deep-show (cargo build --locked --bin deep-show)');
  return out;
}

function envFor(home, extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(DEEP_|XDG_|TMUX|CLAUDE|CODEX|GIT_)/.test(k) && k !== 'NODE_OPTIONS') env[k] = v;
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), ...extra };
}

const board = (k) => ({
  format: 1, profile: 'board', title: `Held board ${k}`, description: 'A board the #3222.a59f91a3 test shows to hold the canvas core busy.', size: [320, 200],
  items: { back: { id: 'back', kind: 'rect@1', name: 'Backdrop', order: 'a0', params: { box: [0, 0, 320, 200], paint: { fill: { role: 'ground' } } } } },
});

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

function exited(child) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve({ code: child.exitCode, signal: child.signalCode });
  return new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })));
}

function within(promise, ms, what) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(typeof what === 'function' ? what() : what)), ms); }); // deadline: turns a wait that never ends into a failure naming what it waited for
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

function until(dir, read) {
  let watcher;
  const seen = new Promise((resolve) => {
    const look = () => { const v = read(); if (v) resolve(v); };
    watcher = watch(dir, look);
    look();
  });
  return { seen, close: () => watcher.close() };
}

const quiet = (promise) => { promise.catch(() => undefined); return promise; };

function firstLine(stream) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: stream });
    rl.once('line', (line) => { rl.close(); resolve(line); });
    rl.once('close', () => resolve(null));
  });
}

export function readMarks(file) {
  let text = '';
  try { text = readFileSync(file, 'utf8'); } catch { return []; }
  const marks = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try { marks.push(JSON.parse(line)); } catch { return marks; }
  }
  return marks;
}

export function callsOf(marks) {
  const by = new Map();
  for (const m of marks) {
    if (m.id === null || m.id === undefined) continue;
    const c = by.get(m.id) ?? { id: m.id, lines: [], writes: 0 };
    by.set(m.id, c);
    if (m.mark === 'arrive') Object.assign(c, { tool: m.tool, doc: m.doc, arrive: m.at });
    if (m.mark === 'write' && m.line !== 'world') c.writes += 1;
    if (m.mark === 'line') c.lines.push(m);
  }
  for (const c of by.values()) c.main = c.lines.filter((l) => l.line !== 'world').at(-1);
  return [...by.values()];
}

const holdsOf = (calls) => calls.filter((c) => c.tool === 'deep show' && HOLD_DOCS.includes(c.doc));
const ms = (x) => (typeof x === 'number' ? x.toFixed(1) : String(x));

export function judge(rows, marks) {
  const calls = callsOf(marks);
  const holds = holdsOf(calls).filter((h) => h.main && h.main.read - h.main.write >= HOLD_MS);
  const judged = [];
  const failures = [];
  for (const row of rows) {
    const name = `session ${row.session}'s ${row.kind} call on document ${row.doc}`;
    const call = calls.find((c) => c.main && c.main.write === row.startedMs && c.doc === row.doc);
    if (!call || typeof call.arrive !== 'number') {
      failures.push(`#3222.a59f91a3: the harness's row for ${name} starts at ${ms(row.startedMs)}, which is no line the hub wrote to the canvas core for that document`);
      continue;
    }
    const hold = holds.find((h) => h.main.write <= call.arrive && call.arrive < h.main.read && h.main.read <= call.main.write);
    if (!hold) continue;
    const least = hold.main.read - call.arrive;
    const recorded = typeof row.startedMs === 'number' && typeof row.arrivedMs === 'number' ? row.startedMs - row.arrivedMs : NaN;
    judged.push({ row, least, recorded, hold: hold.doc });
    if (!(recorded >= least)) {
      failures.push(`#3222.a59f91a3: the harness recorded a wait of ${ms(recorded)} ms for ${name}, but that call reached the hub at ${ms(call.arrive)} while the test's held call on document ${hold.doc} was in the canvas core (written at ${ms(hold.main.write)}, answered at ${ms(hold.main.read)}), and it was written to the core only at ${ms(call.main.write)}: it waited at least ${ms(least)} ms`);
    }
  }
  return { judged, failures, holds };
}

export function story(run) {
  const calls = callsOf(run.marks);
  const holds = holdsOf(calls).map((h) => `${h.doc}: ${h.main ? `written ${ms(h.main.write)}, answered ${ms(h.main.read)}` : 'never answered'}`);
  const rows = run.rows.map((r) => {
    const c = calls.find((x) => x.main && x.main.write === r.startedMs && x.doc === r.doc);
    return `${r.kind} on ${r.doc}: arrived ${ms(c?.arrive)}, written ${ms(r.startedMs)}`;
  });
  const clis = run.clis.map((h) => `${h.doc}: exit ${h.code}, ${(h.stdout || h.stderr).trim().slice(0, 300)}`);
  return `held calls in the core: ${holds.join('; ') || 'none'}. The harness's calls: ${rows.join('; ') || 'none'}. The held calls' deep show: ${clis.join('; ')}`;
}

export async function runHeld(plant) {
  const tmp = realpathSync(mkdtempSync('/tmp/a59-'));
  const home = join(tmp, 'h');
  const outDir = join(tmp, 'o');
  mkdirSync(home);
  mkdirSync(outDir);
  const out = join(outDir, 'run.json');
  const log = join(outDir, 'run.probe.jsonl');
  const world = join(tmp, 'world.json');
  writeFileSync(world, JSON.stringify({ fault: { holds: 'rebuild_queue', ms: HOLD_MS } }));
  const args = [HARNESS, '--sessions', '1', '--patches', '--gate', ...(plant ? ['--plant', 'times-from-core-start'] : []), '--home', home, '--out', out];
  const harness = spawn(NODE, args, { cwd: REPO, env: envFor(home, { DEEP_HUB_TEST_SHOW: world }), stdio: ['pipe', 'pipe', 'pipe'] });
  harness.stdin.on('error', () => undefined);
  let said = '';
  harness.stderr.setEncoding('utf8').on('data', (d) => { said = (said + d).slice(-8000); });
  const spoke = new Promise((resolve) => harness.stderr.once('close', resolve));
  const gone = exited(harness);
  const tail = () => said.split('\n').filter((l) => !/^sysctl: cannot stat /.test(l)).join('\n').trim().slice(-3000);
  const whole = () => within(Promise.all([gone, spoke]), STOP_MS, '#3222.a59f91a3: the harness did not end').then(([r]) => r, () => ({ code: harness.exitCode, signal: harness.signalCode }));
  const verdict = () => (/BLOCKED/.test(said) ? 'BLOCKED: ' : '');
  const clis = [];
  let hub = null;
  const ended = (what) => quiet(gone.then(() => whole()).then((r) => { throw new Error(`${verdict()}#3222.a59f91a3: the harness exited (code ${r.code}, signal ${r.signal}) ${what}: ${tail()}`); }));
  try {
    const first = await within(Promise.race([firstLine(harness.stdout), ended('before it said it was ready')]), READY_MS, () => `#3222.a59f91a3: the harness said nothing on stdout within ${READY_MS} ms of starting: ${tail()}`);
    if (first === null) {
      const r = await whole();
      throw new Error(`${verdict()}#3222.a59f91a3: the harness exited (code ${r.code}, signal ${r.signal}) before it said it was ready: ${tail()}`);
    }
    let ready = null;
    try { ready = JSON.parse(first); } catch { ready = null; }
    if (ready?.ready !== true) throw new Error(`#3222.a59f91a3: the harness's first line was not {"ready": true}: ${String(first).slice(0, 300)} ${tail()}`);
    hub = typeof ready.hub === 'number' ? ready.hub : null;
    for (const [k, doc] of HOLD_DOCS.entries()) {
      const file = join(tmp, `held-${k}.json`);
      writeFileSync(file, JSON.stringify(board(k)));
      const child = spawn(NODE, [CLI, 'show', '--doc', doc, '--document', file, '--json', '--t', '0s', '--size', '320x200', '--include', 'issues,pixels'], { cwd: tmp, env: envFor(home), stdio: ['ignore', 'pipe', 'pipe'] });
      const cli = { doc, child, stdout: '', stderr: '', code: null };
      child.stdout.setEncoding('utf8').on('data', (d) => { cli.stdout = (cli.stdout + d).slice(-2000); });
      child.stderr.setEncoding('utf8').on('data', (d) => { cli.stderr = (cli.stderr + d).slice(-2000); });
      cli.done = exited(child).then((r) => { cli.code = r.code; });
      clis.push(cli);
    }
    const holding = () => {
      const holds = holdsOf(callsOf(readMarks(log)));
      return holds.length === HOLD_DOCS.length && holds.some((h) => h.writes > 0);
    };
    const allEnded = quiet(Promise.all(clis.map((c) => c.done)).then(() => {
      if (!holding()) throw new Error(`INCONCLUSIVE: #3222.a59f91a3 nothing was held: every held call's deep show ended before the probe saw them all arrive and one written to the canvas core: ${story({ marks: readMarks(log), rows: [], clis })}`);
    }));
    const watching = until(outDir, holding);
    try {
      await within(Promise.race([watching.seen, ended('before the held calls reached the canvas core'), allEnded]), HOLDING_MS, () => `INCONCLUSIVE: #3222.a59f91a3 the probe never saw the held calls all arrive and one written to the canvas core within ${HOLDING_MS} ms: ${story({ marks: readMarks(log), rows: [], clis })}`);
    } finally {
      watching.close();
    }
    harness.stdin.end('go\n');
    await within(gone, RUN_MS, () => `#3222.a59f91a3: the harness didn't end within ${RUN_MS} ms of its gate: ${tail()}`);
    const r = await whole();
    await within(Promise.all(clis.map((c) => c.done)), STOP_MS, `#3222.a59f91a3: a held call's deep show didn't end within ${STOP_MS} ms of the harness`);
    if (r.code !== 0) throw new Error(`${verdict()}#3222.a59f91a3: the harness exited with code ${r.code} (signal ${r.signal}): ${tail()}`);
    let record;
    try { record = JSON.parse(readFileSync(out, 'utf8')); } catch (e) { throw new Error(`#3222.a59f91a3: the harness wrote no readable output at its --out: ${e.message}`); }
    if (!Array.isArray(record.calls)) throw new Error('#3222.a59f91a3: the harness\'s output holds no list of calls');
    return { rows: record.calls, marks: readMarks(log), clis };
  } finally {
    if (alive(harness.pid) && harness.exitCode === null && harness.signalCode === null) {
      harness.kill('SIGTERM');
      const stopped = await within(gone, STOP_MS, '#3222.a59f91a3: the harness did not stop').then(() => true, () => false);
      if (!stopped) {
        harness.kill('SIGKILL');
        if (hub !== null && alive(hub)) try { process.kill(hub, 'SIGTERM'); } catch { hub = null; }
      }
    }
    for (const c of clis) if (c.child.exitCode === null && c.child.signalCode === null) c.child.kill('SIGTERM');
    await within(Promise.all(clis.map((c) => c.done)), STOP_MS, '#3222.a59f91a3: a held call did not stop').catch(() => undefined);
    rmSync(tmp, { recursive: true, force: true });
  }
}
