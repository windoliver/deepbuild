import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const SUITE = fileURLToPath(new URL('.', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const ADAPTERS = join(REPO, 'adapters');

const ISSUE = basename(SUITE).split('-')[0];
const CRITERION = 'Each moved family keeps its tests green, and a fake adapter that declares the same caps and facts gets the same behavior through the real hub';
export const ID = `#${ISSUE}.${createHash('sha256').update(CRITERION.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`;
export const TEST = { timeout: 300_000 };

const shippedFacts = (file) => JSON.parse(readFileSync(join(ADAPTERS, file), 'utf8'));
export const CODEX = { facts: 'codex.facts.json', agent: 'codex', fake: 'kestrel' };
export const CLAUDE = { facts: 'claude-code.facts.json', agent: 'claude-code', fake: 'heron' };

const CODEX_CAPS = { holdStop: true, wakeIdle: false, steer: false, followUp: false, answerPermission: true, nativeTools: true, mcp: true, rewrite: false, editInput: false, errorTurnHook: false, startTurn: false, versionFromProcess: true, replyUnseen: true, promptUnheld: false, stopNotifies: false };
const CLAUDE_CAPS = { holdStop: true, wakeIdle: true, steer: false, followUp: false, answerPermission: true, nativeTools: true, mcp: true, rewrite: true, editInput: true, errorTurnHook: true, startTurn: false, versionFromProcess: false, replyUnseen: false, promptUnheld: false, stopNotifies: false };
const capsOf = (copied) => (copied === CODEX ? CODEX_CAPS : CLAUDE_CAPS);

export function resumeCommandIn(copied, session) {
  const facts = shippedFacts(copied.facts);
  return [facts.process.binary, ...facts.launch.resume.args.map((arg) => String(arg).replaceAll('{session}', session))].join(' ');
}

export function newestVersion(copied) {
  const versions = shippedFacts(copied.facts).versions;
  return versions[versions.length - 1];
}

function factsFolder(tmp, copied) {
  const folder = join(tmp, 'facts');
  mkdirSync(folder, { recursive: true });
  for (const file of readdirSync(ADAPTERS).filter((f) => f.endsWith('.facts.json'))) writeFileSync(join(folder, file), readFileSync(join(ADAPTERS, file)));
  const facts = { ...shippedFacts(copied.facts), agent: copied.fake };
  writeFileSync(join(folder, `${copied.fake}.facts.json`), `${JSON.stringify(facts, null, 2)}\n`);
  const parts = {
    caps: capsOf(copied),
    unsupported: { terminal: ['startTurn', 'steer', 'followUp', 'interrupt', 'respond', 'history'] },
  };
  writeFileSync(join(folder, `${copied.fake}.parts.mjs`), `const parts = ${JSON.stringify(parts)};\nexport default { ...parts, doctor: () => [{ code: 'not_checked', level: 'skip', evidence: 'not checked: no ${copied.fake} binary was looked for in this process', fix: 'Run deep doctor.' }] };\n`);
  return folder;
}

function childEnv(home, extra) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|CLAUDE|CODEX|XDG_|GIT_|OPENAI_|ANTHROPIC_|AWS_|TMUX)/.test(key) || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), LC_ALL: 'C', ...extra };
}

export async function world(copied) {
  const tmp = realpathSync(mkdtempSync('/tmp/dh1689r-'));
  const home = join(tmp, 'h');
  mkdirSync(join(home, '.claude', 'projects'), { recursive: true });
  mkdirSync(join(home, '.codex', 'sessions'), { recursive: true });
  const facts = factsFolder(tmp, copied);
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, { DEEP_HUB_TEST_FACTS: facts }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let output = '';
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.stderr.setEncoding('utf8').on('data', (d) => { output += d; });
  const ready = await new Promise((resolve) => {
    let first = '';
    // deadline: a cold hub start loads every adapter's facts and opens its record; two minutes covers a loaded machine
    const timer = setTimeout(() => resolve(false), 120_000);
    child.stdout.setEncoding('utf8').on('data', (d) => {
      output += d;
      first += d;
      if (!first.includes('\n')) return;
      clearTimeout(timer);
      try { resolve(JSON.parse(first.split('\n')[0]).ready === true); } catch { resolve(false); }
    });
    child.once('exit', () => { clearTimeout(timer); resolve(false); });
  });
  const w = { tmp, home, socket: join(home, '.deepbuild', 'hub.sock'), pid: child.pid, exited, output: () => output };
  if (!ready) {
    await stop(w);
    throw new Error(`BLOCKED: deep hub run did not say it was ready (build the workspaces first): ${output.slice(0, 2000)}`);
  }
  return w;
}

