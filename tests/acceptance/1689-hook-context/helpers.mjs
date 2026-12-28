import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_)/;

export const FAKES = {
  claudeCopy: { name: 'velmorant', facts: 'claude-code.facts.json' },
  claudeBare: { name: 'skardlune', facts: 'claude-code.facts.json' },
  codexCopy: { name: 'brintavel', facts: 'codex.facts.json' },
  codexContext: { name: 'oskerane', facts: 'codex.facts.json' },
};
export const ENTRY = 'lint-warns';
export const COMMAND = 'npm run lint';
export const REASON = 'Test entry lint-warns (c0ffee17) says the lint here rewrites files.';
export const NEXT_STEP = 'Read the diff after the lint (c0ffee17).';
export const WORDS = `DeepBuild warns: ${REASON} ${NEXT_STEP} (guard ${ENTRY})`;

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  for (const { name, facts } of Object.values(FAKES)) {
    const shipped = JSON.parse(readFileSync(join(CHECKOUT, 'adapters', facts), 'utf8'));
    writeFileSync(join(folder, `${name}.facts.json`), `${JSON.stringify({ ...shipped, agent: name }, null, 2)}\n`);
    writeFileSync(join(folder, `${name}.parts.mjs`), `export { default } from ${JSON.stringify(pathToFileURL(join(FIXTURES, `${name}.parts.mjs`)).href)};\n`);
  }
  return folder;
}

function rulesFile(root) {
  const rules = JSON.parse(readFileSync(join(CHECKOUT, 'crates/deep-hook/default-rules.json'), 'utf8'));
  rules.entries[ENTRY] = { scope: 'all_repos', match: `run:${COMMAND}`, mode: 'warn', fail_closed: false, reason: REASON, next_step: NEXT_STEP };
  writeFileSync(join(root, 'rules.json'), `${JSON.stringify(rules, null, 2)}\n`);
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
  const home = realpathSync(mkdtempSync('/tmp/d1689c-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  rulesFile(root);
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
  const { ulid } = await import(join(CHECKOUT, 'packages/hub/dist/wire.js'));
  return { home, root, work, env, ulid, stderr: () => stderr };
}

export function hook(hub, agent, event, payload, matched = []) {
  const id = hub.ulid(Date.now());
  const line = `${JSON.stringify({ v: 1, agent, event, seq: String(BigInt(Date.now()) * 1_000_000n), id, pid: process.pid, ppid: process.ppid, matched, payload })}\n`;
  return new Promise((resolve, reject) => {
    const sock = net.connect(join(hub.root, 'hub.sock'));
    let got = '';
    const timer = setTimeout(() => { sock.destroy(); resolve({ ack: null, reply: null, raw: got, timedOut: true }); }, 60_000); // deadline: a hook the hub never answers is read as no reply after 60 s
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

export async function untilCall(hub, agent, id, { shape = 'claude', extra = {} } = {}) {
  const transcript = join(hub.home, `${id}.jsonl`);
  writeFileSync(transcript, '');
  const codex = shape === 'codex' ? { model: 'gpt-test', permission_mode: 'default', turn_id: `turn-${id.slice(0, 8)}` } : {};
  const s = (event, more = {}) => ({ session_id: id, transcript_path: transcript, cwd: hub.work, hook_event_name: event, ...codex, ...extra, ...more });
  await hook(hub, agent, 'SessionStart', s('SessionStart', { source: 'startup' }));
  await hook(hub, agent, 'UserPromptSubmit', s('UserPromptSubmit', { prompt: 'lint the package', prompt_id: `p-${id}` }));
  return hook(hub, agent, 'PreToolUse', s('PreToolUse', { tool_name: 'Bash', tool_input: { command: COMMAND, description: 'Lint the package' }, prompt_id: `p-${id}`, tool_use_id: `toolu_${id.slice(0, 8)}` }), [ENTRY]);
}

export function contextOf(reply) {
  if (!reply || typeof reply !== 'object' || typeof reply.stdout !== 'string' || reply.stdout === '') return undefined;
  try {
    const said = JSON.parse(reply.stdout)?.hookSpecificOutput;
    return said && typeof said === 'object' ? said : undefined;
  } catch { return undefined; }
}
export const warned = (called) => (contextOf(called.reply)?.additionalContext ?? '').split('\n').includes(WORDS);
export const anyWords = (called) => JSON.stringify(called.reply ?? null).includes(REASON);
export const said = (called) => JSON.stringify({ ack: called.ack, reply: called.reply, ...(called.timedOut ? { timedOut: true } : {}) });
