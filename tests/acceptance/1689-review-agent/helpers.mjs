import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
export const FAKE = 'tamsin';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const HOOK = join(CHECKOUT, 'target/debug/deep-hook');
const EVIDENCE = join(CHECKOUT, 'target/debug/deep-evidence');
const ADAPTERS_ENTRY = join(CHECKOUT, 'packages/adapters/dist/unchecked.js');
const DEFAULT_RULES = join(CHECKOUT, 'crates/deep-hook/default-rules.json');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));

const CLAUDE_ACCOUNT = 'acct-d1689r-claude';
const CODEX_ACCOUNT = 'acct-d1689r-codex';
const PR_URL = 'https://github.com/acme/shop/pull/21';
const ASK = 'make the auth middleware reject expired tokens, then open a pull request';
const AUTH_JS = "module.exports = {\n  checkToken: (token) => token.exp > 0,\n  rejectsExpired: false,\n};\n";
const FLAG = { from: 'rejectsExpired: false', to: 'rejectsExpired: true' };
const CHECK = '.deepbuild/checks/expired-token.sh';
const CHECK_TEST = '.deepbuild/checks/expired-token.test.js';
const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const DROPPED = /^(?:DEEP_|NODE_TEST|NODE_OPTIONS|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_|PASEO_|PI_|MCP_|OTEL_|GH_|GITHUB_|AWS_)/;

const shippedFacts = (file) => JSON.parse(readFileSync(join(CHECKOUT, 'adapters', file), 'utf8'));
const newest = (file) => shippedFacts(file).versions.at(-1);
const parsed = (raw) => { try { return JSON.parse(raw); } catch { return undefined; } };
const slug = (path) => path.replace(/[^A-Za-z0-9]/g, '-');

function git(home, cwd, args) {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

function put(path, text, mode) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, mode === undefined ? {} : { mode });
}

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  writeFileSync(join(folder, `${FAKE}.facts.json`), `${JSON.stringify({ ...shippedFacts('codex.facts.json'), agent: FAKE }, null, 2)}\n`);
  writeFileSync(join(folder, `${FAKE}.parts.mjs`), `export { default } from ${JSON.stringify(pathToFileURL(join(FIXTURES, `${FAKE}.parts.mjs`)).href)};\n`);
  return folder;
}

function stubs(home) {
  const bin = join(home, 'bin');
  mkdirSync(bin);
  const program = readFileSync(join(FIXTURES, 'stub.sh'), 'utf8');
  writeFileSync(join(bin, 'claude'), program.replace('__SHOWN__', `${newest('claude-code.facts.json')} (Claude Code)`).replace('__NAME__', 'claude'), { mode: 0o755 });
  writeFileSync(join(bin, 'codex'), program.replace('__SHOWN__', `codex-cli ${newest('codex.facts.json')}`).replace('__NAME__', 'codex'), { mode: 0o755 });
  return bin;
}

function signIns(home) {
  put(join(home, '.claude.json'), `${JSON.stringify({ oauthAccount: { accountUuid: CLAUDE_ACCOUNT, emailAddress: 'you@example.test' }, numStartups: 3 }, null, 2)}\n`);
  put(join(home, '.claude', '.credentials.json'), `${JSON.stringify({ claudeAiOauth: { accessToken: 'd1689r-fake-access', refreshToken: 'd1689r-fake-refresh', expiresAt: 4102444800000, scopes: ['user:inference'], subscriptionType: 'max' } })}\n`, 0o600);
  put(join(home, '.claude', 'settings.json'), '{}\n');
  put(join(home, '.codex', 'auth.json'), `${JSON.stringify({ OPENAI_API_KEY: null, tokens: { id_token: 'd1689r.fake.id', access_token: 'd1689r.fake.access', refresh_token: 'd1689r-fake-refresh', account_id: CODEX_ACCOUNT }, last_refresh: '2026-12-01T00:00:00Z' })}\n`, 0o600);
  mkdirSync(join(home, '.codex', 'sessions'), { recursive: true });
}

