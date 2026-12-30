import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, arr, isObject, num, obj, run, scenario, show, str, type JsonObject, type JsonValue } from '../138/helpers.ts';
import { expect } from 'vitest';

export { useEvidence } from '../138/helpers.ts';
export { TIMEOUT, useShows } from '../579/helpers.ts';

export const CRITERIA = { missingPart: '#579.a1701d97', killPoints: '#579.2bda73d6' } as const;
export const CLEAN = ['test-seq'];
export const READS_NEIGHBOUR = ['test-seq', 'test-seq-reads-neighbour'];
export const LISTS_FILES = ['test-seq', 'test-seq-lists-files'];
export const JOB = 'test.seq.simulate';
export const FRAMES = 240;
export const FRAME_RATE = [24, 1];
export const PARTS = ['mesh', 'density'];
export const SEED = 579_006;
export const MISSING = { frame: 73, part: 'density' } as const;
export const KILL_POINTS = ['before_first_part', 'after_first_part', 'after_part_240', 'after_last_part', 'after_output_checks', 'after_commit'] as const;
export type KillPoint = (typeof KILL_POINTS)[number];
export const PARTS_WRITTEN: Record<KillPoint, number> = {
  before_first_part: 0, after_first_part: 1, after_part_240: 240, after_last_part: 480, after_output_checks: 480, after_commit: 480,
};

export type Runner = 'on' | 'off';
export interface Played { frame: number; parts: Record<string, string> }
export interface PartFile { frame: number; part: string; path: string }
export interface Committed { entry: string; key: string; frames: number; frame_rate: number[]; parts: string[]; cells: Record<string, string>[]; paths: PartFile[] }
export interface Removal { entry: string; part: string; frame: number }
export interface Ask { id: string; kind: string; entry: string }
export interface Reply { call: string; verdict: string; found: boolean; removed: Removal[]; rebuilt: string[]; frames: Played[]; ask: Ask | null }

const jobCall = (store: string, extra: JsonObject = {}): JsonObject => ({
  call: 'seq_job', job: JOB, store, frames: FRAMES, frame_rate: FRAME_RATE, parts: PARTS, seed: SEED, ...extra,
});
export const readCall = (store: string, key: string, runner: Runner): JsonObject => ({ call: 'seq_read', store, key, runner });
export const checkCall = (store: string, key: string, runner: Runner): JsonObject => ({ call: 'seq_check', store, key, runner });
export const exportCall = (store: string, key: string, runner: Runner, out: string): JsonObject => ({ call: 'seq_export', store, key, runner, out });

const sha256Of = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');

function playedOf(v: JsonValue | undefined, what: string): Played[] {
  return arr(v, what).map((f, i) => {
    const o = obj(f, `${what}[${i}]`);
    const parts = obj(o['parts'], `${what}[${i}].parts`);
    return { frame: num(o['frame'], `${what}[${i}].frame`), parts: Object.fromEntries(Object.entries(parts).map(([k, h]) => [k, str(h, `${what}[${i}].parts.${k}`)])) };
  });
}

function committedOf(reply: JsonObject): Committed {
  expect(reply['outcome'], `the job committed its sequence: ${show(reply, 2000)}`).toBe('committed');
  const t = obj(reply['table'], 'seq_job.table');
  return {
    entry: str(reply['entry'], 'seq_job.entry'), key: str(reply['key'], 'seq_job.key'),
    frames: num(t['frames'], 'table.frames'), frame_rate: arr(t['frame_rate'], 'table.frame_rate').map((n, i) => num(n, `table.frame_rate[${i}]`)),
    parts: arr(t['parts'], 'table.parts').map((p, i) => str(p, `table.parts[${i}]`)),
    cells: arr(t['cells'], 'table.cells').map((c, i) => Object.fromEntries(Object.entries(obj(c, `table.cells[${i}]`)).map(([k, h]) => [k, str(h, `table.cells[${i}].${k}`)]))),
    paths: arr(reply['paths'], 'seq_job.paths').map((p, i) => {
      const o = obj(p, `seq_job.paths[${i}]`);
      return { frame: num(o['frame'], `paths[${i}].frame`), part: str(o['part'], `paths[${i}].part`), path: str(o['path'], `paths[${i}].path`) };
    }),
  };
}

