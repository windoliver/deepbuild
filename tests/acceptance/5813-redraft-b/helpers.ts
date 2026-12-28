import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { expect } from 'vitest';
import { REPO, freshDir, sha256, shown, type Obj, type Side } from '../4394/helpers.ts';
import { appStill } from '../1042/helpers.ts';
import { inkIn, type Image } from '../1042/judges.ts';

export const FACE_FILE = 'NewCMMath-Regular.otf';
export const FACE_BYTES = 1_306_268;
export const FACE_SHA256 = 'd66ac1cc91c55c24d3636ae2df1238076debdff51841f9893fc5419cc2df3df7';
export const FACE_AT_BASE = join('packages', 'jobs', 'typeset', 'tool', 'fonts', FACE_FILE);
export const APP_FONTS = join('Contents', 'Resources', 'fonts');
export const OTHER_MATH_FACE = 'STIXTwoMath-Regular.ttf';
export const PLAYER_SETS = ['figure', 'game2d', 'full'];
export const NAMED_BINARIES = ['deep-app', 'deep-show', 'deep-replica', 'deep-canvas-render'];
export const RENDER = { crate: 'deep-marks-render', bin: 'deep-canvas-render' };
export const SHOW = { crate: 'deep-show', bin: 'deep-show' };
export const LINKERS = [
  { crate: 'deep-app', bin: 'deep-app' },
  SHOW,
  { crate: 'deep-replica', bin: 'deep-replica' },
  RENDER,
  { crate: 'deep-replica', bin: 'deep-replica-canvas' },
  { crate: 'deep-replica', bin: 'deep-drive' },
  { crate: 'deep-replica', bin: 'deep-live' },
  { crate: 'deep-replica', bin: 'deep-plain-words' },
  { crate: 'deep-gpu-layer', bin: 'deep-gpu' },
];

export const BUILD_MS = 4 * 3_600_000;
export const RUN_MS = 3_600_000;
export const LINE_MS = 600_000;

export function faceOf(base: Side): Buffer {
  const face = readFileSync(join(base.src, FACE_AT_BASE));
  expect(face.length, `the merge base's ${FACE_AT_BASE} is ${FACE_BYTES.toLocaleString('en-US')} bytes`).toBe(FACE_BYTES);
  expect(sha256(face), `the merge base's ${FACE_AT_BASE} hashes to the face's SHA-256`).toBe(FACE_SHA256);
  return face;
}

export function windowsOf(face: Buffer): Buffer[] {
  const out: Buffer[] = [];
  for (let k = 1; k <= 16; k += 1) {
    const at = Math.floor((face.length * k) / 17);
    const w = face.subarray(at, at + 4096);
    if (new Set(w).size >= 128) out.push(w);
  }
  expect(out.length, `at least 12 of the face's 16 probe windows are varied enough to name it`).toBeGreaterThanOrEqual(12);
  return out;
}

export const heldWindows = (bytes: Buffer, windows: readonly Buffer[]): number => windows.filter((w) => bytes.indexOf(w) >= 0).length;

export function strippedBytes(exe: string): Buffer {
  const out = join(freshDir('stripped-5813'), basename(exe));
  const r = spawnSync('strip', ['-o', out, exe], { encoding: 'utf8' });
  expect(r.status, `BLOCKED: strip -o ${out} ${exe}: ${r.error?.message ?? r.stderr}`).toBe(0);
  const bytes = readFileSync(out);
  rmSync(dirname(out), { recursive: true, force: true });
  return bytes;
}

export interface Ref { path: string; sha256: string; commit: string }
export interface PlayerSet { set: string; wasm: Ref; glue: Ref }

export function playerSets(root: string): PlayerSet[] {
  const record = JSON.parse(readFileSync(join(root, 'crates', 'deep-player', 'web', 'dist', 'sets.json'), 'utf8')) as Obj;
  const ref = (v: Obj): Ref => ({ path: String(v?.path), sha256: String(v?.sha256), commit: String(v?.commit) });
  return Object.entries((record.sets ?? {}) as Obj).map(([set, e]) => ({ set, wasm: ref((e as Obj).wasm), glue: ref((e as Obj).glue) }));
}

export function playerFile(root: string, set: string, f: Ref): Buffer {
  const at = join(root, f.path);
  if (existsSync(at)) {
    const here = readFileSync(at);
    if (sha256(here) === f.sha256) return here;
  }
  const r = spawnSync('git', ['cat-file', 'blob', `${f.commit}:${f.path}`], { cwd: REPO, maxBuffer: 1 << 30 });
  expect(r.status, `BLOCKED: player set ${set}: ${f.path} (sha256 ${f.sha256}) is neither in ${root} nor at commit ${f.commit} in this repository; fetch it with git fetch origin refs/player/${set}:refs/player/${set}`).toBe(0);
  const bytes = Buffer.from(r.stdout);
  expect(sha256(bytes), `player set ${set}: commit ${f.commit} holds ${f.path} with the sha256 sets.json names`).toBe(f.sha256);
  return bytes;
}

