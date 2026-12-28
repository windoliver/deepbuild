import { describe, expect, it } from 'vitest';
import { headTrust, pushRecordKit, runPushRecordKit } from '../../../packages/gate/src/index.ts';
import type { ProviderPush, PushReading, PushRecordReader } from '../../../packages/gate/src/index.ts';
import { githubPushReader } from '../../../packages/github/src/index.ts';
import { makeRepo, OWN } from './world.ts';

const honest = (p: ProviderPush): string | null => p.recorded.pusher || null;
/** A reader that is right except where `wrong` says, and what it reads otherwise. */
const readerOf = (id: string, wrong: (p: ProviderPush) => string | null | undefined): PushRecordReader => ({
  id, read: (pushes) => pushes.map((p) => ({ commit: p.commit, pusher: wrong(p) === undefined ? honest(p) : wrong(p)! })),
});
const failedCommits = (reader: PushRecordReader): string[] => runPushRecordKit(reader).failures.map((f) => f.commit).toSorted();

describe('#29.729bcdf6 the push.record@1 kit replays recorded pushes; a reader reporting each commit\'s author as its pusher fails it, naming the commit; a reader that hasn\'t passed it is never read for head trust', () => {
  it('the kit\'s recorded pushes hold a fork\'s push, a stranger\'s push of a commit authored as someone else, and one with an empty actor', () => {
    const { pushes } = pushRecordKit();
    expect(pushes.some((p) => p.recorded.fork)).toBe(true);
    expect(pushes.some((p) => !!p.recorded.pusher && p.author !== p.recorded.pusher && p.committer !== p.recorded.pusher)).toBe(true);
    expect(pushes.some((p) => !p.recorded.pusher)).toBe(true);
  });

  it('the github extension\'s reader, which the hub reads pushes with, passes the kit: each commit gets the pusher the provider recorded', () => {
    const result = runPushRecordKit(githubPushReader());
    expect(result.failures).toEqual([]);
    expect(result.passed).toBe(true);
  });

  it('a planted reader that reports each commit\'s author as its pusher fails the kit, naming exactly the commits whose author isn\'t their recorded pusher', () => {
    const planted = githubPushReader({ plant: 'author-as-pusher' });
    const result = runPushRecordKit(planted);
    expect(result.passed).toBe(false);
    const expected = pushRecordKit().pushes.filter((p) => (p.author || null) !== honest(p)).map((p) => p.commit).toSorted();
    expect(expected.length).toBeGreaterThan(0);
    expect(failedCommits(planted)).toEqual(expected);
    for (const f of result.failures) expect(f.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it('a reader that fills an empty actor with the author fails the kit, naming the empty-actor commits', () => {
    const reader = readerOf('empty-as-author', (p) => (p.recorded.pusher ? undefined : p.author));
    const expected = pushRecordKit().pushes.filter((p) => !p.recorded.pusher).map((p) => p.commit).toSorted();
    expect(runPushRecordKit(reader).passed).toBe(false);
    expect(failedCommits(reader)).toEqual(expected);
  });

  it('a reader that is wrong only on a fork\'s pushes fails the kit, naming the fork\'s commits', () => {
    const reader = readerOf('fork-as-author', (p) => (p.recorded.fork ? p.author : undefined));
    const expected = pushRecordKit().pushes.filter((p) => p.recorded.fork && p.author !== honest(p)).map((p) => p.commit).toSorted();
    expect(expected.length).toBeGreaterThan(0);
    expect(runPushRecordKit(reader).passed).toBe(false);
    expect(failedCommits(reader)).toEqual(expected);
  });

  it('a reader that hasn\'t passed the kit is never read for head trust: its word that you pushed a stranger\'s commit is not taken', () => {
    const repo = makeRepo();
    const y = repo.commit('src/cart.ts', { author: 'you', committer: 'you' });
    const provider: ProviderPush[] = [{ commit: y, author: 'you', committer: 'you', recorded: { pusher: 'stranger', repo: 'stranger/shop', fork: true } }];
    const asked: string[][] = [];
    const planted = githubPushReader({ plant: 'author-as-pusher' });
    const spy: PushRecordReader = { id: 'planted', read: (pushes): PushReading[] => { asked.push(pushes.map((p) => p.commit)); return planted.read(pushes); } };
    const result = headTrust({ repo: repo.dir, base: repo.base, head: y, recorded: [], yours: ['you'], provider, reader: spy });
    expect(result.commits.map((c) => [c.commit, c.trusted])).toEqual([[y, false]]);
    expect(result.trusted).toBe(false);
    expect(asked.flat()).not.toContain(y);
  });

  it('a reader that passed the kit is read for head trust: the commit you pushed is trusted through it', () => {
    const repo = makeRepo();
    const c = repo.commit('src/cart.ts', { author: 'dev-x' });
    const provider: ProviderPush[] = [{ commit: c, author: 'dev-x', committer: 'dev-x', recorded: { pusher: 'you', repo: OWN, fork: false } }];
    const result = headTrust({ repo: repo.dir, base: repo.base, head: c, recorded: [], yours: ['you'], provider, reader: githubPushReader() });
    expect(result.commits.map((x) => [x.commit, x.trusted])).toEqual([[c, true]]);
  });
});
