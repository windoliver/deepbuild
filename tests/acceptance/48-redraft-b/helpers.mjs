import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const harness = join(root, 'scripts', 'agent-harness.mjs');
export const BASE = '1de288cb4c27b33e83f75ef854d49caaaff41088';
export const FOUR = ['held-stop/claude', 'idle-wake/claude', 'read-only-job/claude', 'read-only-job/codex'];
export const BASES = ['reported', 'estimated', 'unpriced', 'not captured'];
export const VERDICTS = ['PASS', 'FAIL', 'BLOCKED', 'INVALID', 'INCONCLUSIVE'];
export const STOPS = ['done', 'cost_cap', 'token_cap', 'timeout', 'interrupted', 'blocked'];
const fixture = fileURLToPath(new URL('./fake-agent.cjs', import.meta.url));
const real = (path) => {
  try { return realpathSync(path); } catch { return path; }
};
export { real };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)); // deadline: paces a bounded poll

export async function waitFor(check, ms, what) {
  const end = Date.now() + ms; // deadline: turns a wait that never ends into a failure
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await sleep(100); // deadline: paces a poll the clock above bounds
  }
  throw Error(`gave up waiting ${ms} ms for ${what}`);
}

export function git(...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

function jsonFiles(folder, depth) {
  if (!existsSync(folder)) return [];
  const found = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory() && depth > 0) found.push(...jsonFiles(path, depth - 1));
    else if (entry.isFile() && entry.name.endsWith('.json')) found.push(path);
  }
  return found;
}

export function factsFor(binary) {
  const all = [];
  for (const path of jsonFiles(join(root, 'adapters'), 2)) {
    let facts;
    try { facts = JSON.parse(readFileSync(path, 'utf8')); } catch { continue; }
    if (facts && typeof facts.schema === 'string' && facts.schema.startsWith('adapter.facts@')) all.push({ path, facts });
  }
  const named = all.filter(({ facts }) => facts.process?.binary === binary);
  const chosen = named.length ? named : all.filter(({ facts }) => typeof facts.agent === 'string' && facts.agent.startsWith(binary));
  if (chosen.length !== 1) throw Error(`expected one adapter.facts@1 file under adapters/ for ${binary}, found ${chosen.length}`);
  return chosen[0];
}

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
export function coveredVersion(facts) {
  const listed = Array.isArray(facts.versions) ? facts.versions
    : facts.versions && typeof facts.versions === 'object' ? Object.keys(facts.versions)
      : typeof facts.versions === 'string' ? facts.versions.match(/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/g) ?? [] : [];
  const versions = listed.filter((v) => typeof v === 'string' && SEMVER.test(v));
  if (!versions.length) throw Error('the facts file names no version it covers');
  return versions.at(-1);
}

export function readOnlyArgs(facts) {
  const hits = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (/read.?only/i.test(key) && value && Array.isArray(value.args) && value.args.every((a) => typeof a === 'string')) hits.push(value.args);
      walk(value);
    }
  };
  walk(facts.launch ?? facts);
  if (hits.length !== 1) throw Error(`expected one read-only launch with args in the facts, found ${hits.length}`);
  return hits[0];
}

export function inOrder(argv, wanted) {
  let at = 0;
  for (const arg of argv) if (at < wanted.length && arg === wanted[at]) at++;
  return at === wanted.length;
}

const loginShell = () => [process.env.SHELL, '/bin/zsh', '/bin/bash', '/bin/sh'].find((shell) => shell && existsSync(shell));

const STRIP = /(?:API_KEY|AUTH_TOKEN|OAUTH|SECRET|PASSWORD|CREDENTIAL|^ANTHROPIC_|^OPENAI_|^CLAUDE|^CODEX|^XDG_|^ZDOTDIR$|^BASH_ENV$|^ENV$|^GH_TOKEN$|^GITHUB_TOKEN$|^DEEP_)/;

