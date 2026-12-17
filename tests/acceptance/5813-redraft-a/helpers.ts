import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect } from 'vitest';
import { REPO, buildOn, type Ran, type Side } from '../4394/helpers.ts';
import { packBeside, sideFontFolder } from '../4394-redraft-4841/helpers.ts';
import { decodePng, type Image, type JsonObject, type JsonValue } from '../1042/judges.ts';
import type { Browser } from '../1042/web.ts';

export const FACE = 'NewCMMath-Regular.otf';
export const FACE_BYTES = 1_306_268;
export const FACE_SOURCE = 'packages/jobs/typeset/tool/fonts/NewCMMath-Regular.otf';
export const NAMED_BINARIES = ['deep-app', 'deep-show', 'deep-replica', 'deep-canvas-render'] as const;
export const PLAYER_SETS = ['figure', 'game2d', 'full'] as const;
export const SETS_JSON = 'crates/deep-player/web/dist/sets.json';
export const IN_BUNDLE = ['Contents', 'Resources', 'fonts', FACE] as const;

export const SHOW = { crate: 'deep-show', bin: 'deep-show' } as const;
export const RENDER = { crate: 'deep-marks-render', bin: 'deep-canvas-render' } as const;
export const APP = { crate: 'deep-app', bin: 'deep-app' } as const;

export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const shown = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? String(v)).slice(0, n);

const plainGit = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));

export function gitBytes(args: string[], what: string): Buffer {
  const r = spawnSync('git', args, { cwd: REPO, env: plainGit(), maxBuffer: 1 << 30 });
  if (r.error || r.status !== 0) throw Error(`BLOCKED: ${what}: git ${args.join(' ')} failed: ${r.error?.message ?? r.stderr.toString().trim()}`);
  return r.stdout;
}

export function faceAtBase(base: Side): Buffer {
  const face = gitBytes(['cat-file', 'blob', `${base.commit}:${FACE_SOURCE}`], `the merge base's ${FACE}`);
  expect(face.length, `the merge base's ${FACE_SOURCE} is the issue's 1,306,268 bytes`).toBe(FACE_BYTES);
  return face;
}

export function probesOf(font: Buffer): Buffer[] {
  return [1, 2, 3, 4, 5, 6, 7].map((k) => {
    const at = Math.floor((font.length * k) / 8);
    return font.subarray(at, at + 4096);
  });
}

export const holdsFace = (bytes: Buffer, font: Buffer): boolean => probesOf(font).some((probe) => bytes.indexOf(probe) >= 0);

export function strippedBytes(exe: string, dir: string, name: string): Buffer {
  mkdirSync(dir, { recursive: true });
  const out = join(dir, name);
  const r = spawnSync('strip', ['-o', out, exe], { encoding: 'utf8' });
  if (r.error || r.status !== 0) throw Error(`BLOCKED: strip -o ${out} ${exe} failed: ${r.error?.message ?? r.stderr}`);
  const bytes = readFileSync(out);
  rmSync(out, { force: true });
  return bytes;
}

interface MetaTarget { name: string; kind: string[]; 'required-features'?: string[] }
interface MetaPackage { id: string; name: string; targets: MetaTarget[] }
interface MetaDep { pkg: string; dep_kinds: { kind: string | null }[] }
interface Metadata { packages: MetaPackage[]; workspace_members: string[]; resolve: { nodes: { id: string; deps: MetaDep[] }[] } }

export interface Target { crate: string; bin: string }