export function layPlayers(side: Side): void {
  for (const s of playerSets(side.src)) {
    for (const f of [s.wasm, s.glue]) {
      const at = join(side.src, f.path);
      const bytes = playerFile(side.src, s.set, f);
      if (existsSync(at) && sha256(readFileSync(at)) === f.sha256) continue;
      mkdirSync(dirname(at), { recursive: true });
      writeFileSync(at, bytes);
    }
  }
}

export const FORMULA_PARTS = [
  '\\int_{0}^{1}',
  '\\left( \\frac{\\frac{a}{b}}{\\frac{c}{d}} \\right)',
  '= \\sqrt{\\frac{1}{1+\\frac{1}{x}}}',
  '+ \\sum_{n=1}^{\\infty} \\frac{1}{n^2}',
];
export const PAGE: [number, number] = [640, 360];
export const FORMULA_BOX: [number, number, number, number] = [40, 90, 560, 180];
export const FORMULA_INK = 1_500;
export const DOC_ID = '01JB5813D00000000000000001';

function formulaItem(dx: number, layer: string | null): Obj {
  const item: Obj = {
    id: 'eq', kind: 'vector@1', name: 'Formula', order: 'a0003',
    params: {
      formula: { syntax: 'latex_math', parts: FORMULA_PARTS.map((source) => ({ source })), display: true, font: 'new_computer_modern_math', macros: [] },
      size: [FORMULA_BOX[2], FORMULA_BOX[3]], colors: { currentColor: 'ink' }, alt: FORMULA_PARTS.join(' '),
    },
    at: { pos: [FORMULA_BOX[0] + dx, FORMULA_BOX[1], 0] },
  };
  if (layer) item.layer = layer;
  return item;
}

export function canvasDoc(dx = 0): Obj {
  return {
    format: 1, id: 'formula-5813', profile: 'figure', title: 'A formula', description: 'A formula set in the math face, for the issue 5813 acceptance tests.',
    size: [...PAGE], layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, items: { eq: formulaItem(dx, 'main') },
  };
}

export function filmDoc(dx = 0): Obj {
  const [w, h] = PAGE;
  return {
    format: 1, id: DOC_ID, profile: 'film', title: 'A formula', description: 'A formula set in the math face, for the issue 5813 acceptance tests.',
    size: [w, h], camera: 'cam', transport: { span: '1s', frame_rate: [30, 1] }, requires: { modules: { vector: '^1' } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000', params: { projection: 'orthographic', target: [w / 2, h / 2, 0], view_width: w } },
      back: { id: 'back', kind: 'rect@1', name: 'back', order: 'a0001', role: 'decoration', params: { box: [0, 0, w, h], paint: { fill: { role: 'ground' } } }, at: { pos: [0, 0, 0] } },
      eq: formulaItem(dx, null),
    },
  };
}

export interface Outlines { parts: Obj[]; raw: Obj | undefined; why: string }

