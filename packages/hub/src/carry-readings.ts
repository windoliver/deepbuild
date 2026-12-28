import { ulid } from '@deepbuild/record';
import type { GateOptions } from './gate-options.js';
import type { Source } from './shared-runs.js';

export class CarryReadings {
  constructor(private readonly o: GateOptions) {}

  async reading(repo: Promise<string>, what: string, value: number, unit: string): Promise<void> {
    const ts = this.o.now();
    const id = ulid(ts);
    await this.o.append(this.o.core, { v: 1, id, kind: 'reading.recorded', ts, data: { reading: `reading:${id}`, value, unit, as_of: ts, source: `${what} · ${await repo}`, n: 1, outside: false } }).catch(() => undefined);
  }

  async saved(repo: Promise<string>, session: string, runs: Source[]): Promise<void> {
    const other = runs.find((s) => s.session !== session);
    if (!other) return;
    await this.reading(repo, 'runs saved by carrying across sessions', 1, 'runs');
    await this.took(repo, other.run, 'slot time saved by carrying across sessions');
  }

  async took(repo: Promise<string>, run: string, what: string): Promise<void> {
    const [row] = (await this.o.raw(`SELECT ended - started AS ms FROM runs WHERE id = ? AND ended IS NOT NULL`, [run.slice(4)]).catch(() => [])) as { ms: number }[];
    await this.reading(repo, what, Math.max(0, Number(row?.ms ?? 0)), 'ms');
  }

  waited(repo: Promise<string>, going: { done: Promise<void> }): Promise<void> {
    const from = this.o.now();
    return going.done.then(async () => {
      await this.reading(repo, "runs that waited on another session's run", 1, 'runs');
      await this.reading(repo, "time waited on another session's run", Math.max(0, this.o.now() - from), 'ms');
    });
  }
}
