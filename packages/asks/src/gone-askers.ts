import { clockTime } from '@deepbuild/contracts';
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
    private readonly raw: (sql: string, params: string[]) => Promise<unknown[]>,
  ) {}

  private async inWorkRun(session: string): Promise<boolean> {
    return (await this.raw(`SELECT 1 FROM events s JOIN events t ON t.kind = 'start.started' AND t.subject = s.subject
      JOIN events w ON w.kind = 'work.run' AND w.subject = json_extract(t.data, '$.ask') WHERE s.kind = 'start.session' AND json_extract(s.data, '$.session') = ? LIMIT 1`, [session])).length > 0;
  }

  async askerGone(e: Event): Promise<void> {
    const session = e.session!;
    if ((e.kind === 'session.gone' || e.writer === 'core') && !this.goneEnds.has(session)) this.goneEnds.set(session, { because: e.kind === 'session.gone' ? 'session_gone' : 'session_ended', session: `session:${letters(session)}`, ended_at: e.ts });
    const thread = this.threadOf(session);
    if ([...this.sessions].some(([other, info]) => other !== session && info.thread === thread && !this.endOrder.has(other))) return;
    for (const a of this.openIn(thread)) {
      const gone = this.goneEnds.get(a.session);
      if (gone && a.data.kind === 'authority' && !a.pending.unanswerable && !a.block && !a.signIn && !a.theirs && !a.request && !await this.inWorkRun(a.session)) a.pending.unanswerable = gone;
    }
  }

  unanswerableSays(ask: Ask): string {
    return `${ask.handle} can't be answered: session ${ask.session} ended at ${clockTime(ask.closed?.ended ?? ask.closed?.at ?? 0)}, so nothing can take your answer; resume that session, and it can ask again`;
  }

  runsOn(session: string, thread: string): void {
    this.goneEnds.delete(session);
    for (const a of this.openIn(thread)) delete a.pending.unanswerable;
  }
}
