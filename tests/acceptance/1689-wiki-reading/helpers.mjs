import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const PARTS = pathToFileURL(fileURLToPath(new URL('./fixtures/claude.parts.mjs', import.meta.url))).href;
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_|PI_)/;
const SYSTEM_PATH = '/usr/bin:/bin:/usr/sbin:/sbin';

export const READER = 'velmorant';
export const SILENT = 'skardlune';
export const SESSIONS = {
  [SILENT]: { id: '11111111-1689-4a00-8000-000000000001', repo: 'work-s', direction: 'make clean-s1689' },
  'claude-code': { id: '22222222-1689-4a00-8000-000000000002', repo: 'work-c', direction: 'make clean-c1689' },
  [READER]: { id: '33333333-1689-4a00-8000-000000000003', repo: 'work-v', direction: 'make clean-v1689' },
};
const HOMES = { 'claude-code': '.claude', [READER]: `.${READER}`, [SILENT]: `.${SILENT}` };

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  const claude = JSON.parse(readFileSync(join(CHECKOUT, 'adapters', 'claude-code.facts.json'), 'utf8'));
  const reader = { ...claude, agent: READER, transcripts: { ...claude.transcripts, home: [`~/${HOMES[READER]}`] } };
  const { signIn, process: own, ...rest } = claude;
  const silent = { ...rest, agent: SILENT, transcripts: { ...claude.transcripts, home: [`~/${HOMES[SILENT]}`] } };
  for (const facts of [reader, silent]) {
    writeFileSync(join(folder, `${facts.agent}.facts.json`), `${JSON.stringify(facts, null, 2)}\n`);
    writeFileSync(join(folder, `${facts.agent}.parts.mjs`), `export { default } from ${JSON.stringify(PARTS)};\n`);
  }
  return folder;
}

function gitRepo(dir, home) {
  mkdirSync(dir, { recursive: true });
  const git = (args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: dir, encoding: 'utf8',
    env: { PATH: SYSTEM_PATH, HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ name: `shop-${dir.slice(-1)}`, version: '1.0.0' }, null, 2)}\n`);
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
}

function transcript(home, agent) {
  const { id, repo, direction } = SESSIONS[agent];
  const cwd = join(home, repo);
  gitRepo(cwd, home);
  const folder = join(home, HOMES[agent], 'projects', cwd.replace(/[^0-9A-Za-z]/g, '-'));
  mkdirSync(folder, { recursive: true });
  const line = (n, role, content) => JSON.stringify({ type: role, uuid: `${id.slice(0, 8)}-0000-4000-8000-00000000000${n}`, sessionId: id, cwd, timestamp: '2026-11-30T10:00:0' + n + '.000Z', message: { role, content } });
  writeFileSync(join(folder, `${id}.jsonl`), `${[
    line(1, 'user', `rejected: \`${direction}\`. Clean the build another way.`),
    line(2, 'assistant', [{ type: 'text', text: 'Understood.' }]),
  ].join('\n')}\n`);
  return cwd;
}

export async function startHub(t) {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI.replace(CHECKOUT, '<checkout>/')} is not built; run npm run build --workspaces`);
  const home = realpathSync(mkdtempSync('/tmp/d1689w-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const repos = Object.fromEntries(Object.keys(SESSIONS).map((agent) => [agent, transcript(home, agent)]));
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, PATH: SYSTEM_PATH, DEEP_HUB_TEST_FACTS: factsFolder(home) });
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      process.kill(child.pid, 'SIGTERM');
      const timer = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) process.kill(child.pid, 'SIGKILL'); }, 30_000); // deadline: a hub that ignores SIGTERM for 30 s is killed so the lane ends
      await exited;
      clearTimeout(timer);
    }
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const ready = await Promise.race([
    new Promise((resolve) => child.stdout.once('data', () => resolve(true))),
    exited.then(() => false),
    new Promise((resolve) => setTimeout(() => resolve(false), 30_000).unref()), // deadline: a hub not ready in 30 s is BLOCKED, not waited on
  ]);
  if (!ready) throw Error(`BLOCKED: the hub did not start: ${stderr.replaceAll(CHECKOUT, '<checkout>/').replaceAll(home, '<home>').slice(-1500)}`);
  child.stdout.resume();
  return { home, root, repos, stderr: () => stderr.replaceAll(home, '<home>') };
}

export function control(hub, method, params = {}) {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(join(hub.root, 'hub.sock'));
    let buffer = '';
    let step = 0;
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`the hub did not answer ${method} in 300 s`)); }, 300_000); // deadline: a control call the hub never answers fails after 300 s
    sock.setEncoding('utf8');
    sock.on('data', (chunk) => {
      buffer += chunk;
      let i;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const reply = JSON.parse(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`); }
        else if (step === 1 && reply.role !== undefined) { step = 2; sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`); }
        else if (reply.id === 1) { clearTimeout(timer); sock.destroy(); resolve(reply); }
      }
    });
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('close', () => { clearTimeout(timer); reject(Error(`the hub closed the connection before it answered ${method}`)); });
  });
}

export function config(hub) {
  try { return JSON.parse(readFileSync(join(hub.root, 'config.json'), 'utf8')); } catch { return undefined; }
}

export async function until(read, seconds) {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > end) return undefined;
    await new Promise((resolve) => setTimeout(resolve, 250)); // deadline: one poll step; the loop itself ends at its own bound
  }
}

export async function rejected(hub) {
  const reply = await control(hub, 'memory.list');
  return JSON.stringify(reply.result?.rejected ?? reply.error ?? null);
}
