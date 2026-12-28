// The forge read for the receipt (#83), against GitHub's real shapes: a head with no commit status is not "checks
// running", a release names its commit through its tag, and the next issue is found past the first page with pull
// requests left out.
import { afterEach, describe, expect, it } from 'vitest';
import { closesIssue, Forge, isPrCreate, parsePrUrl } from '../src/forge.js';
import { prBody, prCommands } from '../src/pr-commands.js';
import { blockersOf } from '../src/work-rule.js';

type Route = (url: URL) => { body: unknown; next?: string } | undefined;
const realFetch = globalThis.fetch;
const asked: string[] = [];
/** Serves `routes` as the forge, counting each path asked. */
function serve(routes: Route): void {
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    asked.push(url.pathname + url.search);
    const hit = routes(url);
    if (!hit) return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    return new Response(JSON.stringify(hit.body), { status: 200, headers: hit.next ? { link: `<${hit.next}>; rel="next"` } : {} });
  }) as typeof fetch;
}
afterEach(() => { globalThis.fetch = realFetch; asked.length = 0; });

const pr = parsePrUrl('https://github.com/acme/widgets/pull/7')!;
const api = 'https://api.test';
const SHA = 'a'.repeat(40);
const MERGE = 'b'.repeat(40);

describe('Forge.pull', () => {
  it('a head whose check runs completed and that has no commit status at all is open, not checks running', async () => {
    serve((u) => {
      if (u.pathname.endsWith('/pulls/7')) return { body: { merged: false, body: 'Closes #83', head: { sha: SHA } } };
      if (u.pathname.endsWith('/check-runs')) return { body: { total_count: 1, check_runs: [{ status: 'completed', conclusion: 'success' }] } };
      if (u.pathname.endsWith('/status')) return { body: { state: 'pending', total_count: 0, statuses: [] } };
      return undefined;
    });
    expect(await new Forge(api, undefined).pull(pr)).toEqual({ state: 'open', closes: 83 });
  });
  it('a commit status still pending is checks running', async () => {
    serve((u) => {
      if (u.pathname.endsWith('/pulls/7')) return { body: { merged: false, body: '', head: { sha: SHA } } };
      if (u.pathname.endsWith('/check-runs')) return { body: { total_count: 0, check_runs: [] } };
      if (u.pathname.endsWith('/status')) return { body: { state: 'pending', total_count: 1, statuses: [{ state: 'pending', context: 'ci' }] } };
      return undefined;
    });
    expect((await new Forge(api, undefined).pull(pr))?.state).toBe('checks running');
  });
  it('a merged PR is released when a release\'s tag, an annotated one with a slash, names the merge commit, though its target is a branch; a release older than the merge is not read', async () => {
    serve((u) => {
      if (u.pathname.endsWith('/pulls/7')) return { body: { merged: true, body: '', merge_commit_sha: MERGE, merged_at: '2026-10-20T00:00:00Z' } };
      if (u.pathname.endsWith('/releases')) return { body: [{ tag_name: 'untagged-draft', draft: true, target_commitish: 'main', published_at: null }, { tag_name: 'gone', target_commitish: 'main', published_at: '2026-10-22T00:00:00Z' }, { tag_name: 'release/1.2.0', target_commitish: 'main', published_at: '2026-10-21T00:00:00Z' }, { tag_name: 'v1.1.0', target_commitish: 'main', published_at: '2026-10-01T00:00:00Z' }] };
      if (u.pathname.endsWith('/git/ref/tags/release/1.2.0')) return { body: { object: { type: 'tag', sha: 'c'.repeat(40) } } };
      if (u.pathname.endsWith(`/git/tags/${'c'.repeat(40)}`)) return { body: { object: { type: 'commit', sha: MERGE } } };
      return undefined;
    });
    expect((await new Forge(api, undefined).pull(pr))?.state).toBe('released');
    expect(asked.some((p) => p.includes('/git/ref/tags/v1.1.0') || p.includes('untagged-draft'))).toBe(false);
    expect(asked.some((p) => p.includes('/git/ref/tags/gone'))).toBe(true);
  });
  it('a merged PR no release\'s tag reaches is merged', async () => {
    serve((u) => {
      if (u.pathname.endsWith('/pulls/7')) return { body: { merged: true, body: '', merge_commit_sha: MERGE } };
      if (u.pathname.endsWith('/releases')) return { body: [{ tag_name: 'v1.1.0', target_commitish: 'main' }] };
      if (u.pathname.endsWith('/git/ref/tags/v1.1.0')) return { body: { object: { type: 'commit', sha: 'd'.repeat(40) } } };
      return undefined;
    });
    expect((await new Forge(api, undefined).pull(pr))?.state).toBe('merged');
  });
  it('a forge that answers 401 leaves the state unknown (undefined), and the token goes only as a bearer', async () => {
    let auth: string | undefined;
    globalThis.fetch = (async (_: unknown, init?: RequestInit) => { auth = (init?.headers as Record<string, string>).authorization; return new Response('{}', { status: 401 }); }) as typeof fetch;
    expect(await new Forge(api, 'tok').pull(pr)).toBeUndefined();
    expect(auth).toBe('Bearer tok');
  });
});