function replyOf(reply: JsonObject, call: string): Reply {
  const a = reply['ask'];
  const ask = isObject(a) ? { id: str(a['id'], `${call}.ask.id`), kind: str(a['kind'], `${call}.ask.kind`), entry: str(a['entry'], `${call}.ask.entry`) } : null;
  return {
    call, verdict: str(reply['verdict'], `${call}.verdict`), found: reply['found'] === true,
    removed: arr(reply['removed'] ?? [], `${call}.removed`).map((r, i) => {
      const o = obj(r, `${call}.removed[${i}]`);
      return { entry: str(o['entry'], `${call}.removed[${i}].entry`), part: str(o['part'], `${call}.removed[${i}].part`), frame: num(o['frame'], `${call}.removed[${i}].frame`) };
    }),
    rebuilt: arr(reply['rebuilt'] ?? [], `${call}.rebuilt`).map((e, i) => str(e, `${call}.rebuilt[${i}]`)),
    frames: playedOf(reply['frames'] ?? [], `${call}.frames`),
    ask,
  };
}

export function writeSequence(bin: string, evidence: string, store: string): Committed {
  const [reply] = run(bin, scenario(evidence, [jobCall(store)]));
  return committedOf(reply!);
}

export function restart(bin: string, evidence: string, calls: JsonObject[]): Reply[] {
  return run(bin, scenario(evidence, calls)).map((r, i) => replyOf(r, str(calls[i]!['call'], 'call')));
}

export function cleanRebuild(bin: string, evidence: string): { committed: Committed; frames: Played[] } {
  const store = join(evidence, 'clean');
  const committed = writeSequence(bin, evidence, store);
  const [read] = restart(bin, evidence, [readCall(store, committed.key, 'on')]);
  expect(read!.verdict, `the clean sequence reads PASS: ${show(read, 2000)}`).toBe('PASS');
  expect(read!.frames.length, 'the clean sequence plays every frame').toBe(FRAMES);
  const at = (f: number): string | undefined => read!.frames.find((p) => p.frame === f)?.parts[MISSING.part];
  expect(at(MISSING.frame - 1), `the clean rebuild plays a different ${MISSING.part} at frames ${MISSING.frame - 1} and ${MISSING.frame}`).not.toBe(at(MISSING.frame));
  return { committed, frames: read!.frames };
}

export function tableFailures(c: Committed): string[] {
  const out: string[] = [];
  if (c.frames !== FRAMES) out.push(`the frame table holds ${c.frames} frames, not ${FRAMES}`);
  if (show(c.frame_rate) !== show(FRAME_RATE)) out.push(`the frame table's rate is ${show(c.frame_rate)}, not ${show(FRAME_RATE)}`);
  if (show(c.parts) !== show(PARTS)) out.push(`the frame table's parts are ${show(c.parts)}, not ${show(PARTS)}`);
  if (c.cells.length !== FRAMES) out.push(`the frame table holds ${c.cells.length} rows of cells, not ${FRAMES}`);
  c.cells.forEach((row, f) => {
    for (const p of PARTS) if (!/^[0-9a-f]{64}$/.test(row[p] ?? '')) out.push(`frame ${f} ${p}'s cell is ${show(row[p])}, not a sha256`);
  });
  if (c.paths.length !== FRAMES * PARTS.length) out.push(`the job wrote ${c.paths.length} part files, not ${FRAMES * PARTS.length}`);
  return out;
}

const isMissing = (p: PartFile): boolean => p.frame === MISSING.frame && p.part === MISSING.part;

