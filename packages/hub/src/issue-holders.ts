import type { Plant } from './plant.js';
import type { OnIssue } from './siblings.js';
import type { Starts } from './starts.js';

interface Run { ask: string; folder: string; repo: string; set: ReadonlySet<number> }
interface Attempt { ask: string; issue: number; attempt: number; run: string; folder: string }
export interface HoldersOptions {
  raw(query: string, params?: readonly (string | number | bigint | null)[]): Promise<unknown[]>;
  now(): number;
  working(folder: string): Promise<OnIssue[]>;
  repoOf(ask: string, folder: string): Promise<string | undefined>;
  starts(): Pick<Starts, 'live' | 'runOf'>;
  plant: Plant | undefined;
}
const STALE_MS = 500;
export const HELD = 'someone already works this issue, so no attempt starts beside them';

export class IssueHolders {
  private readonly held = new Map<string, Map<number, { named: string; left: number | undefined }>>();
  private looked = 0;
  constructor(private readonly o: HoldersOptions) {}

  async look(run: Run): Promise<void> {
    this.looked = this.o.now();
    const on = await this.on(run);
    const held = this.held.get(run.ask) ?? new Map<number, { named: string; left: number | undefined }>();
    for (const [issue, h] of held) if (!on.has(issue)) h.left ??= this.o.now();
    for (const [issue, names] of on) held.set(issue, { named: names.join(' and '), left: undefined });
    this.held.set(run.ask, held);
  }
  unread(ask: string, read: number): boolean {
    return [...(this.held.get(ask)?.values() ?? [])].some((h) => h.left !== undefined && h.left > read);
  }
  waits(ask: string, issue: number, read: number): string | undefined {
    const h = this.held.get(ask)?.get(issue);
    if (h?.left === undefined || h.left > read) return h?.named;
    this.held.get(ask)!.delete(issue);
    return undefined;
  }
  async waitsNow(run: Run, issue: number, read: number): Promise<string | undefined> {
    if (this.o.now() - this.looked >= STALE_MS) await this.look(run);
    return this.waits(run.ask, issue, read);
  }

  private async on(run: Run): Promise<Map<number, string[]>> {
    const on = new Map<number, string[]>();
    if (this.o.plant === 'run-reads-only-itself') return on;
    const add = (issue: number, name: string): void => { if (run.set.has(issue)) on.set(issue, [...(on.get(issue) ?? []), name]); };
    const starts = this.o.starts();
    const others = await this.others(run);
    for (const a of others) add(a.issue, `attempt ${a.attempt} of the work run ${a.ask}`);
    for (const s of await this.o.working(run.folder)) {
      const started = s.line.flatMap((id) => starts.runOf(id) ?? []);
      if (!started.some((r) => r.ask === run.ask || others.some((a) => a.run === r.run))) add(s.issue, `session ${s.id.slice(0, 8)} (${s.agent})`);
    }
    return on;
  }
  private async others(run: Run): Promise<Attempt[]> {
    const rows = (await this.o.raw(`SELECT w.subject AS ask, json_extract(w.data, '$.issue') AS issue, json_extract(w.data, '$.attempt') AS attempt, json_extract(w.data, '$.run') AS run,
      (SELECT json_extract(a.data, '$.repo') FROM events a WHERE a.kind = 'start.approval' AND a.subject = w.subject LIMIT 1) AS folder
      FROM events w WHERE w.kind = 'work.attempt' AND w.subject <> ? GROUP BY json_extract(w.data, '$.run') HAVING max(json_extract(w.data, '$.step') = 'ended') = 0 ORDER BY w.log_pos`, [run.ask])) as Attempt[];
    const out: Attempt[] = [];
    for (const a of rows) if (this.o.starts().live(a.run) && (await this.o.repoOf(a.ask, a.folder)) === run.repo) out.push(a);
    return out;
  }
}
