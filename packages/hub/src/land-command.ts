// `deep land` and `deep work` (#1331, #1332): landing in turn and the work run, over the running hub, from your own
// terminal. `deep land judge` judges each open pull request that links an issue on its merge with the default branch's
// head and lands nothing; `deep land` runs one round of landings; `deep work --issues <n,...> --once` makes one pass of
// a run over a fixed set. `deep work "<scope>"` raises a run's one approval, `deep work show` prints each issue's state
// word and what it waits for, and `deep work pause` stops new starts while running turns finish.
import { resolve } from 'node:path';
import { call, notAnswered, UNDECIDED_CODES } from './client.js';
import { hubControl } from './paths.js';
import { minutes } from './check-queue.js';
import { toApprove } from './start-command.js';
import { visible } from './visible.js';
import { startOf } from './wire.js';

const LAND = 'Usage: deep land [judge] --repo <checkout> [--json]   judge each open PR on its merge with main, or land the PASSes in turn';
const WORK = `Usage: deep work "<scope>" [--repo <checkout>] [--json]   one approval for a run over the issues your words name, or a standing run over a rule
       deep work show | pause [--repo <checkout>] [--json]
       deep work --repo <checkout> --issues <n,...> --once [--json]   one pass of a run over a fixed set of issues`;

const flag = (args: readonly string[], name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
async function send(method: string, params: Record<string, unknown>, print: (r: Record<string, unknown>) => string = (r) => JSON.stringify(r)): Promise<number> {
  try {
    // The CLI names its own process, so a call from inside an agent's process tree is refused as that session's.
    const { path: socket, token } = hubControl();
    const reply = await call(socket, token, method, params, { pid: process.pid, start: (await startOf(process.pid)) ?? '' });
    if ('error' in reply) {
      process.stderr.write(`${reply.error.remediation}\n`);
      return UNDECIDED_CODES.has(reply.error.code) ? 3 : 1;
    }
    process.stdout.write(`${print(reply.result)}\n`);
    return 0;
  } catch (error) {
    return notAnswered(error);
  }
}

interface Round { landed: { pr: number; issue: number; commit: string }[]; held: { pr: number; issue: number; reason: string }[]; sent_back: { pr: number; issue: number; files: string[] }[]; stopped: { commit: string } | null }
const roundLines = (nothing: string) => (r: Record<string, unknown>): string => {
  const { landed, held, sent_back, stopped } = r as unknown as Round;
  return [
    ...landed.map((l) => `PR #${l.pr} landed for issue #${l.issue}, as ${l.commit.slice(0, 12)}`),
    ...sent_back.map((b) => `PR #${b.pr} for issue #${b.issue} is sent back: it conflicts with main in ${b.files.join(', ')}`),
    ...held.map((h) => `PR #${h.pr} for issue #${h.issue} is held: ${h.reason.replace(/\s+/g, ' ')}`),
    ...(stopped ? [`Nothing more lands until main is green again: it went red at ${stopped.commit.slice(0, 12)}`] : []),
  ].join('\n') || nothing;
};

export async function landCommand(args: readonly string[]): Promise<number> {
  const judge = args[0] === 'judge';
  const rest = judge ? args.slice(1) : args;
  const repo = flag(rest, '--repo');
  if (!repo || rest.some((a, i) => !['--repo', '--json'].includes(a) && rest[i - 1] !== '--repo')) {
    process.stderr.write(`${LAND}\n`);
    return 2;
  }
  const print = roundLines(judge ? 'Nothing is held: deep land lands each PASS.' : 'Nothing to land: deep land judge judges each open pull request that links an issue.');
  return send(judge ? 'land.judge' : 'land.round', { repo: resolve(repo) }, rest.includes('--json') ? undefined : print);
}

export async function workCommand(args: readonly string[]): Promise<number> {
  const json = args.includes('--json');
  const words = args[0] !== undefined && !args[0].startsWith('-') ? args[0] : undefined;
  if (words !== undefined) {
    const rest = args.slice(1);
    if (rest.some((a, i) => a !== '--json' && a !== '--repo' && rest[i - 1] !== '--repo')) {
      process.stderr.write(`${WORK}\n`);
      return 2;
    }
    const repo = resolve(flag(rest, '--repo') ?? '.');
    if (words === 'show') return send('work.show', { repo }, json ? undefined : shown);
    if (words === 'pause') return send('work.pause', { repo }, json ? undefined : (r) => `Paused: ${(r.paused as string[]).join(', ') || 'no run was running'}`);
    return send('work.approve', { repo, scope: words }, json ? undefined : toApprove);
  }
  const repo = flag(args, '--repo');
  const issues = (flag(args, '--issues') ?? '').split(',').filter(Boolean).map(Number);
  const known = (a: string, i: number): boolean => ['--repo', '--issues', '--once', '--json'].includes(a) || ['--repo', '--issues'].includes(args[i - 1] ?? '');
  if (!repo || !args.every(known) || !args.includes('--once') || !issues.length || issues.some((n) => !Number.isSafeInteger(n) || n <= 0)) {
    process.stderr.write(`${WORK}\n`);
    return 2;
  }
  return send('work.once', { repo: resolve(repo), issues });
}

/**
 * `deep work show` as lines: each run, then each issue's state word and what it waits for. A standing run (#1335) adds
 * its rule, the issues that stay out with why, and its last weekly notice.
 */
function shown(r: Record<string, unknown>): string {
  type Notice = { landed: number[]; left: { issue: number; word: string }[]; spent: { attempts: number; usd: number | null } };
  const runs = r.runs as { ask: string; paused: boolean; breaker?: string; rule?: string; issues: { issue: number; word: string; waits_on: string | null }[]; left_out?: { issue: number; why: string }[]; notices?: Notice[]; queue: { claims: number; oldest_ms: number | null; claim: string | null; bound_ms: number }; attempts: { issue: number; attempt: number; held_ms: number; worked_ms: number }[]; races?: { issue: number; bound: number; started: number; passes: number; best: { attempt: number; score: number | null } | null; base: number | null; unit: string | null; tries: { attempt: number; score: number | null; reads: string; why: string }[] }[] }[];
  if (!runs.length) return 'No work run yet: start one with deep work "<scope>".';
  interface Compared {
    reference: { kind: string; handle: string; name: string };
    goal: { version: number; checks: { request: string; task: string }[] };
    waits_on: string | null;
    differences: { commit: string; requests: number; more: number; refused: string | null; proposed: { request: unknown; ask: string | null; row: number | null }[]; dropped: { request: unknown; why: string }[]; left_out: { request: unknown; ask: string }[]; kept: { request: unknown; decision: string }[] } | null;
  }
  const week = (n: Notice): string => `  this week: landed ${n.landed.map((i) => `#${i}`).join(', ') || 'nothing'}; left ${n.left.map((i) => `#${i.issue} (${i.word})`).join(', ') || 'nothing'}; spent ${n.spent.attempts} attempt${n.spent.attempts === 1 ? '' : 's'}${n.spent.usd !== null ? `, $${n.spent.usd}` : ''}`;
  const tried = (run: (typeof runs)[number], a: { issue: number; attempt: number }): string => {
    const race = run.races?.find((x) => x.issue === a.issue);
    const t = race?.tries.find((x) => x.attempt === a.attempt);
    if (!t) return '';
    const at = t.score === null ? '' : ` at ${t.score}${race!.unit ? ` ${race!.unit}` : ''}`;
    return ` ${t.reads}${at}${/^(FAIL|INVALID|BLOCKED|INCONCLUSIVE)$/.test(t.reads) ? ` (${t.why.slice(t.reads.length + 2)})` : ''};`;
  };
  const named = (request: unknown): string => visible(JSON.stringify(request));
  const compared = ({ reference, goal, waits_on, differences: d }: (typeof runs)[number] & Partial<Compared>): string[] => (reference ? [
    `  compared with ${visible(reference.name)}, the ${reference.kind} ${reference.handle}: ${!d ? `not yet, ${visible(waits_on ?? 'its issues land first')}` : d.refused !== null ? `it couldn't be, ${visible(d.refused)}` : `${d.requests} request${d.requests === 1 ? '' : 's'} on ${d.commit.slice(0, 12)}${d.more ? `, ${d.more} more to check next` : ''}`}`,
    ...(d && waits_on ? [`  next: ${visible(waits_on)}`] : []),
    ...(d?.proposed ?? []).map((p) => `  differs on ${named(p.request)}: ${p.row === null ? 'its row comes next' : `waits on ${p.ask} row ${p.row}`}`),
    ...(d?.dropped ?? []).map((p) => `  dropped ${named(p.request)}: ${visible(p.why)}`),
    ...(d?.left_out ?? []).map((p) => `  left out ${named(p.request)}: ${p.ask}`),
    ...(d?.kept ?? []).map((p) => `  kept ${named(p.request)}: ${p.decision}`),
    ...goal!.checks.map((c) => `  goal version ${goal!.version} holds ${named(c.request)}: ${c.task}`),
  ] : []);
  return runs.map((run) => [
    `${run.ask}${run.rule ? ` standing on "${run.rule}"` : ''}${run.paused ? ` (paused${run.breaker ? `: ${run.breaker}` : ''})` : ''}`,
    ...run.issues.map((i) => `  #${i.issue}  ${i.word}${i.waits_on ? `  waits on ${i.waits_on}` : ''}`),
    ...run.attempts.map((a) => `  #${a.issue}  attempt ${a.attempt}:${tried(run, a)} worked ${minutes(a.worked_ms)}, held at a stop ${minutes(a.held_ms)}`),
    ...(run.races ?? []).map((x) => `  #${x.issue}  race: ${x.started} of ${x.bound} attempts started, ${x.passes} PASS${x.passes === 1 ? '' : 'es'}${x.best ? `, best attempt ${x.best.attempt} at ${x.best.score ?? 'no score'}${x.unit ? ` ${x.unit}` : ''}` : ''}; the base ${x.base === null ? 'read no score' : `read ${x.base}${x.unit ? ` ${x.unit}` : ''}`}`),
    `  ${run.queue.claims === 1 ? '1 claim waits' : `${run.queue.claims || 'no'} claims wait`} for checks${run.queue.claim ? `, the oldest ${run.queue.claim} for ${minutes(run.queue.oldest_ms!)}` : ''}; no attempt starts past ${minutes(run.queue.bound_ms)}`,
    ...compared(run),
    ...(run.left_out ?? []).map((i) => `  #${i.issue}  stays out: ${i.why}`),
    ...(run.notices?.length ? [week(run.notices.at(-1)!)] : []),
  ].join('\n')).join('\n');
}
