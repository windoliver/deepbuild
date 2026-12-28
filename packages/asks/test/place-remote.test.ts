import fc from 'fast-check';
import { expect, it } from 'vitest';
import { place } from '../src/targets.js';

const label = fc.stringMatching(/^[a-z][a-z0-9-]{0,6}$/);
const host = fc.tuple(label, label, fc.constantFrom('com', 'org', 'io')).map(([a, b, top]) => `${a}.${b}.${top}`);
const name = fc.stringMatching(/^[A-Za-z][A-Za-z0-9_-]{0,7}$/);
const remote = fc.record({
  host, owner: name, repo: name,
  form: fc.constantFrom('scp', 'scp-user', 'scp-rooted', 'https', 'ssh'),
  shout: fc.boolean(), git: fc.boolean(), slash: fc.boolean(),
});
type Remote = typeof remote extends fc.Arbitrary<infer T> ? T : never;

function spelled({ host: h, owner, repo, form, shout, git, slash }: Remote): string {
  const at = shout ? h.toUpperCase() : h;
  const path = `${owner}/${repo}${git ? '.git' : ''}${slash ? '/' : ''}`;
  if (form === 'scp') return `${at}:${path}`;
  if (form === 'scp-user') return `git@${at}:${path}`;
  if (form === 'scp-rooted') return `git@${at}:/${path}`;
  return form === 'https' ? `https://${at}/${path}` : `ssh://git@${at}/${path}`;
}

const placed = (remotes: Map<string, string>, targets: { kind: 'host' | 'repo'; ref: string }[]) =>
  place([{ targets }], { session: 'S', prompts: [], transcript: [], remotes, decisions: [] }).map((t) => t.origin);

it('places the host and owner/repo of a worktree remote, in any URL or user@host:path spelling, as the repo configures them', () => {
  fc.assert(fc.property(remote, (r) => {
    const remotes = new Map([['origin', spelled(r)]]);
    expect(placed(remotes, [{ kind: 'host', ref: r.host }, { kind: 'repo', ref: `${r.owner}/${r.repo}` }])).toEqual(['repo', 'repo']);
  }), { includeErrorInReport: true });
});

it('places a host or owner/repo that no remote names as unknown, whatever the remotes spelling', () => {
  fc.assert(fc.property(remote, host, name, (r, other, stranger) => {
    fc.pre(other !== r.host && stranger.toLowerCase() !== r.owner.toLowerCase());
    const remotes = new Map([['origin', spelled(r)]]);
    expect(placed(remotes, [{ kind: 'host', ref: other }, { kind: 'repo', ref: `${stranger}/${r.repo}` }])).toEqual(['unknown', 'unknown']);
  }), { includeErrorInReport: true });
});
