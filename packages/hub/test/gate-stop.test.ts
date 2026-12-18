// The gate runner at a real hub's stop (#29), through deep-hook and a Claude Code stand-in: a claim citing a file the
// session never read goes back naming it before any check runs; a claim's check runs in a temporary checkout of its
// snapshot, never the live worktree, as the fast lane inside the stop's hold, and the hold's reply carries its FAIL;
// each run records where it ran and what it needed, and each stop its held time and split. The check runs through the
// command check kind (#30): hermetic, so it reads none of your files whatever the head's trust, its tests counted from
// node:test's report, and the claim's verdict made from the run and recorded as verdict.made. A requirement a fix
// proves needs its check's run on the merge base (#31): in a temporary checkout from the hub's own object store, and
// a check that passes there makes the claim INVALID, recorded and never sent back, since no agent can act on it.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CLASS_MB } from '../src/admission.js';
import {
  allEvents, askNamed, BEHAVIOR, cleanup, draftFor, lockedFor, makeWorld, req, Session, settle, startHub, stopHub, taskOf, tempDir, type Ev, type Hub,
} from '../../../tests/acceptance/29/h-d.ts';
import { approveChecks } from './approve-checks.js';

afterEach(cleanup);
const CHECK = '.deepbuild/checks/rejects.sh';

const SUITE = '.deepbuild/checks/auth.test.mjs';
/**
 * A world whose BEHAVIOR ask's R1 is checked by a drafted script running a node:test suite of two tests: one prints
 * whether it can read a file of your home folder, outside its checkout (`home: yes|no`), and one fails until
 * `src/auth.ts` says Date.now.
 */
async function world(requirement: Record<string, unknown> = {}, rejected = "assert.match(readFileSync('src/auth.ts', 'utf8'), /Date\\.now/);"): Promise<{ hub: Hub; s: Session; ref: string; repo: string; home: string }> {
  const w = makeWorld({ drafts: [draftFor(BEHAVIOR, { requirements: [req('R1', 'an expired token is rejected', { check: CHECK, ...requirement })], deliverables: ['src/auth.ts'] })] });
  const { writeFileSync, chmodSync } = await import('node:fs');
  writeFileSync(join(w.home, 'secret.txt'), 'yours\n');
  writeFileSync(join(w.repo, CHECK), `#!/bin/sh\nnode --test ${SUITE}\n`);
  writeFileSync(join(w.repo, SUITE), `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('says whether it can read your home', () => {
  let home = 'no';
  try { readFileSync(${JSON.stringify(join(w.home, 'secret.txt'))}, 'utf8'); home = 'yes'; } catch { /* refused */ }
  console.log(\`home: \${home}\`);
});
test('an expired token is rejected', () => {
  ${rejected}
});
`);
  chmodSync(join(w.repo, CHECK), 0o755);
  const { execFileSync } = await import('node:child_process');
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: w.repo });
  git('add', '-A');
  git('commit', '-qm', 'the check');
  const hub = await startHub(w);
  await approveChecks(w.root, w.home, w.repo);
  const s = new Session(w);
  await s.start();
  await s.typed(BEHAVIOR);
  const events = await settle(hub, (e) => { const r = taskOf(askNamed(e, s, BEHAVIOR)); return r !== undefined && lockedFor(e, r).length > 0; });
  return { hub, s, ref: taskOf(askNamed(events, s, BEHAVIOR))!, repo: w.repo, home: w.home };
}
/** A stop's held time is recorded once its hold replies: within the 60 s hold, with room for a loaded machine. */
const HELD_WAIT = 90_000;
const claimsOf = (events: readonly Ev[], ref: string) => events.filter((e) => e.kind === 'claim.made' && e.data.task_ref === ref);

/** What a run wrote to its stdout, read back from the evidence store by its hash. */
function stdoutOf(hub: Hub, run: Ev, events: readonly Ev[]): string {
  const finished = events.find((e) => e.kind === 'run.finished' && e.data.run === run.data.run)!;
  const hashes = finished.data.evidence as string[];
  return hashes.map((h) => readFileSync(join(hub.root, 'evidence', h.slice(0, 2), h.slice(2)), 'utf8')).join('\n');
}

