import { spawnSync } from 'node:child_process';
import { accessSync, constants, copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

const AC5 = 'AC5 #2300.9a94a66f';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const MIB = 1024 * 1024;
const BUILD_TIMEOUT = 7_200_000;
const TIMEOUT = 1_800_000;
const RUSTUP = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  ...process.env,
  NO_COLOR: '1',
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP) ? { PATH: `${RUSTUP}${delimiter}${process.env['PATH'] ?? ''}` } : {}),
};
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));

const FLICKS_PER_MS = 705_600;
const SESSION = 'sess-2300';
const CONTROL = 'initials';
const WINDOW: [number, number] = [1512, 982];
const DOC = (n: number): string => `01JB2300D${String(n).padStart(17, '0')}`;

const graphemes = (s: string): string[] => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)].map((g) => g.segment);
const LETTERS = [
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
  ...Array.from({ length: 0x100 - 0xc0 }, (_, i) => String.fromCodePoint(0xc0 + i)).filter((c) => c !== '×' && c !== '÷'),
  ...Array.from({ length: 4 }, (_, i) => String.fromCodePoint(0x100 + i)),
];
const EXTRA = String.fromCodePoint(0x104);
const GRID: string[] = Array.from({ length: 8 }, (_, r) => LETTERS.slice(r * 16, r * 16 + 16).join(''));
const LONG_ROW = 5;
const LONG: string[] = GRID.map((row, r) => (r === LONG_ROW ? row + EXTRA : row));

function document(n: number, rows?: string[]): JsonObject {
  const id = DOC(n);
  return {
    format: 1, id, profile: 'figure', title: `#2300 ${id}`, description: `The #2300 row-cap acceptance test's document ${n}: one text control.`,
    size: [480, 240], seed: 2300, camera: 'cam', transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [240, 120, 0], view_width: 480 } },
      field: { id: 'field', kind: 'rect@1', name: 'Field', role: 'part', order: 'a1', params: { box: [40, 40, 400, 48], paint: { fill: { role: 'muted' } } } },
    },
    controls: {
      [CONTROL]: { kind: 'text', class: 'document', label: 'Initials', role: 'textbox', text: { max_bytes: 256, lines: 'one' }, ...(rows ? { pad: { rows } } : {}) },
    },
  };
}

let bin = '';
let made = '';
let buildError = '';
const executable = (path: string): boolean => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };
beforeAll(() => {
  const supplied = process.env['DEEP_BIN_DIR'];
  if (supplied !== undefined) {
    bin = join(resolve(supplied), 'deep-show');
    buildError = executable(bin) ? '' : `DEEP_BIN_DIR (${supplied}) holds no deep-show to run`;
    return;
  }
  const r = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, env: CARGO_ENV, encoding: 'utf8', maxBuffer: 256 * MIB });
  if (r.error) { buildError = `BLOCKED: cargo could not run (${r.error.message}); this is not a pass`; return; }
  if (r.status !== 0) {
    buildError = `cargo build --locked --bin deep-show failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|^\s*Compiling|^\s*Finished|Download|^\s*Locking|^\s*Updating/.test(l)).join('\n').slice(-4000)}`;
    return;
  }
  made = mkdtempSync(join(tmpdir(), 'deep-2300-bin-'));
  bin = join(made, 'deep-show');
  copyFileSync(join(targetDir(), 'debug', 'deep-show'), bin);
}, BUILD_TIMEOUT);
afterAll(() => { if (made) rmSync(made, { recursive: true, force: true }); });

