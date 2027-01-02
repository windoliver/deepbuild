import { ulid } from '@deepbuild/record';
import type { GateOptions } from './gate-options.js';

export async function recordHeld(o: Pick<GateOptions, 'append' | 'core' | 'now'>, r: { session: string; stop: string; claim: string | null; stopAt: number; readyAt: number; replyAt: number; questionMs: number; codeChanging: boolean; budgetCost: string[] }): Promise<void> {
  const total = Math.max(0, r.replyAt - r.stopAt);
  const question = Math.min(r.questionMs, total);
  const ready = Math.min(r.replyAt - question, r.readyAt);
  const split = { question, slow: 0, fast: Math.max(0, r.replyAt - question - ready), snapshot_start: Math.max(0, ready - r.stopAt), queue_wait: 0 };
  const stampedAtReply = r.replyAt;
  await o.append(o.core, {
    v: 1, id: ulid(o.now()), kind: 'stop.held', ts: stampedAtReply,
    data: { session: r.session, stop: r.stop, claim: r.claim, total, ...split, code_changing: r.codeChanging, budget_cost: r.budgetCost },
  });
}
