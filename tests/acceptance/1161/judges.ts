import { ALERT, BRIEF, PRICES, PRICES_AT_1, SECOND, STOCKS, type Reopened, type Tested } from './helpers.ts';

type Row = { [key: string]: any };
const hms = (at: number): string => new Date(at).toISOString().slice(11, 19);

export const ALERT_ITEM = /ext\.stocks\.alert.*NVDA/;

export function judgeReported(all: Row[], request: string, expected: 'names the alert' | 'none'): string[] {
  const entered = all.filter((e) => e.kind === 'action.entered' && e.data?.request === request);
  if (entered.length !== 1) return [`the request ${request} has ${entered.length} action.entered rows, not one`];
  const call = String(entered[0]!.data.call);
  const reported = all.filter((e) => e.kind === 'action.reported' && e.data?.call === call);
  if (reported.length !== 1) return [`the call ${call} has ${reported.length} action.reported rows, not one`];
  const changed = (reported[0]!.data.changed ?? []) as string[];
  if (expected === 'none' && changed.length) return [`the call ${call} says changed ${JSON.stringify(changed)}, though it wrote nothing`];
  if (expected === 'names the alert' && !(changed.length === 1 && ALERT_ITEM.test(changed[0]!))) return [`the call ${call} says changed ${JSON.stringify(changed)}, not NVDA's alert alone`];
  return [];
}

export function judgeShown(calls: number[], minutes: number[], minimizedAt: number): string[] {
  const problems: string[] = [];
  for (const start of minutes) {
    const n = calls.filter((x) => x >= start && x < start + 60 * SECOND).length;
    if (n < 5 || n > 7) problems.push(`${PRICES} made ${n} calls in the minute from ${hms(start)} with the view shown, not 6 plus or minus one`);
  }
  const late = calls.filter((x) => x >= minimizedAt + 10 * SECOND);
  if (late.length) problems.push(`${PRICES} made ${late.length} calls from 10 s after the view was minimized at ${hms(minimizedAt)}, the first at ${hms(late[0]!)}`);
  return problems;
}

export function judgeBriefFetch(refusals: Row[], marketCallsFromBrief: number): string[] {
  const problems: string[] = [];
  const fetches = refusals.filter((e) => e.data?.call === 'deep.fetch');
  const fromBrief = fetches.filter((e) => /^ext:([a-z0-9_-]+\/)?brief$/.test(String(e.writer)));
  if (fromBrief.length !== 1) problems.push(`${BRIEF}'s call to the market host appended ${fromBrief.length} capability.refused rows with writer ext:brief, not one (deep.fetch refusals: ${JSON.stringify(fetches.map((e) => e.writer))})`);
  if (marketCallsFromBrief) problems.push(`the market host got ${marketCallsFromBrief} calls from ${BRIEF}, the caller, under ${STOCKS}'s grant`);
  return problems;
}

export interface RollbackRun {
  before: { key: string; value: Record<string, unknown> }[];
  after: { key: string; value: Record<string, unknown> }[];
  writtenBack: { key: string; generation: number }[];
  reopened: Reopened[];
  tested: Tested[];
}
export function judgeRollback(r: RollbackRun): string[] {
  const problems: string[] = [];
  const kept = new Map(r.after.map((a) => [a.key, a.value]));
  for (const b of r.before) {
    if (!kept.has(b.key)) problems.push(`${ALERT} lost its item ${b.key} in the rollback to 1.0.0`);
    else if (JSON.stringify(kept.get(b.key)) !== JSON.stringify(b.value)) problems.push(`${ALERT}'s item ${b.key} reads ${JSON.stringify(kept.get(b.key))} after the rollback, not ${JSON.stringify(b.value)}`);
  }
  for (const w of r.writtenBack) problems.push(`${ALERT}'s item ${w.key} was written at generation ${w.generation} in the rollback: a migration ran backward`);
  const mine = r.reopened.filter((x) => x.piece === BRIEF && x.provider === STOCKS && x.version === '1.0.0');
  if (mine.length !== 1) problems.push(`${BRIEF}'s claims on ${PRICES_AT_1} reopened ${mine.length} times in the rollback, not once`);
  const runs = r.tested.filter((x) => x.user === BRIEF && x.provider === STOCKS && x.version === '1.0.0');
  if (runs.length !== 1 || !runs[0]!.passed) problems.push(`${BRIEF}'s contract test on ${PRICES_AT_1} ran ${runs.length} times at 1.0.0 in the rollback (${JSON.stringify(runs)}), not once and passing`);
  return problems;
}
