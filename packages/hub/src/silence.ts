import { stat } from 'node:fs/promises';
import { clockTime } from '@deepbuild/contracts';
import type { Raw } from './goal.js';
import type { Plant } from './plant.js';

const SILENT_MS = 30 * 60_000;
const QUIET_MS = 10_000;
const LOOK_MS = 60_000;
const WORKING_SHARE_OF_A_CORE = 0.05;
const HEARD_IN_A_TURN = "'user.ask', 'tool.before', 'permission.request', 'session.attention', 'session.continued', 'agent.stop'";

interface Asked { run: string; session: string; name: string; windowSpent: () => boolean }
interface Reading { at: number; awake: number; spent: number }
interface Watch { of: Asked; word: number; looked: number; bytes: number | undefined; still?: number; last?: Reading; worked: boolean; unread: boolean; says?: string }

interface SilenceOptions {
  now(): number;
  awake(): number;
  raw: Raw;
  word(session: string): number | undefined;
  transcript(session: string): string | undefined;
  waits(session: string): Promise<boolean>;
  slept(from: number, to: number): Promise<number>;
  pidOf(run: string): number | undefined;
  spent(roots: readonly (number | undefined)[]): Promise<(number | undefined)[]>;
  stop(run: string): Promise<void>;
  plant: Plant | undefined;
}

export class Silence {
  private readonly watches = new Map<string, Watch>();
  private looking = false;
  constructor(private readonly o: SilenceOptions) {}

  async end(asked: Asked): Promise<string | undefined> {
    if (this.o.plant === 'stuck-without-limit') return undefined;
    if (this.o.plant === 'stuck-reads-in-pass') await this.o.spent([this.o.pidOf(asked.run)]);
    const now = this.o.now();
    const heard = this.o.word(asked.session);
    let w = this.watches.get(asked.run);
    if (!w || (heard ?? 0) > w.word) this.watches.set(asked.run, w = fresh(asked, heard ?? now, w?.bytes));
    if (now - w.word >= QUIET_MS && now - w.looked >= LOOK_MS) void this.look().catch(() => undefined);
    if (await this.awakeFor(w.word, now) < SILENT_MS) return undefined;
    const since = clockTime(w.word);
    if (this.o.plant !== 'stuck-on-silence-alone') {
      const still = w.last ? await this.awakeFor(w.still!, w.last.at) : 0;
      w.says = `a word from ${asked.name}, silent since ${since}${w.unread ? "; its processes can't be read, so nothing is stopped" : w.worked ? ', though its processes went on working' : ''}`;
      if (w.unread || still < SILENT_MS) return undefined;
    }
    const call = await this.open(asked.session);
    await this.o.stop(asked.run);
    return `nothing moved since ${since}: no hook, nothing new in its transcript and next to no processor time for 30 minutes, with ${call ? `its ${call.kind} call open${call.command ? `: ${call.command.slice(0, 500)}` : ''}` : 'no call open'}`;
  }
  saysOf(run: string): string | undefined {
    const w = this.watches.get(run);
    return w && (this.o.word(w.of.session) ?? 0) <= w.word ? w.says : undefined;
  }
  delete(run: string): void { this.watches.delete(run); }

  private async awakeFor(from: number, to: number): Promise<number> {
    return to - from - (to - from < SILENT_MS || this.o.plant === 'stuck-counts-sleep' ? 0 : await this.o.slept(from, to));
  }

  private async look(): Promise<void> {
    if (this.looking) return;
    this.looking = true;
    try {
      const quiet = [...this.watches].filter(([, w]) => this.o.now() - w.word >= QUIET_MS);
      for (const [, w] of quiet) w.looked = this.o.now();
      const moved = await Promise.all(quiet.map(async ([, w]) => (await this.grew(w)) || w.of.windowSpent() || (await this.o.waits(w.of.session)) || (await this.prompts(w.of.session))));
      const at = this.o.now();
      const spent = await this.o.spent(quiet.map(([run]) => this.o.pidOf(run)));
      const awake = this.o.awake();
      const slept = await Promise.all(quiet.map(([, w]) => (w.last ? 0 : this.o.slept(w.word, at))));
      quiet.forEach(([run, w], i) => {
        if (this.watches.get(run) !== w) return;
        const now = spent[i] === undefined ? undefined : { at, awake, spent: spent[i] };
        if (moved[i]) this.watches.set(run, { ...read(fresh(w.of, at, w.bytes), now, 0), looked: at });
        else Object.assign(w, read(w, now, slept[i]!));
      });
    } finally {
      this.looking = false;
    }
  }
  private async grew(w: Watch): Promise<boolean> {
    const path = this.o.transcript(w.of.session);
    const before = w.bytes;
    w.bytes = path ? await stat(path).then((s) => s.size, () => before) : before;
    return before !== undefined && w.bytes !== before;
  }

  private async prompts(session: string): Promise<boolean> {
    const [last] = (await this.o.raw(`SELECT kind, json_extract(data, '$.state') AS state FROM events WHERE session_id = ? AND kind IN (${HEARD_IN_A_TURN}) AND (kind <> 'session.attention' OR writer = 'hook') ORDER BY log_pos DESC LIMIT 1`, [session])) as { kind: string; state: string | null }[];
    return (last?.kind === 'permission.request' || last?.state === 'waiting') && (await this.open(session)) !== undefined;
  }
  private async open(session: string): Promise<{ kind: string; command: string | null } | undefined> {
    const [call] = (await this.o.raw(`SELECT json_extract(b.data, '$.kind') AS kind, json_extract(b.data, '$.command') AS command FROM events b WHERE b.session_id = ? AND b.kind = 'tool.before'
      AND b.log_pos > COALESCE((SELECT MAX(t.log_pos) FROM events t WHERE t.session_id = ? AND t.kind IN ('user.ask', 'agent.stop') AND json_extract(t.data, '$.child') IS NULL), 0)
      AND NOT EXISTS (SELECT 1 FROM events e WHERE e.session_id = ? AND e.kind = 'tool.after' AND json_extract(e.data, '$.call') = json_extract(b.data, '$.call')) ORDER BY b.log_pos DESC LIMIT 1`, [session, session, session])) as { kind: string; command: string | null }[];
    return call;
  }
}

const fresh = (of: Asked, word: number, bytes: number | undefined): Watch => ({ of, word, bytes, looked: 0, worked: false, unread: false });

function read(w: Watch, now: Reading | undefined, slept: number): Watch {
  if (!now) return { ...w, unread: true };
  const worked = w.last !== undefined && now.spent - w.last.spent > WORKING_SHARE_OF_A_CORE * (now.awake - w.last.awake);
  const still = w.last && !worked ? w.still! : now.at - w.word - slept < LOOK_MS && !worked ? w.word : now.at;
  return { ...w, unread: false, last: now, still, worked: w.worked || worked };
}
