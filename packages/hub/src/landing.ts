// Landing in turn (#1331; design: Landing in turn). A repo's changes reach its default branch one at a time, the branch
// fast-forwarded to each judged merge commit (#4415), in the order their PASSes came. A change is judged on its merge with the
// default branch's head: the merge commit, written with a fixed identity so the same two sides make the same commit, is
// the claim the gate judges, so when the head moved only the checks whose keys changed run again and the rest carry
// (#1018). A change that no longer merges goes back to its own attempt, naming the files, and reaches no person. Only a
// PASS lands, or a verdict whose one open requirement the scheduled budget window settles (#1116), and then the issue
// stays open naming it; every other result holds the change. An issue closes when its change lands, never before. After
// each landing the default branch is read back: a tree other than the one its verdict covered stops landings, names the
// files and takes the path a red main takes (#1333), whatever the forge says it merged. DeepBuild never closes a PR.
// Under a standing rule or a topic's card (#1345), a change whose only open requirements are calls on you lands too
// when it reaches no release and no published page, its issue left open naming the calls; one that reaches either
// waits for your answer. Your Send back on a landed one reverts it through the forge.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync, writeSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { gitEnv } from '@deepbuild/gate';
import { authEnv, type AppKey, type ForgeProvider } from './forge-port.js';
import type { Plant } from './plant.js';
import type { LandsOn } from './session-types.js';
import { globMatches } from './rules.js';
import { isRecord as isObj } from '@deepbuild/contracts';

type Obj = Record<string, unknown>;
const letters = (s: string): string => s.replace(/[^0-9A-Za-z]/g, '');
const SHA = /^[0-9a-f]{40}$/;
/** The status context the gate's verdict goes under (#46), and the one the default branch requires (#1325). */
const CONTEXT = 'deepbuild/verdict';
/** A merge commit the lander writes: the same two sides, the same commit, wherever and whenever it's made. */
const FIXED = { GIT_AUTHOR_NAME: 'DeepBuild', GIT_AUTHOR_EMAIL: 'land@deepbuild.invalid', GIT_COMMITTER_NAME: 'DeepBuild', GIT_COMMITTER_EMAIL: 'land@deepbuild.invalid', GIT_AUTHOR_DATE: '2000-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2000-01-01T00:00:00Z' };
/** A pull request with no activity this long is stale: listed on the run's page, never closed (#110). */
const STALE_MS = 7 * 86_400_000;
/** The words GitHub reads as linking an issue, closing ones first, and `Part of`, which links without closing. */
export const LINKS = /\b(close[sd]?|fix(?:e[sd])?|resolve[sd]?|part of):?\s+#(\d+)\b/i;

export type Outcome = 'PASS' | 'FAIL' | 'INVALID' | 'BLOCKED' | 'INCONCLUSIVE';
/** A requirement as a verdict and its definition hold it: its handle, its text, what alone settles it, its outcome and whose word decides it. */
interface Requirement { req: string; text: string; settled_by: string | null; outcome: string; oracle?: string | null }
/**
 * One judgement of a change: its claim's verdict on the merge of its head with main, and what that merge was. One that
 * waits only on calls (#1345) names what its landing would reach that a revert can't take back, and the calls it raised.
 */
interface Judged { claim: string; outcome: Outcome; requirements: Requirement[]; reasons?: string[]; unblocks?: string[]; commit: string; tree: string; head: string; main: string; at: number; why?: string; reaches?: string | null; calls?: string[]; untrusted?: LandsOn['untrusted']; unread?: true | undefined; left?: true | undefined; unposted?: true }
/** A call a change waits on (#1345): one requirement whose oracle is you, still pending on the change's merge with main. */
interface Call { issue: number; pr: number; head: string; main: string; commit: string; claim: string; req: string; text: string; reaches: string | null }
/** Raises the call for a requirement, or finds the one raised for it already: its handle. Given only where calls are on. */
export type RaiseCall = (call: Call) => Promise<string>;
/** A change as the lander keeps it: its pull request, its issue and the newest judgement of it. */
interface Change { pr: number; issue: number; judged?: Judged; passedAt?: number }
/** What the lander keeps of a repo across rounds and restarts: its changes and how many judgements it made. Why landings stopped is main watch's. */
interface State { repo: string; changes: Record<string, Change>; judgements: number }
/** Why landings stopped: the commit main was read back at, or went red at, and the files that differ. */
interface Stop { commit: string; files: string[] }
interface Pull { pr: number; issue: number | undefined; closes: boolean; branch: string | null; from: LandsOn['from']; head: string; updated: number; login: string; unread?: string }
interface Intent { repo: string; pr: number; issue: number; head: string; main: string; commit: string; tree: string; claim: string | null; outcome: Outcome; checkout: string; window: string[]; asked: string[]; calls: string[] }
/** One round's report, as `deep land --json` prints it. */
interface Round {
  landed: { pr: number; issue: number; commit: string }[];
  /** Each change held, why, and the calls it waits on where calls are on (#1345). */
  held: { pr: number; issue: number; reason: string; calls?: string[]; unblocks?: string[]; claim?: string; unread?: true }[];
  sent_back: { pr: number; issue: number; files: string[] }[];
  stopped: Stop | null;
}

interface LandingOptions {
  request: ForgeProvider['request'];
  root: string;
  repoOf(remote: string): string | undefined;
  /** The forge's REST root, and the token its reads and merges go with. */
  api: string;
  token(): Promise<string | undefined>;
  /** The gate's own token for a repo (#1325): its verdict's status is posted with it, or with your login while it has none. */
  gateToken(repo: string): Promise<string | undefined>;
  /** The gate's landing token for a repo: the merge and the issue's close go with it, through the rules' bypass for the gate's app. */
  landingToken(repo: string): Promise<string | undefined>;
  gateApp(): AppKey | undefined;
  /**
   * The change judged as one claim on `commit`, a merge commit the checkout holds, by the issue's locked definition:
   * resolves with its verdict once it's made, or undefined when none was made in time.
   */
  judge(r: LandsOn & { repo: string; issue: number; pr: number; commit: string; session: string }): Promise<{ claim: string; outcome: Outcome; requirements: Requirement[]; reasons: string[]; unblocks?: string[]; untrusted?: LandsOn['untrusted'] } | undefined>;
  trusts(l: LandsOn): Promise<boolean>;
  untrustedHead(l: LandsOn & { repo: string; pr: number; issue: number; login: string; claim: string }, lost?: boolean): Promise<{ why: string; asks: string[]; unread?: true; left?: true } | undefined>;
  headMoved(l: LandsOn & { repo: string; pr: number }, itself?: boolean): Promise<void>;
  /** A claim's newest recorded verdict, made once your answers to its calls came (#1345); undefined while it still waits. */
  verdict(claim: string): Promise<{ outcome: Outcome; requirements: Requirement[]; reasons: string[] } | undefined>;
  /** A change sent back to its own attempt: the session a run started on the issue and the change's branch in the checkout, if one is live, hears it. */
  sendBack(r: { checkout: string; issue: number; pr: number; branch: string; files: string[]; text: string }): Promise<void>;
  appendCore(kind: string, data: Obj, extra?: { subject?: string }): Promise<void>;
  sync(): Promise<void>;
  sent(): Promise<void>;
  raw(sql: string, params?: readonly (string | number | null)[]): Promise<unknown[]>;
  plant: Plant | undefined;
  held?(r: { repo: string; issue: number; branch: string | null }): Promise<{ why: string; lost: boolean } | undefined>;
}

