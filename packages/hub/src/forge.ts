// The forge, read for the receipt (#83): a pull request's state (open, checks running, merged, released) and the
// next unblocked issue in an epic. Read when the receipt is read, through the forge's REST API (GitHub's shape),
// with the token given; a forge that doesn't answer within the receipt's budget leaves the state unknown, never a guess.
import { isRecord as isObj } from '@deepbuild/contracts/json';
import { closingIssues, partOfIssue, type Pr } from './pr-links.js';
import { dependsOn, epicOf, unreadDependency } from './work-rule.js';

export { closesIssue, isPrCreate, isPrEdit, parsePrUrl } from './pr-links.js';

type Obj = Record<string, unknown>;
/** How long one receipt may spend on the forge in all, in ms. */
const BUDGET_MS = 5000;
const READS_AT_ONCE = 8;
const MERGED_READ = 30;
const latestMerged = (merged: Obj[]): Obj[] => [...merged].sort((a, b) => Date.parse(String(b.merged_at)) - Date.parse(String(a.merged_at))).slice(0, MERGED_READ);
const isPerson = (user: unknown, author: unknown): boolean => isObj(user) && typeof user.login === 'string' && user.login !== author && user.type !== 'Bot' && !user.login.endsWith('[bot]');

type PrState = 'open' | 'checks running' | 'merged' | 'released';
const closes = (body: string): number | undefined => closingIssues(body)[0];
export interface Task { number: number; title: string; url: string; milestone: { number: number; title: string; due: number | null } | null; blockers: (number | string)[] | { unread: string }; openLinks: number; blocking: number }
export interface Raw { open: Task[]; linked: [number, number][] }
interface Issue { number: number; state: string; body: string; url: string; held: boolean }
const issueOf = (i: Obj): Issue => ({
  number: Number(i.number), state: String(i.state), body: typeof i.body === 'string' ? i.body : '', url: typeof i.html_url === 'string' ? i.html_url : '',
  held: isObj(i.issue_dependencies_summary) && Number(i.issue_dependencies_summary.blocked_by) > 0,
});

