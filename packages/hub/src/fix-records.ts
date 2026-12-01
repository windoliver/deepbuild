import type { Plant } from './plant.js';

type Obj = Record<string, unknown>;
type Row = Record<string, string | number | null>;
export interface FixRecordsOptions {
  plant: Plant | undefined;
  raw(query: string, params?: readonly (string | number | null)[]): Promise<unknown[]>;
  appendCore(kind: string, data: Obj, extra: { subject: string }): Promise<void>;
}
interface Field { text: string; cites: string[] }
interface VerdictData { verdict: string; requirements?: { req: string; outcome: string; check?: string }[] }

const classOf = (text: string): string => text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
const WORDS_TOO_COMMON_TO_MATCH = new Set(['make', 'with', 'that', 'this', 'from', 'have', 'when', 'what', 'into', 'should', 'must', 'each', 'then', 'than', 'they', 'their', 'there', 'where', 'which', 'will', 'would', 'could', 'after', 'before', 'does', 'done', 'also', 'only', 'some', 'more', 'your', 'about', 'task', 'check', 'commit', 'failed', 'fail', 'pass']);
const keywords = (text: string): Set<string> =>
  new Set((classOf(text).match(/\p{L}[\p{L}\p{N}]{3,}/gu) ?? []).map((w) => w.replace(/s$/, '')).filter((w) => !WORDS_TOO_COMMON_TO_MATCH.has(w)));
const KEYWORDS_SHARED_TO_SUGGEST = 2;
const short = (sha: string | null | undefined): string => (sha ?? '').slice(0, 12) || 'an unrecorded commit';

export class FixRecords {
  private chain: Promise<void> = Promise.resolve();
  constructor(private readonly o: FixRecordsOptions) {}

  appended(kind: string, data: unknown): void {
    const d = (typeof data === 'object' && data !== null ? data : {}) as Obj;
    const job = kind === 'verdict.made' && d.outcome === 'PASS' && typeof d.claim === 'string' ? () => this.record(d.claim as string, d as unknown as VerdictData)
      : kind === 'definition.locked' && typeof d.task_ref === 'string' ? () => this.suggest(d.task_ref as string, d)
        : undefined;
    if (!job) return;
    this.chain = this.chain.then(() => new Promise<void>((done) => setImmediate(done))).then(job)
      .catch((error: unknown) => void process.stderr.write(`deep hub: a fix record was not kept: ${error instanceof Error ? error.message : String(error)}\n`));
  }

  private async rows(query: string, params: (string | number | null)[]): Promise<Row[]> {
    return (await this.o.raw(query, params)) as Row[];
  }

  private runs(claim: string): Promise<Row[]> {
    return this.rows(`SELECT json_extract(s.data, '$.run') AS run, json_extract(s.data, '$.check') AS check_id, json_extract(f.data, '$.outcome') AS outcome
      FROM events s JOIN events f ON f.kind = 'run.finished' AND f.subject = json_extract(s.data, '$.run')
      WHERE s.kind = 'run.started' AND json_extract(s.data, '$.claim') = ? ORDER BY s.log_pos`, [claim]);
  }

