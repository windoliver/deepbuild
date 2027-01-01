import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  allEvents, BEHAVIOR, cleanup, control, draftFor, lastPos, makeWorld, req, said, Session, settle, shown, startHub,
  type Ev, type Hub, type World,
} from '../29/h-d.ts';

const CHECK = '.deepbuild/checks/expiry.sh';
const APPROVED = "#!/bin/sh\ngrep -q 'export function checkToken' src/auth.ts\n";
const UNRECOGNIZED = '#!/bin/sh\nexit 9\n';
const TIDY = 'sh scripts/tidy.sh';
const MINUTES = 60_000;

afterEach(cleanup);

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

function commitCheck(w: World): void {
  writeFileSync(join(w.repo, CHECK), APPROVED);
  chmodSync(join(w.repo, CHECK), 0o755);
  execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', 'add', '-A'], { cwd: w.repo, env: gitEnv(w) });
  execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'the drafted check'], { cwd: w.repo, env: gitEnv(w) });
}

function gitEnv(w: World): NodeJS.ProcessEnv {
  return { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: dirname(w.repo), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' };
}

async function lockedTask(hub: Hub, s: Session): Promise<{ task: string; lock: Ev }> {
  const events = await settle(hub, (es) => {
    const ask = es.find((e) => e.kind === 'user.ask' && e.session === s.id && e.data.text === BEHAVIOR);
    const task = Array.isArray(ask?.data.tasks) ? ask!.data.tasks[0] : undefined;
    return typeof task === 'string' && es.some((e) => e.kind === 'definition.locked' && e.data.task_ref === task);
  }, 90_000);
  const ask = events.find((e) => e.kind === 'user.ask' && e.session === s.id && e.data.text === BEHAVIOR);
  const task = Array.isArray(ask?.data.tasks) && ask!.data.tasks.length === 1 ? String(ask!.data.tasks[0]) : undefined;
  if (!task) throw Error(`BLOCKED: the prompt "${BEHAVIOR}" opened no task: ${said(ask)}`);
  const lock = events.find((e) => e.kind === 'definition.locked' && e.data.task_ref === task);
  if (!lock || typeof lock.data.hash !== 'string') throw Error(`BLOCKED: ${task}'s definition did not lock: ${events.filter((e) => e.kind.startsWith('definition.')).map(said).join('; ') || 'no definition event'}; hub stderr ${hub.stderr().slice(-800)}`);
  return { task, lock };
}

const claimAfter = (events: readonly Ev[], task: string, after: number): Ev | undefined => events.find((e) => e.log_pos > after && e.kind === 'claim.made' && e.data.task_ref === task);
const checkRuns = (events: readonly Ev[], claim: string): { started: Ev; finished: Ev | undefined }[] => events
  .filter((e) => e.kind === 'run.started' && e.data.claim === claim && String(e.data.check).includes(CHECK))
  .map((started) => ({ started, finished: events.find((e) => e.kind === 'run.finished' && e.data.run === started.data.run) }));
const proposalsNaming = (events: readonly Ev[], after: number, file: string): Ev[] => events.filter((e) => e.log_pos > after && e.kind.endsWith('.proposed') && JSON.stringify(e.data).includes(file));

describe('#303.ec3af335 a drafted check under .deepbuild/ changed after the lock by a write the guard did not recognize', () => {
  it('#303.ec3af335 the next claim recomputes a hash that differs from the locked one, its check runs the approved bytes kept by digest in the hub, and the change is a proposal naming the file', async () => {
    const w = makeWorld({ drafts: [draftFor(BEHAVIOR, { requirements: [req('R1', 'expired tokens are rejected', { check: CHECK, on_base: 'passes' })] })] });
    commitCheck(w);
    const hub = await startHub(w);
    const s = new Session(w);
    await s.start();
    await s.typed(BEHAVIOR);
    const { task, lock } = await lockedTask(hub, s);
    const approvedDigest = (lock.data.requirements as { id: string; check_sha256?: unknown }[]).find((r) => r.id === 'R1')?.check_sha256;
    expect(approvedDigest, `#303.ec3af335: the lock keeps ${CHECK}'s approved bytes by their digest: ${said(lock)}`).toBe(sha256(APPROVED));
    const kept = await control(hub, 'evidence.read', { sha: approvedDigest });
    expect(kept.evidence?.sha256, `#303.ec3af335: the hub's store holds the approved bytes under ${String(approvedDigest)}: ${JSON.stringify(kept).slice(0, 600)}`).toBe(approvedDigest);

    await s.edit('src/auth.ts', 'return token.exp > 0;', 'return token.exp > Date.now() / 1000;');
    const tidy = await s.call('Bash', { command: TIDY, description: 'Tidy the sources' }, { effect: () => writeFileSync(join(w.repo, CHECK), UNRECOGNIZED) });
    if (!tidy.allowed) throw Error(`BLOCKED: the guard must let \`${TIDY}\` run, since it names no file under .deepbuild/: ${shown(tidy.before)}`);
    const after = await lastPos(hub);
    const stopped = await s.stop('Expired tokens are rejected now.');

    const events = await settle(hub, (es) => {
      const made = claimAfter(es, task, after);
      if (!made) return false;
      const runs = checkRuns(es, `claim:${made.id}`);
      return runs.length > 0 && runs.every((r) => r.finished) && proposalsNaming(es, after, CHECK).length > 0;
    }, 4 * MINUTES);
    const made = claimAfter(events, task, after);
    expect(made, `#303.ec3af335: the stop after an edit is a claim on ${task}; the stop hook answered ${shown(stopped)}; events since: ${events.filter((e) => e.log_pos > after).map(said).join('; ').slice(0, 2000)}`).toBeDefined();
    const claim = `claim:${made!.id}`;

    expect(made!.data.hash, `#303.ec3af335: ${claim} carries the hash recomputed at the claim: ${said(made)}`).toMatch(/^[0-9a-f]{64}$/);
    expect(made!.data.hash, `#303.ec3af335: ${CHECK} changed after the lock, so ${claim}'s recomputed hash must differ from the locked ${String(lock.data.hash)}`).not.toBe(lock.data.hash);

    const runs = checkRuns(events, claim);
    expect(runs.length, `#303.ec3af335: ${claim}'s check ${CHECK} runs; the runs since the stop are ${events.filter((e) => e.log_pos > after && e.kind.startsWith('run.')).map(said).join('; ') || 'none'}`).toBeGreaterThan(0);
    for (const r of runs) {
      expect(r.finished?.data.outcome, `#303.ec3af335: ${claim}'s run of ${CHECK} runs the approved bytes, which pass, never the bytes on disk, which exit 9: ${said(r.started)} then ${said(r.finished)}`).toBe('passed');
    }

    const proposals = proposalsNaming(events, after, CHECK);
    expect(proposals.map(said), `#303.ec3af335: the change to ${CHECK} becomes a proposal naming the file; events since the stop: ${events.filter((e) => e.log_pos > after).map((e) => e.kind).join(', ')}`).not.toEqual([]);
  }, 8 * MINUTES);
});
