import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const harnessEntry = resolve(repoRoot, process.env.HARNESS_48_ENTRY ?? 'scripts/agent-harness.mjs');
export const baseWithoutHarness = '1de288cb4c27b33e83f75ef854d49caaaff41088';
export const scriptedSessions = [
  { scenario: 'held-stop', agent: 'claude' },
  { scenario: 'idle-wake', agent: 'claude' },
  { scenario: 'read-only-job', agent: 'claude' },
  { scenario: 'read-only-job', agent: 'codex' },
];

const referenceModels = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];

function read(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  return result.status === 0 ? result.stdout : '';
}

export function referenceMacProblem() {
  if (process.platform !== 'darwin') return `this machine runs ${process.platform}, not macOS`;
  const model = read('/usr/sbin/sysctl', ['-n', 'hw.model']).trim();
  if (!referenceModels.includes(model)) return `model ${model || 'unknown'} is none of the reference Macs (${referenceModels.join(', ')})`;
  if (!/'AC Power'/.test(read('/usr/bin/pmset', ['-g', 'batt']))) return 'the Mac is not on mains power';
  if (!/^\s*lowpowermode\s+0\s*$/m.test(read('/usr/bin/pmset', ['-g']))) return 'Low Power Mode is on or unreadable';
  const thermal = read('/usr/bin/pmset', ['-g', 'therm']);
  if (!/No thermal warning level has been recorded/.test(thermal) || /CPU_Speed_Limit\s*=\s*(?!100\b)\d+/.test(thermal)) return 'the thermal state is not nominal';
  return null;
}

function factsVersion(file) {
  const versions = JSON.parse(readFileSync(join(repoRoot, 'adapters', file), 'utf8')).versions;
  return versions[versions.length - 1];
}

function installAgent(root, name, source, behavior) {
  const folder = join(root, 'agents', name);
  mkdirSync(folder, { recursive: true });
  const program = join(folder, name);
  writeFileSync(program, `#!${process.execPath}\n${readFileSync(join(dirname(fileURLToPath(import.meta.url)), source), 'utf8')}`);
  chmodSync(program, 0o755);
  writeFileSync(join(folder, 'behavior.json'), JSON.stringify(behavior));
  return program;
}

function installTripwires(root) {
  const folder = join(root, 'tripwires');
  mkdirSync(folder, { recursive: true });
  const marker = join(root, 'tripwire-fired');
  for (const name of ['claude', 'codex']) {
    const file = join(folder, name);
    writeFileSync(file, `#!/bin/sh\necho "${name} $*" >> '${marker}'\necho "a real ${name} was reached" >&2\nexit 97\n`);
    chmodSync(file, 0o755);
  }
  return { folder, marker };
}

function writeBudgets(root, limits) {
  const repoBudgets = JSON.parse(readFileSync(join(repoRoot, 'benchmarks/budgets.json'), 'utf8'));
  const file = join(root, 'budgets.json');
  writeFileSync(file, JSON.stringify({ ...repoBudgets, harness: { limits, margin: 0.5, initialReason: 'Issue #48 scaled budgets for a fake run: the merge base has no harness.' } }, null, 2));
  return file;
}

export function makeWorld({ delayMs = {}, limits } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'h48g-')));
  const home = join(root, 'home');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(join(home, '.codex'), { recursive: true });
  writeFileSync(join(home, '.claude.json'), '{}\n');
  writeFileSync(join(home, '.claude', '.credentials.json'), '{}\n');
  writeFileSync(join(home, '.codex', 'auth.json'), '{}\n');
  const delays = { turn: 0, claudeJob: 0, codexJob: 0, ...delayMs };
  const claude = installAgent(root, 'claude', 'fake-claude.cjs', { version: factsVersion('claude-code.facts.json'), delayMs: { turn: delays.turn, job: delays.claudeJob } });
  const codex = installAgent(root, 'codex', 'fake-codex.cjs', { version: factsVersion('codex.facts.json'), delayMs: { job: delays.codexJob } });
  const tripwires = installTripwires(root);
  const tmp = join(root, 'tmp');
  mkdirSync(tmp);
  const env = {
    HOME: home,
    USER: 'tester',
    LOGNAME: 'tester',
    SHELL: '/bin/sh',
    LANG: 'en_US.UTF-8',
    TMPDIR: tmp,
    CLAUDE_CONFIG_DIR: join(home, '.claude'),
    CODEX_HOME: join(home, '.codex'),
    PATH: [tripwires.folder, dirname(process.execPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
  };
  return {
    root,
    claude,
    codex,
    env,
    out: join(root, 'out'),
    tripwireMarker: tripwires.marker,
    budgets: limits ? writeBudgets(root, limits) : undefined,
  };
}

export function runLane(world, { base, changed = ['scripts/agent-harness.mjs'], timeoutMs }) {
  const args = [harnessEntry, 'budgets', ...(base ? ['--base', base] : []), ...changed.flatMap((path) => ['--changed', path]), ...(world.budgets ? ['--budgets', world.budgets] : []), '--claude', world.claude, '--codex', world.codex, '--out', world.out];
  return new Promise((done, failed) => {
    const child = spawn(process.execPath, args, { cwd: repoRoot, env: world.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    // deadline: a lane that hangs past its bound turns into a failure instead of a stuck suite
    const bound = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.on('error', failed);
    child.on('close', (code, signal) => {
      clearTimeout(bound);
      const objects = stdout.split('\n').flatMap((line) => {
        try {
          const value = JSON.parse(line);
          return value && typeof value === 'object' && !Array.isArray(value) ? [value] : [];
        } catch {
          return [];
        }
      });
      done({
        code,
        signal,
        stderr,
        lanes: objects.filter((o) => o.lane === 'harness budgets'),
        runs: objects.filter((o) => typeof o.run === 'string' && o.run.length > 0),
        tripwireFired: existsSync(world.tripwireMarker) ? readFileSync(world.tripwireMarker, 'utf8') : '',
      });
    });
  });
}