export function outlines(exe: string, doc: Obj): Outlines {
  // deadline: one geometry line of one formula; a hang becomes a failure naming it
  const r = spawnSync(exe, ['geometry'], { cwd: REPO, input: `${JSON.stringify({ doc, item: 'eq' })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: LINE_MS, killSignal: 'SIGKILL' });
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '');
  let raw: Obj | undefined;
  try { raw = line ? (JSON.parse(line) as Obj) : undefined; } catch { raw = { unparsed: line }; }
  const parts = raw?.ok === true && Array.isArray(raw.parts) ? (raw.parts as Obj[]) : [];
  const why = `${exe} geometry answered ${shown(raw)} (exit ${String(r.status)}${r.error ? `, ${r.error.message}` : ''}): ${(r.stderr ?? '').slice(-600)}`;
  return { parts, raw, why };
}

export function formulaProblems(o: Outlines, what: string): string[] {
  if (o.parts.length !== FORMULA_PARTS.length) return [`${what}: the formula's ${FORMULA_PARTS.length} parts aren't drawn: ${o.why}`];
  return o.parts.flatMap((p, i) => {
    const subpaths = Array.isArray(p.subpaths) ? (p.subpaths as Obj[]) : [];
    const points = subpaths.reduce((n, s) => n + (Array.isArray(s.points) ? s.points.length : 0), 0);
    const out: string[] = [];
    if (p.source !== FORMULA_PARTS[i]) out.push(`${what}: part ${i} is ${shown(p.source)}, not ${FORMULA_PARTS[i]!}`);
    if (subpaths.length === 0 || points < 8) out.push(`${what}: part ${i} (${String(p.source)}) draws ${subpaths.length} subpaths of ${points} points`);
    return out;
  });
}

function differences(got: unknown, want: unknown, at: string, out: string[]): void {
  if (out.length >= 12) return;
  if (typeof want === 'number' && typeof got === 'number') {
    if (Math.abs(got - want) > 1e-6) out.push(`${at}: ${got}, where the merge base has ${want}`);
    return;
  }
  if (Array.isArray(want) && Array.isArray(got)) {
    if (got.length !== want.length) { out.push(`${at}: ${got.length} entries, where the merge base has ${want.length}`); return; }
    want.forEach((w, i) => differences(got[i], w, `${at}[${i}]`, out));
    return;
  }
  if (want !== null && typeof want === 'object' && got !== null && typeof got === 'object' && !Array.isArray(want) && !Array.isArray(got)) {
    for (const k of Object.keys(want as Obj)) differences((got as Obj)[k], (want as Obj)[k], `${at}.${k}`, out);
    return;
  }
  if (got !== want) out.push(`${at}: ${shown(got)}, where the merge base has ${shown(want)}`);
}

export function outlineDifferences(got: Outlines, want: Outlines): string[] {
  const pick = (o: Outlines): Obj[] => o.parts.map((p) => ({ id: p.id, source: p.source, box: p.box, subpaths: p.subpaths }));
  const out: string[] = [];
  differences(pick(got), pick(want), 'parts', out);
  return out;
}

export function appShaped(appFonts: string, exe: string, prefix: string): { exe: string; fonts: string; dir: string } {
  const dir = freshDir(prefix);
  const macos = join(dir, 'DeepBuild.app', 'Contents', 'MacOS');
  const fonts = join(dir, 'DeepBuild.app', APP_FONTS);
  mkdirSync(macos, { recursive: true });
  mkdirSync(dirname(fonts), { recursive: true });
  cpSync(appFonts, fonts, { recursive: true });
  const linked = join(macos, basename(exe));
  linkSync(exe, linked);
  return { exe: linked, fonts, dir };
}

export function sameWithin(want: Image, got: Image | string, tolerance: number, what: string): string[] {
  if (typeof got === 'string') return [`${what}: no frame to compare: ${got}`];
  if (got.width !== want.width || got.height !== want.height) return [`${what}: ${got.width} × ${got.height} pixels, where the reference is ${want.width} × ${want.height}`];
  let differ = 0;
  let worst = 0;
  let first = '';
  for (let i = 0; i < want.rgba.length; i += 4) {
    let d = 0;
    for (let k = 0; k < 4; k += 1) d = Math.max(d, Math.abs(want.rgba[i + k]! - got.rgba[i + k]!));
    if (d <= tolerance) continue;
    if (!differ) first = `(${(i / 4) % want.width}, ${Math.floor(i / 4 / want.width)})`;
    differ += 1;
    worst = Math.max(worst, d);
  }
  return differ ? [`${what}: ${differ.toLocaleString('en-US')} pixels differ from the reference by more than ${tolerance} code value, by up to ${worst}; the first at ${first}`] : [];
}

export function inkProblems(img: Image, what: string): string[] {
  const ink = inkIn(img, FORMULA_BOX);
  return ink >= FORMULA_INK ? [] : [`${what}: ${ink} ink pixels in the formula's box, under ${FORMULA_INK}: no formula is drawn there`];
}

export function stillOrWhy(bin: string, evidence: string, doc: Obj, dir: string, what: string): Image | string {
  try {
    return appStill(bin, evidence, doc, '0s', PAGE, [30, 1], dir, what);
  } catch (e) {
    return (e as Error).message.slice(0, 1500);
  }
}

export function tableTags(font: Buffer): string[] {
  if (font.length < 12) return [];
  const n = font.readUInt16BE(4);
  const tags: string[] = [];
  for (let i = 0; i < n && 12 + 16 * i + 4 <= font.length; i += 1) tags.push(font.toString('latin1', 12 + 16 * i, 12 + 16 * i + 4));
  return tags;
}

export function bundledFaceProblems(font: Buffer, face: Buffer): string[] {
  if (sha256(font) === sha256(face)) return [];
  const magic = font.subarray(0, 4).toString('hex');
  const out: string[] = [];
  if (!['4f54544f', '00010000', '74727565'].includes(magic)) out.push(`the bundle's ${FACE_FILE} is neither the whole face nor an OpenType font: it starts ${magic}`);
  if (font.length >= face.length) out.push(`the bundle's ${FACE_FILE} is ${font.length} bytes, not the whole face and not a subset smaller than its ${face.length}`);
  if (!tableTags(font).includes('MATH')) out.push(`the bundle's ${FACE_FILE} is a subset with no MATH table (tables: ${tableTags(font).join(', ')}), so a formula's variants and parts can't be read from it`);
  return out;
}
