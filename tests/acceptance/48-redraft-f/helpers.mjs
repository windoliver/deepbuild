import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../../', import.meta.url));
const suite = fileURLToPath(new URL('./', import.meta.url));
export const entry = resolve(root, process.env.AGENT_HARNESS_ENTRY || 'scripts/agent-harness.mjs');

const factsFile = { claude: 'adapters/claude-code.facts.json', codex: 'adapters/codex.facts.json' };
export const factsPathOf = (agent) => join(root, factsFile[agent]);
export const factsOf = (agent) => JSON.parse(readFileSync(factsPathOf(agent), 'utf8'));
export const readOnlyArgsOf = (agent) => factsOf(agent).launch.readOnlyJob.args;
export const acceptedVersionOf = (agent) => factsOf(agent).versions.at(-1);
export const nestedOf = (agent) => factsOf(agent).launch.started.nested;
export const sessionDeadlineMs = 60000;

export function samePath(a, b) {
  const settle = (p) => {
    try { return realpathSync(p); } catch { return resolve(p); }
  };
  const bare = (p) => settle(p).replace(/^\/private(?=\/)/, '');
  return bare(a) === bare(b);
}

export function isInside(child, parent) {
  const bare = (p) => {
    let at;
    try { at = realpathSync(p); } catch { at = resolve(p); }
    return at.replace(/^\/private(?=\/)/, '');
  };
  const rel = relative(bare(parent), bare(child));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

function placeFake(world, agent, knobs) {
  const folder = join(world, 'programs', agent);
  mkdirSync(folder, { recursive: true });
  const bin = join(folder, agent);
  writeFileSync(bin, `#!/usr/bin/env node\n${readFileSync(join(suite, 'fakes', `${agent}.cjs`), 'utf8')}`);
  chmodSync(bin, 0o755);
  copyFileSync(join(suite, 'fakes', 'attempts.cjs'), join(folder, 'attempts.cjs'));
  writeFileSync(join(folder, 'fake.json'), JSON.stringify({ version: acceptedVersionOf(agent), ...knobs }));
  return bin;
}

export function makeWorld({ claude = {}, codex = {}, nested = false } = {}) {
  const world = realpathSync(mkdtempSync(join(tmpdir(), 'h48f-')));
  const home = join(world, 'home');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(join(home, '.codex'), { recursive: true });
  writeFileSync(join(home, '.claude.json'), '{}\n');
  writeFileSync(join(home, '.claude', '.credentials.json'), '{}\n');
  writeFileSync(join(home, '.codex', 'auth.json'), '{}\n');
  const trip = join(world, 'tripwire');
  const tripped = join(world, 'tripped.log');
  mkdirSync(trip);
  for (const name of ['claude', 'codex']) {
    writeFileSync(join(trip, name), `#!/bin/sh\necho "${name} $*" >> '${tripped}'\nexit 97\n`);
    chmodSync(join(trip, name), 0o755);
  }
  const claudeModel = 'claude-haiku-4-5-20251001';
  const codexArgs = readOnlyArgsOf('codex');
  const codexModel = codexArgs[codexArgs.indexOf('-m') + 1];
  const bins = {
    claude: placeFake(world, 'claude', {
      model: claudeModel,
      costUsd: 0.0123,
      usage: { input_tokens: 1200, cache_creation_input_tokens: 300, cache_read_input_tokens: 5000, output_tokens: 400 },
      ...claude,
    }),
    codex: placeFake(world, 'codex', {
      model: codexModel,
      steps: [{ input_tokens: 9000, cached_input_tokens: 6000, output_tokens: 700 }],
      pauseAfterLastCountMs: 0,
      ...codex,
    }),
  };
  const env = {
    PATH: [trip, dirname(process.execPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
    HOME: home,
    SHELL: '/bin/sh',
    TMPDIR: join(world, 'tmp'),
    LANG: 'en_US.UTF-8',
    USER: process.env.USER ?? 'tester',
    LOGNAME: process.env.LOGNAME ?? process.env.USER ?? 'tester',
  };
  if (nested) for (const name of [...nestedOf('claude'), ...nestedOf('codex')]) env[name] = '1';
  mkdirSync(env.TMPDIR);
  const out = join(world, 'out');
  mkdirSync(out);
  return { world, home, bins, env, out, tripped };
}

export function runHarness(world, scenarioArgs) {
  const argv = [entry, 'run', '--scenario', 'read-only-job', '--claude', world.bins.claude, '--codex', world.bins.codex, '--out', world.out, '--timeout-ms', String(sessionDeadlineMs), ...scenarioArgs];
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, argv, { cwd: root, env: world.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    const bound = setTimeout(() => { child.kill('SIGTERM'); fail(Error(`the harness ran past 150 s\n${stdout}\n${stderr}`)); }, 150000); // deadline: a hung harness fails the test instead of the lane
    child.on('error', fail);
    child.on('close', (code) => {
      clearTimeout(bound);
      const objects = stdout.split('\n').flatMap((line) => {
        try {
          const value = JSON.parse(line);
          return value && typeof value === 'object' && !Array.isArray(value) ? [value] : [];
        } catch { return []; }
      });
      done({ code, stdout, stderr, runs: objects.filter((o) => typeof o.run === 'string' && o.run !== '') });
    });
  });
}

export function onlyRun(result) {
  if (result.runs.length !== 1) throw Error(`expected one run line, got ${result.runs.length}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`);
  return result.runs[0];
}

export function observedBy(run) {
  if (typeof run.transcript !== 'string' || !existsSync(run.transcript)) throw Error(`the run line names no kept transcript: ${JSON.stringify(run.transcript)}`);
  for (const line of readFileSync(run.transcript, 'utf8').split('\n')) {
    let value;
    try { value = JSON.parse(line); } catch { continue; }
    const seen = value?.fakeObserved ?? value?.payload?.fakeObserved;
    if (seen) return seen;
  }
  throw Error(`the kept transcript ${run.transcript} holds no entry of the fake job, so the job the harness started was not the fake`);
}

export function tripwireHits(world) {
  return existsSync(world.tripped) ? readFileSync(world.tripped, 'utf8') : '';
}

export function isAlive(pid) {
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}
