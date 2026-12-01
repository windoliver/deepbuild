import type { RecordStore } from '@deepbuild/record';

const UNREAD = `WITH archived AS (SELECT json_extract(data, '$.session') AS source, MAX(log_pos) AS at FROM events WHERE kind = 'transcript.archived' GROUP BY 1),
read AS (SELECT json_extract(data, '$.source') AS source, MAX(log_pos) AS at FROM events WHERE kind = 'wiki.read' GROUP BY 1)
SELECT archived.source AS source FROM archived LEFT JOIN read ON read.source = archived.source WHERE read.at IS NULL OR read.at < archived.at`;
const LAST_START = `SELECT ts FROM events WHERE kind = 'job.recorded' AND json_extract(data, '$.kind') = 'read' ORDER BY log_pos DESC LIMIT 1`;

export interface WikiLearningOptions {
  record: RecordStore;
  now(): number;
  live(): ReadonlySet<string>;
  settings(): { after: number; everyMs: number };
  build(): Promise<unknown>;
}

export function openWikiLearning(o: WikiLearningOptions): { ended(): Promise<void> } {
  let starting: Promise<void> | undefined;
  async function due(): Promise<boolean> {
    const { after, everyMs } = o.settings();
    const [last] = (await o.record.raw(LAST_START)) as { ts: number }[];
    if (last && o.now() - last.ts < everyMs) return false;
    const live = o.live();
    const unread = ((await o.record.raw(UNREAD)) as { source: string }[]).filter((r) => !live.has(r.source.replace(/^session:/, '')));
    return unread.length >= after;
  }
  return {
    ended() {
      starting ??= (async () => {
        if (!(await due())) return;
        void o.build().catch((error: unknown) => process.stderr.write(`deep hub: the wiki's read: ${error instanceof Error ? error.message : String(error)}\n`));
      })().finally(() => { starting = undefined; });
      return starting;
    },
  };
}
