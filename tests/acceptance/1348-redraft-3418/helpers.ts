import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const WORD_LIST = join(REPO, 'contracts/plain-words.json');
export const LANE = 'plain words';

export const AC1 = 'AC1 #1348.d4f7c3ae';
export const AC2 = 'AC2 #1348.51e3c238';
export const AC3 = 'AC3 #1348.97af66a9';
export const AC4 = 'AC4 #1348.bf9fc2cc';

export const PR_LINE = 'PR #12 is ready for review';
export const TRACE = readFileSync(fileURLToPath(new URL('../1348/fixtures/trace.txt', import.meta.url)), 'utf8').trimEnd();
export const TRACE_LINES = TRACE.split('\n').map((line) => line.trim()).filter(Boolean);
export const TRACE_PIECES = ['TypeError', 'Cannot read properties', 'sumCart', 'applyDiscount', '/srv/shop', 'cart.ts', 'discount.ts', ':41:17', ':12:5'];
export const FAILED_TASK = 'Cart totals';

export const PLAIN = ['card', 'page', 'notification', 'end_notice', 'deep'] as const;
export const FOUR = ['card', 'page', 'notification', 'end_notice'] as const;
export const EXPECTED: Record<string, string> = { issue: 'task', landed: 'added to the project', verdict: 'result', session: 'agent at work' };
export const NAMED = ['issue', 'PR', 'commit', 'branch', 'landed', 'verdict', 'session', 'repo'];

export const isPlain = (surface: string): boolean => (PLAIN as readonly string[]).includes(surface);

export function words(): Record<string, string> {
  if (!existsSync(WORD_LIST)) throw Error(`BLOCKED: no word list at ${WORD_LIST}`);
  const read = JSON.parse(readFileSync(WORD_LIST, 'utf8')) as { words?: unknown };
  const list = read.words;
  if (typeof list !== 'object' || list === null || Array.isArray(list)) throw Error(`${WORD_LIST}: "words" is not an object of internal word to plain word`);
  for (const [word, plain] of Object.entries(list)) {
    if (typeof plain !== 'string' || !plain.trim()) throw Error(`${WORD_LIST}: "${word}" has no plain word`);
  }
  const map = list as Record<string, string>;
  const missing = NAMED.filter((word) => !(word in map));
  if (missing.length) throw Error(`${WORD_LIST} maps none of: ${missing.join(', ')}`);
  for (const [word, plain] of Object.entries(EXPECTED)) {
    if (map[word] !== plain) throw Error(`${WORD_LIST} maps "${word}" to ${JSON.stringify(map[word])}, not "${plain}"`);
  }
  return map;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function listedIn(text: string, list: Record<string, string>): string[] {
  return Object.keys(list).filter((word) => new RegExp(`(?<![A-Za-z0-9])${escape(word)}(?:s|es)?(?![A-Za-z0-9])`, 'i').test(text));
}

export type Shown = { surface: string; text: string; row?: string };
export type Row = { id: string; problem: null | { happened: string; next: string } };
export type Dump = { shown: Shown[]; rows: Row[] };
export type LaneRun = { status: number; output: string; dump: Dump };

function readDump(path: string): Dump {
  if (!existsSync(path)) throw Error(`the lane wrote no dump at $DEEP_PLAIN_WORDS_DUMP (${path})`);
  const dump = JSON.parse(readFileSync(path, 'utf8')) as Partial<Dump>;
  if (!Array.isArray(dump.shown)) throw Error('the dump has no "shown" list');
  if (!Array.isArray(dump.rows)) throw Error('the dump has no "rows" list');
  for (const item of dump.shown) {
    if (typeof item?.surface !== 'string' || typeof item.text !== 'string') throw Error(`a shown string without a surface or text: ${JSON.stringify(item)}`);
    if ('row' in item && typeof item.row !== 'string') throw Error(`a shown string whose row is not an id: ${JSON.stringify(item)}`);
  }
  for (const row of dump.rows) {
    if (typeof row?.id !== 'string') throw Error(`a row without an id: ${JSON.stringify(row)}`);
    const problem = row.problem;
    if (problem !== null && (typeof problem?.happened !== 'string' || typeof problem.next !== 'string')) throw Error(`row ${row.id}: problem is neither null nor {happened, next}`);
  }
  return dump as Dump;
}

type Lane = { name: string; commands: string[][] };

export async function lane(plant?: string): Promise<LaneRun> {
  const lanes = (await import(pathToFileURL(join(REPO, 'scripts/lanes.mjs')).href)) as { checks?: Lane[] };
  const found = lanes.checks?.find((entry) => entry.name === LANE);
  if (!found) throw Error(`BLOCKED: scripts/lanes.mjs lists no lane named "${LANE}" in checks`);
  if (!found.commands.length) throw Error(`BLOCKED: the "${LANE}" lane runs no command`);
  const dir = mkdtempSync(join(tmpdir(), 'dp1348-'));
  const dumpPath = join(dir, 'dump.json');
  const env: NodeJS.ProcessEnv = { ...process.env, DEEP_PLAIN_WORDS_DUMP: dumpPath };
  delete env.DEEP_HUB_PLANT;
  if (plant) env.DEEP_HUB_PLANT = plant;
  let status = 0;
  let output = '';
  try {
    for (const [command, ...args] of found.commands) {
      const run = spawnSync(command!, args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 40 * 60_000 });
      if (run.error) throw Error(`BLOCKED: the "${LANE}" lane's command ${command} ${args.join(' ')} did not run: ${run.error.message}`);
      output += `${run.stdout ?? ''}\n${run.stderr ?? ''}\n`;
      if (status === 0 && run.status !== 0) status = run.status ?? 1;
    }
    return { status, output, dump: readDump(dumpPath) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function rowShowing(dump: Dump, text: string): { row: Row; strings: string[] } {
  const id = dump.shown.find((item) => item.surface === 'page' && item.row !== undefined && item.text.includes(text))?.row;
  if (id === undefined) throw Error(`no page row shows "${text}"`);
  const row = dump.rows.find((entry) => entry.id === id);
  if (!row) throw Error(`the page shows "${text}" in row ${id}, which "rows" doesn't list`);
  return { row, strings: dump.shown.filter((item) => item.surface === 'page' && item.row === id).map((item) => item.text) };
}

export const tail = (output: string, lines = 40): string => output.trim().split('\n').slice(-lines).join('\n');
