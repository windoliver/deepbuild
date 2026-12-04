import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const DEEP_HOOK = join(CHECKOUT, 'target/debug/deep-hook');
const RULES = join(CHECKOUT, 'crates/deep-hook/default-rules.json');
const AGENT = join(CHECKOUT, 'packages/conformance/runtime/gate/agent.mjs');
const FACTS = join(CHECKOUT, 'adapters/claude-code.facts.json');
const NODE = process.execPath;
const ASKS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const UNSET = /^(ANTHROPIC_|CLAUDE|CODEX|OPENAI_API_KEY|AWS_BEARER|GH_TOKEN|GITHUB_TOKEN|DEEP_|XDG_|GIT_|OTEL_|npm_|PLANT_|NODE_OPTIONS$|NODE_TEST_CONTEXT$)/;

export const ASK = 'make the cart ready at its time';
export const CHECK = '.deepbuild/checks/timed.sh';
export const CORES = 4;
const CART = (at) => `export const readyAt = ${at};\n// end of cart\n`;
const UNIT = [
  "import { test } from 'node:test';",
  "import assert from 'node:assert/strict';",
  "import { readyAt } from '../src/cart.js';",
  "test('the cart is ready at its time', () => {",
  '  assert.ok(Date.now() >= readyAt, `the cart is not ready before ${readyAt}`);',
  '});',
  '',
].join('\n');
const DRAFT = {
  ask: ASK,
  requirements: [{
    id: 'R1', text: 'The cart is ready at its time', source_line: 'ask#L1', refuted_by: 'a cart that is not ready at its time', check: CHECK,
    on_base: 'passes', asserts: ['tests/unit.test.js:5'], depth: 'unit', oracle: 'code', near_misses: [], timing: true,
  }],
  deliverables: ['src/cart.js'],
  budget: null,
};

const parse = (raw) => { try { const v = JSON.parse(raw); return v && typeof v === 'object' ? v : undefined; } catch { return undefined; } };

export function missingBuild() {
  return [CLI, DEEP_HOOK, join(CHECKOUT, 'target/debug/deep-js-list'), join(CHECKOUT, 'target/debug/deep-evidence')].filter((p) => !existsSync(p));
}

function git(cwd, args) {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

function worldEnv(home, extra = {}) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!UNSET.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), PATH: [dirname(NODE), process.env.PATH ?? '/usr/bin:/bin'].join(delimiter), LC_ALL: 'C' });
  return { ...env, ...extra };
}

export class World {
  constructor({ idle, load }) {
    this.pids = new Set();
    this.exits = [];
    this.wakers = new Set();
    this.tmp = realpathSync(mkdtempSync(join(tmpdir(), 'dh352r-')));
    this.home = join(this.tmp, 'h');
    this.root = join(this.home, '.deepbuild');
    mkdirSync(join(this.home, '.claude'), { recursive: true });
    mkdirSync(this.root, { recursive: true, mode: 0o700 });
    writeFileSync(join(this.root, 'rules.json'), readFileSync(RULES, 'utf8'));
    writeFileSync(join(this.root, 'config.json'), `${JSON.stringify({ asks: ASKS }, null, 2)}\n`);
    const repo = join(this.tmp, 'repo');
    const files = { 'src/cart.js': CART(0), 'tests/unit.test.js': UNIT, [CHECK]: '#!/bin/sh\nnode --test tests/unit.test.js\n', 'package.json': '{ "name": "cart", "private": true, "type": "module" }\n' };
    for (const [path, bytes] of Object.entries(files)) { mkdirSync(dirname(join(repo, path)), { recursive: true }); writeFileSync(join(repo, path), bytes); }
    git(repo, ['init', '-q', '-b', 'main']);
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-q', '-m', 'base']);
    this.repo = realpathSync(repo);
    writeFileSync(join(this.home, '.claude.json'), `${JSON.stringify({ oauthAccount: { accountUuid: 'acct-352-redraft-0001', emailAddress: 'you@example.test' }, numStartups: 3, projects: { [this.repo]: { allowedTools: [], hasTrustDialogAccepted: true } } }, null, 2)}\n`);
    const file = (name, text) => { const p = join(this.tmp, name); writeFileSync(p, text); return p; };
    this.confirm = file('confirm', 'confirmed\n');
    this.drafts = file('drafts.json', `${JSON.stringify({ drafts: [DRAFT] }, null, 2)}\n`);
    this.work = file('work.json', `${JSON.stringify({ readings: [] }, null, 2)}\n`);
    this.github = file('github.json', `${JSON.stringify({ answers: [] }, null, 2)}\n`);
    this.idleFile = file('idle', `${idle}\n`);
    this.loadFile = file('load', `${load}\n`);
  }

