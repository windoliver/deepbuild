import { spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { expect } from 'vitest';
import { REPO, tempFolder } from './helpers.ts';

export const MODULE = 'crates/deep-player/web/sound.wasm';
export const RECORD = 'crates/deep-player-sound/built.json';
export const CHECK = 'scripts/player-sound.mjs';
const REBUILD = 'node scripts/player-sound-wasm.mjs';

interface Built { module: string; wasm: string; files: Record<string, string> }
export function built(): Built {
  expect(existsSync(join(REPO, RECORD)), `${RECORD} records what ${MODULE} was built from`).toBe(true);
  return JSON.parse(readFileSync(join(REPO, RECORD), 'utf8')) as Built;
}

export function copyOfWhatTheRecordNames(): string {
  const root = tempFolder('checkout');
  const { module, files } = built();
  for (const path of [RECORD, module, ...Object.keys(files)]) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    copyFileSync(join(REPO, path), join(root, path));
  }
  return root;
}

interface Checked { status: number | null; lines: string[] }
export function checked(root?: string, check = join(REPO, CHECK)): Checked {
  const ran = spawnSync(process.execPath, [check, ...(root ? ['--root', root] : [])], { cwd: REPO, encoding: 'utf8' });
  return { status: ran.status, lines: `${ran.stdout ?? ''}${ran.stderr ?? ''}`.split('\n').filter((line) => line !== '') };
}

function holdsWhole(line: string, name: string): boolean {
  const parts = line.split(name);
  return parts.slice(1).some((after, at) => !/[\w-]$/.test(parts[at]!) && !/^[\w-]/.test(after));
}
const said = ({ status, lines }: Checked): string => `exit ${String(status)}: ${lines.slice(0, 6).join(' | ')}`;
export const passFaults = (what: string, answer: Checked): string[] =>
  answer.status === 0 && answer.lines.some((line) => line.startsWith('PASS player-sound: ')) && !answer.lines.some((line) => /^(FAIL|BLOCKED) /.test(line))
    ? [] : [`${what} doesn't pass: ${said(answer)}`];
function failFaults(what: string, names: string[], answer: Checked): string[] {
  const fails = answer.lines.filter((line) => line.startsWith('FAIL player-sound: '));
  const unnamed = names.filter((name) => !fails.some((line) => holdsWhole(line, name)));
  return answer.status === 1 && fails.length > 0 && unnamed.length === 0 ? [] : [`${what}: no failure that names ${(unnamed.length ? unnamed : names).join(', ')}; ${said(answer)}`];
}

export const LINKED = ['crates/deep-canvas-media/src/shape.rs', 'crates/deep-codecs/src/sound.rs', 'crates/deep-canvas/src/ops.rs'];
export function changedFileFaults(root: string, path: string, check?: string): string[] {
  const at = join(root, path);
  expect(existsSync(at), `${RECORD} names ${path}, which the module links`).toBe(true);
  const before = readFileSync(at);
  appendFileSync(at, '\npub const PLANTED: u8 = 0;\n');
  const answer = checked(root, check);
  writeFileSync(at, before);
  return failFaults(`${path} changed`, [MODULE, basename(dirname(dirname(path))), REBUILD], answer);
}
export function replacedModuleFaults(root: string, check?: string): string[] {
  const at = join(root, MODULE);
  const before = readFileSync(at);
  appendFileSync(at, Buffer.from([0]));
  const answer = checked(root, check);
  writeFileSync(at, before);
  return failFaults(`${MODULE} replaced`, [MODULE, REBUILD], answer);
}
