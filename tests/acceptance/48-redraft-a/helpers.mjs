import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, watch, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const BASE = '1de288cb4c27b33e83f75ef854d49caaaff41088';
export const HARNESS = 'scripts/agent-harness.mjs';
export const SESSIONS = [['held-stop', 'claude'], ['idle-wake', 'claude'], ['read-only-job', 'claude'], ['read-only-job', 'codex']];
const FIXTURE = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));

export const real = (path) => { try { return realpathSync(path); } catch { return resolve(path); } };
export const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const quote = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;

export function factsFor(agent) {
  const folder = join(root, 'adapters');
  for (const name of readdirSync(folder).filter((file) => file.endsWith('.facts.json')).sort()) {
    const facts = readJson(join(folder, name));
    if (facts.agent === agent && facts.launch?.readOnlyJob?.args) return { path: join(folder, name), relative: `adapters/${name}`, facts };
  }
  throw Error(`no facts file under adapters/ gives ${agent} a read-only launch`);
}

export function referenceModels() {
  const design = readFileSync(join(root, 'docs', 'technical-design.md'), 'utf8');
  const line = design.split('\n').find((text) => text.startsWith('**The reference Macs**'));
  if (!line) throw Error('the design has no paragraph naming the reference Macs');
  return [...line.matchAll(/\((Mac\d+,\d+)\)/g)].map(([, model]) => model);
}

export function hardwareModel() {
  try { return execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null; } catch { return null; }
}

export function scratch() {
  const dir = real(mkdtempSync(join(tmpdir(), 'h48a-')));
  const home = join(dir, 'home');
  const trip = join(dir, 'trip');
  const out = join(dir, 'out');
  for (const folder of [home, join(home, '.claude'), join(home, '.codex'), join(home, '.config'), trip, out]) mkdirSync(folder, { recursive: true });
  const tripLog = join(dir, 'trip.log');
  for (const name of ['claude', 'codex', 'npx', 'bunx']) {
    writeFileSync(join(trip, name), `#!/bin/sh\nprintf '%s\\n' "${name} $*" >> ${quote(tripLog)}\necho 'tripwire: a real agent was reached' >&2\nexit 97\n`);
    chmodSync(join(trip, name), 0o755);
  }
  const shell = join(trip, 'login-shell');
  writeFileSync(shell, `#!/bin/sh\nPATH=${quote(trip)}:"$PATH"; export PATH\nwhile [ $# -gt 0 ]; do\n  case "$1" in\n    -c|-*c) shift; exec /bin/sh -c "$@";;\n    -*) shift;;\n    *) break;;\n  esac\ndone\nexec /bin/sh "$@"\n`);
  chmodSync(shell, 0o755);
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/API_KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|AUTH|COOKIE|SESSION/i.test(key)) continue;
    if (/^(?:ANTHROPIC_|OPENAI_|CLAUDE|CODEX_|DEEP_HARNESS_|AWS_|GOOGLE_|VERTEX|BEDROCK)/i.test(key)) continue;
    env[key] = value;
  }
  Object.assign(env, { HOME: home, CLAUDE_CONFIG_DIR: join(home, '.claude'), CODEX_HOME: join(home, '.codex'), XDG_CONFIG_HOME: join(home, '.config'), SHELL: shell, PATH: `${trip}:${process.env.PATH ?? '/usr/bin:/bin'}` });
  return { dir, home, trip, out, env, tripped: () => (existsSync(tripLog) ? readFileSync(tripLog, 'utf8').split('\n').filter(Boolean) : []) };
}

export function fakeAgent(space, agent, overrides = {}) {
  const { facts } = factsFor(agent);
  const folder = join(space.dir, `fake-${agent}-${Math.random().toString(36).slice(2, 8)}`);
  mkdirSync(folder, { recursive: true });
  const log = join(folder, 'calls.jsonl');
  const base = agent === 'claude'
    ? {
      model: claudeModel(facts),
      usage: { input_tokens: 1000, cache_creation_input_tokens: 200, cache_read_input_tokens: 300, output_tokens: 40 },
      lastUsage: { input_tokens: 1300, cache_creation_input_tokens: 0, cache_read_input_tokens: 1500, output_tokens: 10 },
      costPerMessage: 0.004,
      jobCost: 0.0123,
      continuationCap: facts.continuation?.cap ?? 8,
    }
    : { model: codexModel(facts), usage: { input_tokens: 5000, cached_input_tokens: 3000, output_tokens: 120, reasoning_output_tokens: 20 } };
  const config = { agent, version: facts.versions.at(-1), log, ...base, ...overrides };
  const configPath = join(folder, 'config.json');
  writeFileSync(configPath, JSON.stringify(config));
  writeFileSync(log, '');
  const bin = join(folder, 'bin', agent);
  mkdirSync(dirname(bin), { recursive: true });
  writeFileSync(bin, `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(FIXTURE)} ${quote(configPath)} "$@"\n`);
  chmodSync(bin, 0o755);
  const entries = () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  return { bin, log, config, entries, starts: () => entries().filter((entry) => entry.session), launches: () => entries().filter((entry) => Array.isArray(entry.argv) && !isQuery(agent, entry.argv)) };
}