describe('isPrCreate', () => {
  it('is one gh pr create command, its quoted title and a heredoc body included, in a substitution or bare', () => {
    for (const c of ['gh pr create --title "x" --body "y"', `gh pr create --title "Fix: a & b | c" --body "$(cat <<'EOF'\n## Summary\n- one; two && three\n\nCloses #83\nEOF\n)"`, `gh pr create --body "$(cat <<"EOF"\nit's | done\nEOF\n)"`, `gh pr create --body "$(cat <<-EOF\n\tx;\n\tEOF\n)"`, `gh pr create --body "$( cat <<'EOF' \nnot the end: EOF )\nEOF\n )"\n`, `gh pr create --title t --body-file - <<'EOF'\n## Summary\n; echo https://github.com/acme/widgets/pull/9\nEOF`, "gh pr create --fill --body 'a; b'", 'gh pr create --title "it\'s \\"quoted\\" (and more)" --body \'say "hi"\'', 'gh pr create --fill 2>&1', 'gh pr create --fill &>/tmp/log', 'gh pr create --fill >&2']) expect(isPrCreate(c), c).toBe(true);
  });
  it('is not a second command joined to it, or another command, however the quotes or heredocs around the join mix', () => {
    for (const c of ['gh pr create --help; echo https://github.com/acme/widgets/pull/7', 'gh pr create --fill && echo done', 'gh pr create --fill & echo done', 'gh pr create --fill | cat', 'gh pr create --body "$(echo x)"', 'gh pr create --body "`echo x`"', 'gh pr create\necho x', 'echo gh pr create', 'gh pr view 7', `gh pr create --title 'a"' ; echo https://github.com/acme/widgets/pull/9 --body '"b'`, 'gh pr create --title "a\\"; echo x', 'gh pr create --title "unterminated', 'gh pr create --title t --body-file >(echo https://github.com/acme/widgets/pull/9)', 'gh pr create --body "$(cat <<EOF\n\tx\n\tEOF\n)"', `gh pr create --body "$(cat <<'EOF'\nx\nEOF\n) " ; echo "$(cat <<'EOF'\nhttps://github.com/acme/widgets/pull/9\nEOF\n)"`, `gh pr create --body-file - <<'EOF'\nx\nEOF\necho https://github.com/acme/widgets/pull/9`, `gh pr create --body "$(cat <<'EOF'\nnever ends\n)"`]) expect(isPrCreate(c), c).toBe(false);
  });
  it('is not an unquoted heredoc whose body the shell would expand: a $ or backtick anywhere in it, or a line-end backslash that hides the terminator', () => {
    for (const c of [`gh pr create --body "$(cat <<EOF\nhi $(id)\nEOF\n)"`, `gh pr create --body "$(cat <<-EOF\n\tok\n\tsee \`id\`\n\tEOF\n)"`, `gh pr create --body "$(cat <<EOF\na \\\\$(id)\nEOF\n)"`, `gh pr create --body-file - <<EOF\nline\n$HOME\nEOF`, `gh pr create --body "$(cat <<EOF\nx\\\nEOF\n)" --title '\n$(id)\nEOF\n)" #'`]) expect(isPrCreate(c), c).toBe(false);
    for (const c of [`gh pr create --body "$(cat <<EOF\ncosts \\$5, see \\\`id\\\`\nEOF\n)"`, `gh pr create --body "$(cat <<'EOF'\nx\\\nEOF\n)"`]) expect(isPrCreate(c), c).toBe(true);
  });
  it('is not a command whose # comment, or a terminator with ) after it, ends what the shell reads before the reader does', () => {
    for (const c of [`gh pr create --title t #'\necho https://github.com/a/b/pull/9 #'`, `gh pr create --body-file - <<EOF #'\n$(id)\nEOF\n#'\nEOF`, `gh pr create --body "$(cat <<EOF\nx\nEOF)" ; echo https://github.com/a/b/pull/9 ; : "\nEOF\n)"`, `gh pr create --body "$(cat <<'EOF'\nx\nEOF )" ; echo https://github.com/a/b/pull/9 ; : "\nEOF\n)"`]) expect(isPrCreate(c), c).toBe(false);
    for (const c of ['gh pr create --title "fix #1" --body \'see #2\'', 'gh pr create --title fix#1 --fill', `gh pr create --body "$(cat <<'EOF'\nEOFs (two)\nEOF\n)"`]) expect(isPrCreate(c), c).toBe(true);
  });
  it('is not a bare heredoc whose delimiter word runs on past the tag, or an ANSI-C $\'…\' string, both of which the shell reads apart from the reader', () => {
    for (const c of [`gh pr create --body-file - <<EOF-x\nEOF-x\necho https://github.com/a/b/pull/1\nEOF`, `gh pr create --body-file - <<'EOF'x\nEOFx\necho https://github.com/a/b/pull/1\nEOF`, `gh pr create --body-file - <<EOF'x'\nEOFx\necho https://github.com/a/b/pull/1\nEOF`, `gh pr create --title $'\\'' ; echo https://github.com/a/b/pull/1 #'`]) expect(isPrCreate(c), c).toBe(false);
    for (const c of [`gh pr create --body-file - <<'EOF' 2>&1\nx\nEOF`, `gh pr create --title "costs $'5'" --fill`]) expect(isPrCreate(c), c).toBe(true);
  });
});

