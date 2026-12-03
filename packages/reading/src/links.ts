import { letters, type RecordReader } from '@deepbuild/record';

export interface Link { handle: string; kind: string; line: string }

type Raw = Pick<RecordReader, 'raw'>;
type Value = string | number | bigint | null | undefined;
type Row = Record<string, Value>;

const LINE = 120;
const SESSION = /^session:([0-9A-Za-z]+)$/;
const OBJECT = /^(ask|run|decision):([0-9A-Za-z]+)$/;

const rows = async (record: Raw, sql: string, params: readonly (string | number)[]): Promise<Row[]> => (await record.raw(sql, params)) as Row[];

function oneLine(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= LINE) return flat;
  const end = /[\uD800-\uDBFF]/.test(flat[LINE - 2]!) ? LINE - 2 : LINE - 1;
  return `${flat.slice(0, end)}…`;
}
function answerOf(stored: Value): string {
  if (typeof stored !== 'string') return '';
  const answer: unknown = JSON.parse(stored);
  return typeof answer === 'string' ? answer : stored;
}
function hashesIn(lists: readonly Value[]): string[] {
  const found = new Set<string>();
  for (const list of lists) {
    const hashes: unknown = typeof list === 'string' ? JSON.parse(list) : [];
    if (Array.isArray(hashes)) for (const hash of hashes) if (typeof hash === 'string') found.add(hash);
  }
  return [...found];
}

const askLink = (ask: Row): Link => ({ handle: `ask:${ask.id}`, kind: 'ask', line: oneLine(`${ask.kind} ask, ${ask.status}: ${ask.question ?? ''}`) });
const runLink = (run: Row): Link => ({ handle: `run:${run.id}`, kind: 'run', line: oneLine(`${run.check_id}: ${run.outcome ?? 'not finished'}`) });
const decisionLink = (decision: Row): Link => ({ handle: `decision:${decision.id}`, kind: 'decision', line: oneLine(`${decision.state} decision: ${answerOf(decision.answer)}`) });

async function sessionLinks(record: Raw, session: Value): Promise<Link[]> {
  if (typeof session !== 'string') return [];
  const id = letters(session);
  const [row] = await rows(record, "SELECT agent, branch, status FROM sessions WHERE replace(id, '-', '') = ? ORDER BY agent IS NULL LIMIT 1", [id]);
  return [{ handle: `session:${id}`, kind: 'session', line: oneLine(`${row?.agent ?? 'unknown agent'} session${row?.branch ? ` on ${row.branch}` : ''}${row?.status ? `, ${row.status}` : ''}`) }];
}
async function evidenceLinks(record: Raw, hashes: readonly string[]): Promise<Link[]> {
  const links: Link[] = [];
  for (const hash of hashes) {
    const [file] = await rows(record, 'SELECT kind, type, size FROM evidence WHERE hash = ?', [hash]);
    links.push({ handle: `ev:${hash}`, kind: 'evidence', line: oneLine(file ? `${file.kind}, ${file.type}, ${file.size} bytes` : 'a file the record cites') });
  }
  return links;
}

async function ofSession(record: Raw, id: string): Promise<Link[]> {
  const asks = await rows(record, "SELECT id, kind, status, question FROM asks WHERE replace(session_id, '-', '') = ? ORDER BY created, id", [id]);
  const runs = await rows(record, "SELECT r.id, r.check_id, r.outcome FROM runs r JOIN claims c ON c.id = r.claim_id WHERE replace(c.session_id, '-', '') = ? ORDER BY r.started, r.id", [id]);
  const applied = await rows(record, `SELECT d.id, d.state, d.answer FROM events e
    JOIN asks a ON a.id = substr(json_extract(e.data, '$.ask'), 5) JOIN decisions d ON d.id = substr(json_extract(e.data, '$.decision'), 10)
    WHERE e.kind = 'decision.applied' AND replace(a.session_id, '-', '') = ? GROUP BY d.id ORDER BY min(e.log_pos)`, [id]);
  const cited = await rows(record, "SELECT e.evidence FROM claims c CROSS JOIN events e ON e.id = c.id WHERE replace(c.session_id, '-', '') = ? AND e.evidence IS NOT NULL ORDER BY c.created, c.id", [id]);
  return [...asks.map(askLink), ...runs.map(runLink), ...applied.map(decisionLink), ...await evidenceLinks(record, hashesIn(cited.map((claim) => claim.evidence)))];
}
async function ofAsk(record: Raw, id: string): Promise<Link[]> {
  const [ask] = await rows(record, 'SELECT session_id FROM asks WHERE id = ?', [id]);
  if (!ask) return [];
  const answered = await rows(record, `SELECT id, state, answer FROM decisions WHERE ask_id = ?
    UNION SELECT d.id, d.state, d.answer FROM events e JOIN decisions d ON d.id = substr(json_extract(e.data, '$.decision'), 10)
    WHERE e.kind = 'decision.applied' AND json_extract(e.data, '$.ask') = ? ORDER BY 1`, [id, `ask:${id}`]);
  return [...await sessionLinks(record, ask.session_id), ...answered.map(decisionLink)];
}
async function ofRun(record: Raw, id: string): Promise<Link[]> {
  const [run] = await rows(record, 'SELECT c.session_id, r.evidence FROM runs r LEFT JOIN claims c ON c.id = r.claim_id WHERE r.id = ?', [id]);
  if (!run) return [];
  return [...await sessionLinks(record, run.session_id), ...await evidenceLinks(record, hashesIn([run.evidence]))];
}
async function ofDecision(record: Raw, id: string): Promise<Link[]> {
  const asks = await rows(record, `SELECT a.id, a.kind, a.status, a.question, a.created FROM asks a JOIN decisions d ON d.ask_id = a.id WHERE d.id = ?
    UNION SELECT a.id, a.kind, a.status, a.question, a.created FROM events e JOIN asks a ON a.id = substr(json_extract(e.data, '$.ask'), 5)
    WHERE e.kind = 'decision.applied' AND json_extract(e.data, '$.decision') = ? ORDER BY 5, 1`, [id, `decision:${id}`]);
  return asks.map(askLink);
}

