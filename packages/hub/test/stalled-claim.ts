import { openAsks } from '@deepbuild/asks';
import { fixtures } from '@deepbuild/contracts';
import { ulid, type EventInput, type openRecord } from '@deepbuild/record';

export const core = { writer: 'core', actor: 'you', scope: 'you', session: 'S1', agent: 'claude-code' };
export const task = 'task:item42';

export async function answerStalled(record: Awaited<ReturnType<typeof openRecord>>, now: () => number, dir: string, answer: { words: string } | { option: string }): Promise<void> {
  await record.append({ ...core, writer: 'hook' }, { v: 1, id: ulid(now()), kind: 'session.start', ts: now(), data: { agent: 'claude-code', worktree: dir, branch: 'fix', thread: 'S1' } });
  await record.append(core, { v: 1, id: ulid(now()), kind: 'task.created', ts: now(), data: { task_ref: task, thread: 'S1', owner: 'you', title: 'Retry dropped connections' } });
  const locked = fixtures('definition.locked@1')[0] as unknown as { data: Record<string, unknown> };
  await record.append(core, { v: 1, id: ulid(now()), kind: 'definition.locked', ts: now(), data: { ...locked.data, task_ref: task } as EventInput['data'] });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const ask = await asks.raise(core, 'claim.stalled', {
    action: { kind: 'claim.stalled', task }, kind: 'exception', may_answer: 'trusted_path', question: 'Split, fund, or accept what is proven?',
    options: ['split', 'fund', 'accept'].map((id) => ({ id, label: id, decision: 'none' })),
    recommended: 'split', default: 'split', deadline: now() + 86_400_000, fallback: 'you', provisional: false, owner: 'you',
    key: 'a'.repeat(64), pinned_to: { kind: 'evidence', ref: 'a'.repeat(64) },
  });
  await asks.answer({ ...core, writer: 'app' }, ask, answer);
}
