import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const ADAPTERS_ENTRY = join(CHECKOUT, 'packages/adapters/dist/unchecked.js');

export const FAKES = { pi: 'velmarook', paseo: 'ostrevaine' };
const SHIPPED_FACTS = ['claude-code', 'codex', 'pi', 'paseo'];
const ASK_SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_)/;

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const agent of SHIPPED_FACTS) copyFileSync(join(CHECKOUT, 'adapters', `${agent}.facts.json`), join(folder, `${agent}.facts.json`));
  for (const [model, fake] of Object.entries(FAKES)) {
    const facts = JSON.parse(readFileSync(join(CHECKOUT, 'adapters', `${model}.facts.json`), 'utf8'));
    writeFileSync(join(folder, `${fake}.facts.json`), `${JSON.stringify({ ...facts, agent: fake }, null, 2)}\n`);
    writeFileSync(join(folder, `${fake}.parts.mjs`), [
      `import { shipped } from ${JSON.stringify(pathToFileURL(ADAPTERS_ENTRY).href)};`,
      `const model = shipped().get(${JSON.stringify(model)});`,
      'export default { caps: { ...model.caps }, unsupported: model.unsupported, doctor: () => [] };',
      '',
    ].join('\n'));
  }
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
  if (!existsSync(ADAPTERS_ENTRY)) throw Error(`BLOCKED: ${ADAPTERS_ENTRY.replace(CHECKOUT, '<checkout>/')} is not built; run npm run build --workspaces`);
  const home = realpathSync(mkdtempSync('/tmp/d1689s-'));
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
  const open = new Set();
  t.after(async () => {
    for (const sock of open) sock.destroy();
    if (child.exitCode === null && child.signalCode === null) {
      process.kill(child.pid, 'SIGTERM');
      const timer = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) process.kill(child.pid, 'SIGKILL'); }, 30_000); // deadline: a hub that ignores SIGTERM is killed so the lane ends
      await exited;
      clearTimeout(timer);
    }
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const ready = await Promise.race([
    new Promise((resolve) => child.stdout.once('data', () => resolve(true))),
    exited.then(() => false),
    new Promise((resolve) => setTimeout(() => resolve(false), 30_000).unref()), // deadline: a hub that never says it is up is BLOCKED, not waited on
  ]);
  if (!ready) throw Error(`BLOCKED: the hub did not start: ${stderr.replaceAll(CHECKOUT, '<checkout>/').replaceAll(home, '<home>').slice(-1500)}`);
  child.stdout.resume();
  return { home, root, work, open };
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function ulid() {
  let time = Date.now();
  let head = '';
  for (let i = 0; i < 10; i++) {
    head = CROCKFORD[time % 32] + head;
    time = Math.floor(time / 32);
  }
  return head + [...randomBytes(16)].map((b) => CROCKFORD[b % 32]).join('');
}
let lastSeq = 0n;
function nextSeq() {
  const now = BigInt(Date.now()) * 1_000_000n;
  lastSeq = now > lastSeq ? now : lastSeq + 1n;
  return lastSeq.toString();
}
const parse = (raw) => { try { return JSON.parse(raw); } catch { return raw; } };

export function hook(hub, agent, event, payload, { untilAck = false } = {}) {
  const request = `${JSON.stringify({ v: 1, agent, event, seq: nextSeq(), id: ulid(), pid: process.pid, ppid: process.ppid, matched: [], payload })}\n`;
  const sentAt = Date.now();
  return new Promise((resolve, reject) => {
    const sock = net.connect(join(hub.root, 'hub.sock'));
    hub.open.add(sock);
    const lines = [];
    let buffer = '';
    let settled = false;
    let timer;
    const finish = (timedOut) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ agent, event, sentAt, timedOut, ack: lines[1] === undefined ? null : parse(lines[1]), reply: lines[2] === undefined ? null : parse(lines[2]) });
    };
    timer = setTimeout(() => { finish(true); sock.destroy(); }, 60_000); // deadline: a hook the hub never answers reads as unanswered instead of hanging the lane
    sock.setEncoding('utf8');
    sock.on('data', (d) => {
      buffer += d;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        lines.push(buffer.slice(0, at));
        buffer = buffer.slice(at + 1);
        if (lines.length === 1) sock.write(request);
        if (lines.length === 2 && untilAck) finish(false);
      }
    });
    sock.on('close', () => { hub.open.delete(sock); finish(false); });
    sock.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
  });
}

export function claudeSession(hub, id) {
  const transcript = join(hub.home, `${id}.jsonl`);
  writeFileSync(transcript, '');
  return (event, extra = {}, options = {}) => hook(hub, 'claude-code', event, { session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, ...extra }, options);
}

export function piSession(hub, agent, id) {
  return (event, extra = {}, options = {}) => hook(hub, agent, event, { hook_event_name: event, session_id: id, cwd: hub.work, ...extra }, options);
}

export function paseoSession(hub, agent, id) {
  const tag = id.slice(0, 8);
  return (event, extra = {}, options = {}) => hook(hub, agent, event, { hook_event_name: event, session_id: id, cwd: hub.work, provider: 'copilot', paseo_agent: `agent-${tag}`, bind: `bind-${tag}`, ...extra }, options);
}

export const held = (r) => r.ack !== null && typeof r.ack === 'object' && r.ack.error === undefined && typeof r.ack.hold_until_ms === 'number' && r.ack.hold_until_ms > r.sentAt;
export const unheld = (r) => r.ack !== null && typeof r.ack === 'object' && r.ack.error === undefined && r.ack.hold_until_ms === null;
export const said = (r) => JSON.stringify({ agent: r.agent, event: r.event, timedOut: r.timedOut, ack: r.ack, reply: r.reply });
