// deep-hook's spool, replayed (#21, #315): each line once, in the order it was written, through the core's hook path.
// Taken out of the core as one seam with its own options (#1687), as holds.ts and stacks.ts are.
import { existsSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseLine } from './hookmap.js';
import type { Plant } from './plant.js';
import { syncPath, type Durable } from './vfs.js';
import { ulid, ulidTime, type Draft, type HookMeta } from './wire.js';

/** The spool file every deep-hook appends to. */
const SPOOL = 'spool.jsonl';
const SPOOLED_WITHIN_MS = 1000;
/** How each request deep-hook writes begins, so one appended right after a cut line is found in it. */
const REQUEST = Buffer.from('{"v":1,"agent":');

interface SpoolOptions {
  /** The state folder's spool directory. */
  dir: string;
  held: string[];
  plant: Plant | undefined;
  durable: Durable;
  /** True once the hub is stopping: the rest of a file is kept for its next start. */
  stopping(): boolean;
  raw(query: string, params?: readonly (string | number | bigint | null)[]): Promise<unknown[]>;
  appendCore(kind: string, data: Record<string, unknown>): Promise<void>;
  /** A Claude Code network stop's one try of its host, shared across the pass by `tries`. */
  tryNetwork(drafts: Draft[], meta: HookMeta, tries: Map<string, Promise<boolean>>): Promise<void> | undefined;
  earlierLiveFirst(meta: HookMeta): Promise<void>;
  /** The core's hook path, queued as a replayed hook; resolves once the hook has settled, or true when its line must be kept: its prompt waits for its transcript entry. */
  replay(drafts: Draft[], meta: HookMeta): Promise<boolean>;
  /** A FULL commit of everything appended so far. */
  sync(): Promise<void>;
}

export class Spool {
  /** The planted wrong program's one extra append (`replay-appends-twice`). */
  private doubled = false;
  private readonly unspooled: { drafts: Draft[]; meta: HookMeta; due: boolean }[] = [];
  constructor(private readonly o: SpoolOptions) {}

  keep(drafts: Draft[], meta: HookMeta, replay: () => void): void {
    const late = { matched: meta.matched };
    const marked = drafts.map((d) => (d.kind === 'tool.before' ? { ...d, data: { ...d.data, late: true, ...late } } : d));
    const copy = { drafts: marked, meta: { ...meta, late }, due: false };
    this.unspooled.push(copy);
    setTimeout(() => { copy.due = true; replay(); }, SPOOLED_WITHIN_MS).unref();
  }

  keptBefore(session: string, id: string): boolean {
    const before = session ? this.unspooled.filter((c) => c.meta.session === session && c.meta.id < id) : [];
    for (const copy of before) copy.due = true;
    return before.length > 0;
  }

  spooledFor(session: string): boolean {
    if (!session) return false;
    if (this.unspooled.some((c) => c.due && c.meta.session === session)) return true;
    try {
      return readFileSync(join(this.o.dir, SPOOL), 'utf8').includes(JSON.stringify(session));
    } catch {
      return false;
    }
  }

  private async replayKept(pick: (copy: { meta: HookMeta; due: boolean }) => boolean): Promise<void> {
    const taken = this.unspooled.filter(pick).sort((a, b) => (a.meta.id < b.meta.id ? -1 : 1));
    for (const copy of taken) this.unspooled.splice(this.unspooled.indexOf(copy), 1);
    for (const { drafts, meta } of taken) {
      if (await this.recorded(meta.id)) continue;
      if (meta.session) await this.o.earlierLiveFirst(meta);
      await this.o.replay(drafts, meta);
    }
  }

  private async recorded(id: string): Promise<boolean> {
    return (await this.o.raw('SELECT 1 FROM events WHERE id = ? LIMIT 1', [id]).catch(() => [])).length > 0;
  }

  run(): { lines: Promise<void>; done: Promise<void> } {
    let lined!: () => void;
    const lines = new Promise<void>((resolve) => { lined = resolve; });
    const done = this.replay(lined)
      .catch((error: unknown) => { process.stderr.write(`deep hub: the spool replay stopped: ${error instanceof Error ? error.message : String(error)}\n`); })
      .finally(lined);
    return { lines, done };
  }

  /** Whether a spool or a file a failed replay kept is waiting; `kept` counts kept replay files too. */
  waiting(kept: boolean): boolean {
    return this.unspooled.some((c) => c.due) || existsSync(join(this.o.dir, SPOOL)) || Boolean(kept && existsSync(this.o.dir) && readdirSync(this.o.dir).some((f) => f.endsWith('.jsonl')));
  }

  async replay(lined?: () => void): Promise<void> {
    await this.replayFiles(lined);
    await this.replayKept((c) => c.due);
  }

