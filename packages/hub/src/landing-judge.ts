// What a landing judges (#1331, #1347): a change's merge with the head it lands on, claimed and judged in a checkout of
// its own, and a landed claim's newest recorded verdict (#1345).
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { canonicalize, sha256Hex } from '@deepbuild/contracts';
import { gitEnv } from '@deepbuild/gate';
import { AskTasks } from './ask-tasks.js';
import { readIssue, recordedFetch } from './issue-source.js';
import { DAY, ghToken, letters } from './hub-shared.js';
import type { Outcome } from './landing.js';
import type { LandsOn } from './session-types.js';
import { scoreOf } from '@deepbuild/verdicts';
import type { StopJudgingOptions } from './stop-judging-options.js';

/** How long a landing's judgement waits for its verdict (#1331). */
const VERDICT_WAIT_MS = 30 * 60_000;
export const headKey = (repo: string, pr: number): string => sha256Hex(canonicalize({ kind: 'landing.head', repo, pr }));
export const UNTRUSTED_HEAD = 'untrusted head: ';
const headLanding = (l: LandsOn): string => `the landing of PR #${l.pr} of ${l.repo} at ${l.head.slice(0, 12)}`;
export const UNTRUSTED_PROJECT = 'project trust: the repo\'s spec checks never run until you trust the project, so this claim is watch-only';

interface Judged { claim: string; outcome: Outcome; requirements: { req: string; text: string; settled_by: string | null; outcome: string; oracle?: string | null }[]; reasons: string[]; unblocks?: string[]; untrusted?: LandsOn['untrusted'] }

export class LandingJudge {
  constructor(private readonly o: {
    options(): StopJudgingOptions;
    /** A claim's gate lane and its verdict's write, while either is unfinished. */
    lane(claim: string): Promise<unknown> | undefined; written(claim: string): Promise<unknown> | undefined;
    /** The judgement ended: what its stand-in session's claims keep in memory goes. */
    forget(session: string): void;
    projectTrusted(folder: string): Promise<boolean>;
  }) {}
  private get services(): StopJudgingOptions['services'] { return this.o.options().services; }
  private get settings(): StopJudgingOptions['settings'] { return this.o.options().settings; }

  async trusts(l: LandsOn, what = l.untrusted): Promise<boolean> {
    if (what === 'project') return this.o.projectTrusted(l.checkout);
    return l.repo === undefined || (await this.headAsk(l))?.answer === 'done' || (await this.services.github?.trusted(l.repo, l.checkout, l.head, { main: l.main, from: l.from })) === true;
  }
  private async headAsk(l: LandsOn): Promise<{ handle: string; status: string; answer: string | null } | undefined> {
    if (l.repo === undefined || l.pr === undefined) return undefined;
    const [row] = (await this.services.record.raw(`SELECT 'ask:' || a.id AS handle, a.status AS status, CASE a.status WHEN 'answered' THEN json_extract(a.answer, '$') END AS answer FROM asks a JOIN events e ON e.id = a.id
      WHERE a.key = ? AND json_extract(a.pinned_to, '$.ref') = ? AND e.writer = 'core' AND a.status IN ('open', 'later', 'answered', 'defaulted') ORDER BY e.log_pos DESC LIMIT 1`, [headKey(l.repo, l.pr), l.head])) as { handle: string; status: string; answer: string | null }[];
    return row;
  }
  private async headDoubt(l: LandsOn): Promise<{ why: string; unread?: true } | undefined> {
    const head = l.head.slice(0, 12);
    try {
      if (await (l.headTrusted ??= this.trusts(l, 'head'))) return undefined;
      return { why: `${UNTRUSTED_HEAD}a commit of ${head} came from no session here, and GitHub names neither your login nor an account under github.yours in config.json as its pusher` };
    } catch (error) {
      return { why: `${UNTRUSTED_HEAD}who pushed ${head} couldn't be read (${error instanceof Error ? error.message : String(error)})`, unread: true };
    }
  }
  async headMoved(l: LandsOn & { repo: string; pr: number }, itself = false): Promise<void> {
    const waiting = (await this.services.record.raw(`SELECT DISTINCT json_extract(pinned_to, '$.ref') AS head FROM asks WHERE key = ? AND status IN ('open', 'later')`, [headKey(l.repo, l.pr)])) as { head: string }[];
    for (const { head } of waiting) if (itself || head !== l.head) await this.services.asks.stillFails(headLanding({ ...l, head }), [], headLanding({ ...l, head }));
  }
  async untrustedHead(l: LandsOn & { repo: string; pr: number; issue: number; login: string; claim: string }, lost = false): Promise<{ why: string; asks: string[]; unread?: true; left?: true } | undefined> {
    const doubt = await this.headDoubt(l);
    if (!doubt || doubt.unread || lost) {
      await this.headMoved(l, !doubt || lost);
      return doubt && { ...doubt, asks: [] };
    }
    const had = await this.headAsk(l);
    if (had) return { why: doubt.why, asks: [had.handle], ...(had.status === 'open' || had.status === 'later' ? {} : { left: true }) };
    const [base, commit] = [l.main.slice(0, 12), l.head.slice(0, 12)];
    const asked = await this.services.asks.raise({ writer: 'core', actor: 'you', scope: 'you' }, 'check.unblock', {
      kind: 'unblock', may_answer: 'trusted_path',
      question: `PR #${l.pr} for #${l.issue}, opened by ${l.login || 'another account'}, holds a commit that isn't yours. Let it land once its checks pass?`,
      options: [{ id: 'done', label: 'Let it land', decision: 'none' }, { id: 'wait', label: 'Leave it waiting', decision: 'none' }],
      recommended: null, deadline: this.services.now() + 2 * DAY, fallback: 'you', default: 'wait', provisional: false, owner: 'you', key: headKey(l.repo, l.pr), pinned_to: { kind: 'commit', ref: l.head },
      steps: [
        'Read what it changes',
        `"Let it land" covers commit ${commit} alone: its checks run as yours do, outside the sandbox and with your credentials where the spec says so. A later push asks again`,
        'If the account is yours, name it under github.yours in config.json, and nothing it pushes asks again',
      ],
      where: `https://github.com/${l.repo}/compare/${base}...${commit}`, why: doubt.why.slice(UNTRUSTED_HEAD.length, 8192), unblocks: [l.claim], proves: headLanding(l),
    });
    return { why: doubt.why, asks: [asked] };
  }
  async refuseUntrusted(l: LandsOn): Promise<void> {
    const refuse = (what: 'project' | 'head', why: string): never => {
      l.untrusted = what;
      throw Error(`${why}, so nothing of it leaves the sandbox or gets your credentials`);
    };
    if (!(await this.trusts(l, 'project'))) refuse('project', `untrusted project: you haven't trusted ${l.checkout}`);
    const doubt = await this.headDoubt(l);
    if (doubt) refuse('head', doubt.why);
  }

