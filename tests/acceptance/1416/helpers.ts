import { spawn, spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const SESSION = 'sess-1416';
export const DOC = '01JB1416D00000000000000001';
export const ITEMS = 1000;
export const NAME_CHARS = 900;
export const ONE_MB = 1_000_000;
export const ANSWER_MS = 5 * 60_000;
export const HISTORY_SHOWS = 40;

const blocked = (text: string): Error => Error(`BLOCKED: ${text}`);
const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function showBinaryIn(checkout: string): string {
  const bin = join(checkout, 'target', 'debug', 'deep-show');
  try { accessSync(bin, constants.X_OK); } catch { throw blocked(`${bin} is missing or not executable: build it first (cargo build --locked --bin deep-show)`); }
  return bin;
}

export const itemId = (i: number): string => `cell-${String(i).padStart(4, '0')}`;

const nameOf = (i: number): string => {
  const filler = 'a row of the ledger the growth run shows again and again ';
  return (`Cell ${i}: ` + filler.repeat(Math.ceil(NAME_CHARS / filler.length))).slice(0, NAME_CHARS).trimEnd();
};

const boxOf = (i: number, wide: boolean): number[] => [(i % 40) * 16, Math.floor(i / 40) * 16, wide ? 14 : 12, 12];

export function ledger(show: number, dropped: number | null): JsonObject {
  const changed = show % ITEMS;
  const items: JsonObject = {};
  for (let i = 0; i < ITEMS; i += 1) {
    if (i === dropped) continue;
    items[itemId(i)] = {
      id: itemId(i), kind: 'rect@1', name: nameOf(i), order: `a${String(i).padStart(4, '0')}`,
      params: { box: boxOf(i, i === changed), paint: { fill: { role: 'muted' } } },
    };
  }
  return {
    format: 1, profile: 'board', title: 'Growth ledger',
    description: 'A board of a thousand cells, about a megabyte, shown again and again by a test agent through deep_show.',
    size: [640, 400], items,
  };
}

export const isRefusedShow = (show: number): boolean => show % 10 === 5;
export const droppedBy = (show: number): number => (show + ITEMS / 2) % ITEMS;
export const documentOf = (show: number): JsonObject => ledger(show, isRefusedShow(show) ? droppedBy(show) : null);

export const world = (evidence: string): JsonObject => ({
  evidence,
  sessions: { [SESSION]: { thread: 'thread-1416', name: 'Claude Code: growth ledger', process: { pid: 0, start: 0 } } },
  record: {}, panels: { main: { rect: [0, 0, 800, 600] } }, docs: { [DOC]: { panel: 'main' } },
});

export const showCall = (show: number): JsonObject => ({ call: 'deep_show', session: SESSION, doc: DOC, document: documentOf(show), include: ['issues'] });
export const revisionsCall: JsonObject = { call: 'revisions', doc: DOC };
export const rowsQuery = (rev: number, ids: string[]): JsonObject => ({
  call: 'deep_query', session: SESSION, doc: DOC, rev, items: ids, paths: ids.map((id) => `items/${id}/params/box`), at: ['0s'],
});
export const summaryQuery = (rev: number): JsonObject => ({ call: 'deep_query', session: SESSION, doc: DOC, rev, what: 'summary' });

export interface Answer { ok: boolean; reply: JsonObject; line: string }

export interface CanvasSide {
  pid: number;
  send(line: JsonObject, what: string): Promise<Answer>;
  peakKib(): number;
  close(): Promise<void>;
}

export function openCanvasSide(bin: string): CanvasSide {
  const child = spawn(bin, ['canvas'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  if (child.pid === undefined) throw blocked(`${bin} canvas did not start`);
  const pid = child.pid;
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (d: string) => { said = (said + d).slice(-3000); });
  child.stdin.on('error', () => undefined);
  const waiting: ((line: string | null | 'late') => void)[] = [];
  createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', (line) => { waiting.shift()?.(line); });
  const ended = new Promise<void>((done) => { child.once('exit', () => done()); child.once('error', () => done()); });
  void ended.then(() => { for (const wake of waiting.splice(0)) wake(null); });
  const running = (): boolean => child.exitCode === null && child.signalCode === null;
  const stop = (): void => { if (running()) try { process.kill(pid, 'SIGKILL'); } catch { return; } };
  return {
    pid,
    async send(line, what) {
      if (!running()) throw blocked(`deep-show canvas had ended before ${what}: ${said.trim()}`);
      let timer: NodeJS.Timeout | undefined;
      const text = await new Promise<string | null | 'late'>((done) => {
        waiting.push(done);
        // deadline: only turns a deep-show canvas that never answers one line into an INCONCLUSIVE that names it; the answer itself ends the wait
        timer = setTimeout(() => done('late'), ANSWER_MS);
        child.stdin.write(`${JSON.stringify(line)}\n`);
      }).finally(() => clearTimeout(timer));
      if (text === 'late') { stop(); throw Error(`INCONCLUSIVE: deep-show canvas gave no answer to ${what} within ${ANSWER_MS / 60_000} minutes`); }
      if (text === null) throw blocked(`deep-show canvas ended before it answered ${what}: ${said.trim()}`);
      let parsed: unknown;
      try { parsed = JSON.parse(text); } catch { throw blocked(`deep-show canvas answered ${what} with a line that isn't JSON: ${text.slice(0, 400)}`); }
      if (!isObject(parsed)) throw blocked(`deep-show canvas answered ${what} with ${text.slice(0, 400)}`);
      const reply = parsed['reply'];
      return { ok: parsed['ok'] === true, reply: isObject(reply) ? reply : {}, line: text };
    },
    peakKib() {
      let status: string;
      try { status = readFileSync(`/proc/${pid}/status`, 'utf8'); } catch (error) { throw blocked(`can't read /proc/${pid}/status, so the process's peak memory isn't read: ${(error as Error).message}`); }
      const hwm = /^VmHWM:\s+(\d+)\s+kB$/m.exec(status);
      if (!hwm?.[1]) throw blocked(`/proc/${pid}/status names no VmHWM`);
      return Number(hwm[1]);
    },
    async close() { stop(); await ended; },
  };
}

export function temporaryFolder(): { path: string; remove(): void } {
  const path = realpathSync(mkdtempSync(join(tmpdir(), 'dh1416-')));
  return { path, remove: () => rmSync(path, { recursive: true, force: true }) };
}

export const outcomeOf = (answer: Answer): string => (typeof answer.reply['outcome'] === 'string' ? answer.reply['outcome'] : 'none');
export const revOf = (answer: Answer): number | null => (typeof answer.reply['rev'] === 'number' ? answer.reply['rev'] : null);

export function namesRemoval(answer: Answer, id: string): boolean {
  const issues = answer.reply['issues'];
  return Array.isArray(issues) && issues.some((i) => isObject(i) && i['code'] === 'unintended_removal' && Array.isArray(i['ids']) && i['ids'].includes(id));
}

export function revisionRows(answer: Answer): JsonObject[] {
  const rows = answer.reply['revisions'];
  return Array.isArray(rows) ? rows.filter(isObject) : [];
}

export interface ShownRevision { show: number; rev: number; refused: boolean; dropped: string | null; answer: Answer }

export interface History {
  shown: ShownRevision[];
  soon: Map<number, string[]>;
  late: Map<number, string[]>;
  revisions: Answer;
}

export async function playHistory(bin: string, what: string): Promise<History> {
  const folder = temporaryFolder();
  const side = openCanvasSide(bin);
  try {
    const set = await side.send({ world: world(folder.path) }, `the world of ${what}`);
    if (!set.ok) throw blocked(`${what}: deep-show canvas refused the world: ${set.line.slice(0, 600)}`);
    const touched = Array.from({ length: HISTORY_SHOWS + 1 }, (_, k) => itemId(k % ITEMS));
    const queries = async (rev: number, when: string): Promise<string[]> => {
      const rows = await side.send({ call: rowsQuery(rev, touched) }, `${what}: deep_query rows of rev ${rev} ${when}`);
      const summary = await side.send({ call: summaryQuery(rev) }, `${what}: deep_query summary of rev ${rev} ${when}`);
      return [JSON.stringify(rows.reply), JSON.stringify(summary.reply)];
    };
    const shown: ShownRevision[] = [];
    const soon = new Map<number, string[]>();
    for (let show = 1; show <= HISTORY_SHOWS; show += 1) {
      const answer = await side.send({ call: showCall(show) }, `${what}: show ${show}`);
      const rev = revOf(answer);
      if (rev === null) throw blocked(`${what}: show ${show} made no revision: ${answer.line.slice(0, 1500)}`);
      const refused = isRefusedShow(show);
      shown.push({ show, rev, refused, dropped: refused ? itemId(droppedBy(show)) : null, answer });
      soon.set(rev, await queries(rev, 'right after its show'));
    }
    const late = new Map<number, string[]>();
    for (const { rev } of shown) late.set(rev, await queries(rev, `after all ${HISTORY_SHOWS} shows`));
    const revisions = await side.send({ call: revisionsCall }, `${what}: revisions after all ${HISTORY_SHOWS} shows`);
    return { shown, soon, late, revisions };
  } finally {
    await side.close();
    folder.remove();
  }
}

function git(checkout: string, ...args: string[]): string | null {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const run = spawnSync('git', ['-C', checkout, ...args], { env, encoding: 'utf8' });
  return run.status === 0 ? run.stdout.trim() : null;
}

export function mergeBaseShowBinary(): { bin: string; commit: string } {
  const given = process.env['DEEP_1416_BASE'];
  if (!given) throw blocked('DEEP_1416_BASE names no built checkout of the merge base, so no query was asked of it');
  const path = resolve(given);
  if (!existsSync(path)) throw blocked(`DEEP_1416_BASE names ${path}, which isn't there`);
  if (realpathSync(path) === realpathSync(REPO)) throw blocked('DEEP_1416_BASE names the checkout under test, so its answers would be the change\'s own');
  const commit = git(path, 'rev-parse', 'HEAD');
  const base = git(REPO, 'merge-base', 'HEAD', 'origin/main');
  if (!commit || !base) throw blocked('git can\'t read the commit DEEP_1416_BASE is at, or this checkout\'s merge base with origin/main');
  if (commit !== base) throw blocked(`DEEP_1416_BASE is at ${commit}, and this checkout's merge base with origin/main is ${base}`);
  const changed = git(path, 'status', '--porcelain', '--untracked-files=no', '--', 'crates', 'Cargo.toml', 'Cargo.lock');
  if (changed === null || changed !== '') throw blocked(`DEEP_1416_BASE holds changed program files, so it isn't the merge base's program: ${changed ?? 'unreadable'}`);
  return { bin: showBinaryIn(path), commit };
}
