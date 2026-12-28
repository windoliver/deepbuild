import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, realpathSync, rmSync, statSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CRITERIA = { bytes: '#2645.b383ad27', memory: '#2645.027eeba7' };
export const MB = 1024 * 1024;
export const TRANSCRIPT_BYTES = 100 * MB;
export const MOST_BYTES_READ = 2 * MB;
export const MOST_RISE = 16 * MB;

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const PROBE = fileURLToPath(new URL('./probe.mjs', import.meta.url));
const OPEN_ITEMS = join(REPO, 'packages', 'hub', 'dist', 'open-items.js');
const FACTS = join(REPO, 'adapters', 'claude-code.facts.json');

export const NEWEST_TODOS = [
  { content: 'Wire the reader to the hub', status: 'in_progress', activeForm: 'Wiring the reader to the hub' },
  { content: 'Write the release note', status: 'pending', activeForm: 'Writing the release note' },
  { content: 'Read the issue', status: 'completed', activeForm: 'Reading the issue' },
];
export const NEWEST_OPEN = [
  'the agent\'s task list leaves "Wire the reader to the hub" in progress',
  'the agent\'s task list leaves "Write the release note" pending',
];
const OLDER_TODOS = (n: number) => [
  { content: `Older plan step ${n} that a later list replaced`, status: 'pending', activeForm: `Planning step ${n}` },
  { content: `Older review ${n} still open then`, status: 'in_progress', activeForm: `Reviewing ${n}` },
];

const SESSION = '5b0c7f7e-2645-4688-9b38-3f0a1c2d4e5f';
let uuid = 0;
const nextUuid = () => `00000000-0000-4000-8000-${String(++uuid).padStart(12, '0')}`;
const entry = (type: 'user' | 'assistant', content: unknown[]) => `${JSON.stringify({ parentUuid: null, isSidechain: false, userType: 'external', cwd: '~/work', sessionId: SESSION, version: '2.1.142', type, message: { role: type, content }, uuid: nextUuid(), timestamp: '2026-12-10T12:00:00.000Z' })}\n`;
const todoCall = (todos: unknown[]) => entry('assistant', [{ type: 'text', text: 'Updating the list.' }, { type: 'tool_use', id: `toolu_${String(uuid).padStart(8, '0')}`, name: 'TodoWrite', input: { todos } }]);
const toolResult = (k: number) => entry('user', [{ type: 'tool_result', tool_use_id: `toolu_${k}`, content: `${'Läuft → read src/reader.ts line by line — “ok” · '.repeat(80)}${k}` }]);
const mention = (k: number) => entry('assistant', [{ type: 'text', text: `The TodoWrite list stays as it was at step ${k} → no change.` }]);

export function writeTranscript(path: string, size = TRANSCRIPT_BYTES, newestFromEnd = 600 * 1024): void {
  const fd = openSync(path, 'w');
  let written = 0;
  const put = (line: string) => { written += writeSync(fd, line); };
  let k = 0;
  let olderAt = [MB, 30 * MB, 70 * MB];
  let newestDone = false;
  while (written < size) {
    if (olderAt.length && written >= olderAt[0]!) { put(todoCall(OLDER_TODOS(olderAt.length))); olderAt = olderAt.slice(1); continue; }
    if (!newestDone && written >= size - newestFromEnd) { put(todoCall(NEWEST_TODOS)); newestDone = true; continue; }
    put(k % 97 === 0 ? mention(k) : toolResult(k));
    k++;
  }
  closeSync(fd);
  if (!newestDone) throw Error('the newest TodoWrite call was not written');
}

export interface Fixture { dir: string; transcript: string; size: number }
export function makeFixture(): Fixture {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-2645-b-')));
  const transcript = join(dir, 'transcript.jsonl');
  writeTranscript(transcript);
  return { dir, transcript, size: statSync(transcript).size };
}
export const dropFixture = (f: Fixture | undefined): void => { if (f) rmSync(f.dir, { recursive: true, force: true }); };

export interface Claimed { bytes: number; opened: string[]; rise: number; before: number; peak: number }
const UNSET = /^(?:DEEP_|NODE_TEST_CONTEXT$|NODE_OPTIONS$|VITEST)/;
export function claim(transcript: string): Claimed {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !UNSET.test(name)));
  // deadline: one claim on a 100 MB transcript in a fresh process; the merge base's whole read takes seconds, not minutes
  const run = spawnSync(process.execPath, ['--expose-gc', PROBE, transcript, OPEN_ITEMS, FACTS], { cwd: REPO, env, encoding: 'utf8', timeout: 180_000, maxBuffer: 16 * MB });
  if (run.status !== 0) throw Error(`the claim's process exited ${run.status} (${run.signal ?? 'no signal'}):\n${run.stdout}\n${run.stderr}`);
  const out = JSON.parse(run.stdout) as Claimed & { blocked?: string };
  if (out.blocked) throw Error(`BLOCKED: ${out.blocked}`);
  return out;
}

export const inMb = (bytes: number): string => `${(bytes / MB).toFixed(2)} MB (${bytes} bytes)`;
