import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { sha256 } from './graph.ts';
import { KIND, navTool, show, type JsonObject } from './helpers.ts';

export const OTHER = 'x64-linux';
export const HERE_TRIPLE = 'arm64-darwin';
export const EXPORT_ENV = 'DEEP_183_X64_LINUX_EXPORT';
export const PROOF = join(tmpdir(), 'deep-183-proof');

const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };

export async function claimsBothTriples(): Promise<void> {
  const q = (await navTool()).qualification;
  expect(q['same_bytes'], `the ${KIND} tool claims the same bytes on every triple: ${show(q)}`).toBe(true);
  expect(Array.isArray(q['triples']) ? [...(q['triples'] as string[])].sort() : q['triples'], `its claim names macOS arm64 and Linux x86_64: ${show(q)}`).toEqual(expect.arrayContaining([HERE_TRIPLE, OTHER]));
}

export function writeJobFor(name: string, params: JsonObject, from: JsonObject): void {
  mkdirSync(PROOF, { recursive: true });
  writeFileSync(join(PROOF, `${name}.params.json`), `${JSON.stringify(params)}\n`);
  writeFileSync(join(PROOF, `${name}.from.json`), JSON.stringify(from));
}

export function otherMachineMisses(here: Record<string, Buffer>): string[] {
  const folder = process.env[EXPORT_ENV];
  if (!folder || !existsSync(join(folder, 'jobs.json'))) inconclusive(`no ${OTHER} bytes to read: ${EXPORT_ENV} names no \`deep job export\` folder made on Linux x86_64 from the jobs in ${PROOF}`);
  const jobs = JSON.parse(readFileSync(join(folder!, 'jobs.json'), 'utf8')) as { triple?: string; outputs?: JsonObject[] };
  if (jobs.triple !== OTHER) inconclusive(`${EXPORT_ENV}'s export was made on ${String(jobs.triple)}, not ${OTHER}`);
  const theirs = (jobs.outputs ?? []).filter((o) => o['kind'] === KIND && o['triple'] === OTHER).map((o) => String((o['outputs'] as JsonObject | undefined)?.['graph'] ?? ''));
  const out: string[] = [];
  for (const [name, bytes] of Object.entries(here)) {
    const sha = sha256(bytes);
    if (!theirs.includes(sha)) { out.push(`${name}: no ${KIND} output of ${OTHER} has this machine's bytes ${sha}; it holds ${theirs.join(', ') || 'none'}`); continue; }
    const file = join(folder!, 'files', sha);
    if (!existsSync(file) || !readFileSync(file).equals(bytes)) out.push(`${name}: the ${OTHER} export's file ${sha} isn't this machine's bytes`);
  }
  return out;
}
