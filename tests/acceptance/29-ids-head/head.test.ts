import { describe, expect, it } from 'vitest';
import { headTrust } from '../../../packages/gate/src/index.ts';
import { githubPushReader } from '../../../packages/github/src/index.ts';
import { FORK, makeRepo, OWN, refusal, world } from './world.ts';

const UNTRUSTED = /^untrusted head: /;
const SANDBOXED = /nothing of it leaves the sandbox or gets your credentials/;

describe('#29.328653c7 a PR from a fork, or from a branch an account you didn\'t name pushed, runs no check outside the sandbox, and its claim names the cause untrusted head', () => {
  it('a fork\'s PR whose commit the stranger pushed to the fork is untrusted, and the hub refuses its checks outside the sandbox naming untrusted head', async () => {
    const repo = makeRepo();
    const f1 = repo.commit('src/cart.ts', { author: 'stranger' });
    const w = await world(repo, {
      pushes: [{ repo: FORK, ref: 'refs/heads/fix', actor: 'stranger', after: f1, commits: [{ sha: f1, author: 'stranger' }] }],
      pulls: [{ number: 7, from: FORK, branch: 'fix', head: f1 }],
    });
    const l = w.landsOn(f1, { from: { repo: FORK, branch: 'fix' } });
    expect(await w.github.trusted(OWN, repo.dir, f1, { main: repo.base, from: l.from })).toBe(false);
    const why = await refusal(w, l);
    expect(why, 'the hub refuses the run outside the sandbox').not.toBeNull();
    expect(why).toMatch(UNTRUSTED);
    expect(why).toMatch(SANDBOXED);
    expect(why).toContain(f1.slice(0, 12));
    expect(l.untrusted).toBe('head');
  });

  it('a branch of the repo an account you didn\'t name pushed is untrusted, and the hub refuses its checks outside the sandbox naming untrusted head', async () => {
    const repo = makeRepo();
    const c1 = repo.commit('src/cart.ts', { author: 'dev-x' });
    const w = await world(repo, { yours: ['cloud-agent'], pushes: [{ repo: OWN, ref: 'refs/heads/feature', actor: 'dev-x', after: c1, commits: [{ sha: c1, author: 'dev-x' }] }] });
    const l = w.landsOn(c1);
    expect(await w.github.trusted(OWN, repo.dir, c1, { main: repo.base })).toBe(false);
    const why = await refusal(w, l);
    expect(why, 'the hub refuses the run outside the sandbox').not.toBeNull();
    expect(why).toMatch(UNTRUSTED);
    expect(why).toMatch(SANDBOXED);
    expect(l.untrusted).toBe('head');
  });

  it('the same branch pushed by an account you named, such as the one a cloud agent pushes as, is trusted and not refused', async () => {
    const repo = makeRepo();
    const c1 = repo.commit('src/cart.ts', { author: 'dev-x' });
    const w = await world(repo, { yours: ['cloud-agent'], pushes: [{ repo: OWN, ref: 'refs/heads/feature', actor: 'cloud-agent', after: c1, commits: [{ sha: c1, author: 'dev-x' }] }] });
    const l = w.landsOn(c1);
    expect(await w.github.trusted(OWN, repo.dir, c1, { main: repo.base })).toBe(true);
    expect(await refusal(w, l)).toBeNull();
    expect(l.untrusted).toBeUndefined();
  });

  it('every commit since the base counts: a session-recorded commit under a stranger\'s fork commit still leaves the head untrusted', async () => {
    const repo = makeRepo();
    const r1 = repo.commit('src/a.ts');
    const f1 = repo.commit('src/cart.ts', { author: 'stranger' });
    const w = await world(repo, {
      recorded: [r1],
      pushes: [{ repo: FORK, ref: 'refs/heads/fix', actor: 'stranger', before: r1, after: f1, commits: [{ sha: f1, author: 'stranger' }] }],
      pulls: [{ number: 8, from: FORK, branch: 'fix', head: f1 }],
    });
    const l = w.landsOn(f1, { from: { repo: FORK, branch: 'fix' } });
    expect(await w.github.trusted(OWN, repo.dir, f1, { main: repo.base, from: l.from })).toBe(false);
    const why = await refusal(w, l);
    expect(why, 'the hub refuses the run outside the sandbox').not.toBeNull();
    expect(why).toMatch(UNTRUSTED);
  });

  it('every commit since the base counts: your push on top of an unnamed account\'s commit leaves the head untrusted', async () => {
    const repo = makeRepo();
    const c1 = repo.commit('src/cart.ts', { author: 'dev-x' });
    const c2 = repo.commit('src/b.ts', { author: 'you' });
    const w = await world(repo, {
      pushes: [
        { repo: OWN, ref: 'refs/heads/feature', actor: 'dev-x', after: c1, commits: [{ sha: c1, author: 'dev-x' }] },
        { repo: OWN, ref: 'refs/heads/feature', actor: 'you', before: c1, after: c2, commits: [{ sha: c2, author: 'you' }] },
      ],
    });
    const l = w.landsOn(c2);
    expect(await w.github.trusted(OWN, repo.dir, c2, { main: repo.base })).toBe(false);
    const why = await refusal(w, l);
    expect(why, 'the hub refuses the run outside the sandbox').not.toBeNull();
    expect(why).toMatch(UNTRUSTED);
  });
});