const isQuery = (agent, argv) => argv.includes('--version') || argv.includes('-v') || argv.includes('-V') || (agent === 'claude' ? argv[0] === 'auth' : argv[0] === 'login');

function claudeModel(facts) {
  const args = facts.launch.readOnlyJob.args;
  const family = args[args.indexOf('--model') + 1];
  return Object.entries(facts.modelFamily?.families ?? {}).find(([, name]) => name === family)?.[0] ?? `claude-${family}`;
}

function codexModel(facts) {
  const args = facts.launch.readOnlyJob.args;
  const at = args.findIndex((arg) => arg === '-m' || arg === '--model');
  return at >= 0 ? args[at + 1] : Object.keys(facts.modelFamily?.families ?? {})[0];
}

export function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}

export function harness(args, space, { deadlineMs = 300_000, interrupt } = {}) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(root, HARNESS), ...args], { cwd: root, env: space.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', timedOut = false, sent = false, watcher = null;
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    const deadline = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, deadlineMs); // deadline: a hung harness fails the test instead of hanging the suite
    if (interrupt) {
      const check = () => {
        if (sent) return;
        let entries = [];
        try { entries = interrupt.agent.entries(); } catch { return; }
        if (interrupt.when(entries)) { sent = true; child.kill('SIGTERM'); }
      };
      watcher = watch(dirname(interrupt.agent.log), check);
      check();
    }
    child.on('close', (code, signal) => {
      clearTimeout(deadline);
      watcher?.close();
      const lines = stdout.split('\n').map((line) => { try { const value = JSON.parse(line); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; } catch { return null; } }).filter(Boolean);
      done({ code, signal, stdout, stderr, timedOut, interrupted: sent, lines, runs: lines.filter((line) => typeof line.run === 'string' && line.run), lanes: lines.filter((line) => line.lane === 'harness budgets'), summary: lines.find((line) => line.summary === true) });
    });
  });
}

export const show = (result) => `exit ${result.code}${result.signal ? ` (${result.signal})` : ''}${result.timedOut ? ', past the test deadline' : ''}\nstdout:\n${result.stdout.slice(-4000)}\nstderr:\n${result.stderr.slice(-4000)}`;

export function isSubsequence(needle, haystack) {
  let at = 0;
  for (const item of haystack) if (at < needle.length && item === needle[at]) at += 1;
  return at === needle.length;
}

export function inside(path, folder) {
  const a = real(path), b = real(folder);
  return a === b || a.startsWith(`${b}/`) || real(dirname(path)) === b || real(dirname(path)).startsWith(`${b}/`);
}

export function budgetsCopy(space, limits) {
  const budgets = readJson(join(root, 'benchmarks', 'budgets.json'));
  budgets.harness = { ...budgets.harness, limits: { ...budgets.harness?.limits, ...limits } };
  const path = join(space.dir, 'budgets.json');
  writeFileSync(path, JSON.stringify(budgets, null, 2));
  return path;
}

export function repoFilesIn(settingsPath) {
  const settings = readJson(settingsPath);
  const commands = [settings.statusLine?.command, ...Object.values(settings.hooks ?? {}).flat().flatMap((group) => (group?.hooks ?? []).map((hook) => hook?.command))].filter((command) => typeof command === 'string');
  const found = new Set();
  for (const command of commands) {
    for (const raw of command.split(/[\s'"=]+/)) {
      if (!raw) continue;
      const path = raw.startsWith('/') ? raw : join(root, raw);
      const rel = relative(root, real(path));
      if (rel && !rel.startsWith('..') && existsSync(path) && !rel.startsWith('node_modules/') && isFile(path)) found.add(rel);
    }
  }
  return [...found];
}

const isFile = (path) => { try { readdirSync(path); return false; } catch (error) { return error.code === 'ENOTDIR'; } };

export const pairs = (list) => list.map((item) => `${item.scenario}/${item.agent}`).sort();
export const SESSION_PAIRS = SESSIONS.map(([scenario, agent]) => `${scenario}/${agent}`).sort();

export function machineVerdict(assert, lane) {
  const models = referenceModels();
  const model = hardwareModel();
  assert.ok(lane.machine && typeof lane.machine === 'object', 'the lane names the machine it ran on');
  assert.equal(lane.machine.model ?? null, model, 'the lane reads this machine\'s model');
  if (!models.includes(model)) assert.equal(lane.machine.reference, false, `${model} is none of the design's reference Macs (${models.join(', ')})`);
  if (lane.machine.reference === true) assert.ok(models.includes(lane.machine.model), 'a reference machine is one the design names');
  else assert.ok(typeof lane.machine.why === 'string' && lane.machine.why.length > 0, 'a machine off the reference Macs says why');
  return lane.machine.reference === true;
}