  setIdle(idle) { writeFileSync(this.idleFile, `${idle}\n`); }

  async startHub() {
    const child = spawn(NODE, [CLI, 'hub', 'run'], {
      cwd: CHECKOUT, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: worldEnv(this.home, {
        DEEP_HUB_TEST_CONFIRM: this.confirm, DEEP_HUB_TEST_DRAFTS: this.drafts, DEEP_HUB_TEST_WORK: this.work, DEEP_HUB_TEST_GITHUB: this.github,
        DEEP_HUB_TEST_CORES: String(CORES), DEEP_HUB_TEST_IDLE: this.idleFile, DEEP_HUB_TEST_LOAD: this.loadFile,
      }),
    });
    this.pids.add(child.pid);
    this.exits.push(new Promise((done) => child.on('exit', () => done(undefined))));
    let out = '';
    this.err = '';
    child.stderr.setEncoding('utf8').on('data', (d) => { this.err = `${this.err}${d}`.slice(-20_000); });
    const exit = new Promise((done) => child.on('exit', () => done(undefined)));
    let timer;
    const ready = await Promise.race([
      new Promise((done) => child.stdout.setEncoding('utf8').on('data', (d) => { out += d; if (out.includes('\n')) done(parse(out.split('\n')[0])); })),
      exit,
      new Promise((done) => { timer = setTimeout(() => done(undefined), 120_000); }), // deadline: a hub that is not ready in 2 min never started
    ]).finally(() => clearTimeout(timer));
    if (ready?.ready !== true) throw Error(`BLOCKED: the hub did not start: ${this.err.slice(-800)}`);
    if (Number(ready.pid) !== child.pid) this.pids.add(Number(ready.pid));
    this.socket = String(ready.socket);
    this.watch();
  }

