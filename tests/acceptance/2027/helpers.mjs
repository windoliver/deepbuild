import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const SUITE = fileURLToPath(new URL('./', import.meta.url));
export const VIEWS = join(SUITE, 'fixtures', 'views');
export const KIT_RECORD = join(ROOT, 'docs', 'spikes', '338', 'fixtures', 'needs-you.events.jsonl');
const REPLICA = join(ROOT, 'target', 'debug', 'deep-replica');
const DRIVE = join(ROOT, 'target', 'debug', 'deep-drive');
export const FLICKS = 705_600_000;
const CLOSING = ['ask.answered', 'ask.moot', 'ask.superseded', 'ask.defaulted', 'ask.withdrawn', 'ask.expired'];

export function blocked(why) {
  throw Error(`BLOCKED: ${why}`);
}

export function tempFolder(name) {
  return mkdtempSync(join(tmpdir(), `deep2027-${name}-`));
}

function childEnv(home) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DEEP_') && key !== 'NODE_TEST_CONTEXT'));
  return { ...env, HOME: home, XDG_CACHE_HOME: join(home, '.cache') };
}

export function openAsksOf(file) {
  const rows = readFileSync(file, 'utf8').split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));
  const closed = new Set(rows.filter((r) => CLOSING.includes(r.event.kind)).map((r) => r.event.subject));
  return rows
    .filter((r) => r.event.kind === 'ask.created')
    .sort((a, b) => a.event.log_pos - b.event.log_pos)
    .map((r) => ({ handle: `ask:${r.event.id}`, question: String(r.event.data.question), options: r.event.data.options.map((o) => o.id) }))
    .filter((ask) => !closed.has(ask.handle));
}

const ulid = (kind, n) => `01KB2027${kind}${String(n).padStart(16, '0')}`;

export function writeTenAsks(folder) {
  const session = ulid('SE', 1);
  const start = 1799827260000;
  const lines = [
    { kind: 'session.start', writer: 'hook', data: { agent: 'claude-code', worktree: '~/src/shop', branch: 'feat/shop', thread: session } },
    { kind: 'task.created', writer: 'app', data: { task_ref: `task:${ulid('TK', 1)}`, thread: session, owner: 'you', title: 'Shop checkout' } },
  ].map((e, i) => ({ id: ulid('EV', i + 1), ...e }));
  const asks = [];
  for (let n = 1; n <= 10; n++) {
    const id = ulid('AK', n);
    const options = [{ id: `a${n}-yes`, label: `Yes for step ${n}`, decision: 'none' }, { id: `a${n}-no`, label: `No for step ${n}`, decision: 'none' }];
    const question = `Ship step ${n} of the checkout?`;
    lines.push({ id, kind: 'ask.created', writer: 'core', data: { kind: 'choice', question, options, recommended: options[0].id, default: options[0].id, fallback: options[0].id, deadline: start + 86_400_000 * 3, provisional: false, owner: 'you' } });
    asks.push({ handle: `ask:${id}`, question, options: options.map((o) => o.id) });
  }
  const file = join(folder, 'ten-asks.events.jsonl');
  writeFileSync(file, lines.map((e, i) => JSON.stringify({ session_id: session, event: { v: 1, actor: 'you', scope: 'you', ...e, ts: start + i * 60_000, log_pos: i + 1 } })).join('\n') + '\n');
  return { file, asks };
}

