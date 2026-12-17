const DAY = 86_400_000;
export const NOW = Date.UTC(2026, 10, 30, 12);
export const REPO_NAME = 'acme/shop';
const PUSHES = 400;
const PER_PUSH = 5;

interface LogEvent { kind: string; ts: number; session: string | null; data: Record<string, unknown> }

const hex = (prefix: string, n: number): string => `${prefix}${n.toString(16)}`.padStart(40, '0');
const commitOf = (n: number): string => hex('c', n);
const treeOf = (n: number): string => hex('e', n);
const headOf = (i: number): string => hex('d', i);
const headTreeOf = (i: number): string => hex('f', i);

type Kind = 'PASS' | 'FAIL' | 'off' | 'no_session' | 'checks' | 'tree';
const kindOf = (i: number): Kind => {
  const k = i % 40;
  return k < 34 ? 'PASS' : k < 36 ? 'FAIL' : k === 36 ? 'off' : k === 37 ? 'no_session' : k === 38 ? 'checks' : 'tree';
};

export const EXPECTED_COUNTS = { commits: 2000, PASS: 1700, FAIL: 100, none: 200, off: 50, no_session: 50, checks: 50, tree: 50 };

interface Pushed { id: number; at: number; pusher: string; commits: { commit: string; tree: string }[] }

export function eventLog(): string {
  const events: LogEvent[] = [];
  const pushes: Pushed[] = [];
  const snapshots: { at: number; commit: string; tree: string }[] = [];
  for (let i = 0; i < PUSHES; i++) {
    const at = NOW - Math.round((i + 0.5) * ((29 * DAY) / PUSHES));
    const kind = kindOf(i);
    const session = `s${i}`;
    const branch = `topic-${i}`;
    const commits = Array.from({ length: PER_PUSH }, (_, j) => ({ commit: commitOf(i * PER_PUSH + j), tree: treeOf(i * PER_PUSH + j) }));
    pushes.push({ id: 10_000 + i, at, pusher: kind === 'no_session' ? `person-${i}` : 'deep-gate', commits });
    if (kind !== 'no_session') for (const c of commits) events.push({ kind: 'commit.made', ts: at - 10_000, session, data: { sha: c.commit, worktree: `/w/${session}`, branch } });
    if (kind === 'PASS' || kind === 'FAIL') for (const c of commits) events.push({ kind: 'verdict.made', ts: at - 5_000, session: null, data: { commit: c.commit, outcome: kind } });
    if (kind === 'off') {
      events.push({ kind: 'holds.watch', ts: at - 1_000, session: null, data: { cause: 'off', on: true } });
      events.push({ kind: 'holds.watch', ts: at + 1_000, session: null, data: { cause: 'off', on: false } });
    }
    if (kind === 'checks') {
      events.push({ kind: 'holds.watch', ts: at - 1_000, session, data: { cause: 'checks', on: true } });
      events.push({ kind: 'holds.watch', ts: at + 1_000, session, data: { cause: 'checks', on: false } });
    }
    if (kind === 'tree') {
      events.push({ kind: 'commit.made', ts: at - 20_000, session, data: { sha: headOf(i), worktree: `/w/${session}`, branch } });
      events.push({ kind: 'verdict.made', ts: at - 15_000, session: null, data: { commit: headOf(i), outcome: 'PASS' } });
      snapshots.push({ at, commit: headOf(i), tree: headTreeOf(i) });
    }
  }
  for (let d = 29; d >= 0; d--) {
    const asOf = NOW - d * DAY;
    const inDay = (at: number): boolean => at <= asOf && at > asOf - DAY;
    events.push({
      kind: 'pushes.read', ts: asOf, session: null,
      data: {
        repo: REPO_NAME, ref: 'refs/heads/main', as_of: asOf,
        pushes: pushes.filter((p) => inDay(p.at)).sort((a, b) => b.at - a.at),
        snapshots: snapshots.filter((s) => inDay(s.at)).map(({ commit, tree }) => ({ commit, tree })),
      },
    });
  }
  events.sort((a, b) => a.ts - b.ts);
  return events.map((e) => JSON.stringify(e)).join('\n');
}

export const squashHead = (i: number): string => headOf(i);
export const landedCommit = (n: number): string => commitOf(n);
