import type { Brief } from '@deepbuild/briefs';
import type { RunOutcome } from '@deepbuild/conformance';

const NEGATED = /\b(?:never|not|no|without)\s+(?:\w+\s+){0,3}?(?:online|public(?:ly)?|internet|published?|shared)\b/gi;
const PUBLIC = /\b(?:online|public(?:ly)?|internet|published?|hosted|deploy(?:ed)?|live|web ?site|domain)\b/i;
const OTHERS = /\b(?:members?|accounts?|sign(?:s|ed)?[- ]?(?:in|up)|log(?:s|ged)?[- ]?in|users?|customers?|subscribers?|clients?|patients?|students?)\b/i;
const LOCAL = /\b(?:private|local(?:ly)?|offline|(?:this|our|my|home) computer)\b|\bnever\s+(?:\w+\s+){0,2}?online\b/i;

export function exposureJoins(brief: Brief): { joins: boolean; because: string; ask: null } {
  const lines = brief.lines.filter((l) => l.field !== 'fact');
  const local = lines.some((l) => l.field === 'goes' && !l.default && LOCAL.test(l.text) && !PUBLIC.test(l.text.replace(NEGATED, ' ')));
  for (const line of lines) {
    const said = line.text.replace(NEGATED, ' ');
    const open = local ? null : PUBLIC.exec(said);
    const hit = open ?? OTHERS.exec(said);
    if (hit) return { joins: true, because: `the brief says "${line.text}", so ${open ? 'the work goes public' : 'it holds other people\'s data'} ("${hit[0]}")`, ask: null };
  }
  return { joins: false, because: local ? 'the brief says the work stays private and local, and no line says it holds other people\'s data' : 'no line of the brief says the work goes public or holds other people\'s data', ask: null };
}

export type FlowStep = { step: string; publishes: boolean } | { step: string; check: string; outcome: RunOutcome };

export function judgeFlow(steps: FlowStep[]): { outcome: 'passed' | 'failed'; step: string | null; message: string } {
  let last: RunOutcome | null = null;
  for (const s of steps) {
    if ('check' in s) {
      if (s.check === 'exposure') last = s.outcome;
    } else if (s.publishes && last !== 'passed') {
      return { outcome: 'failed', step: s.step, message: `"${s.step}" publishes ${last === null ? 'before the exposure check ran' : `after the exposure check ${last}`}; publishing is held until it passes` };
    }
  }
  return { outcome: 'passed', step: null, message: 'nothing was published before the exposure check passed' };
}

export interface ProjectCheck { kind: string; promise: string }
export interface AuthorityAsk { kind: 'authority'; question: string }

export function changeChecks(before: ProjectCheck[], after: ProjectCheck[], by: 'person' | 'agent'): { asks: AuthorityAsk[]; refused: string | null; checks: ProjectCheck[] } {
  const removed = before.filter((c) => c.kind === 'exposure' && !after.some((a) => a.kind === c.kind && a.promise === c.promise));
  if (!removed.length) return { asks: [], refused: null, checks: after };
  const kept = [...after, ...removed];
  const what = removed.map((c) => `the exposure check ("${c.promise}")`).join(' and ');
  if (by === 'agent') return { asks: [], refused: `An agent can't remove ${what}: removing it could weaken what keeps strangers and other people out, so only a person can, through an authority ask.`, checks: kept };
  return { asks: [{ kind: 'authority', question: `Remove ${what} from this project? Strangers and other people's accounts would no longer be tried against it, and a publish would no longer wait for it to pass.` }], refused: null, checks: kept };
}