export function writeTenGadgets(folder) {
  const dirs = [];
  for (let n = 1; n <= 10; n++) {
    const dir = join(folder, `gadget-${n}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'main.js'), `import { View, div } from "@deepbuild/panel";\n\nexport default class Panel extends View {\n  render() {\n    return div().id("gadget-${n}").h(120).child("Gadget ${n}");\n  }\n}\n`);
    dirs.push(dir);
  }
  return dirs;
}

export function viewKit(dir) {
  if (!existsSync(REPLICA)) blocked(`no ${REPLICA}; build it with scripts/lease cargo build --locked -p deep-replica`);
  const run = spawnSync(REPLICA, ['--view-kit', 'needs-you@1', dir], { cwd: ROOT, encoding: 'utf8', timeout: 600_000, env: childEnv(tempFolder('kit')) });
  let verdict = null;
  try { verdict = JSON.parse(run.stdout.trim().split('\n').at(-1) ?? ''); } catch { verdict = null; }
  return { status: run.status, verdict, said: `${run.stdout.slice(-400)} ${run.stderr.slice(-600)}` };
}

export function nodes(node, into = []) {
  into.push(node);
  for (const child of node.children ?? []) nodes(child, into);
  return into;
}

export const byId = (snapshot, id) => nodes(snapshot.tree).find((n) => n.id === id);
export const idsStarting = (snapshot, prefix) => nodes(snapshot.tree).filter((n) => typeof n.id === 'string' && n.id.startsWith(prefix));
export const drawnText = (snapshot) => (snapshot.runs ?? []).map((r) => r.text).join(' ').replace(/\s+/g, ' ');
export const bottomOf = (b) => b[1] + b[3];
export const inside = (b, screen) => b[0] >= screen[0] && b[1] >= screen[1] && b[0] + b[2] <= screen[0] + screen[2] && b[1] + b[3] <= screen[1] + screen[3];
export const overlaps = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

export function actionKey(name) {
  const table = JSON.parse(readFileSync(join(ROOT, 'crates', 'deep-app', 'src', 'actions.json'), 'utf8'));
  const rows = Array.isArray(table) ? table : Object.values(table).find(Array.isArray) ?? [];
  return rows.find((row) => row.name === name)?.key ?? null;
}

export class Drive {
  static async start(home) {
    if (!existsSync(DRIVE)) blocked(`no ${DRIVE}; build it with scripts/lease cargo build --locked -p deep-replica --bin deep-drive`);
    const drive = new Drive(spawn(DRIVE, ['--out', join(tempFolder('out'), 'out')], { cwd: ROOT, env: childEnv(home), stdio: ['pipe', 'pipe', 'pipe'] }));
    const ready = await drive.next();
    if (ready.ready !== true) blocked(`deep-drive did not say ready: ${JSON.stringify(ready)} ${drive.err.slice(-600)}`);
    return drive;
  }

  constructor(child) {
    this.child = child;
    this.buffer = '';
    this.waiting = [];
    this.err = '';
    this.t = 0;
    this.exited = false;
    child.stdout.setEncoding('utf8').on('data', (data) => {
      this.buffer += data;
      for (let at = this.buffer.indexOf('\n'); at >= 0; at = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, at);
        this.buffer = this.buffer.slice(at + 1);
        let parsed;
        try { parsed = JSON.parse(line); } catch { parsed = { unparsed: line }; }
        this.waiting.shift()?.(parsed);
      }
    });
    child.stderr.setEncoding('utf8').on('data', (data) => { this.err = (this.err + data).slice(-4000); });
    child.on('exit', () => { this.exited = true; for (const wake of this.waiting.splice(0)) wake({ exited: true }); });
  }

  next() {
    if (this.exited) return Promise.resolve({ exited: true });
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ timedOut: true }), 600_000); // deadline: turns a deep-drive that never replies into a failure after ten minutes
      this.waiting.push((line) => { clearTimeout(timer); resolve(line); });
    });
  }

  async call(args) {
    const reply = this.next();
    this.child.stdin.write(`${JSON.stringify(args)}\n`);
    const got = await reply;
    if (got.exited || got.timedOut || got.unparsed !== undefined) blocked(`deep-drive gave no reply to ${args.call}: ${JSON.stringify(got)} ${this.err.slice(-600)}`);
    if (typeof got.t === 'number') this.t = got.t;
    return got;
  }

  async must(args) {
    const reply = await this.call(args);
    if (reply.ok !== true) throw Error(`${args.call} ${JSON.stringify(args).slice(0, 200)} answered ${JSON.stringify(reply.error ?? reply).slice(0, 600)}`);
    return reply;
  }

  launch(launch) { return this.must({ call: 'launch', launch }); }
  async see() { return (await this.must({ call: 'see' })).snapshot; }
  waitMs(ms) { return this.must({ call: 'wait_for', wait_for: { t: this.t + Math.round((ms * FLICKS) / 1000) }, timeout: ms + 1000 }); }
  click(id) { return this.must({ call: 'act', locator: { id }, act: { kind: 'click' } }); }
  drag(from, to) { return this.must({ call: 'act', locator: { id: from }, act: { kind: 'drag', to: { id: to } } }); }
  press(keys) { return this.must({ call: 'act', act: { kind: 'press', keys } }); }
  open(address) { return this.must({ call: 'open', open: { address } }); }
  uiCheck(args) { return this.must({ call: 'ui_check', ui_check: args }); }
  async answers() { return ((await this.must({ call: 'stored' })).events ?? []).filter((e) => (e.kind ?? e.event?.kind) === 'ask.answered'); }

  async stop() {
    try { this.child.stdin.end(); } catch { }
    const deadline = Date.now() + 5000;
    while (!this.exited && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20)); // deadline: paces a poll that the five second clock above bounds
    if (!this.exited) try { process.kill(this.child.pid, 'SIGKILL'); } catch { }
  }
}
