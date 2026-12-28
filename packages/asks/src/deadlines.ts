import { ulid, type RecordStore } from '@deepbuild/record';
import { duration } from './duration.js';
import { isObj } from './model.js';
import type { Ask, Obj } from './model.js';
import { nextRoute } from './routes.js';

const AWAY = 10_000;

interface DeadlineOptions {
  open: () => Ask[];
  settingsFor: (session: string | undefined) => Obj;
  sync: () => Promise<void>;
  record: RecordStore;
  now: () => number;
}

export const seenCard = (ask: Ask): boolean => ask.saves !== undefined || ask.theirs;
export const movesAway = (ask: Ask): boolean => !ask.shown && !ask.theirs;

export function firstHoldEnd(asks: Iterable<Ask>): number | null {
  const until = [...asks].flatMap((a) => (a.held?.run ? [a.held.until] : []));
  return until.length ? Math.min(...until) : null;
}

export function nextDue(open: readonly Ask[], batchAt: number, held: number | null): number | null {
  const at = Math.min(batchAt, held ?? Infinity, ...open.flatMap((a) => [typeof a.data.deadline === 'number' ? a.data.deadline : Infinity, nextRoute(a)?.at ?? Infinity]));
  return Number.isFinite(at) ? at : null;
}

export class Deadlines {
  constructor(private readonly o: DeadlineOptions) {}

  async moveAway(from: number, to: number): Promise<void> {
    if (to - from <= AWAY) return;
    const now = this.o.now();
    for (const ask of this.o.open()) {
      const moved = this.movedPast(ask, from, to);
      if (!movesAway(ask) || moved <= (ask.data.deadline as number)) continue;
      await this.move(ask, moved, 'away', now);
    }
    await this.o.sync();
  }

  async moveUnseen(ask: Ask, from: number): Promise<void> {
    const now = this.o.now();
    const moved = this.movedPast(ask, from, now);
    if (moved > (ask.data.deadline as number)) await this.move(ask, moved, 'away', now);
  }

  async giveNotice(): Promise<boolean> {
    let acted = false;
    for (const ask of this.o.open()) {
      if (ask.firstShown === undefined) continue;
      const { notice } = this.o.settingsFor(ask.session);
      const due = Math.max(ask.firstShown, ask.handed.at(-1)?.at ?? 0) + Math.min(duration(isObj(notice) ? notice[String(ask.data.kind)] : undefined) ?? 0, this.waitFor(ask));
      if (due <= (ask.data.deadline as number)) continue;
      await this.move(ask, due, 'notice', this.o.now());
      acted = true;
    }
    if (acted) await this.o.sync();
    return acted;
  }

  waitFor(ask: Ask): number {
    const { deadline: wait } = this.o.settingsFor(ask.session);
    return duration(isObj(wait) ? wait[String(ask.data.kind)] : undefined) ?? ask.wait;
  }

  private movedPast(ask: Ask, from: number, to: number): number {
    const deadline = ask.data.deadline as number;
    return Math.min(deadline + Math.min(to, deadline) - Math.max(from, ask.created), to + this.waitFor(ask));
  }

  private async move(ask: Ask, deadline: number, because: 'away' | 'notice', now: number): Promise<void> {
    await this.o.record.append({ writer: 'core', ...ask.who, ...(ask.session ? { session: ask.session } : {}) }, {
      v: 1, id: ulid(now), kind: 'deadline.moved', subject: ask.handle, ts: now, data: { span: deadline - (ask.data.deadline as number), deadline, because },
    });
  }
}
