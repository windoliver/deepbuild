import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, freshDir, occurrences, sha256, type Side } from '../4394/helpers.ts';
import { faceFilesIn } from '../4394-redraft-4841/helpers.ts';

export type Obj = { [key: string]: any };

export const MATH_FACE = 'NewCMMath-Regular.otf';
export const MATH_FACE_BYTES = 1_306_268;
export const MATH_FACE_AT_BASE = ['packages', 'jobs', 'typeset', 'tool', 'fonts', MATH_FACE];
export const PLAYER_SETS = ['figure', 'game2d', 'full'] as const;
export const LINKING_VECTOR = [
  { crate: 'deep-app', bin: 'deep-app' },
  { crate: 'deep-show', bin: 'deep-show' },
  { crate: 'deep-replica', bin: 'deep-replica' },
  { crate: 'deep-marks-render', bin: 'deep-canvas-render' },
] as const;
export const RENDER = [{ crate: 'deep-marks-render', bin: 'deep-canvas-render' }] as const;
export const RENDER_AND_SHOW = [{ crate: 'deep-marks-render', bin: 'deep-canvas-render' }, { crate: 'deep-show', bin: 'deep-show' }] as const;
export const OUTLINE_TOLERANCE = 0.001;
export const MOVED_BY = 0.01;

export function mathFace(base: Side): Buffer {
  const bytes = readFileSync(join(base.src, ...MATH_FACE_AT_BASE));
  expect(bytes.length, `the merge base's ${MATH_FACE_AT_BASE.join('/')} is the ${MATH_FACE_BYTES}-byte face the issue names`).toBe(MATH_FACE_BYTES);
  return bytes;
}

export function probesOf(font: Buffer): Buffer[] {
  return [1, 2, 3, 4, 5, 6, 7].map((k) => {
    const at = Math.floor((font.length * k) / 8);
    return font.subarray(at, at + 4096);
  });
}

export const probesFound = (haystack: Buffer, font: Buffer): number => probesOf(font).filter((p) => occurrences(haystack, p) > 0).length;

export function strippedBytes(exe: string, name: string): Buffer {
  const dir = freshDir('stripped');
  const out = join(dir, name);
  const r = spawnSync('strip', ['-o', out, exe], { encoding: 'utf8' });
  expect(r.status, `BLOCKED: strip -o ${out} ${exe}: ${r.stderr}`).toBe(0);
  const bytes = readFileSync(out);
  rmSync(dir, { recursive: true, force: true });
  return bytes;
}

export function playerWasms(src: string): Map<string, Buffer> {
  const sets = JSON.parse(readFileSync(join(src, 'crates', 'deep-player', 'web', 'dist', 'sets.json'), 'utf8')).sets as Obj;
  const out = new Map<string, Buffer>();
  for (const [name, set] of Object.entries(sets)) {
    const wasm = set.wasm as { path: string; sha256: string; commit: string };
    const r = spawnSync('git', ['cat-file', 'blob', `${wasm.commit}:${wasm.path}`], { cwd: REPO, maxBuffer: 1 << 30 });
    expect(r.status, `BLOCKED: the ${name} set's player_bg.wasm at ${wasm.commit} is not in this clone; fetch it with git fetch origin '+refs/player/*:refs/player/*': ${String(r.stderr)}`).toBe(0);
    const bytes = r.stdout as Buffer;
    expect(sha256(bytes), `the ${name} set's player_bg.wasm read from ${wasm.commit} is the bytes sets.json pins`).toBe(wasm.sha256);
    out.set(name, bytes);
  }
  return out;
}

export interface Ran { status: number | null; stdout: string; stderr: string; answer: Obj | undefined }