describe('#29.1f328950 a PR whose commits were all recorded from your sessions gets its checks as usual', () => {
  it('commits all recorded from DeepBuild sessions, pushed by an account nobody named, are trusted and the hub runs their checks outside the sandbox', async () => {
    const repo = makeRepo();
    const r1 = repo.commit('src/cart.ts');
    const r2 = repo.commit('test/cart.test.ts');
    const w = await world(repo, {
      recorded: [r1, r2],
      pushes: [{ repo: OWN, ref: 'refs/heads/feature', actor: 'deepbuild-session-7', after: r2, commits: [{ sha: r1, author: 'T' }, { sha: r2, author: 'T' }] }],
    });
    const l = w.landsOn(r2);
    expect(await w.github.trusted(OWN, repo.dir, r2, { main: repo.base })).toBe(true);
    expect(await refusal(w, l)).toBeNull();
    expect(l.untrusted).toBeUndefined();
  });

  it('the gate\'s rule, which the github extension calls, trusts each session-recorded commit whatever push reading it has', () => {
    const repo = makeRepo();
    const r1 = repo.commit('src/cart.ts');
    const r2 = repo.commit('test/cart.test.ts');
    const provider = [r1, r2].map((commit) => ({ commit, author: 'T', committer: 'T', recorded: { pusher: 'deepbuild-session-7', repo: OWN, fork: false } }));
    const result = headTrust({ repo: repo.dir, base: repo.base, head: r2, recorded: [r1, r2], yours: ['you'], provider, reader: githubPushReader() });
    expect(result.commits.map((c) => [c.commit, c.trusted])).toEqual([[r1, true], [r2, true]]);
    expect(result.trusted).toBe(true);
  });
});

