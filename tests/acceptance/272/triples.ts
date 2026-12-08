import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sha256 } from '../271/graph.ts';
import { SHAPES_OUTPUT, type JsonObject } from './helpers.ts';

export const OTHER = 'x64-linux';
export const EXPORT_ENV = 'DEEP_272_X64_LINUX_EXPORT';
export const PROOF = join(tmpdir(), 'deep-272-proof');
export const OUTPUTS = ['graph', SHAPES_OUTPUT] as const;

const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };

export function writeJobFor(name: string, params: JsonObject, from: JsonObject): void {
  mkdirSync(PROOF, { recursive: true });
  writeFileSync(join(PROOF, `${name}.params.json`), `${JSON.stringify(params)}\n`);
  writeFileSync(join(PROOF, `${name}.from.json`), JSON.stringify(from));
}

export function otherMachineMisses(here: Record<string, Record<string, Buffer>>): string[] {
  const folder = process.env[EXPORT_ENV];
  if (!folder || !existsSync(join(folder, 'jobs.json'))) inconclusive(`no ${OTHER} bytes to read: ${EXPORT_ENV} names no \`deep job export\` folder made on Linux x86_64 from the jobs in ${PROOF}`);
  const jobs = JSON.parse(readFileSync(join(folder!, 'jobs.json'), 'utf8')) as { triple?: string; outputs?: JsonObject[] };
  if (jobs.triple !== OTHER) inconclusive(`${EXPORT_ENV}'s export was made on ${String(jobs.triple)}, not ${OTHER}`);
  const runs = (jobs.outputs ?? []).filter((o) => o['kind'] === 'navigate' && o['triple'] === OTHER).map((o) => (o['outputs'] ?? {}) as JsonObject);
  const out: string[] = [];
  for (const [name, outputs] of Object.entries(here)) {
    for (const output of OUTPUTS) {
      const bytes = outputs[output]!;
      const sha = sha256(bytes);
      const theirs = runs.map((r) => String(r[output] ?? ''));
      if (!theirs.includes(sha)) { out.push(`${name}: no navigate ${output} of ${OTHER} has this machine's bytes ${sha}; it holds ${theirs.join(', ') || 'none'}`); continue; }
      const file = join(folder!, 'files', sha);
      if (!existsSync(file) || !readFileSync(file).equals(bytes)) out.push(`${name}: the ${OTHER} export's ${output} file ${sha} isn't this machine's bytes`);
    }
  }
  return out;
}
