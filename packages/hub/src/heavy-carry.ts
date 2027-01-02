import { execFile } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import { promisify } from 'node:util';
import { gitEnv, type RecordedRun } from '@deepbuild/gate';
import type { Claim, ClaimCheck, Entry } from './claim-types.js';
import type { GateOptions } from './gate-options.js';
import { installsOf } from './shared-runs.js';

const topOf = async (dir: string): Promise<string | undefined> => (await promisify(execFile)('git', ['rev-parse', '--show-toplevel'], { cwd: dir, env: gitEnv() }).catch(() => undefined))?.stdout.trim();
export const rootInstallsOf = async (cwd: string): Promise<string> => installsOf((await topOf(cwd)) ?? cwd);
export const carriesOn = (e: Entry | undefined, commit: string | undefined): boolean => e?.check.commit === commit && e?.check.prerequisite === undefined;
export const sameDefinition = (a: ClaimCheck, b: ClaimCheck): boolean => a.approved === b.approved && a.command === b.command;
export const pinnedKey = (commit: string, c: ClaimCheck, base: string): string => `${commit}\0${c.check}\0${c.approved ?? ''}\0${c.command}\0${base}`;

export interface CarriedVerdict { verdict: string; outcome: string; exit: number }
interface HeavyCarry {
  claims: readonly Claim[];
  ended(e: Entry): boolean;
  onStack(e: Entry): boolean;
  record(run: string): RecordedRun | undefined;
  kept(runs: string[]): Promise<boolean>;
  o: Pick<GateOptions, 'checkouts' | 'raw' | 'packageScript'>;
}

export async function carriedVerdict(g: HeavyCarry, command: string, cwd: string): Promise<CarriedVerdict | undefined> {
  const words = command.trim().split(/\s+/);
  const assigns = words.some((w) => /^[A-Za-z_]\w*=/.test(w));
  const bare = !assigns && words.length === (words[1] === 'test' || words[1] === 't' ? 2 : 3);
  const script = bare ? await g.o.packageScript?.(command, cwd) : null;
  const imposed = (x: Entry): boolean => x.outcome === 'overran' || x.runs.some((run) => ['memory', 'deadline'].includes(g.record(run)?.cause?.cause ?? ''));
  const standsForOwnRun = (x: Entry): boolean => carriesOn(x, undefined) && !x.check.fresh && !x.check.seeded && !x.check.timing && !g.onStack(x) && !imposed(x);
  const runs = (x: Entry): boolean => g.ended(x) && standsForOwnRun(x) && (x.check.command === command || (script?.lines.length === 1 && script.lines[0] === x.check.command));
  const c = [...g.claims].reverse().find((x) => [...x.entries.values()].some(runs));
  const e = c && [...c.entries.values()].find(runs);
  if (!c || !e || c.tree === undefined || c.state !== undefined) return undefined;
  if ((await realpath(cwd).catch(() => cwd)) !== (await topOf(c.cwd)) || !(await g.kept(e.runs))) return undefined;
  const now = await g.o.checkouts().snapshot(cwd).catch(() => undefined);
  const read = e.rootInstalls ?? c.rootInstalls;
  const same = now?.commit === c.snapshot && read !== undefined && await rootInstallsOf(c.cwd) === await read;
  const [v] = same ? (await g.o.raw(`SELECT handle, outcome FROM verdicts WHERE claim_id = ? AND stale = 0 ORDER BY created DESC LIMIT 1`, [c.claim.slice('claim:'.length)])) as { handle: string | null; outcome: string }[] : [];
  return v ? { verdict: v.handle ?? c.claim, outcome: v.outcome, exit: g.record(e.runs.at(-1)!)?.exit?.code ?? 1 } : undefined;
}