describe('#29.bbce4b03 a commit whose author and committer name your own account is still an untrusted head when a stranger pushed it to a fork, or an account you didn\'t name pushed it to the repo', () => {
  it('authored and committed as you, pushed by a stranger to a fork: untrusted, refused outside the sandbox, naming untrusted head', async () => {
    const repo = makeRepo();
    const y = repo.commit('src/cart.ts', { author: 'you', committer: 'you' });
    const w = await world(repo, {
      pushes: [{ repo: FORK, ref: 'refs/heads/fix', actor: 'stranger', after: y, commits: [{ sha: y, author: 'you', committer: 'you' }] }],
      pulls: [{ number: 9, from: FORK, branch: 'fix', head: y }],
    });
    const l = w.landsOn(y, { from: { repo: FORK, branch: 'fix' } });
    expect(await w.github.trusted(OWN, repo.dir, y, { main: repo.base, from: l.from })).toBe(false);
    const why = await refusal(w, l);
    expect(why, 'the hub refuses the run outside the sandbox').not.toBeNull();
    expect(why).toMatch(UNTRUSTED);
    expect(why).toMatch(SANDBOXED);
    expect(l.untrusted).toBe('head');
  });

  it('authored and committed as you, pushed to the repo by an account you didn\'t name: untrusted, refused outside the sandbox, naming untrusted head', async () => {
    const repo = makeRepo();
    const y = repo.commit('src/cart.ts', { author: 'you', committer: 'you' });
    const w = await world(repo, { pushes: [{ repo: OWN, ref: 'refs/heads/feature', actor: 'dev-x', after: y, commits: [{ sha: y, author: 'you', committer: 'you' }] }] });
    const l = w.landsOn(y);
    expect(await w.github.trusted(OWN, repo.dir, y, { main: repo.base })).toBe(false);
    const why = await refusal(w, l);
    expect(why, 'the hub refuses the run outside the sandbox').not.toBeNull();
    expect(why).toMatch(UNTRUSTED);
    expect(l.untrusted).toBe('head');
  });

  it('only the committer field names you (author a stranger), pushed by a stranger: still untrusted', async () => {
    const repo = makeRepo();
    const y = repo.commit('src/cart.ts', { author: 'dev-x', committer: 'you' });
    const w = await world(repo, { pushes: [{ repo: OWN, ref: 'refs/heads/feature', actor: 'dev-x', after: y, commits: [{ sha: y, author: 'dev-x', committer: 'you' }] }] });
    expect(await w.github.trusted(OWN, repo.dir, y, { main: repo.base })).toBe(false);
    const why = await refusal(w, w.landsOn(y));
    expect(why, 'the hub refuses the run outside the sandbox').not.toBeNull();
    expect(why).toMatch(UNTRUSTED);
  });
});

describe('#29.f8ada210 a push whose push.record@1 reading leaves the pusher empty, or a commit with no reading at all, counts as a push by an account you didn\'t name', () => {
  for (const [what, actor] of [['no actor', null], ['an empty login', '']] as const) {
    it(`a push GitHub recorded with ${what}, of a commit authored as you: untrusted, refused outside the sandbox, naming untrusted head`, async () => {
      const repo = makeRepo();
      const y = repo.commit('src/cart.ts', { author: 'you', committer: 'you' });
      const w = await world(repo, { pushes: [{ repo: OWN, ref: 'refs/heads/feature', actor, after: y, commits: [{ sha: y, author: 'you', committer: 'you' }] }] });
      const l = w.landsOn(y);
      expect(await w.github.trusted(OWN, repo.dir, y, { main: repo.base })).toBe(false);
      const why = await refusal(w, l);
      expect(why, 'the hub refuses the run outside the sandbox').not.toBeNull();
      expect(why).toMatch(UNTRUSTED);
      expect(why).toMatch(SANDBOXED);
      expect(l.untrusted).toBe('head');
    });
  }

  it('a commit GitHub has no push record of at all: untrusted, refused outside the sandbox, naming untrusted head', async () => {
    const repo = makeRepo();
    const y = repo.commit('src/cart.ts', { author: 'you', committer: 'you' });
    const w = await world(repo, { pushes: [] });
    const l = w.landsOn(y);
    expect(await w.github.trusted(OWN, repo.dir, y, { main: repo.base })).toBe(false);
    const why = await refusal(w, l);
    expect(why, 'the hub refuses the run outside the sandbox').not.toBeNull();
    expect(why).toMatch(UNTRUSTED);
    expect(l.untrusted).toBe('head');
  });

  it('in the gate\'s rule, an empty pusher and a missing reading each leave their commit untrusted beside a trusted one', () => {
    const repo = makeRepo();
    const mine = repo.commit('src/a.ts', { author: 'you' });
    const empty = repo.commit('src/b.ts', { author: 'you' });
    const none = repo.commit('src/c.ts', { author: 'you' });
    const provider = [
      { commit: mine, author: 'you', committer: 'you', recorded: { pusher: 'you', repo: OWN, fork: false } },
      { commit: empty, author: 'you', committer: 'you', recorded: { pusher: '', repo: OWN, fork: false } },
    ];
    const result = headTrust({ repo: repo.dir, base: repo.base, head: none, recorded: [], yours: ['you'], provider, reader: githubPushReader() });
    expect(result.commits.map((c) => [c.commit, c.trusted])).toEqual([[mine, true], [empty, false], [none, false]]);
    expect(result.trusted).toBe(false);
  });
});
