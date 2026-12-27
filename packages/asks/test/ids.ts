import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ulid } from '@deepbuild/record/ids';

let serial = 0n;
export const id = (ms: number): string => ulid(ms, (++serial).toString(16).padStart(20, '0'));
export const seq = (ms: number): string => String(BigInt(ms) * 1_000_000n + ++serial);

export const USAGE = { covers: 'turn', model: 'claude-haiku-5-5', input: { value: 2156, exact: true }, cached: { value: 0, exact: true }, output: { value: 118, exact: true }, context_fill: 0.08, cost: { usd: 0.01, basis: 'reported' } };

export const configured = (dir: string): void => writeFileSync(join(dir, 'config.json'), JSON.stringify({ asks: {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'], fold: 5,
} }));

export const signedApproval = (commit: string, about: string, deadline: number) => ({
  kind: 'exception', may_answer: 'trusted_path', question: `Approve commit ${commit.slice(0, 12)}${about}?`,
  options: [{ id: 'signed', label: 'I signed and pushed the approval', decision: 'none' }, { id: 'later', label: 'Not now', decision: 'none' }],
  recommended: 'signed', deadline, fallback: 'you', default: 'later', provisional: false, owner: 'you',
  key: createHash('sha256').update(commit).digest('hex'), pinned_to: { kind: 'commit', ref: commit },
});
