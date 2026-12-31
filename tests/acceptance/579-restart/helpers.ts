import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { arr, moduleOf, num, obj, report, run, scenario, show, str, type Case, type Report } from '../138/helpers.ts';

export { useEvidence } from '../138/helpers.ts';
export { TIMEOUT, useShows } from '../579/helpers.ts';

export const ID = '#579.66ac4e73';
export const CLEAN = ['full'];
export const TRUSTS_KEY = ['test-cache-trusts-key'];
export const SEQUENCES = 20;
export const SEED = 579_003;
export const PART = 'restart';
export const FIXTURE = 'restart.bake_and_pages';
export const KINDS: Record<string, string> = { physics: 'physics.bake', logic: 'logic.pages' };
export const PLANTS = ['other_build', 'short'] as const;

export interface Read { entry: string; kind: string; key: string; sha256: string; bytes: number; clean_sha256: string; clean_bytes: number }
export interface Planted { entry: string; kind: string; key: string; path: string; how: string; bytes: number; source_digest: string }

export function restartKit(bin: string, evidence: string): { report: Report; store: string } {
  const store = join(evidence, 'cache');
  const call = { call: 'kit', modules: Object.keys(KINDS), parts: [PART], fixtures: [FIXTURE], seed: SEED, sequences: SEQUENCES, store };
  const [reply] = run(bin, scenario(evidence, [call]));
  return { report: report(reply!), store };
}

function readsOf(c: Case): Read[] {
  return arr(c.raw['reads'], `${c.case}.reads`).map((v, i) => {
    const o = obj(v, `${c.case}.reads[${i}]`);
    return {
      entry: str(o['entry'], `${c.case}.reads[${i}].entry`), kind: str(o['kind'], `${c.case}.reads[${i}].kind`),
      key: str(o['key'], `${c.case}.reads[${i}].key`), sha256: str(o['sha256'], `${c.case}.reads[${i}].sha256`),
      bytes: num(o['bytes'], `${c.case}.reads[${i}].bytes`), clean_sha256: str(o['clean_sha256'], `${c.case}.reads[${i}].clean_sha256`),
      clean_bytes: num(o['clean_bytes'], `${c.case}.reads[${i}].clean_bytes`),
    };
  });
}

function plantedOf(c: Case): Planted {
  const o = obj(c.raw['planted'], `${c.case}.planted`);
  return {
    entry: str(o['entry'], `${c.case}.planted.entry`), kind: str(o['kind'], `${c.case}.planted.kind`),
    key: str(o['key'], `${c.case}.planted.key`), path: str(o['path'], `${c.case}.planted.path`),
    how: str(o['how'], `${c.case}.planted.how`), bytes: num(o['bytes'], `${c.case}.planted.bytes`),
    source_digest: str(o['source_digest'], `${c.case}.planted.source_digest`),
  };
}

const entriesIn = (c: Case, field: string): string[] =>
  arr(c.raw[field] ?? [], `${c.case}.${field}`).map((v, i) => str(obj(v, `${c.case}.${field}[${i}]`)['entry'], `${c.case}.${field}[${i}].entry`));

const sha256Of = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');

function differsFromClean(where: string, r: Read): string[] {
  return r.sha256 === r.clean_sha256 && r.bytes === r.clean_bytes
    ? []
    : [`${where} read ${r.entry} as ${r.sha256} (${r.bytes} bytes) where a clean rebuild makes ${r.clean_sha256} (${r.clean_bytes} bytes)`];
}

function sequenceFailures(module: string, c: Case): string[] {
  const where = `${module} ${c.case}`;
  const out: string[] = [];
  if (num(c.raw['writer_pid'], `${c.case}.writer_pid`) === num(c.raw['reader_pid'], `${c.case}.reader_pid`)) out.push(`${where} was read by the process that wrote it, not after a restart`);
  if (num(c.raw['patches'], `${c.case}.patches`) < 1) out.push(`${where} applied no patch`);
  const reads = readsOf(c);
  if (!reads.some((r) => r.kind === KINDS[module])) out.push(`${where} read no ${KINDS[module]} entry after the restart: ${show(reads, 600)}`);
  for (const r of reads) out.push(...differsFromClean(where, r));
  return out;
}

function plantedFailures(module: string, c: Case, store: string): string[] {
  const where = `${module} ${c.case}`;
  const p = plantedOf(c);
  const out: string[] = [];
  if (p.kind !== KINDS[module]) out.push(`${where} planted a ${p.kind} entry, not ${KINDS[module]}`);
  if (p.how === 'other_build' && p.source_digest === str(c.raw['source_digest'], `${c.case}.source_digest`)) out.push(`${where} planted ${p.entry} under this build's own source digest`);
  const read = readsOf(c).find((r) => r.entry === p.entry);
  if (!read) return [...out, `${where} never read the planted entry ${p.entry} after the restart`];
  if (p.how === 'short' && p.bytes !== read.clean_bytes - 1) out.push(`${where} planted ${p.entry} at ${p.bytes} bytes, not 1 short of ${read.clean_bytes}`);
  if (!entriesIn(c, 'removed').includes(p.entry)) out.push(`${where} read the planted entry ${p.entry} without removing it; removed: ${show(c.raw['removed'], 600)}`);
  if (!entriesIn(c, 'rebuilt').includes(p.entry)) out.push(`${where} did not rebuild the planted entry ${p.entry}; rebuilt: ${show(c.raw['rebuilt'], 600)}`);
  out.push(...differsFromClean(`${where}: the planted entry ${p.entry}`, read));
  const file = join(store, p.path);
  if (!existsSync(file) || sha256Of(file) !== read.clean_sha256) out.push(`${where}: the planted entry ${p.entry}'s file ${p.path} does not hold the clean rebuild's bytes after the kit`);
  return out;
}

export function restartFailures(r: Report, store: string): string[] {
  const out: string[] = [];
  for (const module of Object.keys(KINDS)) {
    const m = moduleOf(r, module);
    const part = m.parts.find((x) => x.part === PART);
    if (!part) { out.push(`${module} ran no ${PART} part; it ran ${m.parts.map((x) => x.part).join(', ')}`); continue; }
    if (part.verdict !== 'PASS') out.push(`${module}'s ${PART} part reads ${part.verdict}: ${show(part.failures, 1500)}`);
    const sequences = part.cases.filter((c) => c.case.startsWith('sequence:'));
    if (sequences.length !== SEQUENCES) out.push(`${module} ran ${sequences.length} seeded patch sequences, not ${SEQUENCES}`);
    for (const c of sequences) out.push(...sequenceFailures(module, c));
    for (const how of PLANTS) {
      const c = part.cases.find((x) => x.case === `planted:${how}`);
      if (!c) { out.push(`${module} has no planted:${how} case`); continue; }
      out.push(...plantedFailures(module, c, store));
    }
  }
  return out;
}