export function binariesLinkingVector(src: string): Target[] {
  const r = spawnSync('cargo', ['metadata', '--locked', '--format-version', '1'], { cwd: src, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.error || r.status !== 0) throw Error(`BLOCKED: cargo metadata in ${src} failed: ${r.error?.message ?? r.stderr.slice(-2000)}`);
  const meta = JSON.parse(r.stdout) as Metadata;
  const members = new Set(meta.workspace_members);
  const vector = meta.packages.find((p) => p.name === 'deep-canvas-vector' && members.has(p.id));
  if (!vector) throw Error(`BLOCKED: cargo metadata in ${src} names no workspace member deep-canvas-vector`);
  const deps = new Map(meta.resolve.nodes.map((n): [string, string[]] => [n.id, n.deps.filter((d) => d.dep_kinds.some((k) => k.kind === null)).map((d) => d.pkg)]));
  const seen = new Map<string, boolean>();
  const links = (id: string): boolean => {
    if (id === vector.id) return true;
    const known = seen.get(id);
    if (known !== undefined) return known;
    seen.set(id, false);
    const found = (deps.get(id) ?? []).some(links);
    seen.set(id, found);
    return found;
  };
  return meta.packages
    .filter((p) => members.has(p.id) && links(p.id))
    .flatMap((p) => p.targets.filter((t) => t.kind.includes('bin') && (t['required-features'] ?? []).length === 0).map((t) => ({ crate: p.name, bin: t.name })))
    .sort((a, b) => a.bin.localeCompare(b.bin));
}

export interface SetFile { set: string; path: string; sha256: string; commit: string }

function setFiles(text: string, what: string): { wasm: SetFile[]; glue: SetFile[] } {
  const record = JSON.parse(text) as { sets?: Record<string, { wasm?: Omit<SetFile, 'set'>; glue?: Omit<SetFile, 'set'> }> };
  const sets = Object.entries(record.sets ?? {});
  expect(sets.map(([set]) => set), `${what}: sets.json names the player sets figure, game2d and full`).toEqual([...PLAYER_SETS]);
  const of = (kind: 'wasm' | 'glue'): SetFile[] => sets.map(([set, entry]) => {
    const f = entry[kind];
    expect(typeof f?.path === 'string' && typeof f.sha256 === 'string' && typeof f.commit === 'string', `${what}: sets.json names ${set}'s ${kind} by path, sha256 and commit: ${shown(entry)}`).toBe(true);
    return { set, path: f!.path, sha256: f!.sha256, commit: f!.commit };
  });
  return { wasm: of('wasm'), glue: of('glue') };
}

export const setsOfTree = (root: string): { wasm: SetFile[]; glue: SetFile[] } => setFiles(readFileSync(join(root, SETS_JSON), 'utf8'), `the sets.json in ${root}`);

export const setsAtCommit = (commit: string): { wasm: SetFile[]; glue: SetFile[] } => setFiles(gitBytes(['show', `${commit}:${SETS_JSON}`], `sets.json at ${commit}`).toString('utf8'), `the sets.json at ${commit}`);

export function setBytes(f: SetFile): Buffer {
  const laid = join(REPO, f.path);
  if (existsSync(laid)) {
    const bytes = readFileSync(laid);
    if (sha256(bytes) === f.sha256) return bytes;
  }
  const bytes = gitBytes(['cat-file', 'blob', `${f.commit}:${f.path}`], `the ${f.set} player's ${f.path} (sha256 ${f.sha256}); fetch it with git fetch origin refs/player/${f.set}:refs/player/${f.set}`);
  expect(sha256(bytes), `${f.path} at ${f.commit} holds the bytes sets.json names`).toBe(f.sha256);
  return bytes;
}

export function layPlayers(side: Side): void {
  const { wasm, glue } = setsOfTree(side.src);
  for (const f of [...wasm, ...glue]) {
    const file = join(side.src, f.path);
    if (existsSync(file) && sha256(readFileSync(file)) === f.sha256) continue;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, setBytes(f));
  }
}

export function buildBoth(head: Side, atHead: Target[], base: Side, atBase: Target[]): void {
  layPlayers(head);
  layPlayers(base);
  buildOn(head, atHead);
  buildOn(base, atBase);
}

export interface Packed { dir: string; exe: string; fonts: string }

export function packWithFace(side: Side, exe: string, prefix: string, face: Buffer): Packed {
  const p = packBeside(exe, prefix, sideFontFolder(side));
  writeFileSync(join(p.fonts, FACE), face);
  return p;
}

export function flip(file: string): void {
  const bytes = readFileSync(file);
  const at = Math.floor(bytes.length / 2);
  bytes[at] = bytes[at]! ^ 0xff;
  writeFileSync(file, bytes);
}

export const DOC_ID = '01JB5813D00000000000000001';
export const PAGE: [number, number] = [640, 240];
export const AT: [number, number] = [20, 20];
export const FORMULA_SIZE: [number, number] = [600, 200];
export const FORMULA_BOX: [number, number, number, number] = [AT[0], AT[1], FORMULA_SIZE[0], FORMULA_SIZE[1]];
export const LEAST_INK = 400;
export const MOVED_BY = 3;
export const PARTS = [
  '\\int_{0}^{1} \\sqrt{\\frac{x^2+1}{2}}\\,dx',
  '=',
  '\\left( \\frac{\\frac{1}{x}}{\\frac{1}{y}} \\right)',
  '+',
  '\\sum_{n=1}^{\\infty} \\frac{1}{n^2}',
] as const;
export const PARTS_PATH = 'items/formula/parts';

function formulaItem(dx: number, layered: boolean): JsonObject {
  const item: JsonObject = {
    id: 'formula', kind: 'vector@1', name: 'Formula', order: 'a0002',
    params: {
      formula: { syntax: 'latex_math', parts: PARTS.map((source) => ({ source })), display: true, font: 'new_computer_modern_math', macros: [] },
      size: [...FORMULA_SIZE], colors: { currentColor: 'ink' }, alt: PARTS.join(' '),
    },
    at: { pos: [AT[0] + dx, AT[1], 0] },
  };
  if (layered) item['layer'] = 'main';
  return item;
}