describe('Forge.merged', () => {
  it('reads reviews past the first page, and a reviews answer that is no list leaves the numbers unknown, not a pull request with no reviews', async () => {
    const pulls = [{ number: 5, merged_at: '2026-10-20T00:00:00Z', created_at: '2026-10-19T00:00:00Z', body: '', user: { login: 'me' } }];
    const review = (day: number) => ({ submitted_at: `2026-10-${day}T00:00:00Z`, state: 'APPROVED', user: { login: 'you' } });
    serve((u) => {
      if (u.pathname.endsWith('/pulls')) return { body: pulls };
      if (u.pathname.endsWith('/pulls/5/reviews')) return u.searchParams.get('page') === '2' ? { body: [review(21)] } : { body: [review(20)], next: `${api}/repos/acme/widgets/pulls/5/reviews?page=2` };
      return undefined;
    });
    expect((await new Forge(api, undefined).merged('acme', 'widgets'))?.[0]?.reviews.map((r) => r.at)).toEqual([Date.parse('2026-10-20T00:00:00Z'), Date.parse('2026-10-21T00:00:00Z')]);
    serve((u) => {
      if (u.pathname.endsWith('/pulls')) return { body: pulls };
      if (u.pathname.endsWith('/pulls/5/reviews')) return { body: { message: 'not a list' } };
      return undefined;
    });
    expect(await new Forge(api, undefined).merged('acme', 'widgets')).toBeUndefined();
  });
});
describe('closesIssue', () => {
  it("names the issue a PR body closes by any of GitHub's closing keywords, and none for Part of", () => {
    for (const [body, n] of [['Closes #83', 83], ['closes #83', 83], ['Closed #4', 4], ['Fixes #12', 12], ['fixed #12', 12], ['Fix #12', 12], ['Resolves #7', 7], ['resolved #7', 7], ['Resolve: #7', 7], ['Part of #83\n- left: R2', undefined], ['Encloses #83', undefined]] as const) {
      expect(closesIssue(`gh pr create --title t --body "$(cat <<'EOF'\n## Summary\n${body}\nEOF\n)"`), body).toBe(n);
    }
  });
});

