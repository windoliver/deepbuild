import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  allEvents, askNamed, BEHAVIOR, draftFor, lastPos, lockedFor, makeWorld, QUESTION, req, said, Session, settle, sleep, startHub, taskOf, type Ev, type Hub,
} from '../../../tests/acceptance/29/h-d.ts';
import { approveChecks } from './approve-checks.js';

export const CHECK = '.deepbuild/checks/carry.sh';
export const PASSING = "#!/bin/sh\ngrep -q 'export function checkToken' src/auth.ts\n";
export const FAILING = "#!/bin/sh\ngrep -q 'export function neverWritten' src/auth.ts\n";
const SECOND = 'make the auth middleware log every rejected token';

const runsFor = (events: readonly Ev[], claim: string) => events.filter((e) => e.kind === 'run.started' && e.data.claim === claim);
const verdictsFor = (events: readonly Ev[], claim: string) => events.filter((e) => e.kind === 'verdict.made' && (e.subject === claim || e.data.claim === claim));

async function quiet(hub: Hub, claim: string): Promise<Ev[]> {
  const deadline = Date.now() + 120_000;
  let seen = -1;
  while (Date.now() < deadline) {
    const events = await allEvents(hub);
    const finished = new Set(events.filter((e) => e.kind === 'run.finished').map((e) => String(e.data.run)));
    const runs = runsFor(events, claim);
    const mine = runs.length + verdictsFor(events, claim).length;
    const done = verdictsFor(events, claim).length > 0 && runs.every((r) => finished.has(String(r.data.run)));
    if (done && mine === seen) return events;
    seen = done ? mine : -1;
    await sleep(2000);
  }
  return allEvents(hub);
}

async function stopFor(hub: Hub, s: Session, task: string, words: string): Promise<string> {
  const after = await lastPos(hub);
  await s.stop(words);
  const made = (await allEvents(hub)).find((e) => e.log_pos > after && e.kind === 'claim.made' && e.data.task_ref === task);
  if (!made) throw Error(`BLOCKED: the stop after work made no claim on ${task}`);
  return `claim:${made.id}`;
}

async function locked(hub: Hub, s: Session, text: string): Promise<string> {
  await s.typed(text);
  const events = await settle(hub, (e) => { const t = taskOf(askNamed(e, s, text)); return t !== undefined && lockedFor(e, t).length > 0; }, 60_000);
  const task = taskOf(askNamed(events, s, text));
  if (!task || !lockedFor(events, task).length) throw Error(`BLOCKED: "${text}" locked no definition: ${events.filter((e) => e.kind.startsWith('definition.')).map(said).join('; ') || 'none'}`);
  return task;
}

export interface Carried { runs: number; outcome: unknown; firstOutcome: unknown }

export async function secondAskOnTheSameTree(secondBytes: string): Promise<Carried & { hub: Hub }> {
  const w = makeWorld({ drafts: [BEHAVIOR, SECOND].map((ask) => draftFor(ask, { requirements: [req('R1', `${ask}: the check passes`, { check: CHECK, on_base: 'passes' })], deliverables: ['src/auth.ts'] })) });
  mkdirSync(join(w.repo, '.deepbuild', 'checks'), { recursive: true });
  writeFileSync(join(w.repo, CHECK), PASSING);
  chmodSync(join(w.repo, CHECK), 0o755);
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'add', '-A'], { cwd: w.repo });
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'the check'], { cwd: w.repo });
  const hub = await startHub(w);
  await approveChecks(w.root, w.home, w.repo);
  const s = new Session(w);
  await s.start();
  const first = await locked(hub, s, BEHAVIOR);
  await s.read('src/auth.ts');
  await s.edit('src/auth.ts', 'token.exp > 0', 'token.exp > Date.now()');
  await quiet(hub, await stopFor(hub, s, first, 'Expired tokens are rejected now.'));

  writeFileSync(join(w.repo, CHECK), secondBytes);
  await s.typed(QUESTION);
  await s.edit('src/auth.ts', 'token.exp > Date.now()', 'token.exp >= Date.now()');
  const onTree = await stopFor(hub, s, first, 'Done.');
  const firstOnTree = verdictsFor(await quiet(hub, onTree), onTree).at(-1);
  const ranOnTree = runsFor(await allEvents(hub), onTree);
  if (!ranOnTree.length) throw Error(`BLOCKED: ${first}'s claim on the tree holding the second bytes ran no check, so nothing is there to carry: ${said(firstOnTree)}`);

  const second = await locked(hub, s, SECOND);
  await s.edit('src/auth.ts', 'token.exp >= Date.now()', 'token.exp > Date.now()');
  await s.edit('src/auth.ts', 'token.exp > Date.now()', 'token.exp >= Date.now()');
  const claim = await stopFor(hub, s, second, 'Rejected tokens are logged now.');
  const events = await quiet(hub, claim);
  return { hub, runs: runsFor(events, claim).length, outcome: verdictsFor(events, claim).at(-1)?.data.outcome, firstOutcome: firstOnTree?.data.outcome };
}
