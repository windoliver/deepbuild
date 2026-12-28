import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCES } from './programs.ts';

const here = dirname(fileURLToPath(import.meta.url));
const assembler = join(here, '..', '..', '..', 'target', 'acceptance-544-wat', 'debug', 'acceptance-544-wat');
const folder = mkdtempSync(join(tmpdir(), 'deep-212-redraft-5409-wat-'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
try {
  const programs = {};
  for (const [name, text] of Object.entries(SOURCES)) {
    const wat = text();
    writeFileSync(join(folder, `${name}.wat`), wat);
    const ran = spawnSync(assembler, [folder, join(folder, `${name}.wat`)], { encoding: 'utf8' });
    if (ran.error || ran.status !== 0) throw Error(`the assembler refused ${name}: ${ran.error?.message ?? ran.stderr}`);
    programs[name] = { wat_sha256: sha256(wat), wasm_base64: readFileSync(join(folder, `${name}.wasm`)).toString('base64') };
  }
  writeFileSync(join(here, 'programs.json'), `${JSON.stringify(programs, null, 1)}\n`);
  console.log(`assembled ${Object.keys(programs).join(', ')}`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
