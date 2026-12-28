// A claim refused before its checks: the validity floor, snapshot budget or failed setup (#2074).
import type { HubEvents } from './hub-capabilities.js';
import { ulid } from './wire.js';

export const HASH_CHANGED = "the definition's hash differs from the one locked for ";

export class FloorHold {
  private readonly tails = new Map<string, Promise<unknown>>();
  constructor(private readonly record: () => { raw(sql: string, params?: readonly (string | number | null)[]): Promise<unknown[]> }) {}

  async written(claim: string, append: () => Promise<unknown>): Promise<boolean> {
    const step = (this.tails.get(claim) ?? Promise.resolve()).then(async () => {
      if (await this.hashInvalid(claim)) return false;
      await append();
      return true;
    });
    const tail = step.catch(() => undefined);
    this.tails.set(claim, tail);
    void tail.then(() => { if (this.tails.get(claim) === tail) this.tails.delete(claim); });
    return step;
  }

  private async hashInvalid(claim: string): Promise<boolean> {
    const rows = await this.record().raw(`SELECT 1 FROM verdicts WHERE claim_id = ? AND outcome = 'INVALID' AND substr(json_extract(reasons, '$[0]'), 1, ?) = ? LIMIT 1`, [claim.slice('claim:'.length), HASH_CHANGED.length, HASH_CHANGED]);
    return rows.length > 0;
  }
}

export async function recordRefusal(events: Pick<HubEvents, 'append' | 'connection'>, ts: number, claim: string, commit: string, reason: string, outcome: 'INVALID' | 'INCONCLUSIVE' | 'BLOCKED', code?: string): Promise<void> {
  const id = ulid(ts);
  await events.append(events.connection('core'), {
    v: code ? 2 : 1, id, kind: 'verdict.made', ts, subject: claim,
    data: {
      outcome, verdict: `verdict:${id}`, claim, reasons: [reason.slice(0, 8192)], ...(code ? { why: [{ reason: code, text: reason.slice(0, 8192) }] } : {}), requirements: [], smallest: null, points_to: null, commit,
      key: { commit, doc_revisions: [], check_digests: [], state_digests: [], environment: `${process.platform}-${process.arch}`, tools: [] },
    },
  });
}
