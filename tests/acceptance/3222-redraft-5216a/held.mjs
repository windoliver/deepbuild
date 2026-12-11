import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, watch, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const HARNESS = join(REPO, 'docs/spikes/3222/harness.mjs');
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NEEDED = [
  HARNESS,
  join(REPO, 'docs/spikes/3222/probe.mjs'),
  CLI,
  join(REPO, 'packages/hub/dist/canvas.js'),
  join(REPO, 'packages/hub/dist/hub-canvas.js'),
  join(REPO, 'packages/hub/dist/mcp-operations.js'),
  join(REPO, 'tests/acceptance/806/fixtures/agent.mjs'),
];
export const HOLD_MS = 1500;
export const HOLD_DOCS = Array.from({ length: 6 }, (_, i) => `01JC32${String(900 + i).padStart(20, '0')}`);
const READY_MS = 300_000;
const HOLD_SEEN_MS = 120_000;
const RUN_MS = 600_000;
const STOP_MS = 20_000;

function blockedUnlessBuilt() {
  const missing = NEEDED.filter((p) => !existsSync(p)).map((p) => p.slice(REPO.length));
  if (!['release', 'debug'].some((p) => existsSync(join(REPO, 'target', p, 'deep-show')))) missing.push('target/debug/deep-show or target/release/deep-show');
  if (missing.length) throw new Error(`#3222.a59f91a3 BLOCKED: not built or missing: ${missing.join(', ')}; run npm run build --workspaces and cargo build --locked --bin deep-show --bin deep-hook`);
}

function envFor(home, extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(DEEP_|XDG_|NODE_OPTIONS$|NODE_TEST_CONTEXT$)/.test(k)) env[k] = v;
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), ...extra };
}

const board = (i) => ({
  format: 1, profile: 'board', title: `Hold ${i}`, description: `A board the #3222.a59f91a3 test shows to hold the canvas core busy (${i}).`, size: [320, 200],
  items: {
    back: { id: 'back', kind: 'rect@1', name: 'Backdrop', order: 'a0', params: { box: [0, 0, 320, 200], paint: { fill: { role: 'ground' } } } },
    bar: { id: 'bar', kind: 'rect@1', name: 'Bar', order: 'a1', params: { box: [16, 60, 40 + 20 * i, 16], paint: { fill: { role: 'muted' } } } },
  },
});

const ended = (child) => child.exitCode !== null || child.signalCode !== null;

const exited = (child, ms, what) => new Promise((resolve, reject) => {
  if (ended(child)) return resolve({ code: child.exitCode, signal: child.signalCode });
  const timer = setTimeout(() => reject(new Error(`#3222.a59f91a3 BLOCKED: ${what} didn't end within ${ms / 1000} s`)), ms); // deadline: a hung child turns into a failure, never a pass
  child.once('exit', (code, signal) => { clearTimeout(timer); resolve({ code, signal }); });
});

const firstLine = (child, ms) => new Promise((resolve, reject) => {
  let buffer = '';
  let settled = false;
  const finish = (error, line) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    child.stdout.off('data', onData);
    child.off('exit', onExit);
    if (error) reject(error); else resolve(line);
  };
  const onData = (d) => { buffer += d; const k = buffer.indexOf('\n'); if (k >= 0) finish(null, buffer.slice(0, k)); };
  const onExit = (code, signal) => finish(new Error(`#3222.a59f91a3 BLOCKED: the harness exited (${code ?? signal}) before it said it was ready`));
  const timer = setTimeout(() => finish(new Error(`#3222.a59f91a3 BLOCKED: the harness didn't say it was ready within ${ms / 1000} s`)), ms); // deadline: a hub or session that never comes up turns into a failure
  child.stdout.on('data', onData);
  child.once('exit', onExit);
});

export function marksOf(log) {
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
}

const holdWritten = (marks) => {
  const ids = new Set(marks.filter((m) => m.mark === 'arrive' && HOLD_DOCS.includes(m.doc)).map((m) => m.id));
  return marks.some((m) => m.mark === 'write' && ids.has(m.id));
};