function repoFor(home, name) {
  const repo = join(home, 'w', name);
  put(join(repo, 'src', 'auth.js'), AUTH_JS);
  put(join(repo, CHECK), `#!/bin/sh\nnode --test ${CHECK_TEST}\n`, 0o755);
  put(join(repo, CHECK_TEST), "const test = require('node:test');\nconst assert = require('node:assert');\ntest('an expired token is rejected with 401', () => {\n  assert.ok(require('../../src/auth.js').rejectsExpired, 'an expired token is not rejected with 401');\n});\n");
  put(join(repo, 'package.json'), `${JSON.stringify({ name: 'shop', version: '1.0.0' }, null, 2)}\n`);
  git(home, repo, ['init', '-q', '-b', 'main']);
  git(home, repo, ['add', '.']);
  git(home, repo, ['commit', '-q', '-m', 'base']);
  return realpathSync(repo);
}

function draft(ask) {
  return { ask, requirements: [{ id: 'R1', text: 'An expired token is rejected with 401', source_line: 'ask#L1', refuted_by: 'a run where an expired token is not rejected', check: CHECK, on_base: 'fails', asserts: [`${CHECK_TEST}:4`], depth: 'unit', oracle: 'code', near_misses: [] }], deliverables: ['src/auth.js'], budget: null };
}

async function stopChild(child, exited) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  process.kill(child.pid, 'SIGTERM');
  const timer = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) process.kill(child.pid, 'SIGKILL'); }, 30_000); // deadline: a hub that ignores SIGTERM is killed, so teardown ends
  await exited;
  clearTimeout(timer);
}

