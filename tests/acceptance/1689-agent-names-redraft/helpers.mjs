import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const SHIPPED = ['claude-code', 'codex', 'pi', 'paseo'];

export const FAKES = { claude: 'zorvanthic', codex: 'velmontrix', unresumable: 'quorvelline' };
export const QUESTION = 'still going?';

const ASK_SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_)/;

const shippedFacts = (agent) => JSON.parse(readFileSync(join(CHECKOUT, 'adapters', `${agent}.facts.json`), 'utf8'));

function fake(folder, name, from, parts, withoutResume = false) {
  const facts = { ...shippedFacts(from), agent: name };
  if (withoutResume && facts.launch && typeof facts.launch === 'object') {
    facts.launch = { ...facts.launch };
    delete facts.launch.resume;
  }
  writeFileSync(join(folder, `${name}.facts.json`), `${JSON.stringify(facts, null, 2)}\n`);
  writeFileSync(join(folder, `${name}.parts.mjs`), `export { default } from ${JSON.stringify(pathToFileURL(join(FIXTURES, parts)).href)};\n`);
}

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const agent of SHIPPED) copyFileSync(join(CHECKOUT, 'adapters', `${agent}.facts.json`), join(folder, `${agent}.facts.json`));
  fake(folder, FAKES.claude, 'claude-code', 'claude.parts.mjs');
  fake(folder, FAKES.codex, 'codex', 'codex.parts.mjs');
  fake(folder, FAKES.unresumable, 'claude-code', 'claude.parts.mjs', true);
  return folder;
}

function gitRepo(dir, home) {
  mkdirSync(dir, { recursive: true });
  const git = (args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: dir, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ name: 'shop', version: '1.0.0', scripts: { lint: 'node -e 0' } }, null, 2)}\n`);
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
}

export async function startHub(t) {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI.replace(CHECKOUT, '<checkout>/')} is not built; run npm run build --workspaces`);
  const home = realpathSync(mkdtempSync('/tmp/d1689r-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: ASK_SETTINGS }, null, 2)}\n`);
  const work = join(home, 'work');
  gitRepo(work, home);
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, DEEP_HUB_TEST_FACTS: factsFolder(home) });
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      process.kill(child.pid, 'SIGTERM');
      const timer = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) process.kill(child.pid, 'SIGKILL'); }, 30_000); // deadline: a hub that ignores SIGTERM for 30 s is killed so the lane's cap is never spent on teardown
      await exited;
      clearTimeout(timer);
    }
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const ready = await Promise.race([
    new Promise((resolve) => child.stdout.once('data', () => resolve(true))),
    exited.then(() => false),
    new Promise((resolve) => setTimeout(() => resolve(false), 30_000).unref()), // deadline: a hub that says nothing in 30 s did not start, which is BLOCKED
  ]);
  if (!ready) throw Error(`BLOCKED: the hub did not start: ${stderr.replaceAll(CHECKOUT, '<checkout>/').replaceAll(home, '<home>').slice(-1500)}`);
  child.stdout.resume();
  const { ulid } = await import(join(CHECKOUT, 'packages/hub/dist/wire.js'));
  return { home, root, work, env, ulid, stderr: () => stderr };
}

export function hook(hub, agent, event, payload) {
  const id = hub.ulid(Date.now());
  const line = `${JSON.stringify({ v: 1, agent, event, seq: String(BigInt(Date.now()) * 1_000_000n), id, pid: process.pid, ppid: process.ppid, matched: [], payload })}\n`;
  return new Promise((resolve, reject) => {
    const sock = net.connect(join(hub.root, 'hub.sock'));
    let got = '';
    const timer = setTimeout(() => { sock.destroy(); resolve({ ack: null, reply: null, raw: got, timedOut: true }); }, 60_000); // deadline: a hook the hub leaves unanswered for 60 s is read as unanswered
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      got += d;
      if (got.split('\n').length === 2) sock.write(line);
    });
    sock.on('close', () => {
      clearTimeout(timer);
      const lines = got.split('\n').filter(Boolean);
      const parse = (raw) => { try { return JSON.parse(raw); } catch { return raw; } };
      resolve({ ack: lines[1] === undefined ? null : parse(lines[1]), reply: lines[2] === undefined ? null : parse(lines[2]), raw: got });
    });
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
  });
}

function transcriptWhereClaudeCodeKeepsIt(hub, id) {
  const folder = join(hub.home, '.claude', 'projects', hub.work.replace(/[^A-Za-z0-9]/g, '-'));
  mkdirSync(folder, { recursive: true });
  const transcript = join(folder, `${id}.jsonl`);
  writeFileSync(transcript, '');
  return transcript;
}

function transcriptOutsideEveryHome(hub, id) {
  const transcript = join(hub.home, `${id}.jsonl`);
  writeFileSync(transcript, '');
  return transcript;
}

function personTyped(transcript, id, cwd, text) {
  const promptId = randomUUID();
  const entry = {
    parentUuid: null, isSidechain: false, uuid: randomUUID(), timestamp: new Date().toISOString(), sessionId: id, cwd, userType: 'external', entrypoint: 'cli',
    promptId, type: 'user', message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human',
  };
  writeFileSync(transcript, `${JSON.stringify(entry)}\n`, { flag: 'a' });
  return promptId;
}

export function claudeShaped(hub, agent) {
  const id = randomUUID();
  const transcript = transcriptWhereClaudeCodeKeepsIt(hub, id);
  const base = (event) => ({ session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, permission_mode: 'default' });
  return {
    id, agent,
    start: () => hook(hub, agent, 'SessionStart', { ...base('SessionStart'), source: 'startup', model: 'claude-haiku-5-5' }),
    ask: (text) => hook(hub, agent, 'UserPromptSubmit', { ...base('UserPromptSubmit'), prompt_id: personTyped(transcript, id, hub.work, text), prompt: text }),
  };
}

export function codexShaped(hub, agent, { placed = false } = {}) {
  const id = randomUUID();
  const transcript = placed ? transcriptWhereClaudeCodeKeepsIt(hub, id) : transcriptOutsideEveryHome(hub, id);
  const base = (event) => ({ session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, model: 'gpt-reserve', permission_mode: 'bypassPermissions' });
  return {
    id, agent,
    start: () => hook(hub, agent, 'SessionStart', { ...base('SessionStart'), source: 'startup' }),
    ask: (text) => hook(hub, agent, 'UserPromptSubmit', { ...base('UserPromptSubmit'), turn_id: randomUUID(), ...(placed ? { prompt_id: personTyped(transcript, id, hub.work, text) } : {}), prompt: text }),
  };
}

const strings = (value) => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : []);

export function replyText(fired) {
  const reply = fired.reply;
  if (!reply || typeof reply !== 'object') return '';
  const out = [];
  for (const part of [reply.stdout, reply.stderr]) {
    if (typeof part !== 'string' || part === '') continue;
    try { out.push(...strings(JSON.parse(part))); } catch { out.push(part); }
  }
  return out.join('\n');
}

export const workLine = (fired, session) => replyText(fired).split('\n').find((line) => line.includes(`deep://sessions/${session}`));

export const hubSaid = (hub) => hub.stderr().replaceAll(CHECKOUT, '<checkout>/').replaceAll(hub.home, '<home>').slice(-1500);

export const said = (fired) => JSON.stringify({ ack: fired.ack, reply: fired.reply, timedOut: fired.timedOut === true });
