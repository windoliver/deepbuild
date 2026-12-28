import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os, { cpus, loadavg } from 'node:os';
import { syncBuiltinESMExports } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../scripts/benchmark.mjs';

const ID = '#304.cabba859';
const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const NODE = process.execPath;
const CLI = join(REPO, 'packages/cli/dist/main.js');
const TARGET = resolve(REPO, process.env.CARGO_TARGET_DIR ?? 'target');
const HOOK = join(TARGET, 'release/deep-hook');
const FLOOR = join(TARGET, 'release/deep-hook-floor');
const ENTRY = 'no-kill-by-name';
const MATCH_MS = 2;
const OVERHEAD_MS = 10;
const RUNS = 5;
const CALLS = 100;
const WARMUP = 10;

const CORES = cpus().length;
const PLANTED_LOAD = CORES * 3 + 1;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

const UNSET = /^(?:DEEP_|CLAUDE|CODEX|CURSOR|ANTHROPIC|OPENAI|XDG_|GIT_|NODE_TEST_CONTEXT$|NODE_OPTIONS$|AI_AGENT$)/;
const envFor = (home) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !UNSET.test(name))), HOME: home, LC_ALL: 'C' });
const p95 = (xs) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1];
const denied = (r) => r.status === 2 || /"permissionDecision"\s*:\s*"deny"/.test(r.stdout ?? '');

function build() {
  const r = spawnSync(NODE, [join(REPO, 'scripts/throttle.mjs'), 'build', '--', 'cargo', 'build', '--locked', '-q', '--release', '-p', 'deep-hook'], { cwd: REPO, encoding: 'utf8', timeout: 1_800_000 }); // deadline: one release build of deep-hook, queued behind the machine's build slot
  if (r.status !== 0) assert.fail(`BLOCKED: the release build of deep-hook failed (exit ${r.status}): ${(r.stderr ?? '').slice(-2000)}`);
  for (const path of [HOOK, FLOOR, CLI]) if (!existsSync(path)) assert.fail(`BLOCKED: ${path} is missing; build deep-hook (release) and the workspace (npm run build --workspaces) first`);
}

function startHub(home) {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: home, env: envFor(home), stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stderr.setEncoding('utf8').on('data', (d) => (err += d));
  const ready = new Promise((done) => {
    const timer = setTimeout(() => done(undefined), 60_000); // deadline: the hub's first start in a fresh home
    child.stdout.setEncoding('utf8').on('data', (d) => {
      out += d;
      if (!out.includes('\n')) return;
      clearTimeout(timer);
      try { done(JSON.parse(out.split('\n')[0])); } catch { done(undefined); }
    });
    child.once('exit', () => { clearTimeout(timer); done(undefined); });
  });
  return { child, ready, stderr: () => err };
}

function stopHub(child) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((done) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); }, 15_000); // deadline: a hub that hasn't stopped by then is killed by its PID
    child.once('exit', () => { clearTimeout(timer); done(); });
    child.kill('SIGTERM');
  });
}

