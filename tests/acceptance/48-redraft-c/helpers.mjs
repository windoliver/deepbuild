import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
export const harnessEntry = resolve(repoRoot, process.env.AGENT_HARNESS || 'scripts/agent-harness.mjs');
const fakeAgentScript = fileURLToPath(new URL('./fixtures/fake-agent.mjs', import.meta.url));
const MARKER = 'DEEPBUILD-FAKE-OBSERVATION ';

export const factsPathOf = (agent) => join(repoRoot, 'adapters', agent === 'claude' ? 'claude-code.facts.json' : 'codex.facts.json');
export const factsOf = (agent) => JSON.parse(readFileSync(factsPathOf(agent), 'utf8'));
export const readOnlyArgsOf = (agent) => factsOf(agent).launch.readOnlyJob.args;
export const acceptedVersionOf = (agent) => factsOf(agent).versions.at(-1);
export const signInArgsOf = (agent) => factsOf(agent).signIn.args;

export const canonical = (path) => {
  const full = resolve(path);
  try { return realpathSync(full); } catch {}
  try { return join(realpathSync(dirname(full)), full.slice(dirname(full).length + 1)); } catch { return full; }
};

export const isInside = (path, folder) => {
  const inner = canonical(path);
  const outer = canonical(folder);
  return inner !== outer && inner.startsWith(outer.endsWith('/') ? outer : `${outer}/`);
};

const shellQuote = (text) => `'${text.replaceAll("'", `'\\''`)}'`;

const writeExecutable = (path, text) => {
  writeFileSync(path, text);
  chmodSync(path, 0o755);
};

export const makeScratch = ({ claudeCostUsd = 0.0123, hang = false } = {}) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'h48c-')));
  const home = join(root, 'home');
  const bin = join(root, 'bin');
  const tripwires = join(root, 'tripwires');
  const tripped = join(root, 'tripped');
  const out = join(root, 'out');
  for (const folder of [home, join(home, '.claude'), join(home, '.codex'), bin, tripwires, out, join(root, 'tmp')]) mkdirSync(folder, { recursive: true });
  for (const name of ['claude', 'codex']) writeExecutable(join(tripwires, name), `#!/bin/sh\necho "${name} $*" >> ${shellQuote(tripped)}\nexit 97\n`);
  const fakes = {};
  for (const agent of ['claude', 'codex']) {
    const config = { agent, version: acceptedVersionOf(agent), model: agent === 'claude' ? 'claude-haiku-4-5-20251001' : 'gpt-fake-model', costUsd: claudeCostUsd, hang, signIn: signInArgsOf(agent) };
    const encoded = Buffer.from(JSON.stringify(config)).toString('base64');
    const path = join(bin, agent);
    writeExecutable(path, `#!/bin/sh\nexec ${shellQuote(process.execPath)} ${shellQuote(fakeAgentScript)} ${encoded} "$@"\n`);
    fakes[agent] = path;
  }
  const env = {
    PATH: [tripwires, dirname(process.execPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
    HOME: home,
    CLAUDE_CONFIG_DIR: join(home, '.claude'),
    CODEX_HOME: join(home, '.codex'),
    TMPDIR: join(root, 'tmp'),
    SHELL: process.env.SHELL && existsSync(process.env.SHELL) ? process.env.SHELL : '/bin/sh',
    LANG: 'C.UTF-8',
    USER: process.env.USER ?? 'tester',
    LOGNAME: process.env.LOGNAME ?? process.env.USER ?? 'tester',
  };
  return { root, home, out, tripped, fakes, env };
};

export const runHarness = (scratch, extraArgs, deadlineMs = 120000) => new Promise((done, fail) => {
  const args = [harnessEntry, 'run', '--scenario', 'read-only-job', '--claude', scratch.fakes.claude, '--codex', scratch.fakes.codex, '--out', scratch.out, ...extraArgs];
  const startedAt = Date.now();
  const child = spawn(process.execPath, args, { cwd: repoRoot, env: scratch.env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const deadline = setTimeout(() => { child.kill('SIGKILL'); fail(new Error(`harness still running after ${deadlineMs} ms\n${stderr}`)); }, deadlineMs); // deadline: turns a hung harness into a failure
  child.on('error', (error) => { clearTimeout(deadline); fail(error); });
  child.on('close', (code, signal) => {
    clearTimeout(deadline);
    const lines = stdout.split('\n').flatMap((line) => {
      try {
        const value = JSON.parse(line);
        return value && typeof value === 'object' && !Array.isArray(value) ? [value] : [];
      } catch { return []; }
    });
    done({ code, signal, stdout, stderr, wallMs: Date.now() - startedAt, runs: lines.filter((line) => typeof line.run === 'string' && line.run.length > 0) });
  });
});

const stringsIn = (value) => {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(stringsIn);
  return [];
};

export const observationsIn = (transcriptPath) => {
  const found = [];
  for (const line of readFileSync(transcriptPath, 'utf8').split('\n')) {
    let value;
    try { value = JSON.parse(line); } catch { continue; }
    for (const text of stringsIn(value)) {
      const at = text.indexOf(MARKER);
      if (at < 0) continue;
      try { found.push(JSON.parse(text.slice(at + MARKER.length))); } catch {}
    }
  }
  return found;
};

export const isAlive = (pid) => {
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

export const trippedLines = (scratch) => (existsSync(scratch.tripped) ? readFileSync(scratch.tripped, 'utf8').trim() : '');