export class Forge {
  private readonly deadline: number;
  /** `api` is the REST root (https://api.github.com); `token` goes as a bearer when set. */
  constructor(private readonly api: string, private readonly token: string | undefined, budget_ms = BUDGET_MS) { this.deadline = Date.now() + budget_ms; }
  /** One page: its body and the URL of the next page when the forge names one. */
  private async page(path: string): Promise<{ body: unknown; next: string | undefined }> {
    const left = this.deadline - Date.now();
    if (left <= 0) throw Error('the receipt\'s forge budget is spent');
    const res = await (await import('@deepbuild/github')).forgeFetch(this.api, path, { token: this.token, signal: AbortSignal.timeout(left) });
    if (res.status === 429 || res.status >= 500 || (res.status === 403 && (res.headers.get('x-ratelimit-remaining') === '0' || res.headers.has('retry-after') || /rate limit/i.test(await res.text().catch(() => ''))))) throw Error(`the forge could not answer ${path} now (${res.status})`);
    if (!res.ok) throw Error(`the forge answered ${res.status} for ${path}`);
    const next = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') ?? '')?.[1];
    return { body: await res.json(), next };
  }
  private async get(path: string): Promise<unknown> { return (await this.page(path)).body; }
  /** Every item of a list the forge pages, following its `Link: rel="next"`. */
  private async all(path: string): Promise<unknown[]> {
    const items: unknown[] = [];
    for (let next: string | undefined = path; next;) {
      const p = await this.page(next);
      if (!Array.isArray(p.body)) throw Error(`the forge answered no list for ${next}`);
      items.push(...p.body);
      next = p.next;
    }
    return items;
  }
  /**
   * The web URL of the pull request `repo` (owner/name) holds for `branch`, open or closed (#85): null when it holds
   * none, undefined when the forge doesn't answer.
   */
  async pullFor(repo: string, branch: string): Promise<string | null | undefined> {
    const owner = repo.split('/')[0] ?? '';
    let pulls: unknown;
    try { pulls = await this.get(`/repos/${repo}/pulls?state=all&head=${encodeURIComponent(`${owner}:${branch}`)}&per_page=10`); } catch { return undefined; }
    if (!Array.isArray(pulls)) return undefined;
    const match = pulls.find((p) => isObj(p) && isObj(p.head) && p.head.ref === branch);
    return isObj(match) && typeof match.html_url === 'string' ? match.html_url : null;
  }
  /** The PR's state as the forge shows it now, with its body and the issue it closes; undefined when the forge doesn't answer. */
  async pull(pr: Pr): Promise<{ state: PrState; closes: number | undefined } | undefined> {
    let p: unknown;
    try { p = await this.get(`/repos/${pr.owner}/${pr.repo}/pulls/${pr.number}`); } catch { return undefined; }
    if (!isObj(p)) return undefined;
    const closing = closes(typeof p.body === 'string' ? p.body : '');
    if (p.merged === true) {
      const mergeSha = typeof p.merge_commit_sha === 'string' ? p.merge_commit_sha : null;
      const mergedAt = typeof p.merged_at === 'string' ? Date.parse(p.merged_at) : NaN;
      const released = await this.released(pr, mergeSha, mergedAt);
      return { state: released ? 'released' : 'merged', closes: closing };
    }
    const head = isObj(p.head) && typeof p.head.sha === 'string' ? p.head.sha : undefined;
    const running = head ? await this.checksRunning(pr, head) : false;
    return { state: running ? 'checks running' : 'open', closes: closing };
  }
  /**
   * Whether a published release on the forge targets the merge commit: by its target when that is a commit, else
   * by the commit its tag names (an annotated tag read through to its commit; a tag the forge doesn't show names
   * none). Only releases made since the merge can.
   */
  private async released(pr: Pr, mergeSha: string | null, mergedAt: number): Promise<boolean> {
    if (!mergeSha) return false;
    let releases: Obj[];
    try {
      releases = (await this.all(`/repos/${pr.owner}/${pr.repo}/releases?per_page=100`)).filter(isObj)
        .filter((r) => r.draft !== true && (typeof r.published_at !== 'string' || Number.isNaN(mergedAt) || Date.parse(r.published_at) >= mergedAt));
    } catch { return false; }
    if (releases.some((r) => r.target_commitish === mergeSha)) return true;
    for (const r of releases) {
      if (typeof r.tag_name !== 'string') continue;
      try {
        // A tag's slashes stay as GitHub reads refs; the rest is escaped.
        let ref = await this.get(`/repos/${pr.owner}/${pr.repo}/git/ref/tags/${r.tag_name.split('/').map(encodeURIComponent).join('/')}`);
        let object = isObj(ref) && isObj(ref.object) ? ref.object : undefined;
        if (object?.type === 'tag' && typeof object.sha === 'string') {
          ref = await this.get(`/repos/${pr.owner}/${pr.repo}/git/tags/${object.sha}`);
          object = isObj(ref) && isObj(ref.object) ? ref.object : undefined;
        }
        if (object?.sha === mergeSha) return true;
      } catch (e) { if (!/answered 404/.test(String(e))) return false; }
    }
    return false;
  }
  /**
   * Whether the head's check runs, on any page of them, or a commit status it has, are still pending: a head with no
   * status at all is not pending. The forge pages the runs (GitHub 30 to a page), so its next link is followed, as
   * far as the first page with a run still going.
   */
  private async checksRunning(pr: Pr, head: string): Promise<boolean> {
    try {
      for (let next: string | undefined = `/repos/${pr.owner}/${pr.repo}/commits/${head}/check-runs`; next;) {
        const page = await this.page(next);
        const runs = isObj(page.body) && Array.isArray(page.body.check_runs) ? page.body.check_runs : [];
        if (runs.some((r) => isObj(r) && r.status !== 'completed')) return true;
        next = page.next;
      }
      const status = await this.get(`/repos/${pr.owner}/${pr.repo}/commits/${head}/status`);
      return isObj(status) && status.state === 'pending' && Array.isArray(status.statuses) && status.statuses.length > 0;
    } catch { return false; }
  }
  /**
   * The repo's pull requests merged last, by merge time, for the readings' lifecycle numbers (#45), as far as the
   * budget reaches; undefined when the forge doesn't answer the list at all.
   */
  async merged(owner: string, repo: string): Promise<{ number: number; merged_at: number; opened_at: number; issue_opened_at: number | null; reviews: { at: number; state: string }[]; ready_at: number[] | null }[] | undefined> {
    const root = `/repos/${owner}/${repo}`;
    const listed = await this.mergedLast(root);
    if (!listed) return undefined;
    const out = [];
    for (const p of listed) {
      try {
        const author = isObj(p.user) ? p.user.login : undefined;
        const reviews = (await this.all(`${root}/pulls/${String(p.number)}/reviews?per_page=100`)).filter(isObj).filter((r) => typeof r.submitted_at === 'string' && isPerson(r.user, author));
        const closing = closes(typeof p.body === 'string' ? p.body : '');
        const issue = closing === undefined ? undefined : await this.get(`${root}/issues/${closing}`).catch(() => undefined);
        const ready_at = reviews.length ? await this.readyTimes(root, Number(p.number)) : [];
        out.push({
          number: Number(p.number), merged_at: Date.parse(String(p.merged_at)), opened_at: Date.parse(String(p.created_at)),
          issue_opened_at: isObj(issue) && typeof issue.created_at === 'string' ? Date.parse(issue.created_at) : null,
          reviews: reviews.map((r) => ({ at: Date.parse(String(r.submitted_at)), state: String(r.state) })), ready_at,
        });
      } catch { return Date.now() >= this.deadline && out.length ? out : undefined; }
    }
    return out;
  }
  private async mergedLast(root: string): Promise<Obj[] | undefined> {
    const merged = new Map<unknown, Obj>();
    const cutoff = (): number => (merged.size < MERGED_READ ? -Infinity : Date.parse(String(latestMerged([...merged.values()])[MERGED_READ - 1]!.merged_at)));
    try {
      for (let next: string | undefined = `${root}/pulls?state=closed&sort=updated&direction=desc&per_page=100`; next;) {
        const page = await this.page(next);
        if (!Array.isArray(page.body)) return undefined;
        const pulls = page.body.filter(isObj);
        for (const p of pulls) if (typeof p.merged_at === 'string' && typeof p.created_at === 'string') merged.set(p.number, p);
        const oldest = Math.min(...pulls.map((p) => Date.parse(String(p.updated_at))));
        next = oldest < cutoff() ? undefined : page.next;
      }
    } catch { return undefined; }
    return latestMerged([...merged.values()]);
  }
  private async readyTimes(root: string, number: number): Promise<number[] | null> {
    try {
      return (await this.all(`${root}/issues/${number}/timeline?per_page=100`)).filter(isObj)
        .filter((e) => e.event === 'ready_for_review' && typeof e.created_at === 'string').map((e) => Date.parse(String(e.created_at)));
    } catch { return null; }
  }
  async blocking(repo: string, n: number): Promise<number[]> {
    return (await this.all(`/repos/${repo}/issues/${n}/dependencies/blocking?per_page=100`)).filter(isObj).filter((b) => b.state !== 'closed').map((b) => Number(b.number));
  }

