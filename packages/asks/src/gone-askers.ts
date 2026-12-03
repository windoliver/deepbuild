import { letters } from '@deepbuild/record';
import type { Event } from '@deepbuild/record';
import type { Ask, Obj } from './model.js';

export class GoneAskers {
  constructor(
    private readonly sessions: Map<string, { thread: string; worktree: string; project: string | null; agent: string }>,
    private readonly endOrder: Map<string, string>,
    private readonly goneEnds: Map<string, Obj>,
    private readonly threadOf: (session: string | undefined) => string,
    private readonly openIn: (thread: string) => Ask[],
  ) {}

  askerGone(e: Event): void {
    const session = e.session!;
    if ((e.kind === 'session.gone' || e.writer === 'core') && !this.goneEnds.has(session)) this.goneEnds.set(session, { because: e.kind === 'session.gone' ? 'session_gone' : 'session_ended', session: `session:${letters(session)}`, ended_at: e.ts });
    const thread = this.threadOf(session);
    if ([...this.sessions].some(([other, info]) => other !== session && info.thread === thread && !this.endOrder.has(other))) return;
    for (const a of this.openIn(thread)) {
      const gone = this.goneEnds.get(a.session);
      if (gone && !a.block && !a.signIn && !a.theirs && !a.request && a.data.kind !== 'unblock') a.pending.unanswerable ??= gone;
    }
  }

  unanswerableSays(ask: Ask): string {
    return `${ask.handle} can't be answered: session ${ask.session} ended at ${new Date(ask.closed?.ended ?? ask.closed?.at ?? 0).toISOString()}, so nothing can take your answer; resume the session from its row`;
  }

  runsOn(session: string, thread: string): void {
    this.goneEnds.delete(session);
    for (const a of this.openIn(thread)) delete a.pending.unanswerable;
  }
}
