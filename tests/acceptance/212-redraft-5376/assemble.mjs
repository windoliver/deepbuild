import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const assembler = join(here, '..', '..', '..', 'target', 'acceptance-544-wat', 'debug', 'acceptance-544-wat');
const folder = mkdtempSync(join(tmpdir(), 'deep-212-5376-wat-'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
try {
  const text = readFileSync(join(here, 'crowd.wat'), 'utf8');
  writeFileSync(join(folder, 'crowd.wat'), text);
  const ran = spawnSync(assembler, [folder, join(folder, 'crowd.wat')], { encoding: 'utf8' });
  if (ran.error || ran.status !== 0) throw Error(`the assembler refused crowd.wat: ${ran.error?.message ?? ran.stderr}`);
  const programs = { crowd: { wat_sha256: sha256(text), wasm_base64: readFileSync(join(folder, 'crowd.wasm')).toString('base64') } };
  writeFileSync(join(here, 'programs.json'), `${JSON.stringify(programs, null, 1)}\n`);
  console.log('assembled crowd');
} finally {
  rmSync(folder, { recursive: true, force: true });
}
