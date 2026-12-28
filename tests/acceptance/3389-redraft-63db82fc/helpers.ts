import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import {
  CLI, NODE, REPO, SETTINGS, childEnv, decision, makeWorld, must, own, parseObject, req, run, shown, tempDir, trustRepo, type Line, type World,
} from '../322/helpers.ts';
import { AUDIT, CLEAN, DOC1, SCENE_FILE, Session, TWIN, prerequisites, specYaml, type Outcome } from '../1723/helpers.ts';

export const ID = '#3389.63db82fc';
export const PLANT = 'state-pass-own-session-only';
export const TEST_MS = 3_600_000;

export const STEPS = [
  'an ask batched',
  'an ask put off with Later',
  'an ask answered',
  "an answer's delivery timed out",
  'an ask superseded',
  "an ask's answer undone",
  "a verdict made, its claim's open item opened and an ask of no session raised",
  'the verdict made stale',
  'a claim sent back under another session',
  'the open item closed and the ask of no session closed',
  '`deep off`',
  '`deep on`',
] as const;

export interface Ev { id: string; kind: string; log_pos: number; ts: number; subject?: string; session?: string; data: Line }
export interface Hub { pid: number; socket: string; home: string; root: string; child: ChildProcess; exit: Promise<void>; stderr(): string }

const ASK = 'draw the release scene and save it as scene/release.json';
const SAVED_SH = '.deepbuild/checks/scene-saved.sh';
const SAVED_TEST = '.deepbuild/checks/scene-saved.test.js';
const CHECK_FILES: Record<string, string> = {
  [SAVED_SH]: `#!/bin/sh\nnode --test ${SAVED_TEST}\n`,
  [SAVED_TEST]: `const test = require('node:test');\nconst assert = require('node:assert');\ntest('the release scene is saved', () => {\n  assert.ok(require('node:fs').existsSync(require('node:path').join(__dirname, '..', '..', 'scene', 'release.json')), '${SCENE_FILE} is not saved');\n});\n`,
};
const DRAFT = { ask: ASK, requirements: [req('R1', `The release scene is saved as ${SCENE_FILE}`, { check: SAVED_SH, asserts: [`${SAVED_TEST}:4`] })], deliverables: [SCENE_FILE], budget: null };
const COPIED = ['config.json', 'rules.json', 'gates.json', 'setup-finished.json'];
const UNVERIFIED = 'The crate was never looked at from below the floor.';
const FLOOR = { point: 'req:R1' };

export function bounded<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error(`BLOCKED: ${what} did not come within ${ms} ms`)), ms); // deadline: turns a hang into a failure naming what never came
    work.then((value) => { clearTimeout(timer); resolve(value); }, (error: unknown) => { clearTimeout(timer); reject(error); });
  });
}

export async function startHub(home: string, extra: Record<string, string | undefined>): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, extra), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  const ready = await bounded(Promise.race([
    new Promise<Line | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
  ]), 180_000, `the ready line of the hub at ${home}`);
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub at ${home}${extra.DEEP_HUB_PLANT ? ` with DEEP_HUB_PLANT=${extra.DEEP_HUB_PLANT}` : ''} did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home, root: join(home, '.deepbuild'), child, exit, stderr: () => err };
}

export async function stopHub(hub: Hub): Promise<void> {
  try { process.kill(hub.pid, 'SIGTERM'); } catch { return; }
  await bounded(hub.exit, 60_000, `the exit of the hub at ${hub.home}`).catch(() => { try { process.kill(hub.pid, 'SIGKILL'); } catch { return; } });
}

export class Conn {
  private buffer = '';
  private n = 0;
  private readonly pending = new Map<number, { done: (v: Line) => void; fail: (e: Error) => void }>();
  private readonly streams = new Map<number, (e: Ev) => void>();
  private constructor(private readonly sock: net.Socket) {}