export function scratch(t, config = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'h48b-')));
  const home = join(dir, 'home');
  const bin = join(dir, 'bin');
  const trip = join(dir, 'trip');
  const state = join(dir, 'state');
  const out = join(dir, 'out');
  for (const folder of [home, join(home, '.claude'), join(home, '.codex'), bin, trip, state, out]) mkdirSync(folder, { recursive: true });
  const versions = { claude: coveredVersion(factsFor('claude').facts), codex: coveredVersion(factsFor('codex').facts) };
  const settings = {};
  for (const agent of ['claude', 'codex']) settings[agent] = { version: versions[agent], ...config[agent] };
  writeFileSync(join(state, 'config.json'), JSON.stringify(settings));
  writeFileSync(join(state, 'log.jsonl'), '');
  const quote = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
  for (const agent of ['claude', 'codex']) {
    copyFileSync(fixture, join(bin, `${agent}.cjs`));
    writeFileSync(join(bin, agent), `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(join(bin, `${agent}.cjs`))} "$@"\n`);
    chmodSync(join(bin, agent), 0o755);
    writeFileSync(join(trip, agent), `#!/bin/sh\necho "tripwire $0" >> ${quote(join(dir, 'tripwire.log'))}\nexit 97\n`);
    chmodSync(join(trip, agent), 0o755);
  }
  const path = [trip, dirname(process.execPath), ...(process.env.PATH ?? '').split(':').filter(Boolean)].join(':');
  for (const profile of ['.zshenv', '.zprofile', '.zshrc', '.bash_profile', '.bashrc', '.profile']) writeFileSync(join(home, profile), `export PATH=${quote(path)}\n`);
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!STRIP.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, PATH: path, SHELL: loginShell(), NO_COLOR: '1', TMPDIR: join(dir, 'tmp') });
  mkdirSync(join(dir, 'tmp'), { recursive: true });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return {
    dir, home, bin, out, env, versions,
    claude: join(bin, 'claude'),
    codex: join(bin, 'codex'),
    agents: () => ['--claude', join(bin, 'claude'), '--codex', join(bin, 'codex'), '--out', out],
    log: () => fakeLog(dir, home),
    tripwire: () => (existsSync(join(dir, 'tripwire.log')) ? readFileSync(join(dir, 'tripwire.log'), 'utf8') : ''),
  };
}

function fakeLog(dir, home) {
  const lines = [];
  for (const file of [join(dir, 'state', 'log.jsonl'), join(home, '.claude', 'deepbuild-fake-log.jsonl'), join(home, '.codex', 'deepbuild-fake-log.jsonl')]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      try { const value = JSON.parse(line); if (value && typeof value === 'object') lines.push(value); } catch {}
    }
  }
  return lines.sort((a, b) => a.at - b.at);
}

export function parseLines(text) {
  const objects = [];
  for (const line of text.split('\n')) {
    try {
      const value = JSON.parse(line);
      if (value && typeof value === 'object' && !Array.isArray(value)) objects.push(value);
    } catch {}
  }
  return objects;
}

export function runHarness(env, args, { timeoutMs = 240000, onSpawn } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [harness, ...args], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    let killed = false;
    const timer = setTimeout(() => { killed = true; child.kill('SIGKILL'); }, timeoutMs); // deadline: a harness that never exits fails the test instead of hanging it
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const lines = parseLines(stdout);
      resolve({
        code, signal, killed, stdout, stderr, lines,
        runs: lines.filter((line) => typeof line.run === 'string' && line.run),
        summary: lines.find((line) => line.summary === true),
        lane: lines.find((line) => line.lane === 'harness budgets'),
        show: () => `exit ${code}${signal ? ` (${signal})` : ''}${killed ? ', killed at the test deadline' : ''}\nstdout:\n${stdout.slice(-6000)}\nstderr:\n${stderr.slice(-3000)}`,
      });
    });
    if (onSpawn) onSpawn(child);
  });
}

export function alive(pid) {
  try { process.kill(Number(pid), 0); return true; } catch (error) { return error.code === 'EPERM'; }
}

export async function allGone(pids) {
  return waitFor(() => pids.every((pid) => !alive(pid)), 5000, `processes ${pids.join(', ')} to be gone`).catch(() => false); // deadline: a stopped process is gone within seconds
}