describe('the gate runner at a real stop', () => {
  it('a claim citing a file the session never read goes back naming it, and no check runs', async () => {
    const { hub, s, ref } = await world();
    try {
      await s.edit('src/auth.ts', 'token.exp > 0', 'token.exp > Date.now()');
      const r = await s.stop('Fixed it; see `src/users.ts:1`.');
      const reply = JSON.parse(r.stdout || '{}') as { decision?: string; reason?: string };
      expect(reply.decision, `the stop is sent back: ${r.stdout}`).toBe('block');
      expect(reply.reason).toContain('src/users.ts:1');
      const events = await allEvents(hub);
      const [claim] = claimsOf(events, ref);
      expect(claim, 'the stop made its claim').toBeDefined();
      expect(events.filter((e) => e.kind === 'run.started' && e.data.claim === `claim:${claim!.id}`), 'no check ran').toEqual([]);
    } finally { await stopHub(hub); }
  }, 240_000);

  it('a claim\'s check runs in a checkout of its snapshot, in the fast lane, through the command check kind, and its verdict is recorded', async () => {
    // Behavior that must not change: the one requirement a check can prove with no run on the merge base (#31).
    const { hub, s, ref, repo } = await world({ on_base: 'passes' });
    try {
      await s.read('src/auth.ts');
      await s.edit('src/auth.ts', 'token.exp > 0', 'token.exp > Date.now()');
      const r = await s.stop('checkToken now compares `src/auth.ts:2` with the clock.');
      const events = await settle(hub, (e) => e.some((x) => x.kind === 'stop.held'), HELD_WAIT);
      const [claim] = claimsOf(events, ref);
      const started = events.find((e) => e.kind === 'run.started' && e.data.claim === `claim:${claim!.id}`);
      expect(started, 'the claim\'s check ran').toBeDefined();
      expect(started!.v, 'as run.started@3').toBe(3);
      expect(started!.data.host).toBe('local');
      expect(started!.data.needs, 'admitted on the check class\'s memory (#3220): it declares none and its key has no runs').toMatchObject({ cores: 1, memory_mb: CLASS_MB.check, gpus: 0 });
      expect(started!.data.lane, 'inside the stop\'s hold').toBe('fast');
      const finished = events.find((e) => e.kind === 'run.finished' && e.data.run === started!.data.run);
      expect(finished?.data.outcome, `the snapshot holds the uncommitted edit: the check passes (${JSON.stringify(finished?.data.findings)})`).toBe('passed');
      expect(finished?.data.tests_run, 'the tests the suite ran, counted from node:test\'s report').toBe(2);
      expect(finished?.data.passed).toBe(2);
      const verdicts = (await settle(hub, (e) => e.some((x) => x.kind === 'verdict.made' && x.subject === `claim:${claim!.id}`), 30_000)).filter((e) => e.kind === 'verdict.made' && e.subject === `claim:${claim!.id}`);
      expect(verdicts.at(-1)?.data.outcome, `the claim's verdict, made by the engine from the run: ${JSON.stringify(verdicts.at(-1)?.data.reasons)}`).toBe('PASS');
      const [requirement] = verdicts.at(-1)!.data.requirements as { req: string; outcome: string; runs: { counted: string[] } }[];
      expect(requirement?.outcome).toBe('PASS');
      expect(requirement?.runs.counted, 'the run it counted').toEqual([started!.data.run]);
      expect(started!.data.commit, 'on a snapshot of the uncommitted edit, not HEAD').not.toBe(readFileSync(join(repo, '.git/refs/heads/main'), 'utf8').trim());
      const held = events.find((e) => e.kind === 'stop.held')!;
      expect(held.data.claim).toBe(`claim:${claim!.id}`);
      const d = held.data as { question: number; slow: number; fast: number; snapshot_start: number; queue_wait: number; total: number };
      expect(d.question + d.slow + d.fast + d.snapshot_start + d.queue_wait, 'the parts sum to the hold').toBe(d.total);
      expect(d.fast, 'the check ran while the stop was held').toBeGreaterThan(0);
      expect(JSON.parse(r.stdout || '{}').decision, 'a green fast lane is no send-back').toBeUndefined();
      expect(stdoutOf(hub, started!, events), 'a claim\'s check is hermetic: it reads none of your files, trusted head or not (#30)').toContain('home: no');
    } finally { await stopHub(hub); }
  }, 240_000);

  it('a head with a commit no DeepBuild session recorded runs its checks only in the sandbox: none of your files', async () => {
    const { hub, s, ref, repo } = await world();
    try {
      // A stranger's commit, authored as you, made in a clone of their own and brought in by a fetch and a fast-forward
      // the hub never saw from any session's tool call: as a PR from a fork arrives.
      const { execFileSync } = await import('node:child_process');
      const { writeFileSync } = await import('node:fs');
      const g = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=you', '-c', 'user.email=you@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd });
      const fork = join(tempDir(), 'fork');
      g('/tmp', 'clone', '-q', repo, fork);
      writeFileSync(join(fork, 'src/users.ts'), 'export function getUser(id: string) {\n  return { id, name: "x" };\n}\n');
      g(fork, 'commit', '-qam', 'not from a session');
      g(repo, 'pull', '-q', '--ff-only', fork, 'main');
      await s.read('src/auth.ts');
      await s.edit('src/auth.ts', 'token.exp > 0', 'token.exp > Date.now()');
      await s.stop('Done with `src/auth.ts:2`.');
      const events = await settle(hub, (e) => e.some((x) => x.kind === 'stop.held'), HELD_WAIT);
      const [claim] = claimsOf(events, ref);
      const started = events.find((e) => e.kind === 'run.started' && e.data.claim === `claim:${claim!.id}`);
      expect(started, 'the check still runs, in the sandbox').toBeDefined();
      expect(stdoutOf(hub, started!, events), 'an untrusted head\'s run reads none of your files').toContain('home: no');
    } finally { await stopHub(hub); }
  }, 240_000);

  it('a fix check proven by its run on the merge base, which fails there on its assertion, is PASS (#31)', async () => {
    const { hub, s, ref, repo } = await world();
    try {
      const base = readFileSync(join(repo, '.git/refs/heads/main'), 'utf8').trim();
      await s.read('src/auth.ts');
      await s.edit('src/auth.ts', 'token.exp > 0', 'token.exp > Date.now()');
      const r = await s.stop('checkToken now compares `src/auth.ts:2` with the clock.');
      expect(JSON.parse(r.stdout || '{}').decision, `a PASS is no send-back: ${r.stdout}`).toBeUndefined();
      const events = await settle(hub, (e) => e.some((x) => x.kind === 'stop.held'), HELD_WAIT);
      const [claim] = claimsOf(events, ref);
      const runs = events.filter((e) => e.kind === 'run.started' && e.data.claim === `claim:${claim!.id}`);
      expect(runs.map((e) => e.data.commit), 'on the snapshot, then on the merge base').toEqual([expect.not.stringMatching(base), base]);
      const finished = runs.map((run) => events.find((e) => e.kind === 'run.finished' && e.data.run === run.data.run)?.data.outcome);
      expect(finished, 'passed on the snapshot, failed on the base').toEqual(['passed', 'failed']);
      const verdicts = (await settle(hub, (e) => e.some((x) => x.kind === 'verdict.made' && x.subject === `claim:${claim!.id}`), 30_000)).filter((e) => e.kind === 'verdict.made' && e.subject === `claim:${claim!.id}`);
      expect(verdicts.at(-1)?.data.outcome, `the verdict: ${JSON.stringify(verdicts.at(-1)?.data.reasons)}`).toBe('PASS');
    } finally { await stopHub(hub); }
  }, 240_000);

  it('a fix check that passes on the merge base makes the claim INVALID, recorded for a person and never sent back, and its checkouts are gone (#31)', async () => {
    const { hub, s, ref, repo } = await world({}, 'assert.ok(true);');
    try {
      const base = readFileSync(join(repo, '.git/refs/heads/main'), 'utf8').trim();
      await s.read('src/auth.ts');
      await s.edit('src/auth.ts', 'token.exp > 0', 'token.exp > Date.now()');
      const r = await s.stop('checkToken now compares `src/auth.ts:2` with the clock.');
      expect(JSON.parse(r.stdout || '{}').decision, `an INVALID is no send-back: ${r.stdout}`).toBeUndefined();
      const events = await settle(hub, (e) => e.some((x) => x.kind === 'stop.held'), HELD_WAIT);
      const [claim] = claimsOf(events, ref);
      const runs = events.filter((e) => e.kind === 'run.started' && e.data.claim === `claim:${claim!.id}`);
      expect(runs.map((e) => e.data.commit), 'on the snapshot, then on the merge base').toEqual([expect.not.stringMatching(base), base]);
      const verdicts = (await settle(hub, (e) => e.some((x) => x.kind === 'verdict.made' && x.subject === `claim:${claim!.id}`), 30_000)).filter((e) => e.kind === 'verdict.made' && e.subject === `claim:${claim!.id}`);
      expect(verdicts.at(-1)?.data.outcome, `the verdict: ${JSON.stringify(verdicts.at(-1)?.data.reasons)}`).toBe('INVALID');
      expect(JSON.stringify(verdicts.at(-1)?.data.reasons)).toContain('passes on the merge base');
      await settle(hub, () => readdirSync(join(hub.root, 'checkouts')).length === 0, HELD_WAIT);
      expect(readdirSync(join(hub.root, 'checkouts')), 'no checkout is left once no run is on it').toEqual([]);
    } finally { await stopHub(hub); }
  }, 240_000);

  it('a fast-lane check that fails sends the stop back in the same reply, naming the check', async () => {
    const { hub, s, ref } = await world();
    try {
      await s.read('src/auth.ts');
      await s.edit('src/auth.ts', 'token.exp > 0', 'token.exp > 1');
      const r = await s.stop('Done with `src/auth.ts`.');
      const reply = JSON.parse(r.stdout || '{}') as { decision?: string; reason?: string };
      expect(reply.decision, `sent back: ${r.stdout}`).toBe('block');
      expect(reply.reason).toContain(CHECK);
      const events = await allEvents(hub);
      const [claim] = claimsOf(events, ref);
      expect(claimsOf(events, ref).length).toBe(1);
      const verdict = events.filter((e) => e.kind === 'verdict.made' && e.subject === `claim:${claim!.id}`).at(-1);
      expect(verdict?.data.outcome, `the FAIL is the engine's verdict on the run: ${JSON.stringify(verdict?.data.reasons)}`).toBe('FAIL');
      expect(String(verdict?.data.smallest), 'its smallest failing case names the test').toContain('an expired token is rejected');
    } finally { await stopHub(hub); }
  }, 240_000);

  it('a later stop on the same claim counts only its own hold, not the lane\'s times again, and changes no code (#45)', async () => {
    const { hub, s, ref } = await world();
    try {
      await s.read('src/auth.ts');
      await s.edit('src/auth.ts', 'token.exp > 0', 'token.exp > 1');
      await s.stop('Done with `src/auth.ts`.');
      await settle(hub, (e) => e.filter((x) => x.kind === 'stop.held').length === 1, HELD_WAIT);
      await new Promise((r) => setTimeout(r, 1500));
      await s.stop('Done with `src/auth.ts`, as I said.');
      const events = await settle(hub, (e) => e.filter((x) => x.kind === 'stop.held').length === 2, HELD_WAIT);
      expect(claimsOf(events, ref).length, 'the same claim').toBe(1);
      const [first, again] = events.filter((e) => e.kind === 'stop.held') as (Ev & { data: { total: number; question: number; snapshot_start: number; queue_wait: number; slow: number; fast: number; code_changing: boolean; budget_cost: string[] } })[];
      const d = again!.data;
      expect(d.question + d.slow + d.fast + d.snapshot_start + d.queue_wait, 'the parts sum to the hold').toBe(d.total);
      expect(first!.data.code_changing, 'a new snapshot with a check').toBe(true);
      expect(again!.data.code_changing).toBe(false);
      expect(again!.data.budget_cost).toEqual([]);
      expect(again!.data.slow, 'the agent\'s time between the stops is no hold').toBe(0);
      expect(again!.data.fast).toBe(0);
      // The same open items twice stall the claim into one ask for you (#325), held for your answer: that time is yours.
      expect(d.total - d.question, 'its own hold, not the time since the first stop').toBeLessThan(1500);
    } finally { await stopHub(hub); }
  }, 240_000);
});
