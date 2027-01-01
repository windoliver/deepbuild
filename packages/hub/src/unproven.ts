import { isRecord as isObj } from '@deepbuild/contracts';
import type { Unproven, Verdict } from '@deepbuild/verdicts';

export const unprovenIn = (reply: Record<string, unknown>): Unproven[] =>
  (Array.isArray(reply.unproven) ? reply.unproven : []).filter(isObj).map((u) => ({ doc: `doc:${String(u.doc)}`, entry: String(u.entry), input: String(u.input) }));

export class DocsRead {
  private readonly revisions = new Set<string>();
  private readonly unproven = new Map<string, Unproven[]>();

  add(check: string, revision: string, unproven: Unproven[]): this {
    this.revisions.add(revision);
    this.unproven.set(check, unproven);
    return this;
  }

  named(v: Verdict): Verdict {
    const byCheck = [...this.unproven.keys()].sort().flatMap((check) => this.unproven.get(check)!);
    const unproven = [...new Map(byCheck.map((u) => [JSON.stringify([u.doc, u.entry, u.input]), u])).values()];
    return { ...v, key: { ...v.key, doc_revisions: [...this.revisions].sort() }, ...(unproven.length ? { unproven } : {}) };
  }
}
