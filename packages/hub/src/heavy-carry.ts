import type { RecordedRun } from '@deepbuild/gate';
import type { Claim, Entry } from './claim-types.js';
import type { GateOptions } from './gate-options.js';
import { installsOf } from './shared-runs.js';

export interface CarriedVerdict { verdict: string; outcome: string; exit: number }
export interface HeavyCarry {
  claims: readonly Claim[];
  ended(e: Entry): boolean;
  onStack(e: Entry): boolean;
  record(run: string): RecordedRun | undefined;
  kept(runs: string[]): Promise<boolean>;
  o: Pick<GateOptions, 'checkouts' | 'raw' | 'packageScript'>;
}

export async function carriedVerdict(g: HeavyCarry, command: string, cwd: string): Promise<CarriedVerdict | undefined> {
  const words = command.trim().split(/\s+/);
  const bare = words.length === (words[1] === 'test' || words[1] === 't' ? 2 : 3);
  const script = bare ? await g.o.packageScript?.(command, cwd) : null;
  const runs = (x: Entry): boolean => g.ended(x) && !x.check.timing && !g.onStack(x) && (x.check.command === command || (script?.lines.length === 1 && script.lines[0] === x.check.command));
  const c = [...g.claims].reverse().find((x) => [...x.entries.values()].some(runs));
  const e = c && [...c.entries.values()].find(runs);
  if (!c || !e || c.cwd !== cwd || c.tree === undefined || c.state !== undefined || !(await g.kept(e.runs))) return undefined;
  const now = await g.o.checkouts().snapshot(cwd).catch(() => undefined);
  const same = now?.tree === c.tree && now.commit === c.snapshot && await installsOf(cwd) === await c.installs;
  const [v] = same ? (await g.o.raw(`SELECT handle, outcome FROM verdicts WHERE claim_id = ? AND stale = 0 ORDER BY created DESC LIMIT 1`, [c.claim.slice('claim:'.length)])) as { handle: string | null; outcome: string }[] : [];
  return v ? { verdict: v.handle ?? c.claim, outcome: v.outcome, exit: g.record(e.runs.at(-1)!)?.exit?.code ?? 1 } : undefined;
}