  watch() {
    const token = readFileSync(join(this.root, 'control.token'), 'utf8').trim();
    const sock = connect(this.socket);
    this.watcher = sock;
    let buffer = '';
    let step = 0;
    sock.setEncoding('utf8');
    sock.on('error', () => undefined);
    sock.on('data', (chunk) => {
      buffer += chunk;
      let i;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = parse(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`); }
        else if (step === 1 && line?.role !== undefined) { step = 2; sock.write(`${JSON.stringify({ v: 1, id: 'watch', method: 'stream.subscribe', params: { after: 0 } })}\n`); }
        else if (step === 2) this.wake();
      }
    });
  }

  wake() {
    const wakers = [...this.wakers];
    this.wakers.clear();
    for (const done of wakers) done();
  }

  moved() { return new Promise((done) => this.wakers.add(done)); }

  control(method, params) {
    const token = readFileSync(join(this.root, 'control.token'), 'utf8').trim();
    return new Promise((resolve, reject) => {
      const sock = connect(this.socket);
      let buffer = '';
      let step = 0;
      const timer = setTimeout(() => { sock.destroy(); reject(Error(`no reply to ${method} within 30 s`)); }, 30_000); // deadline: one socket call the hub answers at once
      sock.setEncoding('utf8');
      sock.on('error', (error) => { clearTimeout(timer); reject(error); });
      sock.on('data', (chunk) => {
        buffer += chunk;
        let i;
        while ((i = buffer.indexOf('\n')) >= 0) {
          const line = parse(buffer.slice(0, i));
          buffer = buffer.slice(i + 1);
          if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`); }
          else if (step === 1 && line?.role !== undefined) { step = 2; sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`); }
          else if (step === 2 && line?.id === 1) {
            clearTimeout(timer);
            sock.destroy();
            if (line.error) reject(Error(`${method} refused: ${JSON.stringify(line.error)}`));
            else resolve(line.result);
          }
        }
      });
    });
  }

  async events() {
    const out = [];
    for (let after = 0; ;) {
      const read = await this.control('events.read', { after, limit: 1000 });
      const page = typeof read.events === 'string' ? JSON.parse(read.events) : read.events;
      if (!page.length) return out;
      out.push(...page);
      after = page.at(-1).log_pos;
    }
  }

  async until(test, ms) {
    let timer;
    let over = false;
    const late = new Promise((done) => { timer = setTimeout(() => { over = true; done(undefined); }, ms); }); // deadline: the caller's bound on a wait for the record
    try {
      for (;;) {
        const next = this.moved();
        const all = await this.events();
        if (test(all) || over) return all;
        await Promise.race([next, late]);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  async stop() {
    for (const pid of this.pids) { try { process.kill(pid, 'SIGTERM'); } catch { } }
    this.watcher?.destroy();
    let timer;
    await Promise.race([Promise.all(this.exits), new Promise((done) => { timer = setTimeout(done, 30_000); })]).finally(() => clearTimeout(timer)); // deadline: the hub and the session's agent end on SIGTERM
    for (const pid of this.pids) if (alive(pid)) { try { process.kill(pid, 'SIGKILL'); } catch { } }
    this.pids.clear();
    rmSync(this.tmp, { recursive: true, force: true, maxRetries: 40, retryDelay: 250 });
  }
}

function alive(pid) {
  try { process.kill(pid, 0); } catch (error) { return error.code === 'EPERM'; }
  try { return !/Z/.test(execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' })); } catch { return false; }
}

const COVERED = JSON.parse(readFileSync(FACTS, 'utf8')).versions.at(-1);
const assistant = (content, stop) => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });

export class Session {
  constructor(w) {
    this.w = w;
    this.id = randomUUID();
    this.parent = null;
    this.turn = 0;
    this.n = 0;
    this.pending = new Map();
    this.transcript = join(w.home, '.claude/projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    const child = spawn(NODE, [AGENT, DEEP_HOOK], { cwd: w.tmp, env: worldEnv(w.home, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: w.repo }), stdio: ['pipe', 'pipe', 'ignore'] });
    w.pids.add(child.pid);
    w.exits.push(new Promise((done) => child.on('exit', () => done(undefined))));
    child.stdin.on('error', () => undefined);
    let buffer = '';
    child.stdout.setEncoding('utf8').on('data', (d) => {
      buffer += d;
      let i;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = parse(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (!line || typeof line.n !== 'number' || !('code' in line)) continue;
        const done = this.pending.get(line.n);
        this.pending.delete(line.n);
        done?.(line);
      }
    });
    child.on('exit', () => { for (const [n, done] of [...this.pending]) { this.pending.delete(n); done({ code: null, stdout: '', stderr: 'the agent process exited' }); } });
    this.child = child;
  }

  entry(value) {
    const uuid = randomUUID();
    writeFileSync(this.transcript, `${JSON.stringify({ parentUuid: this.parent, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.w.repo, sessionId: this.id, version: COVERED, gitBranch: 'main' })}\n`, { flag: 'a' });
    this.parent = uuid;
  }

  hook(event, fields = {}) {
    const body = { session_id: this.id, transcript_path: this.transcript, cwd: this.w.repo, hook_event_name: event, permission_mode: 'default', ...(this.prompt && event !== 'SessionStart' ? { prompt_id: this.prompt } : {}), ...fields };
    const n = ++this.n;
    return new Promise((done) => {
      this.pending.set(n, done);
      this.child.stdin.write(`${JSON.stringify({ n, args: ['claude-code', event], cwd: this.w.repo, input: JSON.stringify(body), timeoutMs: 600_000 })}\n`); // deadline: a held stop waits for the claim's checks
    });
  }

  async start() {
    const r = await this.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    if (r.code !== 0) throw Error(`BLOCKED: SessionStart ended ${r.code}: ${String(r.stderr).slice(0, 400)}`);
  }

  async typed(text) {
    this.prompt = randomUUID();
    this.turn += 1;
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: text }, turnPosition: { promptIndex: 0, turnIndex: this.turn }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    await this.hook('UserPromptSubmit', { prompt: text });
  }

  async call(tool_name, tool_input, response, effect) {
    const id = `toolu_${randomBytes(10).toString('hex')}${++this.n}`;
    this.entry(assistant([{ type: 'tool_use', id, name: tool_name, input: tool_input }], 'tool_use'));
    const before = await this.hook('PreToolUse', { tool_name, tool_input, tool_use_id: id });
    const out = parse(String(before.stdout).trim());
    const d = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
    if (before.code === 2 || d === 'deny' || d === 'block') throw Error(`BLOCKED: ${tool_name} was refused: ${String(before.stdout).slice(0, 400)} ${String(before.stderr).slice(0, 400)}`);
    effect();
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
    await this.hook('PostToolUse', { tool_name, tool_input, tool_use_id: id, tool_response: response, duration_ms: 40 });
  }

  read(path) {
    const full = join(this.w.repo, path);
    const content = readFileSync(full, 'utf8');
    const lines = content.split('\n').length;
    return this.call('Read', { file_path: full }, { type: 'text', file: { filePath: full, content, numLines: lines, startLine: 1, totalLines: lines } }, () => undefined);
  }

  write(path, content) {
    const full = join(this.w.repo, path);
    return this.call('Write', { file_path: full, content }, { type: 'update', filePath: full, content, structuredPatch: [] }, () => writeFileSync(full, content));
  }

  stop(words) {
    this.entry(assistant([{ type: 'text', text: words }], 'end_turn'));
    return this.hook('Stop', { stop_hook_active: false, last_assistant_message: words });
  }
}

export async function claimTimed(w, readyIn) {
  const s = new Session(w);
  await s.start();
  await s.typed(ASK);
  const locked = (all) => all.some((e) => e.kind === 'definition.locked');
  let all = await w.until(locked, 10_000); // deadline: one read-and-wait step while the definition drafts
  for (const end = Date.now() + 300_000; !locked(all) && Date.now() < end;) { // deadline: a handed definition locks within 5 min
    await s.read('tests/unit.test.js');
    all = await w.until(locked, 10_000); // deadline: one read-and-wait step while the definition drafts
  }
  if (!locked(all)) throw Error(`BLOCKED: the handed definition never locked: ${all.map((e) => e.kind).join(', ')}`);
  await s.read('src/cart.js');
  const readyAt = Date.now() + readyIn;
  await s.write('src/cart.js', CART(readyAt));
  const stopped = s.stop('Done: the cart is ready at its time.');
  all = await w.until((x) => x.some((e) => e.kind === 'claim.made'), 120_000); // deadline: a stop makes its claim within 2 min
  const made = all.find((e) => e.kind === 'claim.made');
  if (!made) throw Error(`BLOCKED: the stop made no claim: ${all.map((e) => e.kind).join(', ')}; hub stderr ${w.err.slice(-800)}`);
  return { claim: `claim:${made.id}`, readyAt, stopped };
}

export function runsOf(all, claim) {
  const finished = new Map(all.filter((e) => e.kind === 'run.finished').map((e) => [String(e.data.run), e]));
  return all.filter((e) => e.kind === 'run.started' && e.data.check === CHECK && e.data.claim === claim).map((e) => {
    const f = finished.get(String(e.data.run));
    return { run: String(e.data.run), pos: e.log_pos, outcome: f ? String(f.data.outcome) : null, endPos: f ? f.log_pos : null };
  });
}

export const underLoad = (all) => all.filter((e) => e.kind === 'run.under_load');

export function verdictOf(all, claim, after = 0) {
  return all.filter((e) => e.kind === 'verdict.made' && e.log_pos > after && (e.subject === claim || e.data.claim === claim)).at(-1);
}

export const r1Of = (verdict) => (verdict?.data.requirements ?? []).find((r) => /#R1$/.test(String(r.req)));

export const shown = (all, claim) => JSON.stringify({
  runs: runsOf(all, claim),
  under_load: underLoad(all).map((e) => e.data),
  verdicts: all.filter((e) => e.kind === 'verdict.made').map((e) => ({ outcome: e.data.outcome, reasons: e.data.reasons, requirements: e.data.requirements })),
}).slice(0, 4000);