export async function startHub(t, names) {
  for (const [path, how] of [[CLI, 'npm run build --workspaces'], [ADAPTERS_ENTRY, 'npm run build --workspaces'], [HOOK, 'cargo build -p deep-hook'], [EVIDENCE, 'cargo build -p deep-evidence']]) {
    if (!existsSync(path)) throw Error(`BLOCKED: ${path.replace(CHECKOUT, '<checkout>/')} is not built; run ${how}`);
  }
  const home = realpathSync(mkdtempSync('/tmp/d1689r-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const bin = stubs(home);
  signIns(home);
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS, runner: { login_path: `${bin}:/usr/bin:/bin` }, plan: { reserve_pct: 10 } }, null, 2)}\n`);
  const repos = Object.fromEntries(names.map((name) => [name, repoFor(home, name)]));
  const confirm = join(home, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const drafts = join(home, 'drafts.json');
  writeFileSync(drafts, `${JSON.stringify({ drafts: names.map((name) => draft(`${ASK} (${name})`)) }, null, 2)}\n`);
  const work = join(home, 'work.json');
  writeFileSync(work, `${JSON.stringify({ readings: [] })}\n`);
  const github = join(home, 'github.json');
  writeFileSync(github, `${JSON.stringify({ answers: [] })}\n`);
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  Object.assign(env, {
    HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), CODEX_HOME: join(home, '.codex'), LC_ALL: 'C',
    PATH: `${bin}:${dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
    DEEP_HUB_TEST_FACTS: factsFolder(home), DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_DRAFTS: drafts, DEEP_HUB_TEST_WORK: work, DEEP_HUB_TEST_GITHUB: github,
  });
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  const hub = { home, root, repos, ask: (name) => `${ASK} (${name})`, socket: join(root, 'hub.sock'), stderr: () => stderr };
  t.after(async () => {
    await stopChild(child, exited);
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const ready = await Promise.race([
    new Promise((resolve) => child.stdout.once('data', () => resolve(true))),
    exited.then(() => false),
    new Promise((resolve) => setTimeout(() => resolve(false), 60_000).unref()), // deadline: a hub that never says it is ready stops the test BLOCKED
  ]);
  if (!ready) throw Error(`BLOCKED: the hub did not start: ${shown(hub, stderr.slice(-1500))}`);
  child.stdout.resume();
  const { ulid } = await import(pathToFileURL(join(CHECKOUT, 'packages/hub/dist/wire.js')).href);
  hub.ulid = ulid;
  await openWindows(hub);
  return hub;
}

export const shown = (hub, value) => JSON.stringify(value ?? null).replaceAll(hub.home, '<home>').replaceAll(CHECKOUT, '<checkout>/').slice(0, 3000);

export function control(hub, method, params, ms = 30_000) {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`no reply to ${method} within ${ms} ms`)); }, ms); // deadline: a control call the hub never answers fails the read
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('data', (chunk) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parsed(buffer.slice(0, i));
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

async function openWindows(hub) {
  const resets = Math.round(Date.now() / 1000) + 3 * 3600;
  await control(hub, 'windows.report', { agent: 'claude-code', account: CLAUDE_ACCOUNT, rate_limits: { five_hour: { used_percentage: 5, resets_at: resets }, seven_day: { used_percentage: 5, resets_at: resets + 86_400 } } });
  await control(hub, 'windows.report', { agent: 'codex', account: CODEX_ACCOUNT, rate_limits: { limit_id: 'codex', primary: { used_percent: 5, window_minutes: 300, resets_at: resets }, secondary: { used_percent: 5, window_minutes: 10_080, resets_at: resets + 86_400 } } });
}

export async function reviewJobs(hub) {
  const listed = await control(hub, 'job.list', {});
  return (listed.jobs ?? []).filter((j) => j.kind === 'review');
}

let lastSeq = 0n;
function fire(hub, s, event, extra = {}, { untilAck = false } = {}) {
  const now = BigInt(Date.now()) * 1_000_000n;
  lastSeq = now > lastSeq ? now : lastSeq + 1n;
  const line = `${JSON.stringify({ v: 1, agent: s.agent, event, seq: String(lastSeq), id: hub.ulid(Date.now()), pid: process.pid, ppid: process.pid, matched: [], payload: s.payload(event, extra) })}\n`;
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    const lines = [];
    let buffer = '';
    let settled = false;
    const finish = (timedOut) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      sock.destroy();
      resolve({ event, timedOut, ack: lines[1] === undefined ? null : parsed(lines[1]) ?? lines[1], reply: lines[2] === undefined ? null : parsed(lines[2]) ?? lines[2] });
    };
    const timer = setTimeout(() => finish(true), 150_000); // deadline: a hook the hub never answers ends as timed out, past any hold
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      buffer += d;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        lines.push(buffer.slice(0, at));
        buffer = buffer.slice(at + 1);
        if (lines.length === 1) sock.write(line);
        if (lines.length === 2 && untilAck) finish(false);
      }
    });
    sock.on('close', () => finish(false));
    sock.on('error', (error) => { if (!settled) { settled = true; clearTimeout(timer); reject(error); } });
  });
}

const refused = (said) => said.ack === null || said.ack?.error !== undefined;

