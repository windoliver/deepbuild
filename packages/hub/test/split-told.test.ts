import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openAsks } from '@deepbuild/asks';
import { fixtures } from '@deepbuild/contracts';
import { openRecord, ulid, type EventInput } from '@deepbuild/record';
import { AskTasks } from '../src/ask-tasks.js';
import { OpenItems } from '../src/open-items.js';
import { StopJudging, type StopJudgingOptions } from '../src/stop-judging.js';

it('a split tells its session what is left for a new issue, once, so the person is shown it', async () => {
  const dir = mkdtempSync('/tmp/split-told-');
  const now = () => Date.UTC(2026, 10, 1);
  const core = { writer: 'core', actor: 'you', scope: 'you', session: 'S1', agent: 'claude-code' };
  const task = 'task:item42';
  const record = await openRecord({ path: join(dir, 'record.db'), now });
  try {
    await record.append({ ...core, writer: 'hook' }, { v: 1, id: ulid(now()), kind: 'session.start', ts: now(), data: { agent: 'claude-code', worktree: dir, branch: 'fix', thread: 'S1' } });
    await record.append(core, { v: 1, id: ulid(now()), kind: 'task.created', ts: now(), data: { task_ref: task, thread: 'S1', owner: 'you', title: 'Retry dropped connections' } });
    const locked = fixtures('definition.locked@1')[0] as unknown as { data: { requirements: { text: string }[] } };
    await record.append(core, { v: 1, id: ulid(now()), kind: 'definition.locked', ts: now(), data: { ...locked.data, task_ref: task } as unknown as EventInput['data'] });
    const asks = await openAsks({ record, now, deliver: () => undefined });
    const ask = await asks.raise(core, 'claim.stalled', {
      action: { kind: 'claim.stalled', task }, kind: 'exception', may_answer: 'trusted_path', question: 'Split, fund, or accept what is proven?',
      options: ['split', 'fund', 'accept'].map((id) => ({ id, label: id, decision: 'none' })),
      recommended: 'split', default: 'split', deadline: now() + 86_400_000, fallback: 'you', provisional: false, owner: 'you',
      key: 'a'.repeat(64), pinned_to: { kind: 'evidence', ref: 'a'.repeat(64) },
    });
    await asks.answer({ ...core, writer: 'app' }, ask, { option: 'split' });
    const raw = record.raw.bind(record);
    const heard: string[] = [], woken: string[] = [];
    const judging = new StopJudging({
      settings: {}, state: () => ({ live: new Map([['S1', { cwd: dir }]]) }),
      services: { record, now, tasks: new AskTasks({ raw } as ConstructorParameters<typeof AskTasks>[0]), openItems: new OpenItems({ raw } as ConstructorParameters<typeof OpenItems>[0]) },
      events: { append: async (connection: typeof core, input: EventInput) => { await record.append(connection, input); }, connection: () => core },
      delivery: () => ({ later: (session: string, _cwd: string, text: string) => heard.push(`${session}: ${text}`), offer: (session: string) => woken.push(session) }),
    } as unknown as StopJudgingOptions);
    await judging.recoverGateAnswers();
    await judging.recoverGateAnswers();
    const [drafted] = (await record.read({ after: 0, kinds: ['issue.drafted'] })) as unknown as { data: { title: string; items: { text: string; needs: string }[] } }[];
    expect(drafted!.data.items.length).toBeGreaterThan(0);
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatch(/^S1: DeepBuild: .*not filed.*final message/s);
    for (const part of [drafted!.data.title, ...drafted!.data.items.flatMap((item) => [item.text, item.needs])]) expect(heard[0]).toContain(part);
    expect(woken).toEqual(['S1']);
  } finally { await record.close(); rmSync(dir, { recursive: true, force: true }); }
});
