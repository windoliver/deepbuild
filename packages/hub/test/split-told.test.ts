import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openRecord, type EventInput } from '@deepbuild/record';
import { AskTasks } from '../src/ask-tasks.js';
import { OpenItems } from '../src/open-items.js';
import { StopJudging, type StopJudgingOptions } from '../src/stop-judging.js';
import { answerStalled, core } from './stalled-claim.js';

it('a split tells its session what is left for a new issue, once, so the person is shown it', async () => {
  const dir = mkdtempSync('/tmp/split-told-');
  const now = () => Date.UTC(2026, 10, 1);
  const record = await openRecord({ path: join(dir, 'record.db'), now });
  try {
    await answerStalled(record, now, dir, { option: 'split' });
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