  private async record(passClaim: string, pass: VerdictData): Promise<void> {
    const [claim] = await this.rows(`SELECT c.subject_ref AS task, c.commit_sha AS sha, s.project_id AS repo FROM claims c LEFT JOIN sessions s ON s.id = c.session_id WHERE c.id = ?`, [passClaim.slice('claim:'.length)]);
    if (!claim || typeof claim.task !== 'string') return;
    const task = claim.task;
    if ((await this.rows(`SELECT 1 FROM events WHERE kind = 'fix.recorded' AND subject = ? LIMIT 1`, [task])).length) return;
    const [sent] = await this.rows(`SELECT json_extract(s.data, '$.claim') AS claim, json_extract(s.data, '$.verdict') AS verdict, c.commit_sha AS sha
      FROM events s JOIN claims c ON 'claim:' || c.id = json_extract(s.data, '$.claim')
      WHERE s.kind = 'claim.sent_back' AND c.subject_ref = ? ORDER BY s.log_pos DESC LIMIT 1`, [task]);
    if (!sent || typeof sent.claim !== 'string' || typeof sent.verdict !== 'string') return;
    const [failed] = await this.rows(`SELECT data FROM events WHERE kind = 'verdict.made' AND json_extract(data, '$.verdict') = ? LIMIT 1`, [sent.verdict]);
    const fail = failed ? (JSON.parse(String(failed.data)) as VerdictData) : undefined;
    const req = fail?.requirements?.find((r) => r.outcome === 'FAIL');
    if (!req) return;
    const [definition] = await this.rows(`SELECT id, data FROM events WHERE kind = 'definition.locked' AND json_extract(data, '$.task_ref') = ? ORDER BY log_pos DESC LIMIT 1`, [task]);
    const id = req.req.slice(req.req.indexOf('#') + 1);
    const stated = definition ? ((JSON.parse(String(definition.data)) as { requirements?: { id: string; text: string; check?: string | null }[] }).requirements ?? []).find((r) => r.id === id) : undefined;
    const [titled] = await this.rows(`SELECT title FROM tasks WHERE task_ref = ?`, [task]);
    const text = stated?.text ?? id, check = req.check ?? stated?.check ?? 'its check';
    const ran = (runs: Row[], outcome: string) => runs.find((r) => r.outcome === outcome && r.check_id === check) ?? runs.find((r) => r.outcome === outcome);
    const failRun = ran(await this.runs(sent.claim), 'failed'), passRun = ran(await this.runs(passClaim), 'passed');
    const failClass = classOf(text);
    const known = (await this.rows(`SELECT 1 FROM events WHERE kind = 'fix.recorded' AND json_extract(data, '$.failure_class.text') = ? LIMIT 1`, [failClass])).length > 0;
    const cites = (...handles: unknown[]): string[] => [...new Set(handles.filter((h): h is string => typeof h === 'string' && h !== ''))];
    const proving: Field = this.o.plant === 'fix-record-without-proving-check'
      ? { text: 'none named', cites: [task] }
      : { text: `${check} passes ${id} ("${text}") at commit ${short(claim.sha as string | null)}`, cites: cites(passRun?.run, pass.verdict, req.req) };
    await this.o.appendCore('fix.recorded', {
      task_ref: task,
      ...(typeof claim.repo === 'string' && claim.repo ? { repo: claim.repo } : {}),
      problem: { text: `Task "${String(titled?.title ?? task)}": ${id} ("${text}") failed ${check} at commit ${short(sent.sha as string | null)}`, cites: cites(sent.verdict, failRun?.run, req.req) },
      failure_class: { text: failClass, cites: cites(sent.verdict, req.req) },
      class_new: !known,
      definition_gap: { text: `The definition held ${id} with ${check}, and nothing in it ran that check before a claim, so ${sent.claim} reached the gate failing it`, cites: cites(definition ? `definition:${String(definition.id)}` : undefined, sent.claim) },
      mechanism: { text: `The work changed from commit ${short(sent.sha as string | null)}, which failed ${id}, to commit ${short(claim.sha as string | null)}, which passes it`, cites: cites(sent.claim, passClaim) },
      proving_check: proving,
    }, { subject: task });
  }

  private async suggest(task: string, definition: Obj): Promise<void> {
    const [titled] = await this.rows(`SELECT title FROM tasks WHERE task_ref = ?`, [task]);
    const stated = Array.isArray(definition.requirements) ? (definition.requirements as { text?: unknown }[]).map((r) => String(r.text ?? '')) : [];
    const words = keywords([String(titled?.title ?? ''), ...stated].join(' '));
    const records = await this.rows(`SELECT id, data FROM events WHERE kind = 'fix.recorded' AND subject <> ? ORDER BY log_pos`, [task]);
    const suggested = new Set((await this.rows(`SELECT json_extract(data, '$.record') AS record FROM events WHERE kind = 'check.suggested' AND subject = ?`, [task])).map((r) => r.record));
    for (const row of records) {
      const record = `fix:${String(row.id)}`;
      if (suggested.has(record)) continue;
      const fix = JSON.parse(String(row.data)) as { repo?: string; problem: Field; failure_class: Field; mechanism: Field; proving_check: Field };
      const shared = [...keywords(`${fix.problem.text} ${fix.failure_class.text}`)].filter((w) => words.has(w));
      if (shared.length < KEYWORDS_SHARED_TO_SUGGEST) continue;
      await this.o.appendCore('check.suggested', {
        task_ref: task, record, ...(fix.repo ? { repo: fix.repo } : {}),
        check: fix.proving_check.text, mechanism: fix.mechanism.text,
        condition: `Holds only while this task's definition requires what the source task's did ("${fix.failure_class.text}"), and the source's check runs in this repo as it ran there`,
        keywords: shared.slice(0, 64),
      }, { subject: task });
    }
  }
}
