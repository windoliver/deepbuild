import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeMachine } from '../../../scripts/benchmark.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const repo = resolve(here, '../../..');
export const harnessEntry = resolve(repo, process.env.HARNESS_ENTRY ?? 'scripts/agent-harness.mjs');
export const baseWithoutHarness = '1de288cb4c27b33e83f75ef854d49caaaff41088';
export const touchedPath = 'scripts/agent-harness.mjs';
export const pairs = [
  { scenario: 'held-stop', agent: 'claude' },
  { scenario: 'idle-wake', agent: 'claude' },
  { scenario: 'read-only-job', agent: 'claude' },
  { scenario: 'read-only-job', agent: 'codex' },
];

export function referenceMacReading() {
  const judged = judgeMachine();
  return { on: judged.status === 'PASS', reason: judged.reason ?? 'this machine is a reference Mac' };
}

const secretName = /KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|ANTHROPIC|OPENAI|CLAUDE|CODEX|AWS_|GH_|GITHUB/i;

export function makeWorld(delayMs) {
  const root = mkdtempSync(join(tmpdir(), 'h48d-'));
  const folders = Object.fromEntries(['home', 'claude-config', 'codex-home', 'bin', 'tripwire', 'out'].map((name) => [name, join(root, name)]));
  for (const folder of Object.values(folders)) mkdirSync(folder, { recursive: true });
  const log = join(root, 'invocations.jsonl');
  const tripped = join(root, 'tripped');
  for (const agent of ['claude', 'codex']) {
    const bin = join(folders.bin, agent);
    const program = `${bin}.mjs`;
    copyFileSync(join(here, 'fakes', `${agent}.mjs`), program);
    writeFileSync(`${program}.json`, JSON.stringify({ repo, delayMs, log }));
    writeFileSync(bin, `#!/bin/sh\nexec '${process.execPath}' '${program}' "$@"\n`);
    chmodSync(bin, 0o755);
    const wire = join(folders.tripwire, agent);
    writeFileSync(wire, `#!/bin/sh\necho "${agent} $*" >> '${tripped}'\nexit 97\n`);
    chmodSync(wire, 0o755);
  }
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !secretName.test(name)));
  Object.assign(env, {
    HOME: folders.home,
    CLAUDE_CONFIG_DIR: folders['claude-config'],
    CODEX_HOME: folders['codex-home'],
    PATH: [folders.tripwire, dirname(process.execPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
  });
  for (const name of ['XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME']) delete env[name];
  return { root, folders, log, tripped, env, claude: join(folders.bin, 'claude'), codex: join(folders.bin, 'codex') };
}

export function writeBudgets(world, limits) {
  const repoBudgets = JSON.parse(readFileSync(join(repo, 'benchmarks', 'budgets.json'), 'utf8'));
  const harness = {
    margin: 1,
    initialReason: 'Issue #48 first measurement: the merge base has no harness.',
    ...repoBudgets.harness,
    limits,
  };
  const file = join(world.root, 'budgets.json');
  writeFileSync(file, JSON.stringify({ ...repoBudgets, harness }, null, 2));
  return { file, harness };
}

export function runLane(world, budgetsFile, base = baseWithoutHarness) {
  const args = [harnessEntry, 'budgets', '--base', base, '--changed', touchedPath, '--budgets', budgetsFile, '--claude', world.claude, '--codex', world.codex, '--out', world.folders.out];
  const run = spawnSync(process.execPath, args, {
    cwd: repo,
    env: world.env,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    timeout: 14 * 60 * 1000, // deadline: the whole harness's 10 minutes plus the lane's own start and comparison
    killSignal: 'SIGTERM',
  });
  const objects = (run.stdout ?? '').split('\n').flatMap((line) => {
    try {
      const value = JSON.parse(line);
      return value && typeof value === 'object' && !Array.isArray(value) ? [value] : [];
    } catch {
      return [];
    }
  });
  const lane = objects.filter((value) => value.lane === 'harness budgets').at(-1);
  return { code: run.status, signal: run.signal, lane, objects, stderr: run.stderr ?? '', shown: `exit ${run.status} ${run.signal ?? ''}\n${(run.stdout ?? '').slice(-6000)}\n${(run.stderr ?? '').slice(-3000)}` };
}

export function sessionInvocations(world) {
  if (!existsSync(world.log)) return [];
  return readFileSync(world.log, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
    .filter(({ argv }) => !argv.includes('--version') && !argv.includes('-v') && !argv.includes('-V'));
}

export function trippedAgents(world) {
  return existsSync(world.tripped) ? readFileSync(world.tripped, 'utf8').trim() : '';
}

export function overOf(lane, budget) {
  return (lane?.over ?? []).filter((entry) => entry.budget === budget);
}
