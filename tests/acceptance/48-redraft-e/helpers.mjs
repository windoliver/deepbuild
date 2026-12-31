import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const harnessEntry = resolve(root, process.env.AGENT_HARNESS_ENTRY || 'scripts/agent-harness.mjs');
export const factsPath = { claude: join(root, 'adapters/claude-code.facts.json'), codex: join(root, 'adapters/codex.facts.json') };
export const readFacts = (agent) => JSON.parse(readFileSync(factsPath[agent], 'utf8'));
export const readOnlyArgs = (agent) => readFacts(agent).launch.readOnlyJob.args;
export const nestedNames = (agent) => readFacts(agent).launch.started.nested;
export const coveredVersion = (agent) => readFacts(agent).versions.at(-1);

export const claudeUsage = {
  messages: [
    { id: 'msg_fake_1', usage: { input_tokens: 1200, cache_creation_input_tokens: 300, cache_read_input_tokens: 5000, output_tokens: 40 } },
    { id: 'msg_fake_2', usage: { input_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 6500, output_tokens: 60 } },
  ],
  resultUsage: { input_tokens: 1400, cache_creation_input_tokens: 300, cache_read_input_tokens: 11500, output_tokens: 100 },
  costUsd: 0.0123,
};

export const codexUsage = {
  tokenCounts: [
    { input_tokens: 4000, cached_input_tokens: 2000, output_tokens: 200, reasoning_output_tokens: 0, total_tokens: 4200 },
    { input_tokens: 9000, cached_input_tokens: 6000, output_tokens: 500, reasoning_output_tokens: 0, total_tokens: 9500 },
  ],
};

const programShim = () => `#!${process.execPath}\nimport(require('node:url').pathToFileURL(require('node:path').join(__dirname, 'fake-agent.mjs')).href).catch((error) => { process.stderr.write(String(error && error.stack || error) + '\\n'); process.exit(70); });\n`;

const executable = (path, text) => {
  writeFileSync(path, text);
  chmodSync(path, 0o755);
};

export function scratch(t, { hang = false } = {}) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'h48e-')));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  const home = join(box, 'home');
  const program = join(box, 'program');
  const tripwires = join(box, 'tripwires');
  const out = join(box, 'out');
  const tmp = join(box, 'tmp');
  for (const folder of [home, join(home, '.claude'), join(home, '.codex'), program, tripwires, out, tmp]) mkdirSync(folder, { recursive: true });
  writeFileSync(join(home, '.claude.json'), '{"fake":true}\n');
  writeFileSync(join(home, '.claude', '.credentials.json'), '{"fake":true}\n');
  writeFileSync(join(home, '.codex', 'auth.json'), '{"fake":true}\n');
  const tripLog = join(box, 'tripwire.log');
  for (const name of ['claude', 'codex']) executable(join(tripwires, name), `#!/bin/sh\necho "$0 $*" >> '${tripLog}'\nexit 97\n`);
  copyFileSync(fileURLToPath(new URL('./fixtures/fake-agent.mjs', import.meta.url)), join(program, 'fake-agent.mjs'));
  const fakeConfig = {
    claude: { version: coveredVersion('claude'), model: 'claude-haiku-4-5-20251001', hang, ...claudeUsage },
    codex: { version: coveredVersion('codex'), model: 'gpt-reserve', hang, ...codexUsage },
  };
  writeFileSync(join(program, 'fake-config.json'), `${JSON.stringify(fakeConfig, null, 2)}\n`);
  const bins = { claude: join(program, 'claude'), codex: join(program, 'codex') };
  for (const agent of ['claude', 'codex']) executable(bins[agent], programShim());
  const env = {
    HOME: home,
    PATH: [tripwires, dirname(process.execPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
    TMPDIR: tmp,
    SHELL: '/bin/sh',
    LANG: 'C',
  };
  return { box, home, program, out, bins, env, tripLog };
}

export function runHarness(space, agent, extra = [], { timeoutMs = 30000, env = {} } = {}) {
  const argv = [harnessEntry, 'run', '--scenario', 'read-only-job', '--agent', agent, '--claude', space.bins.claude, '--codex', space.bins.codex, '--out', space.out, '--timeout-ms', String(timeoutMs), ...extra];
  return new Promise((done) => {
    const child = spawn(process.execPath, argv, { cwd: root, env: { ...space.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    const deadline = setTimeout(() => child.kill('SIGKILL'), 100_000); // deadline: a harness that hangs fails the test instead of the suite
    child.on('close', (code, signal) => {
      clearTimeout(deadline);
      const lines = stdout.split('\n').flatMap((text) => {
        try {
          const value = JSON.parse(text);
          return value && typeof value === 'object' && !Array.isArray(value) ? [value] : [];
        } catch {
          return [];
        }
      });
      done({ code, signal, stdout, stderr, runs: lines.filter((line) => typeof line.run === 'string' && line.run) });
    });
  });
}

export const shown = (result) => `exit ${result.code} ${result.signal ?? ''}\nstdout:\n${result.stdout.slice(-4000)}\nstderr:\n${result.stderr.slice(-4000)}`;

export function fakeRecord(transcriptPath) {
  const lines = readFileSync(transcriptPath, 'utf8').split('\n').filter(Boolean).map((text) => JSON.parse(text));
  const entry = lines.find((line) => line.type === 'fake_agent');
  return entry && (entry.payload ?? entry);
}

export const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

export const stopLeftover = (t, pid) => t.after(() => { if (isAlive(pid)) process.kill(pid, 'SIGKILL'); });

export const sameFile = (a, b) => existsSync(a) && existsSync(b) && realpathSync(a) === realpathSync(b);
export const fromRoot = (path) => (isAbsolute(path) ? path : resolve(root, path));
export const trippedWires = (space) => (existsSync(space.tripLog) ? readFileSync(space.tripLog, 'utf8') : '');