export async function stop(w) {
  try { process.kill(w.pid, 'SIGTERM'); } catch { rmSync(w.tmp, { recursive: true, force: true }); return; }
  let timer;
  // deadline: the hub commits its record before it exits; past 20 s it is killed by its PID
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve('late'), 20_000); });
  if ((await Promise.race([w.exited, late])) === 'late') {
    try { process.kill(w.pid, 'SIGKILL'); } catch { }
    await w.exited;
  }
  clearTimeout(timer);
  rmSync(w.tmp, { recursive: true, force: true });
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let lastSeq = 0n;
function minted() {
  let seq = BigInt(Date.now()) * 1_000_000n;
  if (seq <= lastSeq) seq = lastSeq + 1n;
  lastSeq = seq;
  let time = BigInt(Date.now());
  let head = '';
  for (let i = 0; i < 10; i++) { head = CROCKFORD[Number(time % 32n)] + head; time /= 32n; }
  const tail = [...randomBytes(16)].map((b) => CROCKFORD[b % 32]).join('');
  return { seq: String(seq), id: head + tail };
}

function replyOf(text) {
  const lines = text.split('\n').flatMap((raw) => { try { const v = JSON.parse(raw); return v && typeof v === 'object' ? [v] : []; } catch { return []; } });
  const reply = lines.find((l) => 'exit' in l);
  let out = {};
  try { out = reply?.stdout ? JSON.parse(reply.stdout) : {}; } catch { out = {}; }
  return { text, out, answer: out?.decision === 'block' && typeof out.reason === 'string' ? out.reason : undefined };
}

export function hook(w, agent, payload) {
  const { seq, id } = minted();
  const request = { v: 1, agent, event: payload.hook_event_name, seq, id, pid: process.pid, ppid: process.pid, matched: [], payload };
  return new Promise((resolve, reject) => {
    const sock = net.connect(w.socket);
    let text = '';
    // deadline: a held hook is answered by its hold_until_ms, a few seconds; a minute covers a loaded machine
    const timer = setTimeout(() => { sock.destroy(); reject(new Error(`INCONCLUSIVE: the hub sent no reply to ${agent}'s ${request.event} within 60 s: ${JSON.stringify(text)}`)); }, 60_000);
    sock.setEncoding('utf8');
    sock.on('connect', () => sock.write(`${JSON.stringify(request)}\n`));
    sock.on('data', (d) => { text += d; });
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('close', () => { clearTimeout(timer); resolve(replyOf(text)); });
  });
}

function workFolder(w, name) {
  const cwd = join(w.tmp, name);
  mkdirSync(cwd, { recursive: true });
  return cwd;
}

export function codexSession(w, agent) {
  const id = randomUUID();
  const cwd = workFolder(w, `${agent}-${id.slice(0, 8)}`);
  const now = new Date();
  const day = [String(now.getUTCFullYear()),String(now.getUTCMonth() + 1).padStart(2, '0'), String(now.getUTCDate()).padStart(2, '0')];
  const transcript = join(w.home, '.codex', 'sessions', ...day, `rollout-${now.toISOString().slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, `${JSON.stringify({ timestamp: now.toISOString(), type: 'session_meta', payload: { id, timestamp: now.toISOString(), cwd, originator: 'codex_cli_rs', cli_version: newestVersion(CODEX) } })}\n`);
  const base = (event) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, model: 'gpt-reserve', permission_mode: 'default' });
  return {
    id, agent, cwd,
    start: () => hook(w, agent, { ...base('SessionStart'), source: 'startup' }),
    ask: (prompt) => hook(w, agent, { ...base('UserPromptSubmit'), prompt, turn_id: randomUUID() }),
  };
}

export function claudeSession(w, agent) {
  const id = randomUUID();
  const cwd = workFolder(w, `${agent}-${id.slice(0, 8)}`);
  const transcript = join(w.home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  let parent = null;
  const entry = (fields) => {
    const uuid = randomUUID();
    appendFileSync(transcript, `${JSON.stringify({ parentUuid: parent, isSidechain: false, ...fields, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd, sessionId: id, version: newestVersion(CLAUDE), gitBranch: 'main' })}\n`);
    parent = uuid;
  };
  const typed = (text) => {
    const promptId = randomUUID();
    entry({ promptId, type: 'user', message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human', permissionMode: 'default' });
    return promptId;
  };
  typed('Look around the repo.');
  entry({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content: [{ type: 'text', text: 'Done looking.' }], stop_reason: 'end_turn', usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 3 } } });
  const base = (event) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, permission_mode: 'default' });
  return {
    id, agent, cwd,
    start: () => hook(w, agent, { ...base('SessionStart'), source: 'startup', model: 'claude-haiku-5-5' }),
    ask: (prompt) => hook(w, agent, { ...base('UserPromptSubmit'), prompt, prompt_id: typed(prompt) }),
  };
}

export const shown = (reply) => JSON.stringify(reply.answer ?? reply.text).slice(0, 1500);
