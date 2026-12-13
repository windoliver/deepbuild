import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import type { JsonObject } from '../496/helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const FIXTURES = join(HERE, 'fixtures');
export const FONT_DIR = join(REPO, 'crates', 'deep-text', 'fonts');
export const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
export const SHRINK = 13_000_000;
export const LOAD_MS = 5;
export const CJK_FILE = 'NotoSansSC-Regular.otf';
export const EMOJI_FILE = 'NotoEmoji-Regular.ttf';
export const CHINESE_TEXT = 'Merge 这个改动可以合并到主分支吗？';
export const ARABIC_TEXT = 'Merge هل توافق على دمج هذا التغيير؟';
export const EVERY_SCRIPT = '汉ب😀한אकকதతก';

export function blocked(why: string): never {
  return expect.fail(`BLOCKED: ${why}`);
}

export const sha256 = (data: Buffer): string => createHash('sha256').update(data).digest('hex');
export const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);

export interface Face { family: string; file: string; sha256: string; path: string; bytes: Buffer }

let faces: Face[] | undefined;
export function inventory(): Face[] {
  if (faces) return faces;
  const source = readFileSync(join(REPO, 'crates', 'deep-text', 'src', 'fonts.rs'), 'utf8');
  const start = source.indexOf('pub static FACES');
  if (start < 0) blocked('crates/deep-text/src/fonts.rs holds no FACES list to read the bundled faces from');
  const block = source.slice(start, source.indexOf('\n];', start));
  const field = (body: string, name: string): string => new RegExp(`\\b${name}:\\s*"([^"]+)"`).exec(body)?.[1] ?? '';
  const read = [...block.matchAll(/Face\s*\{([^}]*)\}/g)].map((m): Face => {
    const body = m[1] ?? '';
    const file = field(body, 'file');
    const path = join(FONT_DIR, file);
    if (!file || !existsSync(path)) blocked(`fonts.rs lists the face ${file || '(no file)'}, which crates/deep-text/fonts doesn't hold`);
    const bytes = readFileSync(path);
    const digest = field(body, 'sha256');
    if (sha256(bytes) !== digest) blocked(`crates/deep-text/fonts/${file} doesn't hash to the digest fonts.rs holds for it (${digest || 'none'})`);
    return { family: field(body, 'family'), file, sha256: digest, path, bytes };
  });
  if (read.length === 0) blocked('fonts.rs FACES lists no face');
  faces = read;
  return read;
}

export function face(file: string): Face {
  return inventory().find((f) => f.file === file) ?? blocked(`fonts.rs lists no face ${file}`);
}

export function lookFace(role: string): Face {
  const look = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'clean.json'), 'utf8')) as { fonts?: Record<string, { file?: unknown }> };
  const file = look.fonts?.[role]?.file;
  if (typeof file !== 'string') blocked(`the clean look names no file for its ${role} font`);
  return face(file);
}

const windows = new Map<string, Buffer[]>();
export function samplesOf(f: Face): Buffer[] {
  const known = windows.get(f.file);
  if (known) return known;
  const picked: Buffer[] = [];
  const others = inventory().filter((o) => o.file !== f.file);
  for (let k = 1; k < 64 && picked.length < 3; k++) {
    const at = Math.floor((f.bytes.length * k) / 64);
    const window = f.bytes.subarray(at, at + 1024);
    if (window.length === 1024 && new Set(window).size >= 96 && !others.some((o) => o.bytes.includes(window))) picked.push(window);
  }
  if (picked.length === 0) blocked(`no 1,024-byte window of ${f.file} is varied enough, and in no other bundled face, to search a program for`);
  windows.set(f.file, picked);
  return picked;
}

export const holds = (data: Buffer, f: Face): boolean => samplesOf(f).some((window) => data.includes(window));

export function cargo(args: string[]): string {
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 4 * 3_600_000, env: { ...process.env, CARGO_INCREMENTAL: '0' } });
  if (r.error) return `cargo ${args.join(' ')} could not run: ${r.error.message}`;
  return r.status === 0 ? '' : `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').slice(-4000)}`;
}

export function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : e.isFile() ? [join(dir, e.name)] : []));
}

export function mappedFaces(pid: number): string[] {
  let map = '';
  if (process.platform === 'darwin') {
    const r = spawnSync('vmmap', ['-w', String(pid)], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 300_000 });
    if (r.status !== 0) blocked(`vmmap -w ${pid} can't read the process's memory map: ${(r.stderr || String(r.error ?? '')).slice(-800)}`);
    map = r.stdout;
  } else if (process.platform === 'linux') {
    map = readFileSync(`/proc/${pid}/maps`, 'utf8');
  } else {
    blocked(`no memory map reader on ${process.platform}`);
  }
  return inventory().filter((f) => map.includes(`/${f.file}`)).map((f) => f.file);
}

export interface Placed { id: string; text: string; pos: [number, number] }
export function doc(id: string, items: Placed[], size: [number, number]): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: `#4394 ${id}`, description: `The #4394 redraft's document ${id}.`, size,
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map((item, i) => [item.id, {
      id: item.id, kind: 'text@1', layer: 'main', name: item.id, order: `a${i + 1}`,
      params: { text: item.text, font: 'body', size: 32, paint: { fill: { role: 'ink' } } },
      at: { pos: [item.pos[0], item.pos[1], 0] },
    }])),
  };
}

export const line = (out: string, d: JsonObject): JsonObject => ({ out, doc: d, look: 'clean', t: 0 });