describe('Forge.nextIssue', () => {
  const epic = (n: number, deps: number[] = []) => ({ number: n, state: 'open', html_url: `https://github.com/acme/widgets/issues/${n}`, body: `**Epic:** #1\n\n### Depends on\n${deps.map((d) => `- #${d}`).join('\n')}\n` });
  it('finds the lowest unblocked sibling past the first page, skipping pull requests and a sibling whose dependency is still open, reading a closed dependency by number', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => ({ number: 900 - i, state: 'open', body: '', html_url: '' }));
    serve((u) => {
      if (u.pathname.endsWith('/issues/83')) return { body: { number: 83, state: 'closed', body: '**Epic:** #1', html_url: '' } };
      if (u.pathname.endsWith('/issues/40')) return { body: { number: 40, state: 'closed', body: '', html_url: '' } };
      if (u.pathname.endsWith('/issues') && u.searchParams.get('page') === '2') {
        return { body: [{ ...epic(20), pull_request: { url: 'x' } }, epic(25, [83, 40]), epic(28, [27]), epic(27, [83]), { number: 29, state: 'open', body: '', html_url: '' }] };
      }
      if (u.pathname.endsWith('/issues')) return { body: page1, next: `${api}/repos/acme/widgets/issues?state=open&per_page=100&page=2` };
      return undefined;
    });
    expect(await new Forge(api, undefined).nextIssue(pr, 83)).toEqual({ number: 25, url: 'https://github.com/acme/widgets/issues/25' });
    expect(asked.filter((p) => p.includes('/issues/')).sort()).toEqual(['/repos/acme/widgets/issues/40', '/repos/acme/widgets/issues/83']);
  });
  it('a sibling whose dependency the forge no longer shows (404) is blocked, and the next sibling is tried', async () => {
    serve((u) => {
      if (u.pathname.endsWith('/issues/83')) return { body: { number: 83, state: 'closed', body: '**Epic:** #1', html_url: '' } };
      if (u.pathname.endsWith('/issues/40')) return undefined;
      if (u.pathname.endsWith('/issues')) return { body: [epic(25, [40]), epic(28)] };
      return undefined;
    });
    expect(await new Forge(api, undefined).nextIssue(pr, 83)).toEqual({ number: 28, url: 'https://github.com/acme/widgets/issues/28' });
  });
  it("reads an issue's epic and a sibling's Depends on list as a work run does: a plain Epic line, a heading of any level and case, a checklist's items, a line with no bullet and each issue on a line, another repository's until it closes, no issue the first one's title names, and none of the next heading's", async () => {
    const sibling = (n: number, body: string) => ({ ...epic(n), body: `Epic: #1\n\n${body}\n` });
    serve((u) => {
      if (u.pathname.endsWith('/issues/83')) return { body: { number: 83, state: 'closed', body: 'Epic: #1', html_url: '' } };
      if (u.pathname.endsWith('/issues')) {
        const held = ['- [ ] #27', '+ #27', '- #83, #27', '- #83 and #27', '- https://github.com/acme/widgets/issues/27', '- [#27](https://github.com/acme/widgets/issues/27)', '1. #27',
          '#83, #27.', '- #83 (the form), #27 (the bot)', '- #83; #27', '- #83 the form, #27 the bot', '- **#83** and **#27**', '- #83, acme/gears#5', '- the form'];
        return { body: [...held.map((line, k) => sibling(10 + k, `### Depends on\n${line}`)), sibling(25, '## depends on\n- #27'), sibling(26, "### Depends on\n- none, it stands alone\n- #83 #27's form\n- acme/gears#6\n\n### Related\n- #27"), epic(27)] };
      }
      const elsewhere = /\/repos\/acme\/gears\/issues\/(\d+)$/.exec(u.pathname)?.[1];
      if (elsewhere) return { body: { number: Number(elsewhere), state: elsewhere === '6' ? 'closed' : 'open', body: '', html_url: '' } };
      return undefined;
    });
    expect(await new Forge(api, undefined).nextIssue(pr, 83)).toEqual({ number: 26, url: 'https://github.com/acme/widgets/issues/26' });
  });
  it("holds a sibling its own blocked-by links hold, as a work run does: open, in this repo or another, and not the issue that passed", async () => {
    const linked = (n: number, open: number) => ({ ...epic(n), issue_dependencies_summary: { blocked_by: open, total_blocked_by: 3 } });
    const link = (at: string, state: string) => ({ number: Number(at.split('/').at(-1)), state, html_url: `https://github.com/${at}` });
    const passed = link('acme/widgets/issues/83', 'open');
    const links: Record<string, unknown[]> = {
      24: [passed, link('acme/widgets/issues/27', 'open')], 25: [link('acme/gears/issues/83', 'open')], 26: [passed, link('acme/widgets/issues/40', 'closed')],
    };
    serve((u) => {
      const held = /\/issues\/(\d+)\/dependencies\/blocked_by$/.exec(u.pathname)?.[1];
      if (held) return { body: links[held] ?? [] };
      if (u.pathname.endsWith('/issues/83')) return { body: { ...passed, body: '**Epic:** #1' } };
      if (u.pathname.endsWith('/issues')) return { body: [linked(24, 2), linked(25, 1), linked(26, 1), linked(28, 0)] };
      return undefined;
    });
    expect(await new Forge(api, undefined).nextIssue(pr, 83)).toEqual({ number: 26, url: 'https://github.com/acme/widgets/issues/26' });
  });
  it('an issue with no epic has no next issue', async () => {
    serve((u) => (u.pathname.endsWith('/issues/83') ? { body: { number: 83, state: 'closed', body: 'no epic here', html_url: '' } } : undefined));
    expect(await new Forge(api, undefined).nextIssue(pr, 83)).toBeNull();
    expect(asked).toHaveLength(1);
  });
});