function preToolUse(home, cwd, command) {
  const session = randomUUID();
  const transcript = join(home, '.claude/projects/work', `${session}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  return (line) => JSON.stringify({ session_id: session, transcript_path: transcript, cwd, permission_mode: 'default', hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: line ?? command }, tool_use_id: `toolu_${randomUUID().replaceAll('-', '')}` });
}

function timed(binary, args, env, cwd, input) {
  const t0 = performance.now();
  const r = spawnSync(binary, args, { cwd, env, input, encoding: 'utf8', timeout: 30_000 }); // deadline: one hook or check call; deep-hook's own deadlines are far shorter
  const ms = performance.now() - t0;
  if (r.error || r.status !== 0) assert.fail(`${binary} ${args.join(' ')} exited ${r.status} (${r.error?.message ?? ''}): ${(r.stderr ?? '').slice(0, 500)}`);
  return { ms, stdout: r.stdout };
}

test(`${ID} matching every installed entry adds under ${MATCH_MS} ms at p95 to the hook path, inside deep-hook's ${OVERHEAD_MS} ms hook overhead at p95 on top of process start, and the check mode on one entry's planted call and twin is each inside that budget, on the reference Mac`, { timeout: 2_400_000 }, async (t) => { // deadline: a release build of deep-hook, a hub start and about 2,600 timed processes
  assert.equal(loadavg()[0], PLANTED_LOAD, 'BLOCKED: the planted one-minute load did not take in this process');
  build();
  const dir = realpathSync(mkdtempSync('/tmp/dh304r-'));
  const home = join(dir, 'h');
  const bare = join(dir, 'b');
  const work = join(dir, 'work');
  for (const d of [join(home, '.deepbuild'), join(bare, '.deepbuild'), work]) mkdirSync(d, { recursive: true, mode: 0o700 });
  const shipped = JSON.parse(readFileSync(join(REPO, 'crates/deep-hook/default-rules.json'), 'utf8'));
  const proof = shipped.proofs?.[ENTRY];
  if (!shipped.entries?.[ENTRY] || !proof?.planted || !proof?.twin) assert.fail(`BLOCKED: crates/deep-hook/default-rules.json has no entry ${ENTRY} with one planted call and twin`);
  const { proofs, ...installed } = shipped;
  writeFileSync(join(home, '.deepbuild/rules.json'), JSON.stringify(installed));
  writeFileSync(join(home, '.deepbuild/proofs.json'), JSON.stringify({ v: 1, proofs }));
  const hub = startHub(home);
  try {
    const ready = await hub.ready;
    if (ready?.ready !== true || typeof ready.socket !== 'string') assert.fail(`BLOCKED: the hub didn't start: ${hub.stderr().slice(0, 1500)}`);
    const rules = JSON.parse(readFileSync(join(home, '.deepbuild/rules.json'), 'utf8'));
    const entries = Object.keys(rules.entries ?? {});
    assert.ok(entries.length >= Object.keys(shipped.entries).length, `rules.json holds every shipped entry: ${entries.length} of ${Object.keys(shipped.entries).length}`);
    writeFileSync(join(bare, '.deepbuild/rules.json'), JSON.stringify({ ...rules, entries: {} }));
    writeFileSync(join(bare, '.deepbuild/config.json'), JSON.stringify({ hub: { address: `unix:${ready.socket}` } }));

    const [envAll, envNone] = [envFor(home), envFor(bare)];
    const [callAll, callNone] = [preToolUse(home, work, 'ls'), preToolUse(bare, work, 'ls')];
    const plantedLine = proof.planted.tool_input.command;
    const all = (line) => spawnSync(HOOK, ['claude-code', 'PreToolUse'], { cwd: work, env: envAll, input: callAll(line), encoding: 'utf8', timeout: 30_000 }); // deadline: one hook call
    const none = (line) => spawnSync(HOOK, ['claude-code', 'PreToolUse'], { cwd: work, env: envNone, input: callNone(line), encoding: 'utf8', timeout: 30_000 }); // deadline: one hook call
    assert.ok(denied(all(plantedLine)), `with every entry installed and the hub up, the hook denies ${ENTRY}'s planted call \`${plantedLine}\`: the timed hook reads the entries`);
    assert.ok(!denied(none(plantedLine)), `with rules.json holding no entry, the hook allows \`${plantedLine}\`: the floor of the matching cost matches nothing`);
    const check = (call) => JSON.stringify({ entry: rules.entries[ENTRY], call, classes: rules.classes ?? {} });
    const [checkPlanted, checkTwin] = [check(proof.planted), check(proof.twin)];
    assert.equal(timed(HOOK, ['check'], envAll, work, checkPlanted).stdout.trim(), '{"matched":true}', `deep-hook check reads ${ENTRY}'s planted call as matched`);
    assert.equal(timed(HOOK, ['check'], envAll, work, checkTwin).stdout.trim(), '{"matched":false}', `deep-hook check reads ${ENTRY}'s twin as not matched`);

    const series = [
      () => timed(HOOK, ['claude-code', 'PreToolUse'], envAll, work, callAll()).ms,
      () => timed(HOOK, ['claude-code', 'PreToolUse'], envNone, work, callNone()).ms,
      () => timed(FLOOR, [], envAll, work, callAll()).ms,
      () => timed(HOOK, ['check'], envAll, work, checkPlanted).ms,
      () => timed(HOOK, ['check'], envAll, work, checkTwin).ms,
    ];
    for (let i = 0; i < WARMUP; i++) for (const s of series) s();
    const values = { match: [], overhead: [], planted: [], twin: [] };
    const loads = [];
    const idle = [];
    const shownRuns = [];
    for (let run = 0; run < RUNS; run++) {
      const ms = series.map(() => []);
      const start = loadavg()[0];
      const mark = idleMark();
      for (let i = 0; i < CALLS; i++) for (let k = 0; k < series.length; k++) { const s = (i + k) % series.length; ms[s].push(series[s]()); }
      idle.push(idleSince(mark));
      loads.push({ start, end: loadavg()[0] });
      const [a, n, f, p, w] = ms.map(p95);
      values.match.push(Math.max(0, a - n));
      values.overhead.push(Math.max(0, a - f));
      values.planted.push(Math.max(0, p - f));
      values.twin.push(Math.max(0, w - f));
      shownRuns.push(`run ${run + 1}: p95 every entry ${a.toFixed(2)}, no entry ${n.toFixed(2)}, process start ${f.toFixed(2)}, check planted ${p.toFixed(2)}, check twin ${w.toFixed(2)} ms; ${idle[run]} thousandths of a core idle`);
    }
    const machine = fingerprint();
    const limits = [
      ['matching every installed entry adds', MATCH_MS, values.match],
      ['the hook path with every entry over process start', OVERHEAD_MS, values.overhead],
      [`the check mode on ${ENTRY}'s planted call over process start`, OVERHEAD_MS, values.planted],
      [`the check mode on ${ENTRY}'s twin over process start`, OVERHEAD_MS, values.twin],
    ];
    const verdicts = limits.map(([what, limit, runs]) => ({ what, ...judgeLimit({ limit, runs, fingerprint: machine, loads, idle }) }));
    const said = `${verdicts.map((v) => `${v.what}: ${v.status} at ${v.limit} ms on runs ${v.runs.map((x) => x.toFixed(2)).join(', ')}${v.reason ? ` (${v.reason})` : ''}`).join('; ')}; ${shownRuns.join('; ')}; one-minute load planted at ${PLANTED_LOAD} on ${CORES} cores`;
    const blocked = verdicts.filter((v) => !['PASS', 'FAIL', 'INCONCLUSIVE'].includes(v.status));
    if (blocked.length) assert.fail(`BLOCKED: ${said}`);
    if (verdicts.some((v) => v.status === 'FAIL')) assert.fail(`FAIL ${said}`);
    if (verdicts.some((v) => v.status === 'INCONCLUSIVE')) {
      const fit = judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: loads.map(() => ({ start: 0, end: 0 })), idle: idle.map(() => 2000) }).status === 'PASS';
      const spare = idle.every((cores) => Number.isFinite(cores) && cores >= 1000);
      assert.ok(!(fit && spare), `INCONCLUSIVE on a fit reference Mac with every run leaving one core or more idle: the judge read the load, not the idle cores: ${said}`);
      t.skip(`INCONCLUSIVE: ${said}`);
      return;
    }
    assert.ok(verdicts.every((v) => v.status === 'PASS'), `every limit passes: ${said}`);
  } finally {
    await stopHub(hub.child);
    rmSync(dir, { recursive: true, force: true });
  }
});