export function geometryOf(exe: string, doc: Obj, item: string, store: string): Ran {
  const r = spawnSync(exe, ['geometry'], {
    cwd: REPO, input: `${JSON.stringify({ doc, item, store })}\n`, encoding: 'utf8', maxBuffer: 1 << 30,
    // deadline: one geometry line; a hang becomes a failure, not a stuck lane
    timeout: 600_000, killSignal: 'SIGKILL',
  });
  expect(r.error?.message ?? '', `BLOCKED: ${exe} geometry ran`).toBe('');
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '');
  let answer: Obj | undefined;
  try { answer = line === undefined ? undefined : JSON.parse(line) as Obj; } catch { answer = { unparsed: line }; }
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', answer };
}

export type Pt = [number, number];
export interface Sub { closed: boolean; verbs: string[]; points: Pt[] }
export interface Part { id: string; subpaths: Sub[] }

export function partsOf(ran: Ran, what: string): Part[] {
  expect(ran.answer?.ok, `${what}: geometry answers ok: ${JSON.stringify(ran.answer).slice(0, 1500)} ${ran.stderr.slice(-800)}`).toBe(true);
  const parts = ran.answer!.parts;
  expect(Array.isArray(parts) && parts.length > 0, `${what}: geometry lists the formula's parts: ${JSON.stringify(parts).slice(0, 800)}`).toBe(true);
  return (parts as Obj[]).map((p) => ({
    id: String(p.id),
    subpaths: (Array.isArray(p.subpaths) ? p.subpaths as Obj[] : []).map((s) => ({
      closed: s.closed === true,
      verbs: Array.isArray(s.verbs) ? s.verbs.map(String) : [],
      points: Array.isArray(s.points) ? (s.points as unknown[][]).map((xy) => [Number(xy[0]), Number(xy[1])] as Pt) : [],
    })),
  }));
}

export const drawnPoints = (parts: readonly Part[]): number => parts.reduce((n, p) => n + p.subpaths.reduce((m, s) => m + s.points.length, 0), 0);

export const pointsIn = (r: Ran): number => (r.answer?.ok === true && Array.isArray(r.answer.parts)
  ? (r.answer.parts as Obj[]).reduce((n, p) => n + (Array.isArray(p.subpaths) ? (p.subpaths as Obj[]).reduce((m, s) => m + (Array.isArray(s.points) ? s.points.length : 0), 0) : 0), 0)
  : 0);

export const movedParts = (parts: readonly Part[], dx: number): Part[] =>
  parts.map((p) => ({ id: p.id, subpaths: p.subpaths.map((s) => ({ closed: s.closed, verbs: [...s.verbs], points: s.points.map(([x, y]) => [x + dx, y] as Pt) })) }));

export function outlineProblems(head: readonly Part[], base: readonly Part[], what: string): string[] {
  const problems: string[] = [];
  if (head.map((p) => p.id).join(' ') !== base.map((p) => p.id).join(' ')) return [`${what}: parts ${head.map((p) => p.id).join(', ')}, the merge base's ${base.map((p) => p.id).join(', ')}`];
  head.forEach((p, i) => {
    const q = base[i]!;
    if (p.subpaths.length !== q.subpaths.length) { problems.push(`${what}: part ${p.id} has ${p.subpaths.length} subpaths, the merge base's ${q.subpaths.length}`); return; }
    p.subpaths.forEach((s, k) => {
      const t = q.subpaths[k]!;
      if (s.closed !== t.closed || s.verbs.join(' ') !== t.verbs.join(' ') || s.points.length !== t.points.length) { problems.push(`${what}: part ${p.id} subpath ${k} has other verbs or points than the merge base's`); return; }
      let worst = 0;
      s.points.forEach(([x, y], j) => { worst = Math.max(worst, Math.abs(x - t.points[j]![0]), Math.abs(y - t.points[j]![1])); });
      if (worst > OUTLINE_TOLERANCE) problems.push(`${what}: part ${p.id} subpath ${k} lies up to ${worst} u from the merge base's, over ${OUTLINE_TOLERANCE} u`);
    });
  });
  return problems;
}