export function deleteMissingPart(store: string, c: Committed): string[] {
  const gone = c.paths.find(isMissing);
  if (!gone) return [`the job wrote no file for frame ${MISSING.frame} ${MISSING.part}`];
  rmSync(join(store, gone.path));
  return c.paths.filter((p) => !isMissing(p) && sha256Of(join(store, p.path)) !== c.cells[p.frame]?.[p.part])
    .map((p) => `frame ${p.frame} ${p.part}'s file ${p.path} does not match its cell`);
}

export function playedFailures(where: string, frames: Played[], clean: Played[]): string[] {
  const out: string[] = [];
  if (frames.length !== clean.length) out.push(`${where} played ${frames.length} frames, not ${clean.length}`);
  for (const want of clean) {
    const got = frames.find((p) => p.frame === want.frame);
    for (const part of PARTS) {
      if (got?.parts[part] !== want.parts[part]) out.push(`${where}: frame ${want.frame} ${part} played ${show(got?.parts[part])} where the clean rebuild plays ${want.parts[part]}`);
    }
  }
  return out;
}

export function removalFailures(replies: Reply[], entry: string): string[] {
  const removed = replies.flatMap((r) => r.removed);
  const want: Removal = { entry, part: MISSING.part, frame: MISSING.frame };
  return show(removed) === show([want]) ? [] : [`after the restart the removals named ${show(removed)}, not ${show([want])}`];
}

export function passedBeforeRebuild(replies: Reply[], entry: string): string[] {
  const rebuiltAt = replies.findIndex((r) => r.rebuilt.includes(entry));
  return replies.flatMap((r, i) => (r.call !== 'seq_read' && r.verdict === 'PASS' && (rebuiltAt < 0 || i < rebuiltAt) ? [`${r.call} passed before ${entry} was rebuilt`] : []));
}

export function rebuiltPartFailures(store: string, c: Committed, clean: Committed): string[] {
  const file = c.paths.find(isMissing);
  const want = clean.cells[MISSING.frame]?.[MISSING.part];
  return file && existsSync(join(store, file.path)) && sha256Of(join(store, file.path)) === want
    ? [] : [`after the rebuild frame ${MISSING.frame} ${MISSING.part}'s file does not hold the clean rebuild's ${want}`];
}

export function filesIn(store: string): number {
  return existsSync(store) ? readdirSync(store, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length : 0;
}

function pausedLine(text: string, point: KillPoint): JsonObject | null {
  for (const line of text.split('\n').slice(0, -1)) {
    try {
      const v = JSON.parse(line) as JsonValue;
      if (isObject(v) && v['paused'] === point) return v;
    } catch { continue; }
  }
  return null;
}

export function killWriterAt(bin: string, evidence: string, store: string, point: KillPoint): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ['run'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    let paused: JsonObject | null = null;
    child.stdout.on('data', (d: Buffer) => {
      out += d.toString();
      if (paused) return;
      paused = pausedLine(out, point);
      if (paused) child.kill('SIGKILL');
    });
    child.stderr.on('data', (d: Buffer) => { err += d.toString(); });
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      if (paused && signal === 'SIGKILL') resolve(Number(paused['parts_written']));
      else reject(Error(`the writer ended (${code}, ${signal}) without pausing at ${point}; stdout: ${out.slice(-1500)}; stderr: ${err.slice(-1500)}`));
    });
    child.stdin.end(`${JSON.stringify(scenario(evidence, [jobCall(store, { pause_at: point })]))}\n`);
  });
}

export function afterKillFailures(point: KillPoint, read: Reply, key: string, clean: Played[]): string[] {
  if (point === 'after_commit') {
    const out = read.found && read.verdict === 'PASS' ? [] : [`after the kill ${point} the reader found no whole entry under ${key}: ${show(read, 600)}`];
    return [...out, ...playedFailures(`after the kill ${point}`, read.frames, clean)];
  }
  if (!read.found && read.frames.length === 0) return [];
  return [`after the kill ${point} the reader found ${read.found ? 'an' : 'no'} entry under ${key} and played ${read.frames.length} of ${FRAMES} frames, the first frame it read ${read.frames[0]?.frame ?? 'none'}`];
}