  static open(hub: Hub, role: 'cli' | 'app'): Promise<Conn> {
    const token = readFileSync(role === 'app' ? join(hub.root, 'app', 'hub.token') : join(hub.root, 'control.token'), 'utf8').trim();
    const sock = net.connect(hub.socket);
    const conn = new Conn(sock);
    return bounded(new Promise<Conn>((resolve, reject) => {
      let greeted = false;
      let named = false;
      sock.setEncoding('utf8');
      sock.on('error', (error) => { reject(error); conn.failAll(error); });
      sock.on('close', () => conn.failAll(Error(`the ${role} connection to the hub at ${hub.home} closed`)));
      sock.on('data', (chunk: string) => {
        conn.buffer += chunk;
        for (let i = conn.buffer.indexOf('\n'); i >= 0; i = conn.buffer.indexOf('\n')) {
          const line = parseObject(conn.buffer.slice(0, i));
          conn.buffer = conn.buffer.slice(i + 1);
          if (!line) continue;
          if (!greeted) { greeted = true; sock.write(`${JSON.stringify({ v: 1, hello: role, token })}\n`); continue; }
          if (!named) {
            if (line.role !== undefined) { named = true; resolve(conn); } else reject(Error(`BLOCKED: the hub refused the ${role} hello: ${JSON.stringify(line)}`));
            continue;
          }
          conn.take(line);
        }
      });
    }), 60_000, `the ${role} hello of the hub at ${hub.home}`);
  }

  private take(line: Line): void {
    const id = typeof line.id === 'number' ? line.id : undefined;
    if (id === undefined) return;
    if (line.event !== undefined && this.streams.has(id)) {
      const event = (typeof line.event === 'string' ? JSON.parse(line.event) : line.event) as Ev;
      this.streams.get(id)!(event);
      return;
    }
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    if (line.error) p.fail(Error(`refused: ${JSON.stringify(line.error)}`));
    else p.done((line.result ?? {}) as Line);
  }

  private failAll(error: Error): void {
    for (const [id, p] of [...this.pending]) { this.pending.delete(id); p.fail(error); }
  }

  call(method: string, params: Line, ms = 120_000): Promise<Line> {
    const id = ++this.n;
    return bounded(new Promise<Line>((done, fail) => {
      this.pending.set(id, { done, fail: (e) => fail(Error(`${method} ${e.message}`)) });
      this.sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    }), ms, `the hub's reply to ${method}`);
  }

  async subscribe(each: (e: Ev) => void): Promise<void> {
    const id = this.n + 1;
    this.streams.set(id, each);
    const reply = await this.call('stream.subscribe', { after: 0 });
    must(reply.subscribed === true, `BLOCKED: the hub did not subscribe the app's stream after 0: ${JSON.stringify(reply)}`);
  }

  close(): void { this.sock.destroy(); }
}

export class Feed {
  readonly events: Ev[] = [];
  private readonly waiters = new Set<() => void>();
  private constructor(readonly conn: Conn) {}

  static async open(hub: Hub): Promise<Feed> {
    const feed = new Feed(await Conn.open(hub, 'app'));
    await feed.conn.subscribe((e) => {
      feed.events.push(e);
      for (const wake of [...feed.waiters]) wake();
    });
    return feed;
  }

  until<T>(what: string, find: (events: readonly Ev[]) => T | undefined, ms = 120_000): Promise<T> {
    let wake: () => void = () => undefined;
    const found = new Promise<T>((resolve) => {
      wake = () => {
        const hit = find(this.events);
        if (hit === undefined) return;
        this.waiters.delete(wake);
        resolve(hit);
      };
      this.waiters.add(wake);
      wake();
    });
    return bounded(found, ms, what).finally(() => this.waiters.delete(wake)).catch((error: unknown) => {
      throw Error(`${(error as Error).message}; the newest events: ${this.events.slice(-12).map((e) => `${e.kind}${e.session ? ` in ${e.session}` : ''} ${JSON.stringify(e.data).slice(0, 200)}`).join(' | ')}`);
    });
  }
}