export function refusalProblems(runs: readonly Ran[], what: string): string[] {
  const problems: string[] = [];
  runs.forEach((r, i) => {
    const drawn = pointsIn(r);
    if (drawn > 0) problems.push(`${what}, run ${i + 1}: the formula is drawn (${drawn} outline points), not refused`);
    if (!`${r.stdout}\n${r.stderr}`.includes(MATH_FACE)) problems.push(`${what}, run ${i + 1}: the answer doesn't name ${MATH_FACE}: ${r.stdout.slice(0, 600)} ${r.stderr.slice(-600)}`);
  });
  if (runs.length > 1 && runs.some((r) => r.stdout !== runs[0]!.stdout)) problems.push(`${what}: the runs answer differently: ${runs.map((r) => r.stdout.slice(0, 300)).join(' | ')}`);
  return problems;
}

export function packWithoutMathFace(exe: string, fonts: string): { dir: string; exe: string } {
  const dir = freshDir('no-math-face');
  const linked = join(dir, 'deep-canvas-render');
  copyFileSync(exe, linked);
  mkdirSync(join(dir, 'fonts'));
  for (const f of faceFilesIn(fonts).filter((f) => f !== MATH_FACE)) copyFileSync(join(fonts, f), join(dir, 'fonts', f));
  return { dir, exe: linked };
}

export function tamper(file: string): void {
  const bytes = readFileSync(file);
  const at = Math.floor(bytes.length / 2);
  bytes[at] = bytes[at]! ^ 0xff;
  writeFileSync(file, bytes);
}

export const formulaParams = (parts: readonly string[]): Obj => ({
  syntax: 'latex_math', parts: parts.map((source) => ({ source })), display: true, font: 'new_computer_modern_math', macros: [],
});

export const formulaItem = (id: string, parts: readonly string[], pos: Pt, size: Pt, order: string): Obj => ({
  id, kind: 'vector@1', name: id, order,
  params: { formula: formulaParams(parts), size: [...size], colors: { currentColor: 'ink' }, alt: parts.join(' ') },
  at: { pos: [pos[0], pos[1], 0] },
});

export function formulaFigure(id: string, parts: readonly string[]): Obj {
  return {
    format: 1, id, profile: 'figure', title: `#5813 ${id}`, description: `The #5813 acceptance tests' formula ${id}.`, size: [640, 200],
    requires: { modules: { vector: '^1' } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: { eq: { ...formulaItem('eq', parts, [20, 20], [600, 160], 'a1'), layer: 'main' } },
  };
}

export const PIECE_ID = '01JB5813D00000000000000001';
export const PIECE_SIZE: Pt = [640, 360];
export const SERIES_AT: Pt = [20, 20];
export const MATRIX_AT: Pt = [20, 190];
export const FORMULA_SIZE: Pt = [600, 150];
export const INK_BOX: [number, number, number, number] = [20, 20, 600, 320];
export const LEAST_INK = 400;

export function formulaPiece(series: readonly string[], matrix: readonly string[], dx = 0): Obj {
  const [w, h] = PIECE_SIZE;
  const items: Obj[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000cam', params: { projection: 'orthographic', target: [w / 2, h / 2, 0], view_width: w } },
    { id: 'back', kind: 'rect@1', name: 'back', order: 'a0001', role: 'decoration', params: { box: [0, 0, w, h], paint: { fill: { role: 'ground' } } }, at: { pos: [0, 0, 0] } },
    formulaItem('series', series, [SERIES_AT[0] + dx, SERIES_AT[1]], FORMULA_SIZE, 'a0002'),
    formulaItem('matrix', matrix, [MATRIX_AT[0] + dx, MATRIX_AT[1]], FORMULA_SIZE, 'a0003'),
  ];
  return {
    format: 1, id: PIECE_ID, profile: 'film', title: 'Two formulas', description: 'A series and a matrix typeset live, for the #5813 acceptance tests.', size: [w, h], camera: 'cam',
    transport: { span: '1s', frame_rate: [30, 1] }, requires: { modules: { vector: '^1' } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
  };
}