function runShow(calls: JsonObject[]): JsonObject[] {
  if (buildError.startsWith('BLOCKED')) throw Error(buildError);
  expect(buildError, 'deep-show is there to run').toBe('');
  const evidence = mkdtempSync(join(tmpdir(), 'deep-2300-ev-'));
  try {
    const docs = calls.map((c) => String(c['doc']));
    const scenario = {
      evidence,
      sessions: { [SESSION]: { thread: 'thread-2300', name: 'Claude Code: pad rows', process: { pid: 4300, start: 1_000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4300, ppid: 1, start: 1_000 }],
      panels: Object.fromEntries(docs.map((_, i) => [`p${i + 1}`, { rect: [0, 0, WINDOW[0], WINDOW[1]] }])),
      docs: Object.fromEntries(docs.map((d, i) => [d, { panel: `p${i + 1}` }])),
      clock: { refresh_hz: 120, lead: 2 * FLICKS_PER_MS, check: FLICKS_PER_MS / 2 },
      display: WINDOW,
      calls: calls.map((c, i) => ({ ...c, at: (i + 1) * FLICKS_PER_MS })),
    };
    const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
    const stdout = r.stdout ?? '';
    expect(r.status, `deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
    const lines = stdout.split('\n').filter((l) => l !== '');
    expect(lines.length, 'deep-show run answers one line').toBe(1);
    const answer = JSON.parse(lines[0]!) as JsonObject;
    expect(answer['ok'], `deep-show run answers ok: ${JSON.stringify(answer).slice(0, 1500)}`).toBe(true);
    const replies = answer['replies'] as JsonObject[];
    expect(replies.length, 'one reply per call').toBe(calls.length);
    return replies;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

const present = (n: number, rows?: string[]): JsonObject => ({ call: 'deep_show', session: SESSION, doc: DOC(n), document: document(n, rows), include: ['issues'] });
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
function errorsOf(reply: JsonObject): JsonObject[] {
  const list = Array.isArray(reply['issues']) ? reply['issues'] : [];
  return list.filter(isObject).map((i) => (isObject(i['actual']) ? { ...(i['actual'] as JsonObject), ...i } : i)).filter((i) => i['severity'] === 'error');
}
const keyOf = (issue: JsonObject): string => `${String(issue['code'])} ${String(issue['path'])}`;
const segments = (issue: JsonObject): string[] => (typeof issue['path'] === 'string' ? issue['path'].split('/') : []);
function namesControl(issue: JsonObject): boolean {
  const ids = Array.isArray(issue['ids']) ? issue['ids'] : [];
  return ids.includes(CONTROL) || issue['control'] === CONTROL || segments(issue).includes(CONTROL);
}
function namesRow(issue: JsonObject): boolean {
  const path = segments(issue);
  const at = path.indexOf('rows');
  if (at >= 0 && path[at + 1] === String(LONG_ROW)) return true;
  if (issue['row'] === LONG_ROW || issue['row'] === LONG[LONG_ROW]) return true;
  const text = JSON.stringify(issue);
  return text.includes(LONG[LONG_ROW]!) && GRID.every((row, r) => r === LONG_ROW || !text.includes(row));
}
const brief = (v: unknown): string => JSON.stringify(v)?.slice(0, 2500) ?? String(v);

describe(`${AC5} a pad's rows hold at most 16 graphemes, checked at check`, () => {
  it(`${AC5} a pad with a 17-grapheme row is refused at check, naming the control and the row`, () => {
    expect(GRID.map((row) => graphemes(row).length), 'the fixture: 8 rows of 16 graphemes').toEqual(Array(8).fill(16));
    expect(new Set(GRID.flatMap(graphemes)).size, 'the fixture: 128 distinct graphemes').toBe(128);
    expect(graphemes(LONG[LONG_ROW]!).length, 'the fixture: row 5 of the long pad holds 17 graphemes').toBe(17);

    const [plain, sixteen, seventeen] = runShow([present(1), present(2, GRID), present(3, LONG)]);

    expect(plain!['outcome'], `the text control with no pad is presented: ${brief(plain!['issues'] ?? plain)}`).toBe('presented');
    expect(errorsOf(plain!), 'the text control with no pad has no error').toEqual([]);

    expect(sixteen!['outcome'], `the control with a pad of 8 rows of 16 graphemes passes the check and is presented: ${brief(sixteen!['issues'] ?? sixteen)}`).toBe('presented');
    expect(errorsOf(sixteen!), 'the control with a pad of 8 rows of 16 graphemes has no error').toEqual([]);

    expect(seventeen!['outcome'], `the same pad with row ${LONG_ROW} at 17 graphemes is refused at check: ${brief(seventeen!['issues'] ?? seventeen)}`).not.toBe('presented');
    const before = new Set(errorsOf(sixteen!).map(keyOf));
    const raised = errorsOf(seventeen!).filter((i) => !before.has(keyOf(i)));
    expect(raised.length, `the 17-grapheme row raises an error the 16-grapheme pad doesn't; errors: ${brief(errorsOf(seventeen!))}`).toBeGreaterThan(0);
    expect(raised.filter(namesControl).map(keyOf), `an error the 17-grapheme row raises names the control ${CONTROL}; raised: ${brief(raised)}`).not.toEqual([]);
    expect(raised.filter((i) => namesControl(i) && namesRow(i)).map(keyOf), `an error the 17-grapheme row raises names the control ${CONTROL} and the row (index ${LONG_ROW}, ${JSON.stringify(LONG[LONG_ROW])}); raised: ${brief(raised)}`).not.toEqual([]);
  }, BUILD_TIMEOUT);
});