  /**
   * A change judged on its merge with the default branch's head (#1331): the issue's task, opened once from its
   * reading, claims the merge commit in a worktree of its own, as `session` did a stop; its slow checks start, and its
   * verdict is read once made. Each check whose key the merge didn't change carries from the run that made it (#1018).
   */
  async judgeLanding(r: LandsOn & { repo: string; issue: number; pr: number; commit: string; session: string }): Promise<Judged | undefined> {
    const [owner, name] = r.repo.split('/') as [string, string];
    const fetch = this.settings.github ? recordedFetch(this.settings.github) : this.services.forge.issues(this.settings.forge, process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN ?? await ghToken());
    // A reading with no revision time is revised by its text: the definition still names the issue it locked from.
    const readings = (await readIssue(fetch, owner, name, r.issue, this.settings.plant).catch(() => undefined))?.map((x) => (x.updated ? x : { ...x, updated: sha256Hex(new TextEncoder().encode(x.body)) }));
    if (!readings?.[0]) throw Error(`issue #${r.issue} of ${r.repo} couldn't be read, so its change can't be judged`);
    return this.judgeMerge({ landsOn: { checkout: r.checkout, main: r.main, head: r.head, repo: r.repo, pr: r.pr, from: r.from }, commit: r.commit, session: r.session, item: { ...readings[0], readings }, tree: join(this.services.root.dir, 'landing', 'trees', letters(r.session)), keep: false });
  }
  /**
   * A workspace task's change judged on its merge with the workspace's main (#1347), as a pull request's is, from the
   * task's record item and with no forge. Its checkout stays, one per task, so a drift runs its checks again there.
   */
  judgeTask(r: { folder: string; item: Parameters<AskTasks['landing']>[0]['item']; commit: string; main: string; head: string; session: string }): Promise<Judged | undefined> {
    const tree = join(this.services.root.dir, 'landing', 'tasks', letters(r.item.source_id));
    return this.judgeMerge({ landsOn: { checkout: r.folder, main: r.main, head: r.head }, commit: r.commit, session: r.session, item: { ...r.item, readings: [r.item] }, tree, keep: true });
  }
  private async judgeMerge(r: { landsOn: LandsOn; commit: string; session: string; item: Parameters<AskTasks['landing']>[0]['item']; tree: string; keep: boolean }): Promise<Judged | undefined> {
    const { item, tree, landsOn } = r;
    const { checkout } = landsOn;
    mkdirSync(dirname(tree), { recursive: true });
    const worktree = (...args: string[]) => new Promise<void>((done, fail) => execFile('git', ['-C', checkout, '-c', 'core.hooksPath=/dev/null', 'worktree', ...args], { env: gitEnv() }, (error) => (error ? fail(error) : done())));
    // A checkout kept from the task's last judgement, or left by a hub that died during one, gives way to this one: the same repo, so its claims' commits stay reachable.
    if (existsSync(tree)) await worktree('remove', '--force', tree).catch(() => rmSync(tree, { recursive: true, force: true }));
    await worktree('add', '--quiet', '--detach', '--force', tree, r.commit);
    // The checkout's installs serve the claim's checks: a link, which the gate's checkouts clone from where it points.
    for (const dep of ['node_modules', '.venv']) if (existsSync(join(checkout, dep)) && !existsSync(join(tree, dep))) symlinkSync(join(checkout, dep), join(tree, dep));
    try {
      this.o.options().state().live.set(r.session, { agent: 'claude-code', cwd: tree, last: this.services.now(), calls: new Map(), wakeups: [], crons: new Map(), background: new Map(), looping: false, turn: 0, judged: false, landsOn });
      const made = await this.services.tasks.landing({ session: r.session, cwd: tree, item, at: this.services.now() });
      if (!made) return undefined;
      await this.o.lane(made.claim)?.catch(() => undefined);
      // Nothing sends this claim on: its slow checks start now, as a turn's end starts them.
      await this.services.gate.turnEnded(made.claim, [], this.services.now(), { session: r.session, origin: 'person', due: null, starter: 'claim' }).catch(() => undefined);
      // The verdict the core recorded, once the gate's is no longer pending: what the poster posts and the record keeps.
      const until = Date.now() + VERDICT_WAIT_MS + this.services.gate.declaredMs(made.claim);
      for (;;) {
        await this.o.written(made.claim)?.catch(() => undefined);
        if (this.o.options().kernel.stopping) return undefined;
        const v = this.services.gate.verdictOf(made.claim);
        const running = v?.checks.some((c) => c.outcome === 'pending') && v.checks.every((c) => c.outcome === 'PASS' || c.outcome === 'pending');
        const [row] = !v || !(v.outcome === 'pending' || running || this.services.gate.unwritten.has(made.claim)) ? (await this.services.record.raw(`SELECT outcome, requirements, reasons FROM verdicts WHERE claim_id = ? ORDER BY created DESC LIMIT 1`, [made.claim.slice(6)])) as { outcome: Outcome; requirements: string | null; reasons: string | null }[] : [];
        // A verdict that waits only on your answer to requirements whose oracle is you, every other one and every check
        // passed (#1345): it's judged now, INCONCLUSIVE, with those requirements pending, and never recorded as made.
        const calls = !row && v && v.checks.every((c) => c.outcome === 'PASS') && v.requirements.some((q) => q.oracle === 'person' && q.outcome === 'pending') && v.requirements.every((q) => q.outcome === 'PASS' || (q.oracle === 'person' && q.outcome === 'pending'));
        if (row || calls) {
          const requirements = await this.landingRequirements(made.task, row ? JSON.parse(row.requirements ?? '[]') as { req: string; outcome: string; oracle?: string }[] : v!.requirements);
          const { untrusted } = landsOn;
          const unblocks = [
            ...(v?.asks ?? []).filter((a) => a.kind === 'unblock').map((a) => a.question),
            ...(untrusted === 'project' ? [`You haven't trusted ${checkout}, so the checks its spec names never run: open it once in Claude Code or Codex and say you trust it.`] : []),
          ];
          const said = { outcome: row?.outcome ?? 'INCONCLUSIVE' as const, requirements, reasons: row ? JSON.parse(row.reasons ?? '[]') as string[] : [] };
          const unrun = untrusted === 'project' && said.outcome !== 'FAIL';
          const reasons = unrun && !said.reasons.includes(UNTRUSTED_PROJECT) ? [UNTRUSTED_PROJECT, ...said.reasons] : said.reasons;
          const outcome = unrun ? 'BLOCKED' : said.outcome;
          const edits = outcome !== 'FAIL' ? await this.scoredEdits(checkout, r.commit, made.task) : [];
          return { claim: made.claim, outcome: edits.length ? 'INVALID' : outcome, requirements, reasons: edits.length ? [`its change edits ${edits.join(', ')}, which only you change`, ...reasons] : reasons, ...(unblocks.length ? { unblocks } : {}), ...(untrusted ? { untrusted } : {}) };
        }
        if (Date.now() > until) return undefined;
        await new Promise((done) => setTimeout(done, 200));
      }
    } finally {
      this.o.options().state().live.delete(r.session);
      this.o.forget(r.session);
      if (!r.keep) await worktree('remove', '--force', tree).catch(() => undefined);
    }
  }

