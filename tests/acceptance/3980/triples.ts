import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sha256 } from '../271/graph.ts';
import type { JsonObject } from './helpers.ts';

export const LEGS = [
  { triple: 'x64-linux', env: 'DEEP_3980_X64_LINUX_EXPORT' },
  { triple: 'wasm32', env: 'DEEP_3980_WASM32_EXPORT' },
] as const;
export const PROOF = join(tmpdir(), 'deep-3980-proof');

export function writeJobFor(name: string, params: JsonObject, from: JsonObject): void {
  mkdirSync(PROOF, { recursive: true });
  writeFileSync(join(PROOF, `${name}.params.json`), `${JSON.stringify(params)}\n`);
  writeFileSync(join(PROOF, `${name}.from.json`), JSON.stringify(from));
}

export interface OtherTriples { misses: string[]; unread: string[] }
export function otherTriples(here: Record<string, Buffer>): OtherTriples {
  const misses: string[] = [];
  const unread: string[] = [];
  for (const { triple, env } of LEGS) {
    const folder = process.env[env];
    if (!folder || !existsSync(join(folder, 'jobs.json'))) { unread.push(`${env} names no \`deep job export\` folder made on ${triple} from the jobs in ${PROOF}`); continue; }
    const jobs = JSON.parse(readFileSync(join(folder, 'jobs.json'), 'utf8')) as { triple?: string; outputs?: JsonObject[] };
    if (jobs.triple !== triple) { unread.push(`${env}'s export was made on ${String(jobs.triple)}, not ${triple}`); continue; }
    const runs = (jobs.outputs ?? []).filter((o) => o['kind'] === 'navigate' && o['triple'] === triple).map((o) => (o['outputs'] ?? {}) as JsonObject);
    for (const [output, bytes] of Object.entries(here)) {
      const sha = sha256(bytes);
      const theirs = runs.map((r) => String(r[output] ?? ''));
      if (!theirs.includes(sha)) { misses.push(`${triple}: no navigate output ${output} has this machine's bytes ${sha}; it holds ${theirs.join(', ') || 'none'}`); continue; }
      const file = join(folder, 'files', sha);
      if (!existsSync(file) || !readFileSync(file).equals(bytes)) misses.push(`${triple}: the export's ${output} file ${sha} isn't this machine's bytes`);
    }
  }
  return { misses, unread };
}