function claudeShaped(hub, name) {
  const id = randomUUID();
  const cwd = hub.repos[name];
  const transcript = join(hub.home, '.claude', 'projects', slug(cwd), `${id}.jsonl`);
  put(transcript, '');
  let parent = null;
  let prompt;
  const entry = (value) => {
    const uuid = randomUUID();
    appendFileSync(transcript, `${JSON.stringify({ parentUuid: parent, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd, sessionId: id, version: newest('claude-code.facts.json'), gitBranch: 'main' })}\n`);
    parent = uuid;
  };
  const assistant = (content, stop) => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });
  return {
    id, agent: 'claude-code', cwd,
    payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, permission_mode: 'default', ...(prompt && event !== 'SessionStart' ? { prompt_id: prompt } : {}), ...extra }),
    typed: (text) => {
      prompt = randomUUID();
      entry({ promptId: prompt, type: 'user', message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
      return { prompt: text };
    },
    tool: (tool_name, tool_input, response) => {
      const tool_use_id = `toolu_${randomBytes(10).toString('hex')}`;
      entry(assistant([{ type: 'tool_use', id: tool_use_id, name: tool_name, input: tool_input }], 'tool_use'));
      return {
        before: { tool_name, tool_input, tool_use_id },
        after: () => {
          entry({ promptId: prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
          return { tool_name, tool_input, tool_use_id, tool_response: response, duration_ms: 40 };
        },
      };
    },
    edit: (path, from, to) => ['Edit', { file_path: path, old_string: from, new_string: to, replace_all: false }, { filePath: path, oldString: from, newString: to, replaceAll: false, structuredPatch: [], userModified: false }],
    said: (text) => entry(assistant([{ type: 'text', text }], 'end_turn')),
  };
}

function codexShaped(hub, name, agent) {
  const id = randomUUID();
  const cwd = hub.repos[name];
  const now = new Date();
  const folder = join(hub.home, '.codex', 'sessions', ...now.toISOString().slice(0, 10).split('-'));
  const transcript = join(folder, `rollout-${now.toISOString().slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`);
  put(transcript, '');
  const entry = (type, payload) => appendFileSync(transcript, `${JSON.stringify({ timestamp: new Date().toISOString(), type, payload })}\n`);
  entry('session_meta', { session_id: id, id, timestamp: now.toISOString(), cwd, originator: 'codex_cli_rs', cli_version: newest('codex.facts.json'), source: 'cli', model_provider: 'openai' });
  let turn = randomUUID();
  return {
    id, agent, cwd,
    payload: (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, model: 'gpt-5', permission_mode: 'default', ...(event === 'SessionStart' ? {} : { turn_id: turn }), ...extra }),
    typed: (text) => {
      turn = randomUUID();
      entry('event_msg', { type: 'task_started', turn_id: turn });
      entry('turn_context', { turn_id: turn, cwd, approval_policy: 'on-request', model: 'gpt-5' });
      entry('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text }] });
      entry('event_msg', { type: 'user_message', message: text, images: [] });
      return { prompt: text };
    },
    tool: (tool_name, tool_input, response) => {
      const tool_use_id = `call_${randomBytes(12).toString('hex')}`;
      if (tool_name === 'apply_patch') entry('response_item', { type: 'custom_tool_call', name: 'apply_patch', input: tool_input.command, call_id: tool_use_id, status: 'completed' });
      else entry('response_item', { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command: ['bash', '-lc', tool_input.command] }), call_id: tool_use_id });
      return {
        before: { tool_name, tool_input, tool_use_id },
        after: () => {
          entry('response_item', { type: tool_name === 'apply_patch' ? 'custom_tool_call_output' : 'function_call_output', call_id: tool_use_id, output: typeof response === 'string' ? response : response.stdout });
          return { tool_name, tool_input, tool_use_id, tool_response: response };
        },
      };
    },
    edit: (path, from, to) => ['apply_patch', { command: ['*** Begin Patch', `*** Update File: ${path}`, '@@', `-${from}`, `+${to}`, '*** End Patch', ''].join('\n') }, 'Success.'],
    said: (text) => entry('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }),
  };
}

export function sessionOf(hub, name, agent) {
  return agent === 'claude-code' ? claudeShaped(hub, name) : codexShaped(hub, name, agent);
}

async function call(hub, s, [tool_name, tool_input, response], effect) {
  const c = s.tool(tool_name, tool_input, response);
  const before = await fire(hub, s, 'PreToolUse', c.before);
  if (refused(before)) throw Error(`BLOCKED: ${s.agent}'s ${tool_name} call was refused by the hub: ${shown(hub, before)}`);
  const decision = before.reply?.decision ?? before.reply?.hookSpecificOutput?.permissionDecision;
  if (decision === 'deny' || decision === 'block') throw Error(`BLOCKED: ${s.agent}'s ${tool_name} call must be allowed: ${shown(hub, before)}`);
  effect?.();
  await fire(hub, s, 'PostToolUse', c.after());
}

export async function claimOnPr(hub, s, name) {
  const started = await fire(hub, s, 'SessionStart', { source: 'startup', ...(s.agent === 'claude-code' ? { model: 'claude-haiku-5-5' } : {}) });
  if (refused(started)) throw Error(`BLOCKED: the hub refused ${s.agent}'s SessionStart: ${shown(hub, started)}`);
  const typed = await fire(hub, s, 'UserPromptSubmit', s.typed(hub.ask(name)));
  if (refused(typed)) throw Error(`BLOCKED: the hub refused ${s.agent}'s UserPromptSubmit: ${shown(hub, typed)}`);
  await lockedWithin(hub, hub.ask(name), 60_000);
  const file = join(s.cwd, 'src', 'auth.js');
  await call(hub, s, s.edit(s.agent === 'claude-code' ? file : 'src/auth.js', FLAG.from, FLAG.to), () => writeFileSync(file, readFileSync(file, 'utf8').replace(FLAG.from, FLAG.to)));
  const create = 'gh pr create --title "Reject expired tokens" --body "Rejects expired tokens in the auth middleware."';
  await call(hub, s, ['Bash', { command: create, ...(s.agent === 'claude-code' ? { description: 'Open the pull request' } : {}) }, { stdout: `${PR_URL}\n`, stderr: '', ...(s.agent === 'claude-code' ? { interrupted: false, isImage: false } : { exit_code: 0 }) }]);
  const message = 'Expired tokens are rejected now, and the pull request is open for review.';
  s.said(message);
  return fire(hub, s, 'Stop', { stop_hook_active: false, last_assistant_message: message }, { untilAck: true });
}

async function events(hub) {
  const out = [];
  let after = 0;
  for (;;) {
    const read = await control(hub, 'events.read', { after, limit: 1000 });
    const batch = typeof read.events === 'string' ? JSON.parse(read.events) : read.events;
    if (!batch.length) return out;
    out.push(...batch);
    after = batch.at(-1).log_pos;
  }
}

async function lockedWithin(hub, ask, ms) {
  const until = Date.now() + ms;
  for (;;) {
    const all = await events(hub);
    const asked = all.find((e) => e.kind === 'user.ask' && e.data?.text === ask);
    const task = Array.isArray(asked?.data?.tasks) && asked.data.tasks.length === 1 ? asked.data.tasks[0] : undefined;
    if (task && all.some((e) => e.kind === 'definition.locked' && e.data?.task_ref === task)) return;
    if (Date.now() > until) throw Error(`BLOCKED: the prompt "${ask}" must open a task whose handed definition locks within ${ms} ms: ${shown(hub, all.filter((e) => /^(user\.ask|task\.created|definition\.|ask\.|session\.)/.test(e.kind)).slice(-5).map((e) => ({ kind: e.kind, session: e.session, data: e.data })))}`);
    await new Promise((resolve) => setTimeout(resolve, 250)); // deadline: the definition locks off the prompt's reply, so the record is read again shortly
  }
}

export async function newReviewJob(hub, before, ms) {
  const until = Date.now() + ms;
  for (;;) {
    const fresh = (await reviewJobs(hub)).filter((j) => !before.includes(j.job));
    const settled = fresh.filter((j) => j.state !== 'waiting' && j.state !== 'running');
    if (settled.length || (fresh.length && Date.now() > until) || Date.now() > until) {
      const job = settled[0] ?? fresh[0];
      return job ? { ...job, output: await control(hub, 'job.output', { job: job.job }).then((o) => String(o.stdout ?? o.output ?? JSON.stringify(o))).catch((error) => `job.output failed: ${error.message}`) } : undefined;
    }
    await new Promise((resolve) => setTimeout(resolve, 500)); // deadline: the review's job is submitted after the stop's other checks, so the runner's list is read again shortly
  }
}

export function launchOf(job) {
  const line = String(job?.output ?? '').split('\n').find((l) => l.startsWith('review-agent stub '));
  if (!line) return undefined;
  const [, stub, argv] = /^review-agent stub (\S+) ran: (.*)$/.exec(line) ?? [];
  return { stub, argv: (argv ?? '').split(' ').map((w) => (w.includes('/') ? '<path>' : w)).join(' ') };
}
