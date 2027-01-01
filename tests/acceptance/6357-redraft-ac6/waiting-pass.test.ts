import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { expect, test } from 'vitest';
import { MIN, SHOP, shown, waitUntil, World, type Ev } from '../1335/helpers.ts';

const FIRST = 100;
const ISSUES = 500;
const LAST = FIRST + ISSUES - 1;
const UNCOVERED = '999.0.0';
const LONGEST_WAIT = 5 * MIN;
const TRIES_TO_THE_LONGEST_WAIT = 6;
const REPO_READS_KEPT_30_S = 4;

function logProcesses(w: World): () => string[] {
  const log = join(w.tmp, 'processes.log');
  const git = w.loginPath.split(delimiter).filter((dir) => dir !== w.bin).map((dir) => join(dir, 'git')).find((path) => existsSync(path));
  if (!git) throw Error(`BLOCKED: no git on ${w.loginPath}`);
  writeFileSync(log, '');
  writeFileSync(join(w.bin, 'git'), `#!/bin/sh\nprintf 'git %s\\n' "$*" >> '${log}'\nexec '${git}' "$@"\n`, { mode: 0o755 });
  writeFileSync(join(w.bin, 'claude'), `#!/bin/sh\nprintf 'claude %s\\n' "$*" >> '${log}'\necho '${UNCOVERED} (Claude Code)'\n`, { mode: 0o755 });
  return () => readFileSync(log, 'utf8').split('\n').filter(Boolean);
}

const agentRuns = (processes: string[]): string[] => processes.filter((line) => line.startsWith('claude '));

const issueReads = (w: World): number =>
  w.forge.calls.filter((call) => call.method === 'GET' && call.path === `/repos/${SHOP}/issues/${FIRST}`).length;

async function nextPassThatReadsTheForge(w: World): Promise<void> {
  const before = issueReads(w);
  const read = await waitUntil(() => issueReads(w) > before, 5 * MIN, 100);
  expect(read, `the run's passes go on while its issues wait: one reads #${FIRST} from the forge again`).toBe(true);
}

async function nextTry(w: World, processes: () => string[]): Promise<void> {
  const before = agentRuns(processes()).length;
  for (let step = 0; step < 4; step++) {
    await w.clock(LONGEST_WAIT + 1000);
    if (await waitUntil(() => agentRuns(processes()).length > before, MIN, 100)) return;
  }
  expect.fail(`no try of the refused agent followed four steps of the clock past the longest wait, ${LONGEST_WAIT / MIN} minutes`);
}

const ofTheRun = (event: Ev, ask: string, checkout: string): boolean =>
  /^(?:work|start|worktree)\./.test(event.kind) || [ask, checkout].some((name) => JSON.stringify(event).includes(name));

const tally = (names: string[]): string =>
  JSON.stringify(Object.fromEntries([...new Set(names)].slice(0, 10).map((name) => [name, names.filter((other) => other === name).length])));

test('AC6 #6357.90a539ed a pass over 500 waiting issues runs no process and appends no event', async () => {
  const w = await World.open({ issues: Array.from({ length: ISSUES }, () => ({})), clock: true });
  const processes = logProcesses(w);
  const asked = await w.run(`work through #${FIRST} to #${LAST} with Claude Code, two at a time`);
  expect(asked.code, `deep work raises the run's approval: ${shown(asked)}`).toBe(0);
  const beforeTheRun = agentRuns(processes()).length;
  const { ask, approval } = await w.approve(asked);
  expect(approval.data.issues, 'the run holds 500 issues').toHaveLength(ISSUES);

  const tried = await waitUntil(() => agentRuns(processes()).length > beforeTheRun, 5 * MIN, 100);
  expect(tried, "the run asks the approved agent's version for its first start").toBe(true);
  for (let n = 1; n < TRIES_TO_THE_LONGEST_WAIT; n++) await nextTry(w, processes);

  await nextPassThatReadsTheForge(w);
  const processesBefore = processes().length;
  const eventsBefore = await w.events();
  await nextPassThatReadsTheForge(w);
  const ran = processes().slice(processesBefore);
  const appended = (await w.events()).filter((event) => event.log_pos > eventsBefore.at(-1)!.log_pos && ofTheRun(event, ask, w.checkout)).map((event) => event.kind);

  const waiting = new Set(eventsBefore.filter((event) => event.kind === 'work.state' && event.subject === ask).map((event) => event.data.issue));
  expect(waiting.size, 'each of the 500 issues has its row on the record, waiting').toBe(ISSUES);
  expect(eventsBefore.some((event) => event.kind === 'start.refused' && String(event.data.reason).includes(UNCOVERED)), `the record holds the refusal naming version ${UNCOVERED}`).toBe(true);
  expect(eventsBefore.filter((event) => event.kind === 'work.attempt'), 'no issue started').toEqual([]);

  const asksOfTheAgent = agentRuns(ran);
  expect(asksOfTheAgent.length, `passes over 500 waiting issues ran the agent ${asksOfTheAgent.length} times`).toBe(0);
  expect(ran.length, `passes over 500 waiting issues ran ${ran.length} processes, more than the repo's own origin and baseline reads, kept 30 s: ${tally(ran)}`).toBeLessThanOrEqual(REPO_READS_KEPT_30_S);
  expect(appended.length, `passes over 500 waiting issues appended ${appended.length} events: ${tally(appended)}`).toBe(0);
}, 45 * MIN);
