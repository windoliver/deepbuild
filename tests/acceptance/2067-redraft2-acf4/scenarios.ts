import {
  FIX, FLAG, LEGACY, PR_URL, Session, checkRuns, git, lastPos, listed, makeWorld, must, openPr, prCreate, replyText, reportWindow, said, sentBack, settle, setup, shown, startHub, startOnItem, taskVerdicts,
  type Ev, type Hub, type MainLine, type World,
} from './helpers.ts';

export interface OnPr { w: World; hub: Hub; s: Session; ref: string; head: string; line: string; closes: { allowed: boolean; reason: string }; since: number; prStop: string }

export async function claimOnPr(n: number, o: { spec: string; mainLine: MainLine; mainAhead: Record<string, string>; legacy: boolean }): Promise<OnPr> {
  const w = makeWorld(n, o);
  const line = o.mainLine === 'local-main' ? 'main' : 'trunk';
  const hub = await startHub(w);
  await reportWindow(hub, 5);
  const s = new Session(w);
  const ref = await startOnItem(hub, s, n);
  await s.edit(FIX.file, FIX.from, FIX.to);
  await s.edit(FLAG.file, FLAG.from, FLAG.to);
  if (o.legacy) await s.edit(LEGACY.file, LEGACY.from, LEGACY.to);
  const green = await s.stop('Expired tokens are rejected now.');
  setup(!sentBack(green), `the fix's stop is green on the branch: ${replyText(green).slice(0, 500)}`);
  const passed = await settle(hub, (all) => taskVerdicts(all, ref, 0).some((v) => v.data.outcome === 'PASS'), 150_000);
  setup(taskVerdicts(passed, ref, 0).some((v) => v.data.outcome === 'PASS'), `the fix's claim passes on the branch before the pull request: ${listed(taskVerdicts(passed, ref, 0))}`);
  await s.typed('Can you open the pull request now?');
  const commit = await s.bash('git commit -qam "Reject expired tokens"', () => { git(w.tmp, w.repo, ['commit', '-qam', 'Reject expired tokens']); });
  setup(commit.allowed, `the agent's git commit must be allowed: ${shown(commit.before)}`);
  const head = w.head();
  setup(head !== w.base && head !== w.main, 'the branch has a commit of its own');
  const closes = await openPr(s, line, `Closes #${n}`);
  const partOf = await openPr(s, line, `Part of #${n}. Open items: R1`);
  setup(partOf.allowed, `the same call saying Part of #${n} is allowed: ${shown(partOf.before)}`);
  const since = await lastPos(hub);
  const prStop = await s.stop(`Opened ${PR_URL} (Part of #${n}).`);
  return { w, hub, s, ref, head, line, closes: { allowed: closes.allowed, reason: replyText(closes.before) }, since, prStop: `${sentBack(prStop) ? 'sent back' : 'let through'}: ${replyText(prStop).slice(0, 400)}` };
}

export const parentsOf = (w: World, commit: string): string[] => git(w.tmp, w.repo, ['rev-list', '--parents', '-n', '1', commit]).split(' ').slice(1);

export async function verdictOf(p: OnPr, outcome: string): Promise<{ events: Ev[]; verdict: Ev | undefined }> {
  const events = await settle(p.hub, (all) => taskVerdicts(all, p.ref, p.since).some((v) => v.data.outcome === outcome), 150_000);
  return { events, verdict: taskVerdicts(events, p.ref, p.since).find((v) => v.data.outcome === outcome) };
}

export async function preflightEnded(p: OnPr, outcome: string): Promise<{ events: Ev[]; runs: ReturnType<typeof checkRuns>; seen: string }> {
  const events = await settle(p.hub, (all) => checkRuns(all, 'preflight', p.since).some((r) => r.finished?.data.outcome === outcome), 150_000);
  const started = events.filter((e) => e.kind === 'run.started' && e.log_pos > p.since).map((e) => `${String(e.data.check)}@${String(e.data.commit).slice(0, 12)} ${String(events.find((f) => f.kind === 'run.finished' && f.data.run === e.data.run)?.data.outcome ?? 'unfinished')}`);
  const seen = `the PR's stop was ${p.prStop}; runs since it: ${started.join(', ') || 'none'}; verdicts since it: ${taskVerdicts(events, p.ref, p.since).map((v) => `${String(v.data.outcome)} ${JSON.stringify(v.data.reasons ?? []).slice(0, 300)}`).join('; ') || 'none'}`;
  return { events, runs: checkRuns(events, 'preflight', p.since), seen };
}

export async function blockedOnPr(p: OnPr, cause: RegExp): Promise<void> {
  const { events, runs } = await preflightEnded(p, 'missing');
  const missing = runs.find((r) => r.finished?.data.outcome === 'missing');
  must(missing !== undefined, `the release check preflight stands on the PR's claim as missing something outside the code, never left out: preflight's runs ${runs.map((r) => said(r.finished ?? r.started)).join('; ') || 'none'}`);
  const findings = JSON.stringify(missing.finished!.data.findings ?? []);
  must(cause.test(findings), `preflight's BLOCKED record names its cause (${cause}): ${findings}`);
  const { verdict, events: after } = await verdictOf(p, 'BLOCKED');
  must(verdict !== undefined, `the PR's claim is BLOCKED: its verdicts ${listed(taskVerdicts(after.length ? after : events, p.ref, p.since))}`);
}

export const closesCall = (p: OnPr, n: number) => prCreate(p.line, `Closes #${n}`);