export function filmDoc(dx = 0): JsonObject {
  const [w, h] = PAGE;
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000cam', params: { projection: 'orthographic', target: [w / 2, h / 2, 0], view_width: w } },
    { id: 'back', kind: 'rect@1', name: 'back', order: 'a0001', role: 'decoration', params: { box: [0, 0, w, h], paint: { fill: { role: 'ground' } } }, at: { pos: [0, 0, 0] } },
    formulaItem(dx, false),
  ];
  return {
    format: 1, id: DOC_ID, profile: 'film', title: 'A formula in the math face', description: 'One display formula with radicals, nested fractions, a sized delimiter, an integral and a sum, for the #5813 acceptance tests.',
    size: [w, h], camera: 'cam', transport: { span: '2s', frame_rate: [30, 1] }, requires: { modules: { vector: '^1' } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
  };
}

export function figureDoc(dx = 0): JsonObject {
  return {
    format: 1, id: 'formula-5813', profile: 'figure', title: 'A formula in the math face', description: 'One display formula for the #5813 acceptance tests.',
    size: [...PAGE], layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, items: { formula: formulaItem(dx, true) },
  };
}

export function inkIn(img: Image, box: readonly [number, number, number, number]): number {
  const [x0, y0, w, h] = box;
  const at = (x: number, y: number): number => (y * img.width + x) * 4;
  const key = (i: number): string => `${img.rgba[i]},${img.rgba[i + 1]},${img.rgba[i + 2]},${img.rgba[i + 3]}`;
  const counts = new Map<string, number>();
  for (let y = y0; y < Math.min(y0 + h, img.height); y++) for (let x = x0; x < Math.min(x0 + w, img.width); x++) counts.set(key(at(x, y)), (counts.get(key(at(x, y))) ?? 0) + 1);
  const ground = ([...counts].sort((p, q) => q[1] - p[1])[0]?.[0] ?? '0,0,0,0').split(',').map(Number);
  let ink = 0;
  for (let y = y0; y < Math.min(y0 + h, img.height); y++) for (let x = x0; x < Math.min(x0 + w, img.width); x++) {
    const i = at(x, y);
    if ([0, 1, 2, 3].some((k) => Math.abs(img.rgba[i + k]! - ground[k]!) > 64)) ink++;
  }
  return ink;
}

export function shownFailures(img: Image | string, what: string): string[] {
  if (typeof img === 'string') return [`${what} drew nothing to compare: ${img}`];
  const ink = inkIn(img, FORMULA_BOX);
  return ink >= LEAST_INK ? [] : [`${what} shows ${ink} ink pixels in the formula's box ${JSON.stringify(FORMULA_BOX)}, under ${LEAST_INK}: it doesn't show the formula`];
}

export function pixelFailures(base: Image, other: Image | string, what: string): string[] {
  if (typeof other === 'string') return [`${what} drew nothing to compare: ${other}`];
  if (other.width !== base.width || other.height !== base.height) return [`${what} is ${other.width} × ${other.height} pixels, the merge base's ${base.width} × ${base.height}`];
  let differ = 0; let worst = 0; let first = '';
  for (let i = 0; i < base.rgba.length; i += 4) {
    let d = 0;
    for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs(base.rgba[i + k]! - other.rgba[i + k]!));
    if (d <= 1) continue;
    if (!differ) first = `(${(i / 4) % base.width}, ${Math.floor(i / 4 / base.width)}): the merge base's [${[...base.rgba.subarray(i, i + 4)].join(', ')}], ${what}'s [${[...other.rgba.subarray(i, i + 4)].join(', ')}]`;
    differ++; worst = Math.max(worst, d);
  }
  return differ ? [`${what} draws ${differ} of ${base.width * base.height} pixels more than one code value from the merge base's, by up to ${worst}; the first at ${first}`] : [];
}

export interface Part { id: string; source: string; box: [number, number, number, number] }

export function partsFailures(base: Part[], other: Part[], what: string): string[] {
  if (base.length !== other.length) return [`${what} has ${other.length} parts, the merge base ${base.length}`];
  const out: string[] = [];
  base.forEach((b, i) => {
    const o = other[i]!;
    if (o.id !== b.id || o.source !== b.source) out.push(`${what}'s part ${i} is ${o.id} (${o.source}), the merge base's ${b.id} (${b.source})`);
    if (o.box.some((v, k) => Math.abs(v - b.box[k]!) > 1e-6)) out.push(`${what}'s part ${b.source} has box ${JSON.stringify(o.box)}, the merge base's ${JSON.stringify(b.box)}`);
  });
  return out;
}