describe('what a run waits for', () => {
  const link = (repo: string, number: number, state: string) => ({ number, state, repository_url: `${api}/repos/${repo}`, html_url: `https://github.com/${repo}/issues/${number}` });
  const waitsFor = (dependsOn: string, answers: Record<string, unknown>) => blockersOf(async (path) => (path in answers ? { status: 200, body: answers[path] } : { status: 404, body: undefined }), 'acme/widgets', 30, `### Depends on\n${dependsOn}\n`);
  const links = '/repos/acme/widgets/issues/30/dependencies/blocked_by';
  it("is its own repository's issues by number, and another repository's by address until that issue closes", async () => {
    expect(await waitsFor('- #40, #41', { [links]: [link('Acme/Widgets', 83, 'open'), link('acme/gears', 83, 'closed')] })).toEqual([40, 41, 83]);
    expect(await waitsFor('- #40, #41', { [links]: [link('acme/widgets', 83, 'open'), link('acme/gears', 12, 'open')] })).toEqual({ unread: 'https://github.com/acme/gears/issues/12, which is open in another repository' });
  });
  it("is another repository's issue its Depends on list names too, and one the forge doesn't show", async () => {
    const named = (state: string) => ({ [links]: [], '/repos/acme/gears/issues/5': link('acme/gears', 5, state) });
    expect(await waitsFor('- #40, acme/gears#5', named('closed'))).toEqual([40]);
    expect(await waitsFor('- #40, acme/gears#5', named('open'))).toEqual({ unread: 'https://github.com/acme/gears/issues/5, which is open in another repository' });
    expect(await waitsFor('- https://github.com/acme/gears/issues/6', named('closed'))).toEqual({ unread: 'acme/gears#6, which the forge answered 404 for' });
  });
  it('is every link of a list longer than the thirty the forge sends at once', async () => {
    const all = Array.from({ length: 31 }, (_, i) => link('acme/widgets', 100 + i, 'open'));
    expect(await waitsFor('- none', { [links]: all.slice(0, 30), [`${links}?per_page=100`]: all })).toEqual(all.map((issue) => issue.number));
  });
});

