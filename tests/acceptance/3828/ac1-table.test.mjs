import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO } from './core.mjs';
import { nearestRank } from './judge.mjs';
import { callsPerSession } from './script.mjs';

const KEPT = 'docs/evidence/3828';
const KINDS = ['revision', 'patch', 'check', 'render_back_2d', 'render_back_3d'];

const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

function keptRun(n) {
  const file = join(REPO, KEPT, `sessions-${n}.json`);
  const probe = join(REPO, KEPT, `sessions-${n}.probe.jsonl`);
  assert.ok(existsSync(file) && existsSync(probe), `${KEPT} must keep the harness's output for ${n} session${n === 1 ? '' : 's'} and its probe's log, sessions-${n}.json and sessions-${n}.probe.jsonl; ${existsSync(file) ? 'the log' : 'the output'} isn't there`);
  const output = JSON.parse(readFileSync(file, 'utf8'));
  const marks = new Set(readFileSync(probe, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.mark === 'line').map((m) => `${m.write}|${m.read}`));
  return { output, marks };
}

function tableOf(output) {
  return Object.fromEntries(KINDS.map((kind) => {
    const rows = output.calls.filter((c) => c.kind === kind);
    const wait = rows.map((c) => c.startedMs - c.arrivedMs);
    const service = rows.map((c) => c.repliedMs - c.startedMs);
    return [kind, [nearestRank(wait, 0.5), nearestRank(wait, 0.95), nearestRank(service, 0.5), nearestRank(service, 0.95)]];
  }));
}

const DURATION = /^(\d[\d,]*)(?:\.(\d+))?\s*(ms|s)$/;
function durationMatches(cell, ms) {
  const m = DURATION.exec(cell.replace(/`/g, '').trim());
  if (!m) return null;
  const decimals = m[2]?.length ?? 0;
  const value = Number(`${m[1].replace(/,/g, '')}.${m[2] ?? 0}`) * (m[3] === 's' ? 1000 : 1);
  const step = 10 ** -decimals * (m[3] === 's' ? 1000 : 1);
  return Math.abs(value - ms) <= step / 2 + 1e-6;
}

function rowsNaming(body, n, kind) {
  return body.split('\n').filter((l) => l.trim().startsWith('|')).map((l) => l.split('|').map((c) => c.replace(/`/g, '').trim())).filter((cells) => cells.includes(String(n)) && cells.includes(kind));
}

function issueComments() {
  const run = spawnSync('gh', ['api', '--paginate', 'repos/windoliver/deepbuild/issues/3828/comments', '--jq', '.[] | .body | @json'], { encoding: 'utf8', env: cleanEnv(), maxBuffer: 1 << 26 });
  if (run.status !== 0) throw Error(`BLOCKED: gh can't read #3828's comments: ${(run.stderr || run.error?.message || '').trim().slice(0, 400)}`);
  return run.stdout.split('\n').filter(Boolean).map((line) => JSON.parse(line) ?? '');
}

function onMain(commit) {
  const run = spawnSync('git', ['-C', REPO, 'merge-base', '--is-ancestor', commit, 'origin/main'], { env: cleanEnv(), encoding: 'utf8' });
  if (run.status !== 0 && run.status !== 1) throw Error(`BLOCKED: git can't say whether ${commit} is on origin/main: ${run.stderr.trim()}`);
  return run.status === 0;
}

test('#3828.19eb72b8 the issue holds the table read on main with #3222\'s harness for 1, 4 and 16 sessions: each kind of call\'s wait and service at p50 and p95, with the machine and its load, as the kept outputs give them', { timeout: 5 * 60_000 }, () => {
  const runs = [1, 4, 16].map((n) => ({ n, ...keptRun(n) }));
  for (const { n, output, marks } of runs) {
    assert.equal(output.calls?.length, n * callsPerSession(n), `sessions-${n}.json must hold #3222's ${n * callsPerSession(n)} calls for ${n} sessions, one row each`);
    for (const kind of KINDS) assert.ok(output.calls.some((c) => c.kind === kind), `sessions-${n}.json holds no ${kind} call`);
    const unmarked = output.calls.find((c) => !marks.has(`${c.startedMs}|${c.repliedMs}`));
    assert.equal(unmarked, undefined, `sessions-${n}.json's row ${JSON.stringify(unmarked)?.slice(0, 200)} has no line mark in its probe's log with its start and reply`);
    assert.ok(typeof output.machine?.model === 'string' && Number.isInteger(output.machine?.cpus), `sessions-${n}.json must record the machine it ran on`);
    assert.ok([output.load?.start, output.load?.end].every((l) => Array.isArray(l) && typeof l[0] === 'number'), `sessions-${n}.json must record the load at its start and end`);
    assert.ok(typeof output.machine?.commit === 'string' && onMain(output.machine.commit), `sessions-${n}.json ran at ${output.machine?.commit}, which isn't a commit on main`);
  }
  const comments = issueComments();
  for (const { n, output } of runs) {
    const table = tableOf(output);
    const holding = comments.filter((body) => KINDS.every((kind) => rowsNaming(body, n, kind).some((cells) => {
      const durations = cells.filter((c) => durationMatches(c, 0) !== null);
      return durations.length >= 4 && table[kind].every((ms, k) => durationMatches(durations[k], ms));
    })));
    assert.ok(holding.length > 0, `no comment on #3828 holds a table row for ${n} session${n === 1 ? '' : 's'} of each kind whose wait p50, wait p95, service p50 and service p95 are sessions-${n}.json's: ${KINDS.map((k) => `${k} ${table[k].map((ms) => `${Math.round(ms)} ms`).join(', ')}`).join('; ')}`);
    assert.ok(holding.some((body) => body.includes(output.machine.model) && body.includes(String(output.load.start[0])) && body.includes(String(output.load.end[0]))), `the comment that holds the ${n}-session table must name its machine, ${output.machine.model}, and its one-minute load at the run's start and end, ${output.load.start[0]} and ${output.load.end[0]}`);
  }
});