  private async scoredEdits(checkout: string, commit: string, task: string): Promise<string[]> {
    const locked = await this.services.tasks.lockedRequirements(task);
    const files = locked.some((q) => q.score) ? locked.flatMap((q) => q.files) : [];
    if (!files.length) return [];
    return new Promise((done, fail) => execFile('git', ['--literal-pathspecs', '-C', checkout, 'diff', '--name-only', '--no-renames', '--diff-filter=a', '-z', `${commit}^1`, commit, '--', ...files], { env: gitEnv() }, (error, out) => (error ? fail(error) : done(out.split('\0').filter(Boolean)))));
  }
  /** A verdict's requirements as the landing reads them: each one's text and what alone settles it, from the task's locked definition, and whose word decides it. */
  private async landingRequirements(task: string, read: { req: string; outcome: string; oracle?: string }[]): Promise<{ req: string; text: string; settled_by: string | null; outcome: string; oracle: string | null }[]> {
    const settled = new Map((await this.services.tasks.lockedRequirements(task)).map((q) => [q.req, q]));
    return read.map((q) => ({ req: q.req, text: settled.get(q.req)?.text ?? q.req, settled_by: settled.get(q.req)?.settled_by ?? null, outcome: q.outcome, oracle: q.oracle ?? null }));
  }
  async score(claim: string): Promise<{ unit: string; better: 'lower' | 'higher'; honest_bound: number | null; reading: number | null; base: number | null } | undefined> {
    const raw = (sql: string, params: (string | number)[]): Promise<unknown[]> => this.services.record.raw(sql, params);
    const [row] = (await raw(`SELECT v.requirements AS requirements, v.commit_sha AS commit_sha, c.subject_ref AS task FROM verdicts v JOIN claims c ON c.id = v.claim_id WHERE v.claim_id = ? ORDER BY v.created DESC LIMIT 1`, [claim.slice(6)])) as { requirements: string | null; commit_sha: string | null; task: string | null }[];
    if (!row?.task) return undefined;
    const locked = (await this.services.tasks.lockedRequirements(row.task)).find((q) => q.score);
    if (!locked?.score) return undefined;
    const q = (JSON.parse(row.requirements ?? '[]') as { req: string; check?: string; runs?: { counted?: string[] } }[]).find((x) => x.req === locked.req);
    const counted = q?.runs?.counted ?? [];
    const check = locked.files[0];
    const ownRuns = (): Promise<unknown[]> => raw(`SELECT json_extract(f.data, '$.score') AS score FROM events s JOIN events f ON f.kind = 'run.finished' AND f.subject = s.subject WHERE s.kind = 'run.started' AND json_extract(s.data, '$.claim') = ? AND json_extract(s.data, '$.check') = ? AND json_extract(s.data, '$.commit') = ?`, [claim, check!, row.commit_sha ?? '']);
    const read = counted.length ? raw(`SELECT json_extract(data, '$.score') AS score FROM events WHERE kind = 'run.finished' AND subject IN (${counted.map(() => '?').join(', ')})`, counted) : q || !check ? Promise.resolve([]) : ownRuns();
    const scores = ((await read) as { score: unknown }[]).map((r) => r.score).filter((n): n is number => typeof n === 'number');
    const [base] = q?.check ? (await raw(`SELECT json_extract(f.data, '$.score') AS score FROM events s JOIN events f ON f.kind = 'run.finished' AND f.subject = s.subject WHERE s.kind = 'run.started' AND json_extract(s.data, '$.claim') = ? AND json_extract(s.data, '$.check') = ? AND json_extract(s.data, '$.commit') <> ? ORDER BY f.log_pos DESC LIMIT 1`, [claim, q.check, row.commit_sha ?? ''])) as { score: unknown }[] : [];
    return { ...locked.score, reading: scoreOf(scores) ?? null, base: typeof base?.score === 'number' ? base.score : null };
  }
  /** A landed claim's newest recorded verdict (#1345): one your answers to its calls made; undefined while none is recorded. */
  async recorded(claim: string): Promise<{ outcome: Outcome; requirements: { req: string; text: string; settled_by: string | null; outcome: string; oracle: string | null }[]; reasons: string[] } | undefined> {
    const [row] = (await this.services.record.raw(`SELECT v.outcome AS outcome, v.requirements AS requirements, v.reasons AS reasons, c.subject_ref AS task FROM verdicts v JOIN claims c ON c.id = v.claim_id WHERE v.claim_id = ? ORDER BY v.created DESC LIMIT 1`, [claim.slice(6)])) as { outcome: Outcome; requirements: string | null; reasons: string | null; task: string | null }[];
    if (!row?.task) return undefined;
    return { outcome: row.outcome, requirements: await this.landingRequirements(row.task, JSON.parse(row.requirements ?? '[]') as { req: string; outcome: string; oracle?: string }[]), reasons: JSON.parse(row.reasons ?? '[]') as string[] };
  }
}