const git = (cwd: string, args: string[], env: NodeJS.ProcessEnv = {}): Promise<{ code: number; out: string; err: string }> => new Promise((done) => {
  execFile('git', ['-C', cwd, '-c', 'core.hooksPath=/dev/null', ...args], { env: { ...gitEnv(), ...env }, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 120_000 }, (error, out, err) => {
    done({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, out: String(out ?? '').trim(), err: String(err ?? '').trim() });
  });
});
const must = async (cwd: string, args: string[], env: NodeJS.ProcessEnv = {}): Promise<string> => {
  const r = await git(cwd, args, env);
  if (r.code !== 0) throw Error(`git ${args[0]}: ${r.err || r.out}`);
  return r.out;
};

const saidBy = (text: string): string => text.split('\n').map((l) => l.replace(/^remote:/, '').trim()).filter((l) => l && !/^(?:To |hint:|error: failed to push)/.test(l)).join(' ').replace(/\s+/g, ' ').slice(0, 500);
const messagesOf = (body: unknown): string => (isObj(body) ? [body, ...(Array.isArray(body.errors) ? body.errors.filter(isObj) : [])].map((e) => String(e.message ?? '')).join('\n') : String(body ?? ''));

const repoNamed = (side: unknown): string | undefined => (isObj(side) && isObj(side.repo) ? String(side.repo.full_name) : undefined);
export const ownBranch = (pull: Obj): string | null => (isObj(pull.head) && repoNamed(pull.head) === repoNamed(pull.base) ? String(pull.head.ref) : null);
const MAIN = 'refs/deep/main';
class Unposted extends Error {}
const refOf = (p: Pull): string => `refs/deep/pull/${p.pr}`;
const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const headIn = (checkout: string, p: Pull): Promise<string> => (p.unread ? Promise.reject(Error(p.unread)) : must(checkout, ['rev-parse', refOf(p)]));

export class Landing {
  /** Each repo's landing work, one call at a time: a round, a judgement and a pass never overlap on one repo. */
  private readonly queues = new Map<string, Promise<unknown>>();
  constructor(private readonly o: LandingOptions) {}
  private inTurn<T>(repo: string, work: () => Promise<T>): Promise<T> {
    const turn = (this.queues.get(repo) ?? Promise.resolve()).catch(() => undefined).then(work);
    this.queues.set(repo, turn);
    return turn;
  }

  // ---- The forge.

  readonly pushed = new Map<string, string>();
  async pushAndOpen(checkout: string, r: { run: string; issue: number; title: string; branch: string; head: string; open: boolean }, token: string | undefined): Promise<string | undefined> {
    const repo = await this.repoOf(checkout);
    return this.inTurn(repo, async () => {
      const ref = `refs/heads/${r.branch}`;
      this.pushed.set(`${ref} ${r.head}`, r.run);
      const push = await git(checkout, ['-c', `remote.origin.fetch=+${ref}:refs/remotes/origin/${r.branch}`, 'push', '-q', '--no-verify', '--force-with-lease', '--force-if-includes', 'origin', `${r.head}:${ref}`], authEnv(token ?? await this.o.token()));
      if (push.code !== 0) return `its push, which failed: ${saidBy(push.err || push.out)}`;
      void this.o.sent().catch(() => undefined);
      if (r.open) return undefined;
      const opened = await this.call('POST', `/repos/${repo}/pulls`, { title: r.title, head: r.branch, base: 'main', body: `Closes #${r.issue}` }, token);
      return opened.status === 201 ? undefined : `its pull request, which the forge refused (${opened.status}): ${saidBy(messagesOf(opened.body))}`;
    });
  }

  /** A call to the forge with your login, or with `as`, the gate's landing token, where the gate acts. */
  private async call(method: string, path: string, body?: Obj, as?: string): Promise<{ status: number; body: unknown }> {
    const token = as ?? await this.o.token();
    const res = await this.o.request(this.o.api, path, { method, token, body, signal: AbortSignal.timeout(30_000) });
    const text = await res.text();
    let parsed: unknown;
    try { parsed = text ? JSON.parse(text) : undefined; } catch { parsed = text; }
    return { status: res.status, body: parsed };
  }
  private async read(path: string): Promise<unknown> {
    const r = await this.call('GET', path);
    if (r.status !== 200) throw Error(`the forge answered ${r.status} for ${path}`);
    return r.body;
  }
  /** Every open pull request into the repo, oldest first, with the issue its body links. */
  private async pulls(repo: string): Promise<Pull[]> {
    const out: Pull[] = [];
    for (let page = 1; ; page++) {
      const list = await this.read(`/repos/${repo}/pulls?state=open&per_page=100&page=${page}`);
      if (!Array.isArray(list) || !list.length) break;
      for (const p of list.filter(isObj)) {
        const link = LINKS.exec(typeof p.body === 'string' ? p.body : '');
        const head = isObj(p.head) ? p.head : {};
        out.push({
          pr: Number(p.number), issue: link ? Number(link[2]) : undefined, closes: link ? !/^part of$/i.test(link[1]!) : false,
          branch: ownBranch(p), from: isObj(head.repo) ? { repo: String(head.repo.full_name), branch: String(head.ref) } : undefined, head: String(head.sha), updated: Date.parse(String(p.updated_at ?? p.created_at ?? '')) || 0,
          login: isObj(p.user) ? String(p.user.login) : '',
        });
      }
      if (list.length < 100) break;
    }
    return out.sort((a, b) => a.pr - b.pr);
  }

  // ---- What the lander keeps.

