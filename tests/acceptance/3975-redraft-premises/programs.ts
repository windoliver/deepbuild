import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGE, sha256, type Program } from '../212/programs.ts';
import { DIRTY, dirtyWat } from '../3975/programs.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

export const READS_PAGE = DIRTY.inputPage;
export const READS_AT = READS_PAGE * PAGE + 4096;
const READS_AT_ZERO = '(global (export "reads_at") i32 (i32.const 0))';

export function dirtyReadingInItsInputPageWat(): string {
  const text = dirtyWat();
  if (!text.includes(READS_AT_ZERO)) throw Error(`INVALID: ../3975/programs.ts's dirty_4_of_64 no longer exports reads_at 0, so this program isn't that one with its read region moved; this is not a pass`);
  return text.replace(READS_AT_ZERO, `(global (export "reads_at") i32 (i32.const ${READS_AT}))`);
}

export const SOURCES = { dirty_4_of_64: dirtyReadingInItsInputPageWat } as const;
export type ProgramName = keyof typeof SOURCES;

interface Assembled { wat_sha256: string; wasm_base64: string }
let assembled: Record<string, Assembled> | undefined;
export function programOf(name: ProgramName): Program {
  assembled ??= JSON.parse(readFileSync(join(HERE, 'programs.json'), 'utf8')) as Record<string, Assembled>;
  const wat = SOURCES[name]();
  const held = assembled[name];
  if (!held || held.wat_sha256 !== sha256(wat)) throw Error(`INVALID: programs.json holds no bytes assembled from ${name}'s text as it stands; run node tests/acceptance/3975-redraft-premises/assemble.mjs; this is not a pass`);
  const bytes = Buffer.from(held.wasm_base64, 'base64');
  return { name, wat, bytes, b64: held.wasm_base64, sha: sha256(bytes) };
}