const holdInCore = (log, holds, ms) => new Promise((resolve, reject) => {
  let settled = false;
  const watcher = watch(log);
  const finish = (error) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    watcher.close();
    for (const c of holds) c.off('exit', check);
    if (error) reject(error); else resolve();
  };
  function check() {
    if (holdWritten(marksOf(log))) return finish();
    if (holds.every(ended)) finish(new Error('#3222.a59f91a3 BLOCKED: every hold call of the test ended, and the hub never wrote one of them to the canvas core'));
  }
  const timer = setTimeout(() => finish(new Error(`#3222.a59f91a3 BLOCKED: the hub wrote none of the test's hold calls to the canvas core within ${ms / 1000} s`)), ms); // deadline: a core that never takes the hold turns into a failure
  watcher.on('change', check);
  watcher.on('error', (e) => finish(new Error(`#3222.a59f91a3 BLOCKED: the probe's log can't be watched: ${e.message}`)));
  for (const c of holds) c.on('exit', check);
  check();
});

async function stop(children) {
  const live = children.filter((c) => !ended(c));
  for (const c of live) try { process.kill(c.pid, 'SIGTERM'); } catch { }
  await Promise.all(live.map((c) => exited(c, STOP_MS, 'a child').catch(() => { try { process.kill(c.pid, 'SIGKILL'); } catch { } })));
}