const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
const YOU: JsonObject = { pid: 3002, start: 3_000 };

const isObj = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function showFormula(exe: string, evidence: string, doc: JsonObject, what: string): { parts: Part[]; image: Image } {
  const sc = {
    evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC_ID]: { panel: 'main' } },
    calls: [
      { call: 'deep show', peer: YOU, doc: DOC_ID, document: doc, include: ['issues'] },
      { call: 'eval', doc: DOC_ID, t: 0, paths: [PARTS_PATH], pixels: true },
    ],
  };
  const r = spawnSync(exe, ['run'], {
    cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, killSignal: 'SIGKILL',
    // deadline: bounds one deep-show run of two calls, so a hang becomes a failure naming it
    timeout: 1_800_000,
  });
  expect(r.error?.message ?? '', `${what}: deep-show run ran`).toBe('');
  expect(r.status, `${what}: deep-show run exits 0; stderr ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '') ?? '';
  let answer: JsonValue;
  try { answer = JSON.parse(line) as JsonValue; } catch { return expect.fail(`${what}: deep-show run's answer is not JSON: ${line.slice(0, 500)}`); }
  expect(isObj(answer) && answer['ok'] === true && Array.isArray(answer['replies']), `${what}: deep-show run takes the scenario: ${shown(answer, 3000)}`).toBe(true);
  const replies = (answer as JsonObject)['replies'] as JsonValue[];
  const presented = replies[0];
  expect(isObj(presented) && presented['outcome'], `${what}: the formula is presented: ${shown(presented, 3000)}`).toBe('presented');
  const evaluated = replies[1];
  expect(isObj(evaluated), `${what}: eval answers: ${shown(evaluated)}`).toBe(true);
  const e = evaluated as JsonObject;
  const values = e['values'];
  const list = isObj(values) ? values[PARTS_PATH] : undefined;
  expect(Array.isArray(list) && list.length === PARTS.length, `${what}: eval's values["${PARTS_PATH}"] is the formula's ${PARTS.length} parts: ${shown(e, 3000)}`).toBe(true);
  const parts = (list as JsonValue[]).map((p, i): Part => {
    const box = isObj(p) ? p['box'] : undefined;
    expect(isObj(p) && typeof p['id'] === 'string' && typeof p['source'] === 'string' && Array.isArray(box) && box.length === 4 && box.every((v) => typeof v === 'number'), `${what}: part ${i} is {id, source, box}: ${shown(p)}`).toBe(true);
    const o = p as JsonObject;
    return { id: o['id'] as string, source: o['source'] as string, box: box as [number, number, number, number] };
  });
  const snaps = e['snapshots'];
  const first = Array.isArray(snaps) ? snaps[0] : undefined;
  const sha = isObj(first) ? first['sha256'] : undefined;
  expect(typeof sha === 'string' && /^[0-9a-f]{64}$/.test(sha), `${what}: eval with pixels answers one snapshot by its sha256: ${shown(e, 3000)}`).toBe(true);
  const png = join(evidence, (sha as string).slice(0, 2), (sha as string).slice(2));
  expect(existsSync(png), `${what}: the snapshot ${String(sha)} is in the evidence store`).toBe(true);
  return { parts, image: decodePng(readFileSync(png)) };
}

export function rasterLine(dir: string, name: string, doc: JsonObject): JsonObject {
  mkdirSync(dir, { recursive: true });
  return { out: join(dir, `${name}.png`), doc, look: 'clean' };
}

export function rasterImage(run: Ran, line: JsonObject, what: string): Image | string {
  const a = run.answers[0];
  if (a?.['ok'] !== true) return `${what} answered ${shown(a)} (exit ${run.status}): ${run.stderr.slice(-600)}`;
  const out = String(line['out']);
  return existsSync(out) ? decodePng(readFileSync(out)) : `${what} wrote no PNG at ${out}`;
}

export async function playerFrame(browser: Browser, origin: string, folder: string, what: string): Promise<Image | string> {
  const page = await browser.page(`${origin}/${folder}/index.html`);
  try {
    // deadline: bounds the wait for the player's ready event, so a player that never loads fails naming it
    await page.ready(what, 300_000);
    const canvas = await page.canvas(0);
    return canvas ? decodePng(canvas.png) : 'the page has no canvas';
  } catch (e) {
    if ((e as Error).message.startsWith('BLOCKED')) throw e;
    return (e as Error).message;
  } finally {
    await page.close();
  }
}

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}

export function failsNaming(failures: readonly string[], named: string, what: string): void {
  expect(failures.length, `${what}: the check fails the wrong program`).toBeGreaterThan(0);
  expect(failures.some((f) => f.includes(named)), `${what}: a failure names "${named}": ${failures.slice(0, 6).join(' | ')}`).toBe(true);
}