const about = (e: Ev, handle: string): boolean => e.subject === handle || e.data?.ask === handle || e.data?.delivery === handle
  || (Array.isArray(e.data?.asks) && (e.data.asks as Line[]).some((a) => a?.ask === handle));
const event = (kind: string, test: (e: Ev) => boolean = () => true) => (events: readonly Ev[]): Ev | undefined => events.find((e) => e.kind === kind && test(e));

interface Read { last: number; order: string[]; states: Map<string, string>; rows: Map<string, string> }

function readRecord(path: string): Read {
  const db = new Database(path, { readonly: true, fileMustExist: true });
  try {
    const last = Number((db.prepare('SELECT coalesce(max(log_pos), 0) AS n FROM events').get() as { n: number }).n);
    const order = (db.prepare('SELECT session_id AS id FROM events WHERE session_id IS NOT NULL GROUP BY session_id ORDER BY min(log_pos)').all() as { id: string }[]).map((r) => r.id);
    const states = new Map((db.prepare(`SELECT e.session_id AS id, json_extract(e.data, '$.state') AS state, json_extract(e.data, '$.cause') AS cause FROM events e
      WHERE e.kind = 'session.state' AND e.session_id IS NOT NULL AND e.log_pos = (SELECT max(x.log_pos) FROM events x WHERE x.kind = 'session.state' AND x.session_id = e.session_id)`).all() as { id: string; state: string; cause: string }[]).map((r) => [r.id, `${r.state}/${r.cause}`]));
    const listed = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'rows'").get() !== undefined;
    const rows = new Map(listed ? (db.prepare('SELECT id, ord, row FROM rows ORDER BY id').all() as { id: string; ord: string; row: string }[]).map((r) => [r.id, JSON.stringify({ order: r.ord, row: JSON.parse(r.row) as Line })]) : []);
    return { last, order, states, rows };
  } finally {
    db.close();
  }
}

function difference(append: string, live: Read, fresh: Read): string | undefined {
  for (const id of [...new Set([...fresh.order, ...live.order])]) {
    const a = live.states.get(id);
    const b = fresh.states.get(id);
    if (a !== b) return `${ID} after ${append}: session ${id}'s newest session.state reads ${a ?? 'none'} where a hub started afresh on a copy of that record reads ${b ?? 'none'}`;
  }
  for (const id of [...new Set([...live.rows.keys(), ...fresh.rows.keys()])].sort()) {
    const a = live.rows.get(id);
    const b = fresh.rows.get(id);
    if (a === b) continue;
    const session = String((JSON.parse(a ?? b!) as Line).row?.session ?? 'none');
    return `${ID} after ${append}: session ${session}'s row ${id} in the rows table reads ${a ?? 'no row'} where a hub started afresh on a copy of that record reads ${b ?? 'no row'}`;
  }
  return undefined;
}

export async function wholePassProblem(cli: Conn, w: World, append: string): Promise<string | undefined> {
  for (let attempt = 1; attempt <= 5; attempt++) {
    await cli.call('rows.read', {}, 300_000);
    const home = join(tempDir(), 'h');
    const root = join(home, '.deepbuild');
    await cli.call('record.backup', { folder: root }, 300_000);
    const before = readRecord(join(root, 'ledger.db'));
    await cli.call('rows.read', {}, 300_000);
    const read = await cli.call('events.read', { after: before.last, limit: 1000 });
    const later = ((typeof read.events === 'string' ? JSON.parse(read.events) : read.events ?? []) as Ev[]).filter((e) => e.kind === 'session.state' || e.kind === 'row.set');
    if (later.length) continue;
    for (const name of COPIED) if (existsSync(join(w.root, name))) copyFileSync(join(w.root, name), join(root, name));
    copyFileSync(join(w.home, '.claude.json'), join(home, '.claude.json'));
    const fresh = await startHub(home, {});
    try {
      const conn = await Conn.open(fresh, 'cli');
      try { await conn.call('rows.read', {}, 600_000); } finally { conn.close(); }
    } finally {
      await stopHub(fresh);
    }
    return difference(append, before, readRecord(join(root, 'ledger.db')));
  }
  throw Error(`INCONCLUSIVE: ${ID} after ${append}: five copies of the record each had a state pass's appends after them, so none was compared`);
}