export async function runHeld(planted) {
  blockedUnlessBuilt();
  const tmp = realpathSync(mkdtempSync('/tmp/da3222-'));
  const children = [];
  try {
    const home = join(tmp, 'h');
    mkdirSync(home);
    const world = join(tmp, 'world.json');
    writeFileSync(world, JSON.stringify({ fault: { holds: 'fallback_pipeline', ms: HOLD_MS } }));
    const out = join(tmp, 'out', 'run.json');
    const log = join(tmp, 'out', 'run.probe.jsonl');
    const args = [HARNESS, '--sessions', '1', '--patches', '--gate', ...(planted ? ['--plant', 'times-from-core-start'] : []), '--home', home, '--out', out];
    const harness = spawn(process.execPath, args, { cwd: REPO, env: envFor(home, { DEEP_HUB_TEST_SHOW: world }), stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(harness);
    let said = '';
    harness.stderr.setEncoding('utf8').on('data', (d) => { said = (said + d).slice(-4000); });
    harness.stdout.setEncoding('utf8');
    const line = await firstLine(harness, READY_MS).catch((e) => { throw new Error(`${e.message}: ${said}`); });
    let ready;
    try { ready = JSON.parse(line); } catch { ready = null; }
    if (ready?.ready !== true) throw new Error(`#3222.a59f91a3 BLOCKED: the harness's first line isn't its ready line: ${line.slice(0, 300)} ${said}`);
    const answers = HOLD_DOCS.map(() => '');
    const holds = HOLD_DOCS.map((doc, i) => {
      const file = join(tmp, `hold-${i}.json`);
      writeFileSync(file, JSON.stringify(board(i)));
      const c = spawn(process.execPath, [CLI, 'show', '--doc', doc, '--document', file, '--json', '--t', '0s', '--size', '320x200', '--include', 'issues,pixels'], { cwd: tmp, env: envFor(home), stdio: ['ignore', 'pipe', 'pipe'] });
      children.push(c);
      c.stdout.setEncoding('utf8').on('data', (d) => { answers[i] = (answers[i] + d).slice(-2000); });
      c.stderr.setEncoding('utf8').on('data', (d) => { answers[i] = (answers[i] + d).slice(-2000); });
      return c;
    });
    await holdInCore(log, holds, HOLD_SEEN_MS);
    harness.stdin.end('go\n');
    const ran = await exited(harness, RUN_MS, 'the harness');
    await Promise.all(holds.map((c) => exited(c, RUN_MS, 'a hold call of the test')));
    const holdAnswers = HOLD_DOCS.map((doc, i) => `${doc}: ${answers[i].trim().slice(0, 300)}`).join('\n');
    if (ran.code !== 0) throw new Error(`#3222.a59f91a3 ${/BLOCKED/.test(said) ? 'BLOCKED' : 'FAIL'}: the harness exited with ${ran.code ?? ran.signal} and wrote no record: ${said}\n${holdAnswers}`);
    if (!existsSync(out)) throw new Error(`#3222.a59f91a3 BLOCKED: the harness exited 0 but wrote no record at its --out: ${said}`);
    let record;
    try { record = JSON.parse(readFileSync(out, 'utf8')); } catch (e) { throw new Error(`#3222.a59f91a3 BLOCKED: the harness's record isn't JSON: ${e.message}`); }
    return { record, marks: marksOf(log), holdAnswers };
  } finally {
    await stop(children);
    rmSync(tmp, { recursive: true, force: true });
  }
}

const ms = (x) => (Number.isFinite(x) ? `${Math.round(x * 10) / 10} ms` : String(x));

export function judge(record, marks) {
  const arrived = new Map();
  const lines = new Map();
  for (const m of marks) {
    if (m.id === null || m.id === undefined) continue;
    if (m.mark === 'arrive') arrived.set(m.id, m);
    else if (m.mark === 'line') { if (!lines.has(m.id)) lines.set(m.id, []); lines.get(m.id).push(m); }
  }
  const holds = [];
  for (const [id, a] of arrived) {
    if (!HOLD_DOCS.includes(a.doc)) continue;
    const own = lines.get(id) ?? [];
    const call = own.filter((l) => l.line !== 'world' && l.line !== 'undefined');
    if (!call.length) continue;
    holds.push({ doc: a.doc, from: Math.min(...own.map((l) => l.write)), to: Math.max(...call.map((l) => l.read)) });
  }
  const byDoc = new Map();
  for (const a of [...arrived.values()].filter((x) => typeof x.doc === 'string' && !HOLD_DOCS.includes(x.doc)).sort((x, y) => x.at - y.at)) {
    if (!byDoc.has(a.doc)) byDoc.set(a.doc, []);
    byDoc.get(a.doc).push(a);
  }
  const calls = Array.isArray(record?.calls) ? record.calls : [];
  if (!calls.length) return { verdict: 'BLOCKED', message: '#3222.a59f91a3 BLOCKED: the harness recorded no call of its own', held: [] };
  const taken = new Map();
  const held = [];
  const failures = [];
  const seen = [];
  for (const row of calls) {
    const k = taken.get(row.doc) ?? 0;
    taken.set(row.doc, k + 1);
    const a = byDoc.get(row.doc)?.[k];
    if (!a) continue;
    seen.push(`session ${row.session}, ${row.kind} on ${row.doc} arrived at ${a.at}`);
    const under = holds.find((h) => h.from <= a.at && a.at < h.to);
    if (!under) continue;
    const need = under.to - a.at;
    const recorded = row.startedMs - row.arrivedMs;
    held.push({ session: row.session, kind: row.kind, doc: row.doc, need, recorded, hold: under.doc });
    if (!(Number.isFinite(recorded) && recorded >= need)) {
      failures.push(`session ${row.session}, its ${row.kind} call on document ${row.doc}: the harness recorded a wait of ${ms(recorded)}, yet the call arrived at the hub while the test's hold call on ${under.doc} held the canvas core, ${ms(need)} before that hold's answer`);
    }
  }
  const spans = holds.map((h) => `${h.doc} in the core from ${h.from} to ${h.to}`).join('; ');
  if (!held.length) return { verdict: 'INCONCLUSIVE', message: `#3222.a59f91a3 INCONCLUSIVE: no call of the harness arrived while a hold call of the test was in the canvas core, so nothing was held for it. Holds: ${spans || 'none reached the core'}. Harness calls: ${seen.join('; ') || 'none matched an arrival'}`, held };
  if (failures.length) return { verdict: 'FAIL', message: `#3222.a59f91a3 FAIL: the harness read less wait than the test's hold forced on ${failures.length} call(s): ${failures.join('; ')}`, held };
  return { verdict: 'PASS', message: `#3222.a59f91a3 PASS: ${held.map((h) => `session ${h.session}, ${h.kind} on ${h.doc}: recorded ${ms(h.recorded)}, at least ${ms(h.need)} held`).join('; ')}`, held };
}
