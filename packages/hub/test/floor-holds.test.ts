import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { openRecord, ulid, type EventInput } from '@deepbuild/record';
import { expect, it } from 'vitest';
import { StopJudging, type StopJudgingOptions } from '../src/stop-judging.js';

it('a claim INVALID at the floor stays INVALID when its snapshot then runs over budget', async () => {
  const dir = mkdtempSync('/tmp/floor-holds-');
  const now = () => Date.UTC(2026, 11, 27);
  const record = await openRecord({ path: join(dir, 'record.db'), now });
  try {
    const core = { writer: 'core', actor: 'you', scope: 'you', session: 'S1', agent: 'claude-code' };
    const judging = new StopJudging({
      services: { record, now },
      events: { append: async (c: typeof core, e: EventInput) => { await record.append(c, e); }, connection: () => core },
    } as unknown as StopJudgingOptions);
    const id = ulid(now());
    await record.append(core, { v: 2, id, kind: 'claim.made', ts: now(), data: { task_ref: 'task:item42', attempt: 1, commit: 'a'.repeat(40), scope: 'session', predictions: [] } });
    const claim = `claim:${id}`;
    await judging.invalid(claim, 'a'.repeat(40), "the definition's hash differs from the one locked for task:item42; changed: .deepbuild/checks/total.sh");
    await judging.invalid(claim, 'a'.repeat(40), 'its snapshot ran past the budget: 9000 untracked files', 'INCONCLUSIVE');
    const verdicts = (await record.read({ after: 0, kinds: ['verdict.made'] })).map((e) => e.data as { outcome: string; reasons: string[] });
    expect(verdicts.map((v) => v.outcome)).toEqual(['INVALID']);
    expect(verdicts[0]!.reasons.join()).toContain('.deepbuild/checks/total.sh');
  } finally {
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