  private file(repo: string): string {
    return join(this.o.root, 'landing', `${createHash('sha256').update(repo).digest('hex').slice(0, 16)}.json`);
  }
  private load(repo: string): State {
    try { return { repo, changes: {}, judgements: 0, ...JSON.parse(readFileSync(this.file(repo), 'utf8')) as Partial<State> }; } catch { return { repo, changes: {}, judgements: 0 }; }
  }
  private save(s: State): void {
    const file = this.file(s.repo);
    mkdirSync(join(this.o.root, 'landing'), { recursive: true, mode: 0o700 });
    writeFileSync(`${file}.tmp`, `${JSON.stringify(s, null, 2)}\n`, { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  }

  // ---- A change on its merge with the head.

  private async repoOf(checkout: string): Promise<string> {
    const origin = await must(checkout, ['remote', 'get-url', 'origin']);
    const repo = this.o.repoOf(origin.replace(/^https?:\/\/[^/]+\/(?=github\.com\/)/, 'https://'));
    if (!repo) throw Error(`${checkout}'s origin (${origin}) names no forge repository`);
    return repo;
  }
  /** Fetches main and each change's head into refs of the landing's own, without touching the checkout's work tree, index or HEAD: one that can't be fetched says why, and stops no other. */
  private async fetch(checkout: string, pulls: Pull[]): Promise<void> {
    const env = authEnv(await this.o.token());
    const get = (list: Pull[]): Promise<string> => must(checkout, ['fetch', '-q', '--no-tags', '--refmap=', 'origin', '+refs/heads/main:refs/remotes/origin/main', `+refs/heads/main:${MAIN}`, ...list.map((p) => `+${p.branch === null ? `refs/pull/${p.pr}/head` : `refs/heads/${p.branch}`}:${refOf(p)}`)], env);
    try {
      await get(pulls);
    } catch (error) {
      if (!pulls.length) throw error;
      await get([]);
      for (const p of pulls) await get([p]).catch((e: unknown) => { p.unread = `its head couldn't be fetched: ${saidBy(messageOf(e))}`; });
    }
  }

  async headOf(checkout: string): Promise<string> {
    return this.inTurn(await this.repoOf(checkout), async () => {
      await this.fetch(checkout, []);
      return must(checkout, ['rev-parse', 'refs/remotes/origin/main']);
    });
  }

  /**
   * `deep land judge`: each open pull request that links an issue, judged on its merge with the default branch's
   * head, in pull request order. Nothing lands.
   */
  async judgeAll(checkout: string): Promise<Round> {
    const repo = await this.repoOf(checkout);
    return this.inTurn(repo, () => this.judgeIn(checkout, repo));
  }
  /**
   * A work run's turn (#1332): only the pull requests that link its issues judged, then one round of landings. With
   * `calls`, as under a standing rule or a topic's card (#1345), a change that waits only on calls raises them and lands
   * when nothing it reaches is past a revert.
   */
  async work(checkout: string, issues: number[], calls?: RaiseCall): Promise<Round> {
    const repo = await this.repoOf(checkout);
    const judged = await this.inTurn(repo, () => this.judgeIn(checkout, repo, issues, calls));
    const round = await this.inTurn(repo, () => this.landIn(checkout, repo, calls));
    const seen = (pr: number): boolean => round.landed.some((l) => l.pr === pr) || round.held.some((h) => h.pr === pr);
    return { ...round, held: [...round.held, ...judged.held.filter((h) => !seen(h.pr))], sent_back: [...judged.sent_back, ...round.sent_back] };
  }
  private async judgeIn(checkout: string, repo: string, issues?: number[], calls?: RaiseCall): Promise<Round> {
    await this.recover(repo, checkout);
    const s = this.load(repo);
    const round: Round = { landed: [], held: [], sent_back: [], stopped: mainWatch(repo) };
    const pulls = (await this.pulls(repo)).filter((p) => p.issue !== undefined && (!issues || issues.includes(p.issue)));
    await this.fetch(checkout, pulls);
    const main = await must(checkout, ['rev-parse', MAIN]);
    for (const p of pulls) {
      const judged = await this.judgedAlone(s, p, round, async (c) => this.judgeOne(s, checkout, c, p, await headIn(checkout, p), main, calls));
      if (!judged) continue;
      const c = s.changes[p.pr]!;
      if ('files' in judged) round.sent_back.push({ pr: c.pr, issue: c.issue, files: judged.files });
      else if (!this.lands(judged, calls)) round.held.push(heldOf(c, judged));
    }
    this.save(s);
    return round;
  }
  private async judgedAlone<T>(s: State, p: Pull, round: Round, judge: (c: Change) => Promise<T>): Promise<T | undefined> {
    const c: Change = { ...(s.changes[p.pr] ?? { pr: p.pr, issue: p.issue! }) };
    try {
      const made = await judge(c);
      s.changes[p.pr] = c;
      this.save(s);
      return made;
    } catch (error) {
      round.held.push({ pr: c.pr, issue: c.issue, reason: `${error instanceof Unposted ? "it lands once its verdict's status is posted" : "it couldn't be judged"}: ${messageOf(error)}`, unread: true });
      return undefined;
    }
  }
  /** Whether a judgement lands: a PASS, one whose only open requirement the budget window settles, or, where calls are on, one waiting only on calls that reaches nothing a revert can't take back. */
  private lands(j: Judged, calls: RaiseCall | undefined): boolean {
    // The planted wrong program lands a change waiting on calls whatever it reaches.
    return j.outcome === 'PASS' || onlyWindow(j) || (calls !== undefined && onlyCalls(j) && (!j.reaches || this.o.plant === 'lands-unreversible'));
  }
  /** One change judged on its merge with `main`, or sent back with the files that conflict. */
  private async judgeOne(s: State, checkout: string, c: Change, p: Pull, head: string, main: string, calls?: RaiseCall): Promise<Judged | { files: string[] }> {
    const merged = await mergeOf(checkout, main, head);
    const on = { repo: s.repo, checkout, main, head, pr: p.pr, from: p.from };
    if ('files' in merged) {
      await this.step('sent_back', s.repo, c, { head, main, files: merged.files });
      await this.o.headMoved(on, true);
      if (p.branch !== null) await this.o.sendBack({ checkout, issue: c.issue, pr: c.pr, branch: p.branch, files: merged.files, text: `DeepBuild: pull request #${c.pr} no longer merges with main (${main.slice(0, 12)}): ${merged.files.join(', ')} conflict. Merge main into ${p.branch}, resolve them and commit, then push unless DeepBuild pushes your branch.` });
      delete c.judged;
      delete c.passedAt;
      return { files: merged.files };
    }
    if (c.judged?.claim && c.judged.commit === merged.commit && !(await this.trustMoved(on, c.judged, calls))) {
      // The same merge judged already stands: nothing runs again. One that waited on your calls takes the verdict your
      // answers made, once they made one (#1345).
      const answered = onlyCalls(c.judged) ? await this.o.verdict(c.judged.claim) : undefined;
      if (!answered) return this.stands(s, on, c, p, calls);
      return this.judgedAs(s, checkout, c, await this.vetted(on, c, p, { ...c.judged, outcome: answered.outcome, requirements: answered.requirements, reasons: answered.reasons, at: Date.now() }, calls), calls);
    }
    // Each judgement is a session of its own, so a check whose key didn't change carries from the last one (#1018).
    const session = `land${letters(s.repo)}x${c.issue}x${++s.judgements}`;
    const v = await this.o.judge({ ...on, issue: c.issue, commit: merged.commit, session });
    const judged = await this.vetted(on, c, p, v
      ? { claim: v.claim, outcome: v.outcome, requirements: v.requirements, reasons: v.reasons, ...(v.unblocks?.length ? { unblocks: v.unblocks } : {}), ...(v.untrusted ? { untrusted: v.untrusted } : {}), commit: merged.commit, tree: merged.tree, head, main, at: Date.now() }
      // No verdict, as when its definition didn't lock: nothing passed, so it's held, never landed (invariant 2).
      : { claim: '', outcome: 'BLOCKED', requirements: [], commit: merged.commit, tree: merged.tree, head, main, at: Date.now(), why: 'no verdict was made on its merge with main: its definition did not lock or its checks did not end' }, calls);
    return this.judgedAs(s, checkout, c, await this.called(on, c, judged, calls), calls);
  }
  /** A change that waits only on calls asks them, where calls are on, whether it lands or waits for your answers (#1345). */
  private async called(on: LandsOn & { repo: string }, c: Change, j: Judged, calls: RaiseCall | undefined): Promise<Judged> {
    if (!calls || !onlyCalls(j) || j.calls) return j;
    const reaches = await this.reaches(on.checkout, on.repo, j.main, j.commit);
    const raised: string[] = [];
    for (const q of j.requirements.filter(waitsOnYou)) {
      raised.push(await calls({ issue: c.issue, pr: c.pr, head: j.head, main: j.main, commit: j.commit, claim: j.claim, req: q.req, text: q.text, reaches }));
    }
    return { ...j, reaches, calls: raised };
  }
  private async trustMoved(on: LandsOn, j: Judged, calls: RaiseCall | undefined): Promise<boolean> {
    if (j.untrusted === undefined && !this.lands(j, calls)) return false;
    const trusted = await this.o.trusts({ ...on, untrusted: j.untrusted ?? 'head' }).catch((error: unknown) => {
      if (j.untrusted === undefined) throw Error(`who pushed ${on.head.slice(0, 12)} couldn't be read (${messageOf(error)})`);
      return undefined;
    });
    return trusted !== undefined && (j.unread === true || trusted !== (j.untrusted === undefined));
  }
  private async vetted(on: LandsOn & { repo: string; pr: number }, c: Change, p: Pull, j: Judged, calls: RaiseCall | undefined): Promise<Judged> {
    const lands = this.lands(j, calls);
    const over = !lands && (j.outcome === 'FAIL' || j.outcome === 'INVALID');
    const lost = !over && (await this.o.held?.({ repo: on.repo, issue: c.issue, branch: p.branch }))?.lost === true;
    if (over || !(lands || j.untrusted === 'head')) {
      await this.o.headMoved(on, over || lost);
      return j;
    }
    const held = await this.o.untrustedHead({ ...on, issue: c.issue, login: p.login, claim: j.claim }, lost);
    if (!held) return j;
    const its = (j.reasons ?? []).filter((r) => !r.startsWith('untrusted head: '));
    return { ...j, outcome: 'BLOCKED', untrusted: 'head', reasons: its.some((r) => r.includes(held.why)) ? its : [held.why, ...its], calls: held.asks, unread: held.unread, left: held.left };
  }
  private async stands(s: State, on: LandsOn & { repo: string; pr: number }, c: Change, p: Pull, calls: RaiseCall | undefined): Promise<Judged> {
    const kept = c.judged!;
    if (kept.untrusted === 'head') {
      const now = await this.vetted(on, c, p, kept, calls);
      if (!now.unread) c.judged = now;
    } else if (calls && onlyCalls(kept) && !kept.calls) return this.judgedAs(s, on.checkout, c, await this.called(on, c, kept, calls), calls);
    else if (kept.unposted && this.lands(kept, calls)) await this.posted(s, on.checkout, c);
    return c.judged!;
  }
  /** A change's newest judgement kept and recorded, and its verdict's status posted where it lands. */
  private async judgedAs(s: State, checkout: string, c: Change, judged: Judged, calls: RaiseCall | undefined): Promise<Judged> {
    const passed = this.lands(judged, calls);
    // Its place in the order is its first PASS: a judgement again on a moved head keeps it.
    if (passed) c.passedAt ??= judged.at;
    else delete c.passedAt;
    c.judged = passed ? { ...judged, unposted: true } : judged;
    await this.step('judged', s.repo, c, { head: judged.head, main: judged.main, commit: judged.commit, tree: judged.tree, claim: judged.claim || null, outcome: judged.outcome });
    // The planted wrong program closes the issue once its pull request is judged, before anything landed.
    if (this.o.plant === 'closes-on-open') await this.call('PATCH', `/repos/${s.repo}/issues/${c.issue}`, { state: 'closed' });
    if (passed) await this.posted(s, checkout, c);
    return c.judged;
  }
  private async posted(s: State, checkout: string, c: Change): Promise<void> {
    s.changes[c.pr] = c;
    this.save(s);
    await this.post(checkout, s.repo, c.judged!.commit, c.judged!).catch((error: unknown) => { throw new Unposted(messageOf(error)); });
    delete c.judged!.unposted;
  }
  /**
   * What landing a change reaches that a revert can't take back (#1345), read from structure and never from words: a
   * file the repo's release ships, by `release.paths` in main's `.deepbuild/done.yaml`, or a file the forge's Pages site
   * is built from. Null when it reaches neither.
   */
  private async reaches(checkout: string, repo: string, main: string, commit: string): Promise<string | null> {
    const files = (await must(checkout, ['diff', '--name-only', main, commit])).split('\n').filter(Boolean);
    let spec: unknown;
    try { spec = parseYaml(await must(checkout, ['show', `${main}:.deepbuild/done.yaml`])); } catch { spec = undefined; }
    const paths = isObj(spec) && isObj(spec.release) && Array.isArray(spec.release.paths) ? spec.release.paths.map(String) : [];
    const shipped = files.filter((f) => paths.some((g) => globMatches(g, f)));
    if (shipped.length) return `a release: done.yaml's release ships ${shipped.join(', ')}`;
    const pages = await this.call('GET', `/repos/${repo}/pages`);
    // No site is a 404; an answer that says neither leaves what it reaches unknown, so it waits for you.
    if (pages.status === 404) return null;
    if (pages.status !== 200 || !isObj(pages.body)) return `the published page: the forge answered ${pages.status} for the repo's Pages site`;
    const source = isObj(pages.body.source) ? pages.body.source : null;
    // A site a workflow builds can publish anything on main; one built from a branch, its folder there.
    const folder = source ? String(source.path ?? '/').replace(/^\/+|\/+$/g, '') : '';
    const published = pages.body.build_type === 'workflow' || !source ? files : source.branch === 'main' ? files.filter((f) => !folder || f.startsWith(`${folder}/`)) : [];
    return published.length ? `the published page: the Pages site is built from ${source ? `${String(source.branch)}:/${folder}` : 'a workflow'}, which holds ${published.join(', ')}` : null;
  }
  /**
   * The verdict's status on the merge commit it covers, with the gate's own identity (#1325): the merge commit is
   * pushed under `refs/deep/land/` first, so the forge holds it, and the forge's merge of the change makes that tree.
   */
  private async post(checkout: string, repo: string, commit: string, judged: Judged): Promise<void> {
    const token = await this.o.token();
    await must(checkout, ['push', '-q', '--no-verify', 'origin', `+${commit}:refs/deep/land/${commit}`], authEnv(token));
    const gate = this.o.gateApp() ? await this.o.gateToken(repo) : undefined;
    const by = gate ?? token;
    const res = await this.o.request(this.o.api, `/repos/${repo}/statuses/${commit}`, {
      method: 'POST', token: by, signal: AbortSignal.timeout(30_000),
      body: { context: CONTEXT, state: 'success', description: `${judged.outcome}${onlyWindow(judged) ? '; the budget window settles the rest' : onlyCalls(judged) ? '; your calls settle the rest' : ''}`.slice(0, 140) },
    });
    if (!res.ok) throw Error(`the forge refused the verdict's status on ${commit}: ${res.status}`);
  }

  // ---- A round of landings.

  /** `deep land`: one round. Each change with a PASS, in the order the PASSes came, lands one at a time. */
  async land(checkout: string): Promise<Round> {
    const repo = await this.repoOf(checkout);
    return this.inTurn(repo, () => this.landIn(checkout, repo));
  }
  private async landIn(checkout: string, repo: string, calls?: RaiseCall): Promise<Round> {
    await this.recover(repo, checkout);
    const s = this.load(repo);
    // A red main pauses every landing (#1333), a read-back's among them, until main watch clears it.
    const round: Round = { landed: [], held: [], sent_back: [], stopped: mainWatch(repo) };
    if (round.stopped) return round;
    const pulls = new Map((await this.pulls(repo)).filter((p) => p.issue !== undefined).map((p) => [p.pr, p]));
    await this.fetch(checkout, [...pulls.values()]);
    for (const pr of Object.keys(s.changes)) {
      if (pulls.has(Number(pr))) continue;
      delete s.changes[pr];
      await this.o.headMoved({ repo, checkout, main: '', head: '', pr: Number(pr) });
    }
    const { out: heads } = await git(checkout, ['for-each-ref', '--format=%(refname)', 'refs/deep/pull']);
    for (const ref of heads.split('\n')) if (ref && !pulls.has(Number(ref.split('/').at(-1)))) await git(checkout, ['update-ref', '-d', ref]);
    const order = Object.values(s.changes).filter((c) => c.judged).sort((a, b) => (a.passedAt ?? Infinity) - (b.passedAt ?? Infinity) || a.pr - b.pr);
    for (const c of order) {
      const p = pulls.get(c.pr)!;
      const raced = async (): Promise<boolean> => {
        const race = await this.o.held?.({ repo, issue: c.issue, branch: p.branch });
        if (race) round.held.push({ pr: c.pr, issue: c.issue, reason: race.why });
        return race !== undefined;
      };
      if (c.passedAt !== undefined && await raced()) continue;
      for (;;) {
        const now = await this.judgedAlone(s, p, round, async (kept) => {
          const main = await must(checkout, ['rev-parse', MAIN]);
          const head = await headIn(checkout, p);
          // The planted wrong program lands the branch's head as it stands, though the gate judged an older one: it takes its
          // own merge of that head for the judged one, so its read-back finds nothing to stop on.
          const on = { repo, checkout, main, head, pr: p.pr, from: p.from };
          const stale = kept.judged!.head !== head || kept.judged!.main !== main || await this.trustMoved(on, kept.judged!, calls);
          let judged: Judged | { files: string[] } = stale && this.o.plant !== 'lands-unjudged-commit' ? await this.judgeOne(s, checkout, kept, p, head, main, calls) : await this.stands(s, on, kept, p, calls);
          if (stale && this.o.plant === 'lands-unjudged-commit') {
            const m = await mergeOf(checkout, main, head);
            if (!('files' in m)) {
              await must(checkout, ['push', '-q', '--no-verify', 'origin', `+${m.commit}:refs/deep/land/${m.commit}`], authEnv(await this.o.token()));
              judged = { ...kept.judged!, ...m, head, main };
            }
          }
          return { main, head, judged };
        });
        if (!now) break;
        const { main, head, judged } = now;
        if ('files' in judged) { round.sent_back.push({ pr: c.pr, issue: c.issue, files: judged.files }); break; }
        if (!this.lands(judged, calls)) {
          round.held.push(heldOf(c, judged));
          await this.step('held', repo, c, { head, main, commit: judged.commit, tree: judged.tree, claim: judged.claim || null, outcome: judged.outcome });
          break;
        }
        if (await raced()) break;
        const landed = await this.landOne(s, checkout, c, judged, head);
        if (landed === 'moved') continue;
        if (!landed) { round.held.push({ pr: c.pr, issue: c.issue, reason: 'the forge refused the merge' }); break; }
        round.landed.push({ pr: c.pr, issue: c.issue, commit: landed.commit });
        round.stopped = landed.stopped;
        break;
      }
      if (round.stopped) break;
    }
    this.save(s);
    return round;
  }
  /** Main takes the judged merge commit while it is the main that was judged, and is read back; `moved` when main moved first. */
  private async landOne(s: State, checkout: string, c: Change, judged: Judged, head: string): Promise<{ commit: string; stopped: Stop | null } | 'moved' | undefined> {
    // The gate's own identity lands what it passed, once your settings name it; until then your login (#1325). The planted
    // wrong program merges with your login though the gate's app is named.
    const gate = this.o.gateApp() && this.o.plant !== 'lands-as-person' ? await this.o.landingToken(s.repo) : undefined;
    const window = judged.requirements.filter((q) => q.outcome !== 'PASS' && q.settled_by === 'budget-window').map((q) => q.text);
    // The calls a change landed with stay open on its issue, as the budget window's requirement does (#1345).
    const asked = onlyCalls(judged) ? judged.requirements.filter(waitsOnYou).map((q) => q.text) : [];
    const open = [...window, ...asked];
    // A change the budget window or your calls still settle part of leaves its issue open (#1332): its PR's closing
    // words become `Part of` before the merge, and an issue the forge closed at the merge anyway is opened again.
    if (open.length) {
      const pr = await this.call('GET', `/repos/${s.repo}/pulls/${c.pr}`);
      const body = isObj(pr.body) && typeof pr.body.body === 'string' ? pr.body.body : '';
      const kept = body.replace(new RegExp(`\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?(\\s+#${c.issue}\\b)`, 'gi'), 'Part of$1');
      if (kept !== body) await this.call('PATCH', `/repos/${s.repo}/pulls/${c.pr}`, { body: kept }, gate);
    }
    const x: Intent = { repo: s.repo, pr: c.pr, issue: c.issue, head, main: judged.main, commit: judged.commit, tree: judged.tree, claim: judged.claim || null, outcome: judged.outcome, checkout, window, asked, calls: judged.calls ?? [] };
    await this.intent('open', x);
    const merged = await this.call('PATCH', `/repos/${s.repo}/git/refs/heads/main`, { sha: judged.commit, force: false }, gate);
    if (merged.status !== 200) {
      await this.intent('closed', x);
      await this.fetch(checkout, []);
      return await must(checkout, ['rev-parse', MAIN]) !== judged.main ? 'moved' : undefined;
    }
    if (open.length) await this.call('PATCH', `/repos/${s.repo}/issues/${c.issue}`, { state: 'open' }, gate);
    const said = isObj(merged.body) && isObj(merged.body.object) && typeof merged.body.object.sha === 'string' ? merged.body.object.sha : '';
    // Landed as the forge merged it, recorded at once (#1332): the forge may close the issue at the merge, and the
    // record holds the landing as soon as it does. The read-back below stops landings if main holds another tree.
    const took = SHA.test(said) ? said : null;
    // The planted wrong program records a change landed with its calls open as a PASS.
    const outcome = asked.length && this.o.plant === 'lands-as-pass' ? 'PASS' : judged.outcome;
    await this.step('landed', s.repo, c, { head, main: took, commit: took, tree: null, claim: judged.claim, outcome, open });
    delete s.changes[c.pr];
    this.save(s);
    return this.settle(checkout, x, said);
  }
  private async settle(checkout: string, judged: Intent, said: string): Promise<{ commit: string; stopped: Stop | null }> {
    const gate = this.o.gateApp() && this.o.plant !== 'lands-as-person' ? await this.o.landingToken(judged.repo) : undefined;
    const c = { pr: judged.pr, issue: judged.issue };
    await this.fetch(checkout, []);
    const main = await must(checkout, ['rev-parse', MAIN]);
    // The planted wrong program takes the forge's merged state for the landed tree, with no read-back.
    const read = this.o.plant === 'trusts-forge-merged' ? judged.tree : await must(checkout, ['rev-parse', `${main}^{tree}`]);
    if (read !== judged.tree) {
      const files = (await must(checkout, ['diff', '--name-only', judged.tree, read])).split('\n').filter(Boolean);
      await this.step('stopped', judged.repo, c, { head: judged.head, main, commit: main, tree: read, files });
      stopMain(judged.repo, main, judged.issue, files, said);
      await this.intent('closed', judged);
      return { commit: main, stopped: { commit: main, files } };
    }
    // The issue closes now that its change landed, unless the budget window or your calls still settle part of it.
    if (judged.window.length) await this.call('POST', `/repos/${judged.repo}/issues/${judged.issue}/comments`, { body: `DeepBuild landed #${judged.pr} at ${main}; this issue stays open until the scheduled budget window settles: ${judged.window.map((t) => `"${t}"`).join(', ')}.` }, gate);
    if (judged.asked.length) await this.call('POST', `/repos/${judged.repo}/issues/${judged.issue}/comments`, { body: `DeepBuild landed #${judged.pr} at ${main}; this issue stays open until you answer its calls: ${judged.asked.map((t, i) => `"${t}" (deepbuild://ask/${(judged.calls[i] ?? '').replace(/^ask:/, '')})`).join(', ')}. Each takes its recommended answer at its deadline, and Send back reverts this change.` }, gate);
    if (!judged.window.length && !judged.asked.length) await this.call('PATCH', `/repos/${judged.repo}/issues/${judged.issue}`, { state: 'closed' }, gate);
    await this.intent('closed', judged);
    return { commit: main, stopped: null };
  }

  private async intent(state: 'open' | 'closed', x: Intent): Promise<void> {
    await this.o.appendCore('landing.intent', { state, ...x }, x.claim ? { subject: x.claim } : {});
    if (state === 'open') await this.o.sync();
  }
  private async open(repo?: string): Promise<(Intent & { landed: boolean })[]> {
    const rows = (await this.o.raw(`SELECT i.data AS data, EXISTS (SELECT 1 FROM events l WHERE l.kind = 'landing.made' AND l.log_pos > i.log_pos AND json_extract(l.data, '$.step') = 'landed' AND json_extract(l.data, '$.repo') = json_extract(i.data, '$.repo') AND json_extract(l.data, '$.pr') = json_extract(i.data, '$.pr')) AS landed
      FROM events i WHERE i.kind = 'landing.intent' AND json_extract(i.data, '$.state') = 'open'${repo ? ` AND json_extract(i.data, '$.repo') = ?` : ''}
      AND NOT EXISTS (SELECT 1 FROM events d WHERE d.kind = 'landing.intent' AND d.log_pos > i.log_pos AND json_extract(d.data, '$.state') = 'closed' AND json_extract(d.data, '$.repo') = json_extract(i.data, '$.repo') AND json_extract(d.data, '$.commit') = json_extract(i.data, '$.commit'))
      ORDER BY i.log_pos`, repo ? [repo] : [])) as { data: string; landed: number }[];
    return rows.map((r) => {
      const { state: _, ...x } = JSON.parse(r.data) as Intent & { state: string };
      return { ...x, landed: r.landed === 1 };
    });
  }
  private async recover(repo?: string, checkout?: string): Promise<void> {
    for (const { landed, ...x } of await this.open(repo)) {
      const at = checkout ?? x.checkout;
      if (!existsSync(at)) continue;
      await this.fetch(at, []);
      const main = await must(at, ['rev-parse', MAIN]);
      const pull = await this.call('GET', `/repos/${x.repo}/pulls/${x.pr}`);
      const took = (await git(at, ['merge-base', '--is-ancestor', x.commit, main])).code === 0 || (isObj(pull.body) && pull.body.merged === true);
      if (!took) { await this.intent('closed', x); continue; }
      if (!landed) await this.step('landed', x.repo, x, { head: x.head, main, commit: main, tree: null, claim: x.claim, outcome: x.outcome, open: [...x.window, ...x.asked] });
      const s = this.load(x.repo);
      if (s.changes[x.pr]) { delete s.changes[x.pr]; this.save(s); }
      await this.settle(at, x, '');
    }
  }
  async recoverAll(): Promise<void> {
    for (const repo of new Set((await this.open()).map((x) => x.repo))) await this.inTurn(repo, () => this.recover(repo));
  }

  // ---- Your answers to the calls a change landed with (#1345).

  /**
   * Your Send back on a call whose change landed: the landing taken back on main as it stands, as a change of its own
   * that lands in turn. The revert goes on a branch, a pull request that closes nothing merges it with the gate's
   * landing identity, it's recorded as the issue's landing with no verdict, and the issue says so. Why it couldn't, if
   * it couldn't.
   */
  async revert(checkout: string, r: { issue: number; pr: number; commit: string; ask: string; words: string | null }): Promise<string | undefined> {
    const repo = await this.repoOf(checkout);
    return this.inTurn(repo, async () => {
      const token = await this.o.token();
      await this.fetch(checkout, []);
      const main = await must(checkout, ['rev-parse', MAIN]);
      // The landing's own change undone on main's head: a three-way merge from the landing to the main it landed on.
      const before = await must(checkout, ['rev-parse', `${r.commit}^1`]);
      const m = await git(checkout, ['merge-tree', '--write-tree', '--name-only', '--no-messages', `--merge-base=${r.commit}`, main, before]);
      const [tree, ...files] = m.out.split('\n').filter(Boolean);
      if (m.code === 1) return `its revert conflicts with main at ${main.slice(0, 12)}: ${files.join(', ')}`;
      if (m.code !== 0 || !tree || !SHA.test(tree)) throw Error(`git merge-tree: ${m.err || m.out}`);
      const commit = await must(checkout, ['commit-tree', tree, '-p', main, '-m', `Revert #${r.pr}: sent back on ${r.ask}`], FIXED);
      const branch = `deepbuild/revert-${r.commit.slice(0, 12)}`;
      await must(checkout, ['push', '-q', '--no-verify', 'origin', `+${commit}:refs/heads/${branch}`], authEnv(token));
      const gate = this.o.gateApp() ? await this.o.landingToken(repo) : undefined;
      const opened = await this.call('POST', `/repos/${repo}/pulls`, { title: `Revert #${r.pr}`, head: branch, base: 'main', body: `Reverts #${r.pr}, sent back on ${r.ask}.` }, gate);
      const pr = isObj(opened.body) ? Number(opened.body.number) : NaN;
      if (opened.status !== 201 || !Number.isSafeInteger(pr)) return `the forge refused the revert's pull request (${opened.status})`;
      const merged = await this.call('PUT', `/repos/${repo}/pulls/${pr}/merge`, { sha: commit, merge_method: 'merge' }, gate);
      if (merged.status !== 200) return `the forge refused the revert's merge (${merged.status})`;
      const said = isObj(merged.body) && typeof merged.body.sha === 'string' && SHA.test(merged.body.sha) ? merged.body.sha : null;
      await this.step('landed', repo, { pr, issue: r.issue }, { head: commit, main: said, commit: said, tree: null, claim: null, outcome: 'none', open: [] });
      await this.call('POST', `/repos/${repo}/issues/${r.issue}/comments`, { body: `DeepBuild reverted #${r.pr} through #${pr} on your Send back on deepbuild://ask/${r.ask.replace(/^ask:/, '')}${r.words ? `: "${r.words}"` : ''}. This issue goes back to the run.` }, gate);
      return undefined;
    });
  }

  async again(checkout: string, pr: number): Promise<void> {
    const repo = await this.repoOf(checkout);
    await this.inTurn(repo, async () => {
      const s = this.load(repo);
      delete s.changes[pr]?.judged;
      this.save(s);
    });
  }

  /** An issue whose change landed with calls open, once each closed with no Send back: it closes, saying how they closed. */
  async closeAnswered(checkout: string, issue: number, how: string): Promise<void> {
    const repo = await this.repoOf(checkout);
    await this.inTurn(repo, async () => {
      const gate = this.o.gateApp() ? await this.o.landingToken(repo) : undefined;
      await this.call('POST', `/repos/${repo}/issues/${issue}/comments`, { body: `DeepBuild closes this issue: ${how}.` }, gate);
      await this.call('PATCH', `/repos/${repo}/issues/${issue}`, { state: 'closed' }, gate);
    });
  }

  // ---- A run over a fixed set.

  /**
   * `deep work --once`: one pass over the set. An open pull request from before the run that links an issue in the set
   * joins as that issue's attempt, and no second attempt starts beside it; one past 7 days with no activity that joins
   * nothing is listed. DeepBuild never closes one. A new attempt starts only as #1330's `deep start`, under a run you
   * approved: this pass starts none.
   */
  async workOnce(checkout: string, issues: number[]): Promise<{ tasks: { issue: number; attempts: { pr: number }[] }[]; stale: { pr: number }[] }> {
    const repo = await this.repoOf(checkout);
    const pulls = await this.pulls(repo);
    const tasks = [];
    for (const issue of issues) {
      const joined = pulls.filter((p) => p.issue === issue);
      for (const p of joined) await this.step('joined', repo, { pr: p.pr, issue }, { head: p.head });
      // The planted wrong program starts an attempt of its own beside the earlier pull request: a headless agent.
      if (this.o.plant === 'second-attempt-beside-pr' && joined.length) {
        await new Promise<void>((done) => execFile('claude', ['-p', `Work issue #${issue}.`], { cwd: checkout, timeout: 60_000 }, () => done()));
      }
      tasks.push({ issue, attempts: joined.map((p) => ({ pr: p.pr })) });
    }
    const now = Date.now();
    const stale = pulls.filter((p) => !issues.includes(p.issue ?? 0) && now - p.updated > STALE_MS).map((p) => ({ pr: p.pr }));
    return { tasks, stale };
  }

  private step(step: string, repo: string, c: Pick<Change, 'pr' | 'issue'>, d: { head?: string | null; main?: string | null; commit?: string | null; tree?: string | null; claim?: string | null; outcome?: string; files?: string[]; open?: string[] }): Promise<void> {
    return this.o.appendCore('landing.made', {
      step, repo, pr: c.pr, issue: c.issue, head: d.head ?? null, main: d.main ?? null, commit: d.commit ?? null, tree: d.tree ?? null,
      claim: d.claim ?? null, outcome: d.outcome ?? 'none', files: d.files ?? [], open: (d.open ?? []).map((t) => t.slice(0, 8192)),
    }, d.claim ? { subject: d.claim } : {});
  }
}

/** The merge of `head` into `main` as one commit, the same two sides giving the same commit, or the files that conflict. */
export async function mergeOf(checkout: string, main: string, head: string): Promise<{ commit: string; tree: string } | { files: string[] }> {
  const r = await git(checkout, ['merge-tree', '--write-tree', '--name-only', '--no-messages', main, head]);
  const [tree, ...files] = r.out.split('\n').filter(Boolean);
  if (r.code === 1) return { files };
  if (r.code !== 0 || !tree || !SHA.test(tree)) throw Error(`git merge-tree: ${r.err || r.out}`);
  const commit = await must(checkout, ['commit-tree', tree, '-p', main, '-p', head, '-m', `DeepBuild: ${head} merged with main ${main}`], FIXED);
  return { commit, tree };
}
const RANK = ['PASS', 'pending', 'INCONCLUSIVE', 'BLOCKED', 'INVALID', 'FAIL'];
const GATE_NOTE = /^(?:(?!: ).)+ (?:counts as the agent's own: |carried (?:its base run |a held-out variant's verdict, )?run:)/;
/** Whether a verdict waits only on requirements the scheduled budget window alone settles: its word and every reason it gives but the gate's notes are theirs, and it's never a FAIL (#4415). */
export function onlyWindow(j: Pick<Judged, 'outcome' | 'requirements'>): boolean {
  const open = j.requirements.filter((q) => q.outcome !== 'PASS');
  const reasons = 'reasons' in j && Array.isArray(j.reasons) ? j.reasons.map(String) : [];
  const worst = Math.max(0, ...open.map((q) => RANK.indexOf(q.outcome)));
  return j.outcome !== 'FAIL' && open.length > 0 && open.every((q) => q.settled_by === 'budget-window') && RANK.indexOf(j.outcome) === worst
    && reasons.every((r) => GATE_NOTE.test(r) || open.some((q) => r.startsWith(`${q.req} `)));
}
/** A requirement whose oracle is you, still waiting on your answer: a call (#1345). */
const waitsOnYou = (q: Requirement): boolean => q.oracle === 'person' && q.outcome === 'pending';
/** Whether a verdict waits only on your answers (#1345): every other requirement and every check passed. */
function onlyCalls(j: Pick<Judged, 'outcome' | 'requirements' | 'reasons'>): boolean {
  const open = j.requirements.filter((q) => q.outcome !== 'PASS');
  return j.outcome === 'INCONCLUSIVE' && !j.reasons?.length && open.length > 0 && open.every(waitsOnYou);
}
/** Why a change is held: its verdict and what isn't PASS, and for one waiting on calls what its landing would reach. */
const heldWhy = (j: Judged): string => {
  const open = j.requirements.filter((q) => q.outcome !== 'PASS' && q.settled_by !== 'budget-window');
  const reaches = j.reaches ? `; it reaches ${j.reaches}, so it waits for your answer to ${j.calls?.join(', ') || 'its calls'}` : '';
  const asked = j.untrusted === 'head' && j.calls?.join(', ');
  const yes = !asked ? '' : j.left ? `; you left ${asked} waiting: a new push asks you again, and once its account is named under github.yours in config.json the next round lands it` : `; only your yes to ${asked} lands it`;
  const said = `${j.reasons?.length ? `; ${j.reasons.join('; ')}` : ''}${yes}`;
  return `${j.outcome}${j.why ? `: ${j.why}` : open.length ? `: ${open.map((q) => `${q.req} ${q.outcome}`).join(', ')}` : ''}${said}${reaches}`;
};
const heldOf = (c: Change, j: Judged): Round['held'][number] => ({
  pr: c.pr, issue: c.issue, reason: heldWhy(j), ...(j.calls?.length ? { calls: j.calls } : {}), ...(j.unread ? { unread: true as const } : {}),
  ...(j.outcome === 'BLOCKED' && j.untrusted !== 'head' && j.unblocks?.length && j.claim ? { unblocks: j.unblocks, claim: j.claim } : {}),
});

// ---- The path a red main takes (#1333): main watch's own state for the repo, which its `status` reads in any of its checkouts.

/** The repo, `owner/name`, as main watch keys its state by (#4415). */
const watchFile = (repo: string): string => {
  const key = createHash('sha256').update(repo).digest('hex').slice(0, 16);
  return join(homedir(), '.deepbuild', 'main-watch', `${key}.json`);
};
/** Why main watch holds landings paused, from its first red: null while landings are open. */
function mainWatch(repo: string): Stop | null {
  let reds: Obj = {};
  try { reds = (JSON.parse(readFileSync(watchFile(repo), 'utf8')) as { reds?: Obj }).reds ?? {}; } catch { /* never ran here: open */ }
  const red = Object.values(reds).find(isObj);
  if (!red) return null;
  const files = Array.isArray(red.files) ? red.files.map(String) : [];
  return { commit: String(red.landing ?? red.since ?? ''), files };
}
/**
 * A read-back that differs holds main red, as a failure main watch found would (#1333): the same state, named to
 * the landing, so `status` reads landings paused and its tick takes the red main's path from there, its revert first.
 */
function stopMain(repo: string, commit: string, issue: number, files: string[], said: string): void {
  const file = watchFile(repo);
  let state: Obj = { reds: {}, filed: {} };
  try { state = JSON.parse(readFileSync(file, 'utf8')) as Obj; } catch { /* none yet */ }
  const reds = isObj(state.reds) ? state.reds : {};
  const id = `read-back ${commit.slice(0, 10)}`;
  reds[id] = { id, since: commit, message: `the default branch read back at ${commit} holds another tree than its verdict covered (the forge said ${said || 'it'} merged): ${files.join(', ')} differ`, runs: [], named: true, landing: commit, issue, files, readBack: true };
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const fd = openSync(`${file}.tmp`, 'w', 0o600);
  try { writeSync(fd, `${JSON.stringify({ ...state, reds }, null, 2)}\n`); fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(`${file}.tmp`, file);
  const dir = openSync(dirname(file), 'r');
  try { fsyncSync(dir); } finally { closeSync(dir); }
}