function world(): World {
  const w = makeWorld({ drafts: [DRAFT], spec: specYaml([AUDIT]), files: CHECK_FILES });
  writeFileSync(join(w.root, 'config.json'), `${JSON.stringify({ asks: { ...SETTINGS, deadline: { ...SETTINGS.deadline, taste: '3m' } } }, null, 2)}\n`);
  writeFileSync(join(w.root, 'setup-finished.json'), JSON.stringify({ version: (JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version }));
  return w;
}

interface Played { entry(value: Line): void; prompt: string | undefined }

async function call<T>(s: Session, tool: string, input: Line, effect: () => Promise<T>, response: (out: T) => Line): Promise<T> {
  const played = s as unknown as Played;
  const id = `toolu_${randomBytes(10).toString('hex')}`;
  played.entry({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content: [{ type: 'tool_use', id, name: tool, input }], stop_reason: 'tool_use', usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });
  const before = await s.hook('PreToolUse', { tool_name: tool, tool_input: input, tool_use_id: id });
  must(decision(before) === 'allow', `BLOCKED: ${ID} session ${s.id}'s ${tool} call must be allowed: ${shown(before)}`);
  const out = await effect();
  const result = response(out);
  played.entry({ promptId: played.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: JSON.stringify(result) }] }, toolUseResult: result });
  await s.hook('PostToolUse', { tool_name: tool, tool_input: input, tool_use_id: id, tool_response: result, duration_ms: 40 });
  return out;
}

async function looked(s: Session, file: string): Promise<void> {
  const path = join(s.cwd, file);
  const content = readFileSync(path, 'utf8');
  const lines = content.split('\n').length;
  await call(s, 'Read', { file_path: path }, async () => ({ type: 'text', file: { filePath: path, content, numLines: lines, startLine: 1, totalLines: lines } }), (r) => r);
}

async function ask(s: Session, kind: 'choice' | 'taste', question: string, subject?: Line): Promise<string> {
  const args = { kind, question, options: [{ id: 'blue', label: 'Blue' }, { id: 'green', label: 'Green' }], recommended: 'blue', ...(subject ? { subject } : {}) };
  const o: Outcome = await call(s, 'mcp__deep__deep_ask', args, () => s.mcp('deep_ask', args), (out) => (out.reply.result ?? {}) as Line);
  must(!o.isError && o.value?.status === 'provisional' && typeof o.value?.ask === 'string', `BLOCKED: ${ID} deep_ask ${kind} "${question}" with a recommendation must go on provisionally: ${JSON.stringify(o.value ?? o.reply).slice(0, 800)}`);
  return String(o.value.ask);
}

async function inbox(w: World, args: string[]): Promise<void> {
  const r = await run(NODE, [CLI, 'inbox', ...args], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 120_000 });
  must(r.code === 0, `BLOCKED: ${ID} deep inbox ${args.join(' ')} must be counted: ${shown(r)}`);
}

async function gates(w: World, word: 'off' | 'on'): Promise<void> {
  const r = await run(NODE, [CLI, word], { env: childEnv(w.home), cwd: w.repo, timeoutMs: 120_000 });
  must(r.code === 0, `BLOCKED: ${ID} deep ${word} must turn the gates ${word}: ${shown(r)}`);
}

function carried(s: Session, handles: string[]): void {
  (s as unknown as Played).entry({ type: 'attachment', attachment: { type: 'hook_additional_context', hookName: 'UserPromptSubmit', hookEvent: 'UserPromptSubmit', toolUseID: randomUUID(), content: handles.map((h) => `DeepBuild: your answer to ${h}`) } });
}

export interface Walked { problem: string | undefined; compared: string[]; sessions: string[] }