  async issueState(repo: string, n: number): Promise<string | undefined> {
    return this.get(`/repos/${repo}/issues/${n}`).then((got) => (isObj(got) ? String(got.state) : undefined), () => undefined);
  }
  async ready(repo: string, closed: Set<number | string> = new Set()): Promise<Raw | undefined> {
    const root = `/repos/${repo}`;
    try {
      const listed = (await this.all(`${root}/issues?state=open&per_page=100`)).filter(isObj).filter((i) => !('pull_request' in i));
      const open = new Set(listed.map((x) => Number(x.number)));
      const states = new Map<number | string, Promise<string>>();
      const stateOf = (n: number | string): Promise<string> => {
        if (typeof n === 'number' && open.has(n)) return Promise.resolve('open');
        if (closed.has(n)) return Promise.resolve('closed');
        if (!states.has(n)) states.set(n, this.get(typeof n === 'number' ? `${root}/issues/${n}` : n).then((got) => (isObj(got) ? String(got.state) : 'unknown'), (e: unknown) => {
          const status = /answered (\d+)/.exec(String(e))?.[1];
          if (!status) throw e;
          return `answered ${status}`;
        }).then((state) => { if (state === 'closed') closed.add(n); return state; }));
        return states.get(n)!;
      };
      const taskOf = async (x: Obj): Promise<Task> => {
        const i = issueOf(x);
        const m = isObj(x.milestone) ? x.milestone : null;
        const summary = isObj(x.issue_dependencies_summary) ? x.issue_dependencies_summary : undefined;
        const openLinks = summary ? Number(summary.blocked_by) : undefined;
        const links = openLinks !== undefined ? [] : await this.all(`${root}/issues/${i.number}/dependencies/blocked_by?per_page=100`).then((l) => l.filter(isObj), (e: unknown) => {
          const status = /answered (\d+)/.exec(String(e))?.[1];
          if (!status) throw e;
          return `#${i.number}'s blocked-by links, which the forge answered ${status} for`;
        });
        const ours = (b: Obj) => typeof b.repository_url !== 'string' || b.repository_url.toLowerCase().endsWith(root.toLowerCase());
        const line = unreadDependency(i.body);
        let blockers: Task['blockers'] = typeof links === 'string' ? { unread: links } : line !== undefined ? { unread: `#${i.number}'s Depends on line "${line.trim()}", which names no issue` }
          : links.filter((b) => b.state !== 'closed').map((b) => (ours(b) ? Number(b.number) : String(b.html_url)));
        const { here, elsewhere } = dependsOn(i.body, repo);
        for (const d of [...here, ...elsewhere]) {
          if (!Array.isArray(blockers)) break;
          const state = await stateOf(d);
          const named = typeof d === 'number' ? `#${d}` : d.slice('/repos/'.length).replace('/issues/', '#');
          if (state.startsWith('answered ')) blockers = { unread: `#${i.number}'s Depends on ${named}, which the forge ${state} for` };
          else if (state !== 'closed' && !blockers.includes(typeof d === 'number' ? d : named)) blockers.push(typeof d === 'number' ? d : named);
        }
        return {
          number: i.number, title: String(x.title ?? ''), url: i.url,
          milestone: m ? { number: Number(m.number), title: String(m.title ?? ''), due: typeof m.due_on === 'string' ? Date.parse(m.due_on) : null } : null,
          blockers, openLinks: openLinks ?? 0, blocking: summary ? Number(summary.blocking) || 0 : 0,
        };
      };
      const tasks: Task[] = [];
      let next = 0;
      await Promise.all(Array.from({ length: Math.min(READS_AT_ONCE, listed.length) }, async () => {
        while (next < listed.length) { const k = next++; tasks[k] = await taskOf(listed[k]!); }
      }));
      const linked: [number, number][] = [];
      for (const p of (await this.all(`${root}/pulls?state=open&per_page=100`)).filter(isObj)) {
        const body = typeof p.body === 'string' ? p.body : '';
        for (const n of new Set([...closingIssues(body, repo), ...[partOfIssue(body) ?? []].flat()])) linked.push([n, Number(p.number)]);
      }
      return { open: tasks, linked };
    } catch { return undefined; }
  }
  /**
   * The next unblocked issue in `issue`'s epic once it passed: the lowest-numbered open issue of the same epic,
   * other than `issue`, whose every dependency, its text's and the forge's own, is closed or is `issue`; null when there
   * is none, or the forge doesn't answer. Reads the issue, every open issue but pull requests, and what those wait on.
   */
  async nextIssue(pr: Pr, issue: number): Promise<{ number: number; url: string } | null> {
    const repo = `/repos/${pr.owner}/${pr.repo}`;
    try {
      const own = await this.get(`${repo}/issues/${issue}`);
      const passed = issueOf(isObj(own) ? own : {});
      const epic = epicOf(passed.body);
      if (epic === undefined) return null;
      const open = (await this.all(`${repo}/issues?state=open&per_page=100`)).filter(isObj).filter((i) => !('pull_request' in i)).map(issueOf);
      const known = new Map<number | string, Issue>(open.map((i) => [i.number, i]));
      // A dependency the forge doesn't show (deleted, moved) is not closed: it blocks, and the next sibling is tried.
      const stateOf = async (n: number | string): Promise<string> => {
        if (n === issue) return 'closed';
        const seen = known.get(n);
        if (seen) return seen.state;
        const got = await this.get(typeof n === 'string' ? n : `${repo}/issues/${n}`).catch((e: unknown) => { if (!/answered 404/.test(String(e))) throw e; return undefined; });
        const i = issueOf(isObj(got) ? got : { number: n, state: 'unknown' });
        known.set(n, i);
        return i.state;
      };
      const waits = async (i: Issue): Promise<boolean> => {
        if (unreadDependency(i.body) !== undefined) return true;
        const { here, elsewhere } = dependsOn(i.body, `${pr.owner}/${pr.repo}`);
        for (const d of [...here, ...elsewhere]) if (await stateOf(d) !== 'closed') return true;
        const links = i.held ? await this.all(`${repo}/issues/${i.number}/dependencies/blocked_by?per_page=100`) : [];
        return links.filter(isObj).map(issueOf).some((b) => b.state !== 'closed' && b.url !== passed.url);
      };
      for (const i of open.filter((o) => o.number !== issue && epicOf(o.body) === epic).sort((a, b) => a.number - b.number)) {
        if (!(await waits(i))) return { number: i.number, url: i.url };
      }
      return null;
    } catch { return null; }
  }
}
