// GitHub's record of each push (#46): `GET /repos/{repo}/activity` names who changed each ref, and `compare` the commits
// each change brought. The pusher is that record's actor, an empty one kept empty; a commit's author and committer are
// kept beside it, and never read as its pusher. A commit two pushes carried reads as the first's: that's who brought it.
import type { ProviderPush, PushRecordReader } from '@deepbuild/gate';
import { forgeFetch } from './rest.js';

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const ZERO = '0'.repeat(40);

/** A forge's answer that isn't a 2xx: its status, and when it may be asked again if it's a rate limit. */
export class ForgeRefused extends Error {
  constructor(readonly status: number, readonly retryAt: number | undefined, path: string) { super(`the forge answered ${status} for ${path}`); }
}
/** When a rate limit lifts: `Retry-After`, or the reset of a quota at zero; a 429 that says neither, or a 403 that only words it, a minute on. */
function limitLifts(res: Response, said: string, now: number): number | undefined {
  if (res.status !== 429 && res.status !== 403) return undefined;
  const after = Number(res.headers.get('retry-after'));
  if (after > 0) return now + after * 1000;
  const reset = Number(res.headers.get('x-ratelimit-reset'));
  if (res.headers.get('x-ratelimit-remaining') === '0' && reset > 0) return reset * 1000;
  return res.status === 429 || /\brate limit/i.test(said) ? now + 60_000 : undefined;
}
export type Rest = (method: 'GET' | 'POST' | 'PATCH', path: string, body?: Obj) => Promise<{ body: unknown; next: string | undefined }>;
/** One call to the REST API at `api`, given `ms` to answer: a refused one throws ForgeRefused, naming when a limit lifts. */
export const restOf = (api: string, token: string | undefined, ms = 4000): Rest => async (method, path, body) => {
  const res = await forgeFetch(api, path, { method, token, body, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new ForgeRefused(res.status, limitLifts(res, await res.text().catch(() => ''), Date.now()), path);
  return { body: await res.json(), next: /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') ?? '')?.[1] };
};

/** One ref change as GitHub records it, oldest first in what reads them. */
export interface RefChange { id: number; ref: string; before: string; after: string; at: number; pusher: string | null }
/** A pushed commit: what the reading's kit reads, with the ref that took it, when, and its tree. */
export interface Push extends ProviderPush { ref: string; at: number; tree: string | null }

/** The ref changes newer than `seen`, oldest first; with no `seen`, those of the newest page; with `ref`, that ref's alone. */
export async function refChanges(rest: Rest, repo: string, seen?: number, ref?: string): Promise<RefChange[]> {
  const out: RefChange[] = [];
  for (let next: string | undefined = `/repos/${repo}/activity?${ref ? `ref=${encodeURIComponent(ref)}&` : ''}per_page=100`; next;) {
    const page: { body: unknown; next: string | undefined } = await rest('GET', next);
    const items = (Array.isArray(page.body) ? page.body : []).filter(isObj);
    for (const a of items) {
      if (seen !== undefined && Number(a.id) <= seen) return out.reverse();
      out.push({ id: Number(a.id), ref: String(a.ref), before: String(a.before), after: String(a.after), at: Date.parse(String(a.timestamp)), pusher: isObj(a.actor) && typeof a.actor.login === 'string' ? a.actor.login || null : null });
    }
    next = seen === undefined ? undefined : page.next;
  }
  return out.reverse();
}
const login = (account: unknown, person: unknown): string => (isObj(account) && typeof account.login === 'string' ? account.login : isObj(person) && typeof person.name === 'string' ? person.name : '');
const listed = (body: unknown): Obj[] => (Array.isArray(body) ? body : isObj(body) && Array.isArray(body.commits) ? body.commits : []).filter(isObj);
/**
 * Each commit a ref change brought, as `own` shows it, which holds a fork's commits too. A new branch has no `before`, so
 * it reads against `base`; a commit `own` leaves out has no entry, which head trust reads as untrusted.
 */
export async function commitsOf(rest: Rest, own: string, base: string, change: RefChange, by = own): Promise<Push[]> {
  if (change.after === ZERO) return [];
  const before = change.before === ZERO ? base : change.before;
  let { pusher } = change;
  const { body } = await rest('GET', `/repos/${own}/compare/${before}...${change.after}`).catch((error: unknown) => {
    if (error instanceof ForgeRefused && error.retryAt !== undefined) throw error;
    return { body: undefined };
  });
  const commits = listed(body);
  if (!isObj(body) || Number(body.total_commits) > commits.length) {
    const newest = async (tip: string): Promise<Obj[]> => listed((await rest('GET', `/repos/${own}/commits?sha=${encodeURIComponent(tip)}&per_page=100`)).body);
    const has = await newest(change.after);
    const had = await newest(before).catch((error: unknown) => {
      if (!gone(error)) throw error;
      pusher = null;
      return newest(base);
    });
    commits.push(...has.filter((c) => !had.some((h) => h.sha === c.sha)));
  }
  return commits.map((c) => {
    const git = isObj(c.commit) ? c.commit : {};
    return {
      commit: String(c.sha), author: login(c.author, git.author), committer: login(c.committer, git.committer), ref: change.ref, at: change.at,
      tree: isObj(git.tree) && typeof git.tree.sha === 'string' ? git.tree.sha : null, recorded: { pusher, repo: by, fork: by !== own },
    };
  });
}
/** The first push of each commit. */
export const firstPushes = (pushes: Push[]): Push[] => [...new Map(pushes.toReversed().toSorted((a, b) => b.at - a.at).map((p) => [p.commit, p])).values()].toReversed();
const AT_ONCE = 10;
interface Missed { at: number; error: unknown; of?: Set<string> }
export interface PushReads { brought: Map<string, Push[]>; missed: Missed[] }
export const refused = (error: unknown): boolean => error instanceof ForgeRefused && error.status < 500 && error.retryAt === undefined;
const gone = (error: unknown): boolean => error instanceof ForgeRefused && error.status === 404;
export const missedBy = ({ missed }: PushReads, at = -Infinity) => (error: unknown): never[] => {
  if (error instanceof ForgeRefused && error.retryAt !== undefined) throw error;
  missed.push({ at, error });
  return [];
};
async function eachOf<T>(list: T[], atOnce: number, read: (item: T) => Promise<Push[]>): Promise<Push[]> {
  const out: Push[] = [];
  for (let i = 0; i < list.length; i += atOnce) out.push(...(await Promise.all(list.slice(i, i + atOnce).map(read))).flat());
  return out;
}
async function broughtBy(rest: Rest, own: string, base: string, reads: PushReads, change: RefChange, by: string): Promise<Push[]> {
  const key = `${by} ${change.ref} ${change.id} ${change.after}`;
  if (!reads.brought.has(key)) reads.brought.set(key, await commitsOf(rest, own, base, change, by));
  return reads.brought.get(key)!;
}
export const pushesOf = async (rest: Rest, own: string, base: string, reads: PushReads, by = own, ref?: string): Promise<Push[]> =>
  eachOf(await refChanges(rest, by, undefined, ref), by === own ? AT_ONCE : 1, (change) => broughtBy(rest, own, base, reads, change, by).catch((error: unknown) => (gone(error) ? [] : missedBy(reads, change.at)(error))));
export const defaultBranch = async (rest: Rest, repo: string): Promise<string> => {
  const { body } = await rest('GET', `/repos/${repo}`);
  return isObj(body) && typeof body.default_branch === 'string' ? body.default_branch : 'main';
};
/** The open pull requests into `repo`, as the list shows them. */
export async function openPulls(rest: Rest, repo: string): Promise<Obj[]> {
  const out: Obj[] = [];
  for (let next: string | undefined = `/repos/${repo}/pulls?state=open&per_page=100`; next;) {
    const page: { body: unknown; next: string | undefined } = await rest('GET', next);
    out.push(...(Array.isArray(page.body) ? page.body : []).filter(isObj));
    next = page.next;
  }
  return out;
}
const nameOf = (side: unknown): string | undefined => (isObj(side) && isObj(side.repo) ? String(side.repo.full_name) : undefined);
async function pushesOfPull(rest: Rest, own: string, base: string, reads: PushReads, pull: Obj): Promise<Push[]> {
  const head = isObj(pull.head) ? pull.head : {};
  const [by, ref, after] = [nameOf(head), `refs/heads/${String(head.ref)}`, String(head.sha)];
  const opened = { id: Number(pull.number), ref: `refs/pull/${String(pull.number)}/head`, before: ZERO, after, at: Date.parse(String(pull.created_at)) || 0, pusher: null };
  const holds = (): Promise<Push[]> => broughtBy(rest, own, base, reads, opened, by ?? 'a fork that is gone').catch((error: unknown) => missedBy(reads, gone(error) ? Infinity : -Infinity)(error));
  if (by === undefined) return holds();
  const key = `${by} ${ref} ${after} ${String(pull.updated_at)}`;
  const known = reads.brought.get(key);
  if (known) return known;
  const its: PushReads = { brought: reads.brought, missed: [] };
  let error: unknown;
  const pushes = await pushesOf(rest, own, base, its, by, ref).catch((e: unknown): Push[] => { error = e; return []; });
  if (error instanceof ForgeRefused && error.retryAt !== undefined) throw error;
  if (!pushes.some((p) => p.commit === after)) its.missed.push({ at: error === undefined || refused(error) ? opened.at : -Infinity, error, of: new Set((await holds()).map((p) => p.commit)) });
  else if (!its.missed.length) reads.brought.set(key, pushes);
  reads.missed.push(...its.missed);
  return pushes;
}
/** Every push `rest` can read of `repo` and of the forks' branches with a pull request into it. */
export async function pushesWithForks(rest: Rest, repo: string, base: string, reads: PushReads): Promise<Push[]> {
  const own = await pushesOf(rest, repo, base, reads).catch(missedBy(reads));
  const forks = (await openPulls(rest, repo).catch(missedBy(reads))).filter((pull) => nameOf(pull.head) !== (nameOf(pull.base) ?? repo));
  return firstPushes([...own, ...await eachOf(forks, AT_ONCE, (pull) => pushesOfPull(rest, repo, base, reads, pull))]);
}
/** GitHub's record of each push of `repo` and of the forks' branches with a pull request into it, one entry per pushed commit. */
export const githubPushes = async (o: { api: string; token?: string; repo: string }): Promise<ProviderPush[]> => {
  const rest = restOf(o.api, o.token);
  const reads: PushReads = { brought: new Map(), missed: [] };
  const pushes = await pushesWithForks(rest, o.repo, await defaultBranch(rest, o.repo), reads);
  const failed = reads.missed.find((m) => m.error !== undefined);
  if (failed) throw failed.error;
  return pushes;
};
const anyonesBot = ({ pusher, fork }: ProviderPush['recorded']): boolean => fork && pusher?.endsWith('[bot]') === true;
/** `push.record@1` readings of those: the pusher GitHub recorded, an empty one null. `author-as-pusher` is the kit's wrong program. */
export function githubPushReader(o: { plant?: 'author-as-pusher' } = {}): PushRecordReader {
  return { id: 'github', read: (pushes) => pushes.map((p) => ({ commit: p.commit, pusher: o.plant === 'author-as-pusher' ? p.author : anyonesBot(p.recorded) ? null : p.recorded.pusher || null })) };
}
const GIT_PUSH = /\bgit(?:\s+(?:-[cC]\s+\S+|-\S+))*\s+push\b([^;&|)\n]*)/g;
/**
 * Whether a shell command names a change of `ref`: a `git push` of it, of a branch the words don't say (bare, `HEAD`,
 * `--all`), or a `gh pr merge`, which names a pull request and so whichever ref is its base.
 */
export function namesRef(command: string, ref: string): boolean {
  if (/\bgh\s+pr\s+merge\b/.test(command)) return true;
  const short = ref.replace(/^refs\/(?:heads|tags)\//, '');
  return [...command.matchAll(GIT_PUSH)].some(([, rest]) => {
    const words = (rest ?? '').trim().split(/\s+/).map((w) => w.replace(/^["']|["']$/g, '')).filter(Boolean);
    const specs = words.filter((w) => !w.startsWith('-')).slice(1).map((w) => w.replace(/^\+/, '').split(':').at(-1)!);
    if (!specs.length || words.some((w) => /^--(?:all|mirror|tags)$/.test(w))) return true;
    return specs.some((to) => to === 'HEAD' || to === ref || to === short);
  });
}
/** The `owner/name` an origin URL names on GitHub, as the archive reads it; a local path ending in one counts. */
export const repoOf = (origin: string): string | undefined => /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/.exec(origin)?.[1];