export function costProblems(run) {
  const problems = [];
  const cost = run.cost;
  if (!cost || typeof cost !== 'object') return [`run ${run.run} printed no cost object`];
  if (!BASES.includes(cost.basis)) problems.push(`cost.basis ${JSON.stringify(cost.basis)} is not one of ${BASES.join(', ')}`);
  const priced = cost.basis === 'reported' || cost.basis === 'estimated';
  if (priced && !(typeof cost.usd === 'number' && Number.isFinite(cost.usd) && cost.usd >= 0)) problems.push(`a ${cost.basis} cost has no usd number`);
  if (!priced && 'usd' in cost) problems.push(`a cost whose basis is ${cost.basis} prints usd ${cost.usd}`);
  if (cost.basis === 'estimated' && !(typeof cost.rateCard === 'string' && cost.rateCard)) problems.push('an estimated cost names no rate card');
  const tokens = run.tokens;
  if (tokens !== 'not captured') {
    if (!tokens || typeof tokens !== 'object') problems.push(`tokens ${JSON.stringify(tokens)} is neither counts nor "not captured"`);
    else for (const key of ['input', 'cached', 'output']) if (!(Number.isInteger(tokens[key]) && tokens[key] >= 0)) problems.push(`tokens.${key} is ${JSON.stringify(tokens[key])}`);
  }
  if (cost.basis === 'not captured') {
    if (tokens !== 'not captured') problems.push('a cost not captured comes with token counts');
    if (run.verdict === 'PASS') problems.push('a run whose usage was not captured passed');
  }
  const cap = run.cap;
  const keys = cap && typeof cap === 'object' ? Object.keys(cap) : [];
  if (keys.length !== 1) problems.push(`cap ${JSON.stringify(cap)} doesn't hold exactly one key`);
  else if (priced && keys[0] !== 'usd') problems.push(`a priced run's cap is ${keys[0]}, not usd`);
  else if (cost.basis === 'unpriced' && keys[0] !== 'tokens') problems.push(`an unpriced run's cap is ${keys[0]}, not tokens`);
  else if (!['usd', 'tokens'].includes(keys[0]) || !(typeof cap[keys[0]] === 'number' && cap[keys[0]] > 0)) problems.push(`cap ${JSON.stringify(cap)} isn't a positive usd or tokens`);
  if (run.stop === 'cost_cap' && keys[0] !== 'usd') problems.push('a cost-cap stop on a run with no usd cap');
  if (run.stop === 'token_cap' && keys[0] !== 'tokens') problems.push('a token-cap stop on a run with no token cap');
  if (!VERDICTS.includes(run.verdict)) problems.push(`verdict ${JSON.stringify(run.verdict)}`);
  if (!STOPS.includes(run.stop)) problems.push(`stop ${JSON.stringify(run.stop)}`);
  if (run.verdict !== 'PASS' && !(typeof run.reason === 'string' && run.reason)) problems.push(`a ${run.verdict} run gives no reason`);
  return problems;
}

export const pair = (line) => `${line.scenario}/${line.agent}`;

export function referenceModels() {
  const design = readFileSync(join(root, 'docs', 'technical-design.md'), 'utf8');
  const paragraph = design.split('\n').find((line) => line.startsWith('**The reference Macs**'));
  if (!paragraph) throw Error('the design has no "The reference Macs" paragraph');
  return [...paragraph.matchAll(/\((Mac\d+,\d+)\)/g)].map((m) => m[1]);
}

const quiet = (command, args) => {
  try { return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 }); } catch { return ''; } // deadline: a stuck system query reads as unknown
};

export function machineProblems(machine) {
  const problems = [];
  if (!machine || typeof machine !== 'object') return ['the lane line has no machine'];
  if (typeof machine.reference !== 'boolean') problems.push('machine.reference is not a boolean');
  if (process.platform !== 'darwin') {
    if (machine.reference !== false) problems.push(`a ${process.platform} host read as a reference Mac`);
  } else {
    const model = quiet('sysctl', ['-n', 'hw.model']).trim();
    if (machine.model !== model) problems.push(`machine.model ${JSON.stringify(machine.model)} is not this Mac's ${model}`);
    if (machine.reference === true) {
      if (!referenceModels().includes(model)) problems.push(`${model} read as a reference Mac, which the design doesn't list`);
      if (!/AC Power/.test(quiet('pmset', ['-g', 'batt']))) problems.push('read as a reference run off mains power');
      if (/lowpowermode\s+1/.test(quiet('pmset', ['-g']))) problems.push('read as a reference run with Low Power Mode on');
    }
  }
  if (machine.reference === false && !(typeof machine.why === 'string' && machine.why)) problems.push('machine.reference is false with no why');
  return problems;
}

export function expectedStatuses(lane) {
  if (!lane.machine?.reference) return ['INCONCLUSIVE'];
  if (Array.isArray(lane.over) && lane.over.length) return ['FAIL'];
  return lane.base === null ? ['INITIAL'] : ['PASS', 'FAIL'];
}

export const budgetsFile = () => join(root, 'benchmarks', 'budgets.json');

export function scaledBudgets(dir, limits) {
  const budgets = JSON.parse(readFileSync(budgetsFile(), 'utf8'));
  budgets.harness = { ...budgets.harness, limits };
  const file = join(dir, 'scaled-budgets.json');
  writeFileSync(file, JSON.stringify(budgets, null, 2));
  return file;
}

export const repoPath = (path) => {
  const rel = relative(root, real(path));
  return rel.startsWith('..') ? null : rel;
};
