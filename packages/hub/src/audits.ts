import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import type { RecordedRun } from '@deepbuild/gate';
import { isObj } from './hub-shared.js';
import type { Plant } from './plant.js';

export interface AuditConfig { rate: number; seed: number }

export function auditOf(config: unknown): AuditConfig {
  const audit = isObj(config) && isObj(config.audit) ? config.audit : {};
  const rate = typeof audit.rate === 'number' && audit.rate >= 0 && audit.rate <= 1 ? audit.rate : 0.05;
  return { rate, seed: typeof audit.seed === 'number' ? audit.seed : 0 };
}

const sha = (text: string | Uint8Array): string => createHash('sha256').update(text).digest('hex');

export function chosen(audit: AuditConfig, plant: Plant | undefined, check: string, paths: readonly string[], digest: string): boolean {
  if (audit.rate <= 0) return false;
  if (audit.rate >= 1) return true;
  const draw = plant === 'audit-draws-from-clock'
    ? Number(process.hrtime.bigint() % 1_000_003n) / 1_000_003
    : parseInt(sha(`${audit.seed}\0${check}\0${paths.join('\0')}\0${digest}`).slice(0, 13), 16) / 16 ** 13;
  return draw < audit.rate;
}

const inside = (root: string, real: string): string | null => {
  const rel = relative(root, real);
  return rel && !rel.startsWith(`..${sep}`) && rel !== '..' ? rel.split(sep).join('/') : null;
};

export async function readsIn(dir: string, read: readonly string[]): Promise<Map<string, string>> {
  const root = await realpath(dir).catch(() => dir);
  const out = new Map<string, string>();
  await Promise.all(read.map(async (p) => {
    const real = await realpath(join(dir, p)).catch(() => null);
    const name = real === null ? p : inside(root, real);
    if (name === null) return;
    out.set(name, real === null ? '-' : await readFile(real).then(sha, () => '-'));
  }));
  return out;
}

export async function linkedIn(dir: string, read: readonly string[]): Promise<Set<string>> {
  const root = await realpath(dir).catch(() => dir);
  const linked = new Set<string>();
  await Promise.all(read.map(async (p) => {
    if (!(await lstat(join(dir, p)).then((s) => s.isSymbolicLink(), () => false))) return;
    linked.add(p);
    const target = await realpath(join(dir, p)).then((real) => inside(root, real), () => null);
    if (target) linked.add(target);
  }));
  return linked;
}

export function differing(a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>): string[] {
  return [...new Set([...a.keys(), ...b.keys()])].filter((p) => a.get(p) !== b.get(p)).sort();
}

const clean = (o: string | undefined): boolean => o === 'passed';
const broke = (o: string | undefined): boolean => o === 'failed' || o === 'overran';

export function agreeing<S extends { run: string; withheld: boolean }>(runs: S[], outcome: (run: string) => string | undefined, needed: number): S[] | null {
  const own = runs.filter((s) => !s.withheld);
  if (!own.some((s) => clean(outcome(s.run))) || !own.some((s) => broke(outcome(s.run)))) return runs;
  const last = runs.reduce((at, s, i) => (!s.withheld && broke(outcome(s.run)) ? i : at), -1);
  const after = runs.slice(last + 1);
  return after.filter((s) => !s.withheld && clean(outcome(s.run))).length >= needed ? after : null;
}

export interface Finding { check: string; runs: [string, string]; paths: string[] }

export function said(f: Finding): string {
  const [carried, audit] = f.runs;
  return f.paths.length
    ? `${f.check}'s audit run ${audit} differs from ${carried}: ${f.paths.join(', ')} was read with other contents, a fault in the key, so every result carried on a key built without it is withdrawn`
    : `${f.check}'s audit run ${audit} differs from ${carried}, and no input differs: the check is counted as flaky on this key, which carries nothing until its distinct clean runs agree again`;
}

export class Audits {
  readonly reads = new Map<string, Map<string, string>>();
  readonly found = new Map<string, Finding>();
  readonly withdrawn = new Map<string, string>();
  readonly runs = new Set<string>();

  constructor(readonly config: AuditConfig) {}

  get on(): boolean { return this.config.rate > 0; }

  differs(check: string, carried: { run: string; record: RecordedRun | undefined }[], audit: RecordedRun | undefined): Finding | undefined {
    if (!audit || !(clean(audit.outcome) || broke(audit.outcome))) return undefined;
    const other = carried.find((s) => (clean(s.record?.outcome) || broke(s.record?.outcome)) && s.record!.outcome !== audit.outcome);
    if (!other) return undefined;
    const theirs = this.reads.get(other.run);
    const mine = this.reads.get(audit.run);
    return { check, runs: [other.run, audit.run], paths: theirs && mine ? differing(theirs, mine) : [] };
  }

  withdraw(groups: Iterable<{ id: string; paths: string[]; runs: { run: string }[] }>, faulted: string, finding: Finding): string[] {
    const out: string[] = [];
    for (const g of groups) {
      if (g.id === faulted || this.withdrawn.has(g.id)) continue;
      const left = finding.paths.filter((p) => !g.paths.includes(p) && g.runs.some((s) => this.reads.get(s.run)?.has(p)));
      if (!left.length) continue;
      this.withdrawn.set(g.id, `a result carried on its key is withdrawn: the key leaves out ${left.join(', ')}, which ${finding.runs[1]}'s audit found read with other contents`);
      out.push(g.id);
    }
    return out;
  }
}
