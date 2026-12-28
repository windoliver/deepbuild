import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, posix } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { ENGINE } from './engine.ts';

export interface Duplicate { uid: string; owners: string[] }

const LETTERS = 25n, BASE = 34n, KEPT_BITS = 0x7fffffffffffffffn;
const HAS_UID = 2;
const ZSTD = 2;
const FIRST_TAG = /^﻿?(?:\s|;[^\n]*\n)*\[\s*gd_(?:scene|resource)\s((?:[^\]"]|"(?:[^"\\]|\\.)*")*)\]/;
const TAG_FIELD = /(\w+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|[^\s"]+)/g;
const REMAP_SECTION = /^\[remap\]\s*$([^]*?)(?=^\[|(?![^]))/m;
const UID_LINE = /^uid="([^"]*)"\s*$/m;

function idOf(text: string): bigint | null {
  const digits = /^uid:\/\/([a-z0-9]*)$/.exec(text)?.[1];
  if (digits === undefined) return null;
  let id = 0n;
  for (const digit of digits) id = id * BASE + (digit >= 'a' ? BigInt(digit.charCodeAt(0) - 97) : BigInt(digit) + LETTERS);
  return id & KEPT_BITS;
}

function textOf(id: bigint): string {
  let digits = '';
  for (let left = id; left > 0n; left /= BASE) {
    const digit = left % BASE;
    digits = (digit < LETTERS ? String.fromCharCode(97 + Number(digit)) : String(digit - LETTERS)) + digits;
  }
  return `uid://${digits || 'a'}`;
}

const textUid = (text: string): string | undefined => [...(FIRST_TAG.exec(text)?.[1] ?? '').matchAll(TAG_FIELD)].find(([, name]) => name === 'uid')?.[2];

function unpackedHeader(file: Buffer): Buffer | null {
  const magic = file.toString('latin1', 0, 4);
  if (magic === 'RSRC') return file.subarray(4);
  if (magic !== 'RSCC' || file.readUInt32LE(4) !== ZSTD) return null;
  const blockSize = file.readUInt32LE(8), blocks = Math.floor(file.readUInt32LE(12) / blockSize) + 1;
  const first = 16 + 4 * blocks;
  return zstdDecompressSync(file.subarray(first, first + file.readUInt32LE(16)));
}

function binaryUid(file: Buffer): string | undefined {
  const header = unpackedHeader(file);
  if (!header) return undefined;
  const big = header.readUInt32LE(0) !== 0;
  const u32 = (at: number): number => (big ? header.readUInt32BE(at) : header.readUInt32LE(at));
  const flags = 24 + u32(20) + 8;
  if (!(u32(flags) & HAS_UID)) return undefined;
  return textOf(big ? header.readBigUInt64BE(flags + 4) : header.readBigUInt64LE(flags + 4));
}

async function declaredBy(file: string): Promise<string | undefined> {
  const extension = extname(file).slice(1).toLowerCase();
  if (extension === 'tscn' || extension === 'tres') return textUid(await readFile(file, 'utf8'));
  if ((ENGINE.binaryExtensions as readonly string[]).includes(extension)) return binaryUid(await readFile(file));
  if (existsSync(`${file}.import`)) return UID_LINE.exec(REMAP_SECTION.exec(await readFile(`${file}.import`, 'utf8'))?.[1] ?? '')?.[1];
  if (existsSync(`${file}.uid`)) return (await readFile(`${file}.uid`, 'utf8')).split(/\r?\n/, 1)[0];
  return undefined;
}

async function* scanned(project: string, folder = ''): AsyncGenerator<string> {
  for (const entry of await readdir(join(project, folder), { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const path = posix.join(folder, entry.name);
    if (!entry.isDirectory()) yield path;
    else if (!['project.godot', '.gdignore'].some((name) => existsSync(join(project, path, name)))) yield* scanned(project, path);
  }
}

export async function duplicateUids(project: string): Promise<Duplicate[]> {
  const declarations = new Map<bigint, { path: string; uid: string }[]>();
  for await (const path of scanned(project)) {
    const uid = await declaredBy(join(project, path));
    const id = uid === undefined ? null : idOf(uid);
    if (uid === undefined || id === null) continue;
    declarations.set(id, [...(declarations.get(id) ?? []), { path, uid }]);
  }
  return [...declarations.values()].filter((held) => held.length > 1)
    .map((held) => held.sort((a, b) => (a.path < b.path ? -1 : 1)))
    .map((held) => ({ uid: held[0]!.uid, owners: held.map(({ path }) => path) }))
    .sort((a, b) => (a.owners[0]! < b.owners[0]! ? -1 : 1));
}