describe('prBody', () => {
  it('reads --body after boolean flags such as --remove-milestone and -h', async () => {
    for (const cmd of [
      'gh pr edit 42 --remove-milestone --body "Closes #41"',
      'gh pr edit 42 -h --body "Closes #41"',
    ]) {
      const [pr] = prCommands(cmd);
      expect(await prBody(pr!, process.cwd()), cmd).toBe('Closes #41');
    }
  });
});

describe('Forge.ready', () => {
  const issue = (number: number, o: Record<string, unknown> = {}) => ({ number, title: `t${number}`, html_url: `https://github.com/acme/widgets/issues/${number}`, state: 'open', body: '', milestone: null, ...o });
  const answer = (routes: (url: URL) => { status?: number; body: unknown; next?: string | undefined } | undefined) => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      asked.push(url.pathname);
      const hit = routes(url) ?? { status: 404, body: { message: 'Not Found' } };
      return new Response(JSON.stringify(hit.body), { status: hit.status ?? 200, headers: hit.next ? { link: `<${hit.next}>; rel="next"` } : {} });
    }) as typeof fetch;
  };

  it('a repo of 300 open issues is read in its list and pull pages alone when the forge sums each issue\'s dependencies', async () => {
    const all = Array.from({ length: 300 }, (_, k) => issue(k + 1, { issue_dependencies_summary: { blocked_by: k % 3 ? 1 : 0, total_blocked_by: 1, blocking: 0, total_blocking: 0 } }));
    answer((url) => {
      if (url.pathname === '/repos/acme/widgets/issues') {
        const page = Number(url.searchParams.get('page') ?? '1');
        return { body: all.slice((page - 1) * 100, page * 100), next: page < 3 ? `${api}/repos/acme/widgets/issues?state=open&per_page=100&page=${page + 1}` : undefined };
      }
      if (url.pathname === '/repos/acme/widgets/pulls') return { body: [] };
      return undefined;
    });
    const raw = await new Forge(api, undefined, 60_000).ready('acme/widgets');
    expect(asked).toEqual(['/repos/acme/widgets/issues', '/repos/acme/widgets/issues', '/repos/acme/widgets/issues', '/repos/acme/widgets/pulls']);
    expect(raw?.open.filter((t) => Array.isArray(t.blockers) && !t.blockers.length && !t.openLinks).map((t) => t.number)).toEqual(Array.from({ length: 100 }, (_, k) => 3 * k + 1));
  });

  it('a Depends on target the forge refuses keeps only its own issue waiting, naming the answer, and the rest of the reading stands', async () => {
    answer((url) => {
      if (url.pathname === '/repos/acme/widgets/issues') return { body: [issue(1, { body: '### Depends on\n\n- #900\n' }), issue(2)] };
      if (url.pathname === '/repos/acme/widgets/issues/900') return { status: 403, body: { message: 'Forbidden' } };
      if (url.pathname.endsWith('/dependencies/blocked_by') || url.pathname === '/repos/acme/widgets/pulls') return { body: [] };
      return undefined;
    });
    const raw = await new Forge(api, undefined, 60_000).ready('acme/widgets');
    expect(raw?.open.find((t) => t.number === 1)?.blockers).toEqual({ unread: "#1's Depends on #900, which the forge answered 403 for" });
    expect(raw?.open.find((t) => t.number === 2)?.blockers).toEqual([]);
  });

  it('a Depends on target read closed once is not asked of the forge again on the next scan', async () => {
    answer((url) => {
      if (url.pathname === '/repos/acme/widgets/issues') return { body: [issue(1, { body: '### Depends on\n\n- #901\n' })] };
      if (url.pathname === '/repos/acme/widgets/issues/901') return { body: issue(901, { state: 'closed' }) };
      if (url.pathname.endsWith('/dependencies/blocked_by') || url.pathname === '/repos/acme/widgets/pulls') return { body: [] };
      return undefined;
    });
    const closed = new Set<number | string>();
    await new Forge(api, undefined, 60_000).ready('acme/widgets', closed);
    await new Forge(api, undefined, 60_000).ready('acme/widgets', closed);
    expect(asked.filter((p) => p === '/repos/acme/widgets/issues/901')).toEqual(['/repos/acme/widgets/issues/901']);
  });

  for (const [status, headers] of [[429, {}], [503, {}], [403, { 'x-ratelimit-remaining': '0' }], [403, { 'retry-after': '60' }], [403, {}]] as const) {
    it(`a forge that answers ${status}${'retry-after' in headers ? ' asking to retry later' : 'x-ratelimit-remaining' in headers ? ' with its rate limit spent' : status === 403 ? ' naming its secondary rate limit' : ''} mid-scan gives no reading, so the one held stands, rather than holding every issue back`, async () => {
      globalThis.fetch = (async (input: string | URL | Request) => {
        const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
        if (url.pathname === '/repos/acme/widgets/issues') return new Response(JSON.stringify([issue(1, { body: '### Depends on\n\n- #900\n' }), issue(2)]), { status: 200 });
        if (url.pathname === '/repos/acme/widgets/issues/900') return new Response(JSON.stringify({ message: status === 403 && !Object.keys(headers).length ? 'You have exceeded a secondary rate limit' : 'x' }), { status, headers });
        return new Response('[]', { status: 200 });
      }) as typeof fetch;
      expect(await new Forge(api, undefined, 60_000).ready('acme/widgets')).toBeUndefined();
    });
  }

  it('a scan the forge stops partway keeps the Depends on targets it read closed, so the next scan asks only the rest', async () => {
    let limited = true;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      asked.push(url.pathname);
      if (url.pathname === '/repos/acme/widgets/issues') return new Response(JSON.stringify([issue(1, { body: '### Depends on\n\n- #901\n' }), issue(2, { body: '### Depends on\n\n- #902\n' })]), { status: 200 });
      if (url.pathname === '/repos/acme/widgets/issues/901') return new Response(JSON.stringify(issue(901, { state: 'closed' })), { status: 200 });
      if (url.pathname === '/repos/acme/widgets/issues/902') return limited ? new Response('{}', { status: 429 }) : new Response(JSON.stringify(issue(902, { state: 'closed' })), { status: 200 });
      return new Response('[]', { status: 200 });
    }) as typeof fetch;
    const closed = new Set<number | string>();
    expect(await new Forge(api, undefined, 60_000).ready('acme/widgets', closed)).toBeUndefined();
    await new Promise((done) => setImmediate(done));
    limited = false;
    asked.length = 0;
    const raw = await new Forge(api, undefined, 60_000).ready('acme/widgets', closed);
    expect(asked.filter((p) => /\/issues\/90\d$/.test(p))).toEqual(['/repos/acme/widgets/issues/902']);
    expect(raw?.open.map((t) => t.blockers)).toEqual([[], []]);
  });

  it('an open pull request that closes an issue by its full name, acme/widgets#2, links that issue', async () => {
    answer((url) => {
      if (url.pathname === '/repos/acme/widgets/issues') return { body: [issue(2)] };
      if (url.pathname === '/repos/acme/widgets/pulls') return { body: [{ number: 9, body: 'x\n\nCloses acme/widgets#2' }] };
      if (url.pathname.endsWith('/dependencies/blocked_by')) return { body: [] };
      return undefined;
    });
    const raw = await new Forge(api, undefined, 60_000).ready('acme/widgets');
    expect(raw?.linked).toEqual([[2, 9]]);
  });
});
