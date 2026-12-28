import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { filesOf, type Box, type Sprite } from './fixtures.ts';

export type Json = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const SPRITES_TOOL = join(REPO, 'packages', 'jobs', 'import', 'sprites', 'sprites.mjs');
export const PLANT_ENV = 'DEEP_2377_PLANT';
export const TIMEOUT = 600_000;
export const AC = {
  1: 'AC1 #2377.a77a4f0a',
  2: 'AC2 #2377.94525d15',
  3: 'AC3 #2377.cf09a3ef',
  4: 'AC4 #2377.4fdd9f8f',
  5: 'AC5 #2377.a73be481',
  6: 'AC6 #2377.380340e5',
} as const;

export type Plant = 'ignores_direction' | 'ping_pong_pass_is_round_trip' | 'keeps_first_box' | 'pivot_from_frame_corner' | 'drops_centers' | 'sheet_reads_no_slices';

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const shown = (v: unknown, n = 600): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

function envWithPlant(plant?: Plant): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') || /^DEEP_\d+_PLANT$/.test(k)) delete env[k];
  if (plant) env[PLANT_ENV] = plant;
  return env;
}

export interface Ran { what: string; outputs: Record<string, Buffer>; refused: string | null }
export type Form = 'file' | 'sheet';

export function importSprite(s: Sprite, form: Form, plant?: Plant): Ran {
  const f = filesOf(s);
  const inputs = form === 'file' ? { file: f.file.toString('base64') } : { file: f.sheet.toString('base64'), image: [f.image.toString('base64')] };
  const what = `the sprite import of ${s.name}.${form === 'file' ? 'aseprite' : 'json with its sheet'}${plant ? ` planted ${plant}` : ''}`;
  expect(existsSync(SPRITES_TOOL), `the tool ${relative(REPO, SPRITES_TOOL)} exists`).toBe(true);
  const r = spawnSync(process.execPath, [SPRITES_TOOL], {
    cwd: dirname(SPRITES_TOOL), input: `${JSON.stringify({ params: { from: 'sprites' }, inputs })}\n`, encoding: 'utf8', maxBuffer: 1 << 28, env: envWithPlant(plant), timeout: 300_000, killSignal: 'SIGKILL',
  });
  expect(r.status, `${what} exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  let answer: Json = {};
  try { answer = JSON.parse((r.stdout ?? '').trim().split('\n').pop() || '{}') as Json; } catch (e) { expect.fail(`${what} answers one JSON line: ${message(e)}: ${(r.stdout ?? '').slice(0, 600)}`); }
  const outputs = Object.fromEntries(Object.entries((answer['outputs'] ?? {}) as Record<string, string>).map(([n, b]) => [n, Buffer.from(b, 'base64')]));
  const refused = typeof answer['refused'] === 'string' ? answer['refused'] : null;
  expect(refused, `${what} isn't refused`).toBeNull();
  return { what, outputs, refused };
}

export function jsonOutput(ran: Ran, name: string): Json | string {
  const bytes = ran.outputs[name];
  if (!bytes) return `${ran.what} wrote no output ${name}; it wrote ${Object.keys(ran.outputs).join(', ') || 'nothing'}`;
  try { return JSON.parse(bytes.toString('utf8')) as Json; } catch (e) { return `${ran.what}'s output ${name} isn't JSON: ${message(e)}`; }
}

export const issueFrames = (frames: number[]): string => frames.map((f) => f + 1).join(' ');

export interface Play { frames: number[]; ms: number[] }
export function playOf(clips: Json | string, tag: string): Play | string {
  if (typeof clips === 'string') return clips;
  const clip = clips[tag];
  if (!Array.isArray(clip)) return `clip ${tag}: the clips hold no clip named ${tag}; they hold ${Object.keys(clips).join(', ') || 'none'}`;
  return { frames: clip.map((c: Json) => Number(c?.['frame'])), ms: clip.map((c: Json) => Number(c?.['ms'])) };
}

export interface WantClip { frames: number[]; durations: number[] }
export function orderProblems(clips: Json | string, want: Record<string, WantClip>): string[] {
  const out: string[] = [];
  for (const [tag, w] of Object.entries(want)) {
    const got = playOf(clips, tag);
    if (typeof got === 'string') { out.push(got.startsWith('clip ') ? got : `clip ${tag}: ${got}`); continue; }
    const ms = w.frames.map((f) => w.durations[f]!);
    if (got.frames.join() !== w.frames.join()) out.push(`clip ${tag} plays frames ${issueFrames(got.frames)} (${got.frames.length} frames, ${sum(got.ms)} ms), where the file's tag plays ${issueFrames(w.frames)} (${w.frames.length} frames, ${sum(ms)} ms)`);
    else if (got.ms.join() !== ms.join()) out.push(`clip ${tag} shows its frames for ${got.ms.join(', ')} ms, where the file gives ${ms.join(', ')} ms`);
  }
  return out;
}

export const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

export function playsProblems(plays: Json | string, want: Record<string, { loop: boolean; ms: number }>): string[] {
  if (typeof plays === 'string') return [plays];
  const out: string[] = [];
  for (const [tag, w] of Object.entries(want)) {
    const got = plays[tag];
    if (!got || typeof got !== 'object') { out.push(`plays ${tag}: no entry for the clip ${tag}; plays holds ${Object.keys(plays).join(', ') || 'none'}`); continue; }
    if (got['loop'] !== w.loop) out.push(`plays ${tag}: loop is ${shown(got['loop'])}, where the clip ${w.loop ? 'loops' : 'ends'}`);
    if (got['ms'] !== w.ms) out.push(`plays ${tag}: ms is ${shown(got['ms'])}, where the clip's length is ${w.ms} ms`);
  }
  return out;
}

export const COLUMNS = ['slice', 'frame', 'x', 'y', 'w', 'h', 'left', 'top', 'right', 'bottom'] as const;
export type Row = string[];

export function slicesTable(ran: Ran): Row[] | string {
  const bytes = ran.outputs['slices'];
  if (!bytes) return `${ran.what} wrote no slices table (output slices); it wrote ${Object.keys(ran.outputs).join(', ') || 'nothing'}`;
  const lines = bytes.toString('utf8').replace(/\r\n/g, '\n').split('\n').filter((l) => l !== '');
  const cells = (l: string): string[] => l.split(',').map((c) => c.replace(/^"(.*)"$/, '$1'));
  const header = cells(lines[0] ?? '');
  if (header.join() !== COLUMNS.join()) return `${ran.what}'s slices table has the header ${header.join(',')}, not ${COLUMNS.join(',')}`;
  return lines.slice(1).map(cells);
}

export const rowText = (r: Row): string => r.join(',');
export const rowName = (r: Row): string => `${r[0]} at frame ${Number(r[1]) + 1} (frame.${r[1]})`;
const keyOf = (r: Row): string => `${r[0]}#${r[1]}`;

export function expectedRows(s: Sprite): Row[] {
  const rows: Row[] = [];
  for (const sl of s.slices) {
    for (let f = 0; f < s.durations.length; f++) {
      const key = [...sl.keys].reverse().find((k) => k.frame <= f);
      if (!key || key.box.w === 0) continue;
      const b: Box = key.box;
      const c = key.center;
      const nine = c ? [c.x, c.y, b.w - c.x - c.w, b.h - c.y - c.h].map(String) : ['', '', '', ''];
      rows.push([sl.name, String(f), String(b.x), String(b.y), String(b.w), String(b.h), ...nine]);
    }
  }
  return rows;
}

export function rowProblems(table: Row[] | string, want: Row[], only?: string[]): string[] {
  if (typeof table === 'string') return [table];
  const mine = (r: Row): boolean => !only || only.includes(r[0]!);
  const got = new Map<string, Row[]>();
  for (const r of table.filter(mine)) got.set(keyOf(r), [...(got.get(keyOf(r)) ?? []), r]);
  const wanted = new Set(want.map(keyOf));
  const out: string[] = [];
  for (const w of want.filter(mine)) {
    const g = got.get(keyOf(w)) ?? [];
    if (g.length === 0) out.push(`slice ${rowName(w)}: no row, where the file gives ${rowText(w)}`);
    else if (g.length > 1) out.push(`slice ${rowName(w)}: ${g.length} rows, where the file gives one`);
    else if (rowText(g[0]!) !== rowText(w)) out.push(`slice ${rowName(w)}: the row is ${rowText(g[0]!)}, where the file gives ${rowText(w)}`);
  }
  for (const r of table.filter(mine)) if (!wanted.has(keyOf(r))) out.push(`slice ${rowName(r)}: a row ${rowText(r)}, where the file gives the slice no box on that frame`);
  return out;
}

export function firstMissingRow(reference: Row[] | string, other: Row[] | string, from: string): string[] {
  if (typeof reference === 'string') return [`the layered file's table can't be read: ${reference}`];
  const theirs = new Set((typeof other === 'string' ? [] : other).map(rowText));
  const missing = reference.filter((r) => !theirs.has(rowText(r)));
  const extra = (typeof other === 'string' ? [] : other).filter((r) => !reference.some((x) => rowText(x) === rowText(r)));
  const out: string[] = [];
  if (missing.length) out.push(`${from} lacks ${missing.length} of the layered file's ${reference.length} rows, the first ${rowText(missing[0]!)} (slice ${rowName(missing[0]!)})${typeof other === 'string' ? `: ${other}` : ''}`);
  if (extra.length) out.push(`${from} holds ${extra.length} rows the layered file's table doesn't, the first ${rowText(extra[0]!)}`);
  return out;
}

export function anchorProblems(anchors: Json | string, frames: number, slice: string, want: [number, number]): string[] {
  if (typeof anchors === 'string') return [anchors];
  const out: string[] = [];
  for (let f = 0; f < frames; f++) {
    const got = anchors[`frame.${f}`]?.[slice];
    if (!Array.isArray(got) || got.length !== 2 || got[0] !== want[0] || got[1] !== want[1]) out.push(`anchor ${slice} on frame.${f} is ${shown(got)}, where the slice's pivot puts it at (${want[0]}, ${want[1]})`);
  }
  return out;
}

export function none(lines: string[], what: string): void {
  expect(lines, what).toEqual([]);
}
export function namedIn(lines: string[], patterns: RegExp[], what: string): void {
  expect(lines.length, `${what}: the check fails`).toBeGreaterThan(0);
  const hit = lines.find((l) => patterns.every((p) => p.test(l)));
  expect(hit ?? `no line names ${patterns.map(String).join(' and ')}: ${lines.join(' | ')}`, what).toBe(hit);
  console.log(`${what}: ${hit}`);
}