export async function linksOf(record: Raw, handle: string): Promise<Link[]> {
  const session = SESSION.exec(handle);
  if (session) return ofSession(record, session[1]!);
  const object = OBJECT.exec(handle);
  if (!object) return [];
  return object[1] === 'ask' ? ofAsk(record, object[2]!) : object[1] === 'run' ? ofRun(record, object[2]!) : ofDecision(record, object[2]!);
}

const labelled = (label: string, value: Value): string[] => (value === null || value === undefined ? [] : [`${label}: ${value}`]);

/** A duration as a sleep is said: hours to a tenth, else minutes or seconds. */
const slept = (ms: number): string => (ms >= 3_600_000 ? `${+(ms / 3_600_000).toFixed(1)} h` : ms >= 60_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 1000)} s`);
/** A run that spanned a sleep of the machine says so (#1520): "paused, the Mac slept 2 h", the sleeps it spanned summed. */
async function paused(record: Raw, run: Row): Promise<string[]> {
  if (typeof run.started !== 'number') return [];
  const sleeps = await rows(record, `SELECT data FROM events WHERE kind = 'machine.slept' AND json_extract(data, '$.to') > ? AND json_extract(data, '$.from') < ?`, [run.started, typeof run.ended === 'number' ? run.ended : Number.MAX_SAFE_INTEGER]);
  const ms = sleeps.reduce((sum, row) => sum + (JSON.parse(String(row.data)) as { slept_ms: number }).slept_ms, 0);
  return ms > 0 ? [`paused, the ${process.platform === 'darwin' ? 'Mac' : 'machine'} slept ${slept(ms)}`] : [];
}

export async function recordText(record: Raw, handle: string): Promise<string | undefined> {
  const object = OBJECT.exec(handle);
  if (object?.[1] === 'ask') {
    const [ask] = await rows(record, 'SELECT kind, status, question, options, answer FROM asks WHERE id = ?', [object[2]!]);
    if (!ask) return undefined;
    const options: unknown = typeof ask.options === 'string' ? JSON.parse(ask.options) : [];
    const labels = Array.isArray(options) ? options.flatMap((option: unknown) => (typeof option === 'object' && option !== null && 'label' in option && typeof option.label === 'string' ? [option.label] : [])) : [];
    return [`${ask.kind} ask, ${ask.status}`, ...labelled('question', ask.question), ...(labels.length ? [`options: ${labels.join(' | ')}`] : []), ...(ask.answer === null ? [] : [`answer: ${answerOf(ask.answer)}`])].join('\n');
  }
  if (object?.[1] === 'run') {
    const [run] = await rows(record, 'SELECT check_id, outcome, tests_run, passed, assertion, expected, actual, step, points_to, started, ended FROM runs WHERE id = ?', [object[2]!]);
    if (!run) return undefined;
    return [`${run.check_id}: ${run.outcome ?? 'not finished'}`, ...(await paused(record, run)), ...(run.tests_run === null ? [] : [`${run.passed ?? 0} of ${run.tests_run} tests passed`]),
      ...labelled('assertion', run.assertion), ...labelled('expected', run.expected), ...labelled('actual', run.actual), ...labelled('step', run.step), ...labelled('points to', run.points_to)].join('\n');
  }
  return undefined;
}
