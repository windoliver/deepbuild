import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Asks } from '@deepbuild/asks';
import { canonicalize, sha256Hex, type JsonValue } from '@deepbuild/contracts';
import type { Connection } from '@deepbuild/record';

const git = promisify(execFile);
const SIGNING_RULES = new Set(['no-approval-tag-sign', 'no-approval-tag-push']);
const QUESTION_MAX = 7900;
const DAY_MS = 86_400_000;

export const signingHeld = (blockedBy: readonly string[] | undefined): boolean => (blockedBy ?? []).some((rule) => SIGNING_RULES.has(rule));

interface ApprovalNeed { worktree: string; connection: Connection; now: number; asks: Asks }

export async function askForApproval(o: ApprovalNeed): Promise<string | null> {
  const said = async (...args: string[]): Promise<string> => (await git('git', ['-C', o.worktree, ...args], { maxBuffer: 1 << 24 })).stdout.trim();
  const commit = await said('rev-parse', 'HEAD');
  let base = '';
  for (const ref of ['@{upstream}', 'origin/HEAD']) if (!base) base = await said('merge-base', 'HEAD', ref).catch(() => '');
  if (!base || base === commit) return null;
  const approvers = await said('show', `${base}:.deepbuild/approvers`).catch(() => '');
  if (approvers.split('\n').filter((line) => line.trim() && !line.startsWith('#')).join() === 'merge') return null;
  const files = (await said('diff', '--name-only', base, commit)).split('\n').filter(Boolean);
  const stat = await said('diff', '--stat', base, commit);
  const patch = await said('diff', base, commit);
  const lead = `Approve commit ${commit.slice(0, 12)}'s change to ${files.join(', ')}? A signed approval this run needs, which only a person on .deepbuild/approvers can give.`;
  const tag = `deep/approved/${commit.slice(0, 12)}`;
  const lines = files.map((f) => `-m 'Approves: ${f.replaceAll("'", `'\\''`)}'`).join(' ');
  const sign = `To approve it, sign and push a tag with your key on that list: git -c gpg.format=ssh -c user.signingkey=~/.ssh/deepbuild_approver tag -s ${tag} ${lines} ${commit} && git push origin refs/tags/${tag}`;
  const room = QUESTION_MAX - lead.length - sign.length - stat.length - 8;
  const shown = patch.length > room ? `${patch.slice(0, Math.max(0, room - 40))}\n… the rest of the diff is in the commit` : patch;
  const question = [lead, stat, shown, sign].join('\n\n').slice(0, QUESTION_MAX);
  return o.asks.raise(o.connection, 'approval.needed', {
    kind: 'exception', may_answer: 'trusted_path', question,
    options: [{ id: 'signed', label: 'I signed and pushed the approval', decision: 'none' }, { id: 'later', label: 'Not now', decision: 'none' }],
    recommended: 'signed', deadline: o.now + 2 * DAY_MS, fallback: 'you', default: 'later', provisional: false, owner: 'you',
    key: sha256Hex(canonicalize({ kind: 'approval.needed', commit } as JsonValue)), pinned_to: { kind: 'commit', ref: commit },
  });
}