  /**
   * Replays deep-hook's spool: each line once, in the order it was written. A line that doesn't parse, cut by a
   * write that never finished, is skipped and recorded naming its offset, and every request after it is kept,
   * one appended right after the cut bytes included. A file is removed only once its events are in a FULL commit.
   */
  private async replayFiles(lined: () => void = () => undefined): Promise<void> {
    const { dir, held, plant } = this.o;
    // One try per host for the pass: a spool of stops from one outage holds later hooks for one try at most.
    const tries = new Map<string, Promise<boolean>>();
    if (!existsSync(dir)) return;
    // Every deep-hook appends to spool.jsonl. It moves aside first, so a hook that spools during the replay begins
    // a new file, which the next replay takes. A hook whose write lands in the moved file sees the path no longer
    // names it and writes the line again to the new one (deep-hook's spool). The moved file is read again after each
    // FULL commit and removed once a read finds nothing new; a last line with no newline is judged cut only then.
    const live = join(dir, SPOOL);
    if (existsSync(live)) {
      // Named after every file a replay kept, whatever the clock says now: the files replay in name order.
      const kept = readdirSync(dir).filter((f) => /^replay-[0-9A-HJKMNP-TV-Z]{26}\.jsonl$/.test(f)).sort().at(-1);
      const after = kept ? ulidTime(kept.slice(7, 33)) + 1 : 0;
      const moved = join(dir, `replay-${ulid(Math.max(Date.now(), after))}.jsonl`);
      renameSync(live, moved);
      // deep-hook syncs spool.jsonl by its name, so a line written just before the move may be synced by no one:
      // the moved file and the move are synced here before any of it is read.
      syncPath(moved);
      syncPath(dir);
    }
    const names = readdirSync(dir).filter((f) => f.endsWith('.jsonl') && f !== SPOOL).sort();
    for (const name of names) {
      const file = join(dir, name);
      let text = readFileSync(file);
      this.o.durable.point('spool_read');
      let failed = false;
      // A cut line is recorded once, however often its kept file is replayed.
      const skip = async (offset: number, reason: string) => {
        try {
          const known = await this.o.raw(`SELECT 1 FROM events WHERE kind = 'spool.refused' AND json_extract(data, '$.file') = ? AND json_extract(data, '$.offset') = ? LIMIT 1`, [name, offset]);
          if (!known.length) await this.o.appendCore('spool.refused', { file: name, offset, reason });
        } catch {
          failed = true;
        }
      };
      for (let offset = 0, last = false; ;) {
        for (; offset < text.length;) {
          // A stopping hub keeps the rest of the file for its next start.
          if (this.o.stopping()) {
            failed = true;
            break;
          }
          let end = text.indexOf(0x0a, offset);
          if (end < 0 && !last) break;
          if (end < 0) end = text.length;
          const line = text.subarray(offset, end);
          let parsed = line.length ? parseLine(line, true, held, plant) : undefined;
          if (parsed?.kind === 'refused' && parsed.error.code === 'not_json') {
            await skip(offset, 'a cut line: a spooled write that never finished, so it does not parse');
            if (plant === 'stops-at-first-bad-line') break;
            // A request appended right after the cut bytes shares their line; each begins as deep-hook writes it.
            parsed = undefined;
            for (let at = line.indexOf(REQUEST, 1); at > 0 && !parsed; at = line.indexOf(REQUEST, at + 1)) {
              const glued = parseLine(line.subarray(at), true, held, plant);
              if (glued.kind !== 'refused' || glued.error.code !== 'not_json') parsed = glued;
            }
          }
          if (parsed?.kind === 'hook') {
            const { drafts, meta } = parsed;
            if (meta.session) await this.replayKept((c) => c.meta.session === meta.session && c.meta.id < meta.id);
            if (meta.session) await this.o.earlierLiveFirst(meta);
            if (!(await this.recorded(meta.id))) await this.o.tryNetwork(drafts, meta, tries);
            const kept = await this.o.replay(drafts, meta).catch((error: unknown) => {
              process.stderr.write(`deep hub: ${name} kept: ${meta.id} not replayed: ${error instanceof Error ? error.message : String(error)}\n`);
              return true;
            });
            failed ||= kept;
            // The planted wrong program appends the first event it replays a second time, under a new ID.
            if (plant === 'replay-appends-twice' && !this.doubled) {
              this.doubled = true;
              const again = ulid(Date.now());
              await this.o.replay(drafts.map((d) => ({ ...d, id: again })), { ...meta, id: again });
            }
          } else if (parsed) {
            await skip(offset, parsed.kind === 'refused' ? `refused: ${parsed.error.code} at ${parsed.error.path || '/'}` : 'not a hook request');
          }
          offset = Math.min(end + 1, text.length);
        }
        if (failed) break;
        if (name === names.at(-1)) lined();
        // The planted wrong program removes the file with its events still in NORMAL commits only.
        if (plant !== 'remove-spool-after-normal') await this.o.sync();
        const now = readFileSync(file);
        if (now.length > text.length) [text, last] = [now, false];
        else if (offset < text.length && !last) last = true;
        else break;
      }
      if (failed) continue;
      rmSync(file);
      this.o.durable.point('spool_removal');
    }
  }
}