export async function walk(plant: string | undefined): Promise<Walked> {
  prerequisites(ID);
  const w = world();
  await trustRepo(w, true);
  const live = await startHub(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_WORK: w.work, DEEP_HUB_TEST_GITHUB: w.github, DEEP_HUB_TEST_VERDICT: '1', DEEP_HUB_PLANT: plant });
  const feed = await Feed.open(live);
  const cli = await Conn.open(live, 'cli');
  const compared: string[] = [];
  const after = async (step: (typeof STEPS)[number]): Promise<string | undefined> => {
    const problem = await wholePassProblem(cli, w, step);
    compared.push(step);
    return problem;
  };
  try {
    const s1 = new Session(w);
    const s2 = new Session(w);
    const sessions = [s1.id, s2.id];
    await s1.start();
    await s2.start();
    await s1.typed(ASK);
    const ref = await feed.until(`${ID} the task the prompt "${ASK}" opens`, (all) => {
      const asked = all.find((e) => e.kind === 'user.ask' && e.session === s1.id && e.data.text === ASK);
      return Array.isArray(asked?.data.tasks) && asked.data.tasks.length === 1 ? String(asked.data.tasks[0]) : undefined;
    });
    await feed.until(`${ID} the lock of ${ref}'s handed definition`, event('definition.locked', (e) => e.data.task_ref === ref));

    const q1 = await ask(s1, 'choice', 'Which colour should the crate be?');
    await feed.until(`${ID} ask.batched showing ${q1}`, event('ask.batched', (e) => about(e, q1)));
    let problem = await after(STEPS[0]);
    if (problem) return { problem, compared, sessions };

    await feed.conn.call('ask.later', { ask: q1 });
    await feed.until(`${ID} ask.later of ${q1}`, event('ask.later', (e) => about(e, q1)));
    problem = await after(STEPS[1]);
    if (problem) return { problem, compared, sessions };

    await inbox(w, ['answer', q1, 'green']);
    await feed.until(`${ID} ask.answered of ${q1}`, event('ask.answered', (e) => about(e, q1)));
    problem = await after(STEPS[2]);
    if (problem) return { problem, compared, sessions };

    await s1.typed('Did my colour reach you?');
    chmodSync(s1.transcript, 0o000);
    try {
      await feed.until(`${ID} delivery.outcome timed_out of ${q1}, its transcript unreadable`, event('delivery.outcome', (e) => about(e, q1) && e.data.outcome === 'timed_out'));
    } finally {
      chmodSync(s1.transcript, 0o644);
    }
    problem = await after(STEPS[3]);
    if (problem) return { problem, compared, sessions };

    await looked(s1, 'src/auth.js');
    const q2 = await ask(s1, 'choice', 'Which floor texture fits?', FLOOR);
    const q2b = await ask(s1, 'choice', 'Which floor texture suits the crate?', FLOOR);
    await feed.until(`${ID} ask.superseded of ${q2} by ${q2b}`, event('ask.superseded', (e) => about(e, q2)));
    problem = await after(STEPS[4]);
    if (problem) return { problem, compared, sessions };
    await inbox(w, ['answer', q2b, 'blue']);
    await feed.until(`${ID} ask.answered of ${q2b}`, event('ask.answered', (e) => about(e, q2b)));

    const q3 = await ask(s1, 'taste', 'Which light suits the crate?');
    await feed.until(`${ID} ask.defaulted of ${q3}, at its three-minute deadline`, event('ask.defaulted', (e) => about(e, q3)), 420_000);
    await inbox(w, ['undo', q3]);
    await feed.until(`${ID} default.undone of ${q3}`, event('default.undone', (e) => about(e, q3)));
    problem = await after(STEPS[5]);
    if (problem) return { problem, compared, sessions };
    await inbox(w, ['answer', q3, 'green']);
    await feed.until(`${ID} ask.answered of ${q3}`, event('ask.answered', (e) => about(e, q3)));

    await s1.typed('Did my answers reach you?');
    carried(s1, [q1, q2b, q3]);
    for (const q of [q1, q2b, q3]) await feed.until(`${ID} delivery.outcome delivered of ${q}`, event('delivery.outcome', (e) => about(e, q) && e.data.outcome === 'delivered'));

    const since = feed.events.at(-1)?.log_pos ?? 0;
    await s1.show(DOC1, CLEAN, ID);
    await s1.write(SCENE_FILE, `${JSON.stringify(CLEAN, null, 2)}\n`);
    await s1.stop(`The release scene is drawn as doc ${DOC1} and saved in ${SCENE_FILE}.\n\nNot verified:\n- ${UNVERIFIED}`);
    const claim = `claim:${(await feed.until(`${ID} the claim of ${ref}`, event('claim.made', (e) => e.log_pos > since && e.data.task_ref === ref), 300_000)).id}`;
    await feed.until(`${ID} open_item.opened for "${UNVERIFIED}"`, event('open_item.opened', (e) => e.data.task_ref === ref && String(e.data.text).includes(UNVERIFIED)), 300_000);
    const waiver = `ask:${(await feed.until(`${ID} the waiver ask of the open item, raised with no session`, event('ask.created', (e) => e.session === undefined && String(e.data.question).includes(UNVERIFIED)), 300_000)).id}`;
    const verdict = await feed.until(`${ID} the verdict on ${claim} keyed by doc ${DOC1}'s revision`, event('verdict.made', (e) => (e.data.claim === claim || e.subject === claim)
      && Array.isArray(e.data.key?.doc_revisions) && (e.data.key.doc_revisions as unknown[]).some((d) => String(d).includes(DOC1))), 600_000);
    problem = await after(STEPS[6]);
    if (problem) return { problem, compared, sessions };

    await s1.show(DOC1, TWIN, ID);
    await feed.until(`${ID} verdict.stale of ${String(verdict.data.verdict)}`, event('verdict.stale', (e) => e.data.verdict === verdict.data.verdict || e.subject === verdict.data.verdict), 300_000);
    problem = await after(STEPS[7]);
    if (problem) return { problem, compared, sessions };

    const r1 = String(((verdict.data.requirements ?? []) as Line[]).find((r) => /^req:[0-9A-Za-z]+#R1$/.test(String(r?.req)))?.req);
    must(/^req:[0-9A-Za-z]+#R1$/.test(r1), `BLOCKED: ${ID} the verdict on ${claim} must name R1 by its handle, req:<definition>#R1: ${JSON.stringify(verdict.data.requirements).slice(0, 800)}`);
    await cli.call('test.verdict', { session: s2.id, claim, outcome: 'FAIL', round: 1, requirements: [{ req: r1, outcome: 'FAIL', check: 'scene-saved', smallest: 'the saved scene floats its crate' }] });
    await feed.until(`${ID} claim.sent_back of ${claim} under session ${s2.id}`, event('claim.sent_back', (e) => (e.data.claim === claim || e.subject === claim) && e.session === s2.id));
    problem = await after(STEPS[8]);
    if (problem) return { problem, compared, sessions };

    await inbox(w, ['answer', waiver, 'waive']);
    await feed.until(`${ID} ask.answered of ${waiver}`, event('ask.answered', (e) => about(e, waiver)));
    await feed.until(`${ID} open_item.closed for "${UNVERIFIED}"`, event('open_item.closed', (e) => e.data.task_ref === ref && String(e.data.text).includes(UNVERIFIED)));
    problem = await after(STEPS[9]);
    if (problem) return { problem, compared, sessions };

    await gates(w, 'off');
    await feed.until(`${ID} holds.watch off, on, with no session`, event('holds.watch', (e) => e.session === undefined && e.data.cause === 'off' && e.data.on === true));
    problem = await after(STEPS[10]);
    if (problem) return { problem, compared, sessions };

    await gates(w, 'on');
    await feed.until(`${ID} holds.watch off, off again, with no session`, event('holds.watch', (e) => e.session === undefined && e.data.cause === 'off' && e.data.on === false));
    problem = await after(STEPS[11]);
    return { problem, compared, sessions };
  } finally {
    cli.close();
    feed.conn.close();
  }
}
